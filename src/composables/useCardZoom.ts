import { ref, shallowRef, type Ref, type ShallowRef } from 'vue'
import { useRouter, type RouteLocationRaw, type Router } from 'vue-router'

/** Forward zoom duration (ms). Matches Lusion hideDuration 1.5 and the wipe's 1.5s. */
export const CARD_ZOOM_DURATION_MS = 1500
/** Reverse (back-to-list) zoom duration (ms). Shorter: the page is already there. */
export const CARD_ZOOM_REVERSE_DURATION_MS = 700

const FAILSAFE_BUFFER_MS = 1500
const REVERSE_POLL_INTERVAL_MS = 100
const REVERSE_POLL_TIMEOUT_MS = 1200

/**
 * 首页精选卡片滚动浮现（M4）未浮现态的位移：FeaturedProjects.vue
 * `.fp__card--reveal:not(.fp__card--revealed) { transform: translateY(12px) }`。
 * 返回锚点按“参照滚动发生时”的几何算：首页卡片在参照滚动（滚入视口）
 * 瞬间尚未浮现，rect 比布局位置低 12px；列表卡（.vs-reveal）是容器级
 * 观察、页面加载时已全部浮现，参照时刻位移为 0，所以只对
 * `.fp__card--reveal` 计入。见 DRIFT-FIX.md 根因 §3。
 */
export const FEATURED_CARD_REVEAL_OFFSET_Y_PX = 12
/** 锚点校正：几何连续两个采样不变即算稳定。 */
export const CARD_ANCHOR_STABILITY_SAMPLES = 2
/** 锚点校正：等稳定的最长等待（超时后用最新几何照样校正）。 */
export const CARD_ANCHOR_WAIT_TIMEOUT_MS = 1000
/** 锚点校正：开始采样前至少等待这么久，让首个挂载提交落定。 */
export const CARD_ANCHOR_MIN_WAIT_MS = 100

export type CardZoomDirection = 'in' | 'out'

export interface CardZoomRect {
  left: number
  top: number
  width: number
  height: number
  radius: string
  background: string
}

export interface CardZoomSnapshot {
  clone: HTMLElement
  rect: CardZoomRect
  direction: CardZoomDirection
  token: number
}

interface CardZoomOrigin {
  cardId: string
  fromPath: string
  toPath: string
}

/**
 * 返回锚点几何：全部取布局几何（offsetTop / offsetHeight），不受
 * transform、祖先滚动容器 scrollTop、document scrollY 影响——探针证实
 * 点击/返回时的 scrollY 与卡片视口位置都会被嵌套滚动容器
 * （.stripe-orbs 的 overflow:hidden + 底部光斑溢出约 195px）带偏，
 * 唯有布局顶边在展开/返回全程恒定（1440-P6 恒为 2540，见 DRIFT-FIX.md）。
 */
export interface CardAnchorGeometry {
  /** 卡片文档布局顶边（offsetTop 链求和，与滚动/变换无关）。 */
  layoutTop: number
  /** 卡片收起态高度：返回时卡片已复位折叠，offsetHeight 即收起高。 */
  collapsedHeight: number
  /** 参照滚动时刻卡片的浮现位移（首页 12 / 列表 0，见常量注释）。 */
  revealOffsetY: number
}

export interface CardAnchorTargetInput {
  geometry: CardAnchorGeometry
  viewportHeight: number
  /** html 的 scroll-padding-top（固定顶栏高，实测读 computed style）。 */
  scrollPaddingTop: number
  /**
   * html 的 scroll-padding-bottom（贴底同意横幅高，横幅显示时 65px、
   * 决定后 0，实测读 computed style）。居中落点按浏览器
   * scrollIntoView({ block: 'center' }) 的可视区 [top, H - bottom]
   * 算，缺省 0 时与旧公式完全一致。
   */
  scrollPaddingBottom?: number
  /** 文档最大滚动量（docH - viewportH），用于钳制。 */
  maxScroll: number
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * 卡片布局顶边：沿 offsetParent 链求和。offsetTop 不受 transform 与
 * 滚动影响，所以展开（卡片自身长高）、返回（重挂载）、嵌套容器滚动
 * 都不会改动它——是锚点唯一可信的纵坐标。
 */
export function measureCardLayoutTop(sourceEl: HTMLElement): number {
  let top = 0
  let el: HTMLElement | null = sourceEl
  while (el) {
    top += el.offsetTop || 0
    el = el.offsetParent as HTMLElement | null
  }
  return top
}

/** 参照时刻的浮现位移：只有首页精选卡片（M4 浮现）计 12px，其余计 0。 */
export function cardRevealOffsetY(sourceEl: HTMLElement): number {
  return sourceEl.classList.contains('fp__card--reveal') ? FEATURED_CARD_REVEAL_OFFSET_Y_PX : 0
}

/** 返回锚点几何：布局顶边 + 收起高 + 浮现位移，三者都在返回时刻实测。 */
export function measureCardAnchorGeometry(sourceEl: HTMLElement): CardAnchorGeometry {
  return {
    layoutTop: measureCardLayoutTop(sourceEl),
    collapsedHeight: sourceEl.offsetHeight || 0,
    revealOffsetY: cardRevealOffsetY(sourceEl)
  }
}

/** 读 html 的 scroll-padding-top（固定顶栏高）；读不到时按 0 计。 */
export function readScrollPaddingTop(): number {
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return 0
  const raw = window.getComputedStyle(document.documentElement).scrollPaddingTop
  const value = Number.parseFloat(raw)
  return Number.isFinite(value) ? Math.max(0, value) : 0
}

/**
 * 读 html 的 scroll-padding-bottom（贴底同意横幅高）：横幅显示时
 * `html[data-consent-banner='shown']` 为 65px（见 design-system.css），
 * 横幅决定后属性移除、computed style 回 `auto`、按 0 计。
 */
export function readScrollPaddingBottom(): number {
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return 0
  const raw = window.getComputedStyle(document.documentElement).scrollPaddingBottom
  const value = Number.parseFloat(raw)
  return Number.isFinite(value) ? Math.max(0, value) : 0
}

/**
 * 返回锚点目标 scrollY（纯函数）：把卡片收起态的中心放回参照滚动时
 * 的视口位置——即 scrollIntoView({ block: 'center' }) 在
 * scroll-padding 感知下的落点：
 *
 *   target = (layoutTop + collapsedHeight/2 + revealOffsetY)
 *            - (scrollPaddingTop + viewportHeight - scrollPaddingBottom) / 2
 *
 * 8 条动线新鲜上下文实测：该式与参照 scrollY 的残差全部 ≤ 1px
 * （1440-P6：2210 vs 2209；1920-P3：837.5 vs 838；其余同理，
 * 见 DRIFT-FIX.md §4 与 flows-ref-baseline.json；以上均为正常模式、
 * 横幅已决定、scrollPaddingBottom = 0 时的拟合）。横幅显示时（65px）落点
 * 相应上移：1440-P6 为 2243、列表卡为 960，见单测。减少动态下调用方
 * 把 revealOffsetY 置 0（卡片无揭示位移，见 waitForAnchorCorrection），
 * 目标相应低 12px：1440-P6 为 2198，见接线用例。
 * 卡片比视口还高时退化为顶边对齐到 header 下沿。
 */
export function computeCardAnchorScrollY(input: CardAnchorTargetInput): number {
  const { geometry, viewportHeight, scrollPaddingTop, maxScroll } = input
  const scrollPaddingBottom = input.scrollPaddingBottom ?? 0
  const max = Math.max(0, maxScroll)
  if (!(viewportHeight > 0) || geometry.collapsedHeight <= 0) return 0
  if (geometry.collapsedHeight >= viewportHeight) {
    return clampNumber(Math.round(geometry.layoutTop - scrollPaddingTop), 0, max)
  }
  const optimalCenter = (scrollPaddingTop + viewportHeight - scrollPaddingBottom) / 2
  const cardCenter = geometry.layoutTop + geometry.collapsedHeight / 2 + geometry.revealOffsetY
  return clampNumber(Math.round(cardCenter - optimalCenter), 0, max)
}

/** Shared overlay state: App.vue renders CardZoomOverlay from this. */
export const cardZoomSnapshot: ShallowRef<CardZoomSnapshot | null> = shallowRef(null)
export const cardZoomActive: Ref<boolean> = ref(false)

let token = 0
let lastZoom: CardZoomOrigin | null = null
let pendingReverse: CardZoomOrigin | null = null
/**
 * 触发卡片焦点记录（锚点 2）：zoomTo 时记下，与 lastZoom 分开——
 * 减少动态下 zoom 不启动、lastZoom 不记，但返回时焦点仍要回到触发卡。
 */
let lastFocusOrigin: CardZoomOrigin | null = null
let pendingFocusRestore: CardZoomOrigin | null = null
/** 锚点校正代次：每次新导航 +1，进行中的等待发现代次不符即放弃。 */
let returnGeneration = 0
let failsafeTimer: ReturnType<typeof setTimeout> | undefined
let guardsInstalled = false

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function clearFailsafe(): void {
  if (failsafeTimer !== undefined) {
    clearTimeout(failsafeTimer)
    failsafeTimer = undefined
  }
}

/** Remove the overlay and unblock the next zoom. Token-guarded against stale calls. */
export function completeCardZoom(currentToken: number): void {
  if (currentToken !== token) return
  clearFailsafe()
  cardZoomSnapshot.value = null
  cardZoomActive.value = false
}

function cancelCardZoom(currentToken: number): void {
  completeCardZoom(currentToken)
}

function armFailsafe(currentToken: number, durationMs: number): void {
  clearFailsafe()
  failsafeTimer = setTimeout(() => cancelCardZoom(currentToken), durationMs + FAILSAFE_BUFFER_MS)
}

function measureRect(sourceEl: HTMLElement): CardZoomRect {
  const rect = sourceEl.getBoundingClientRect()
  const style = window.getComputedStyle(sourceEl)
  // The frame is only a backstop behind the clone; a nearly-transparent
  // card background (e.g. ContentCard's 0.03-alpha tint) would show the
  // wipe straight through, so fall back to solid white.
  const background = style.backgroundColor || '#ffffff'
  const alphaMatch = background.match(/rgba?\([^)]*,\s*([0-9.]+)\s*\)/)
  const backgroundOrWhite = alphaMatch && Number(alphaMatch[1]) < 0.5 ? '#ffffff' : background
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    radius: style.borderRadius || '0px',
    background: backgroundOrWhite
  }
}

/**
 * Deep-clone a card for the zoom overlay. The clone is frozen (no ids,
 * no animations, no pointer input) so it can never double-fire or leak
 * live state while the route underneath swaps.
 *
 * Visibility is forced on the clone root and every descendant: a card
 * clicked mid-reveal (scroll-reveal opacity / blur still animating)
 * would otherwise clone at opacity ~0 and paint nothing.
 */
function sanitizeClone(sourceEl: HTMLElement, rect: CardZoomRect): HTMLElement {
  const clone = sourceEl.cloneNode(true) as HTMLElement
  clone.removeAttribute('id')
  clone.setAttribute('aria-hidden', 'true')
  clone.style.pointerEvents = 'none'
  clone.style.width = `${rect.width}px`
  clone.style.height = `${rect.height}px`
  clone.style.margin = '0'
  clone.style.transform = 'none'
  clone.style.opacity = '1'
  clone.style.visibility = 'visible'
  clone.style.filter = 'none'
  clone.style.transition = 'none'
  clone.style.animation = 'none'
  clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
  clone.querySelectorAll('*').forEach((el) => {
    const htmlEl = el as HTMLElement
    htmlEl.style.animation = 'none'
    htmlEl.style.transition = 'none'
    htmlEl.style.opacity = '1'
    htmlEl.style.visibility = 'visible'
    htmlEl.style.filter = 'none'
  })
  return clone
}

function isModifiedClick(event: MouseEvent): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0
}

function isUsableRect(rect: CardZoomRect): boolean {
  return rect.width >= 4 && rect.height >= 4
}

function isRectInViewport(rect: CardZoomRect): boolean {
  return (
    rect.left < window.innerWidth &&
    rect.left + rect.width > 0 &&
    rect.top < window.innerHeight &&
    rect.top + rect.height > 0
  )
}

function startZoom(
  sourceEl: HTMLElement,
  direction: CardZoomDirection,
  durationMs: number
): boolean {
  const rect = measureRect(sourceEl)
  if (!isUsableRect(rect)) return false
  if (direction === 'out' && !isRectInViewport(rect)) return false
  token += 1
  const currentToken = token
  cardZoomSnapshot.value = {
    clone: sanitizeClone(sourceEl, rect),
    rect,
    direction,
    token: currentToken
  }
  cardZoomActive.value = true
  armFailsafe(currentToken, durationMs)
  return true
}

/**
 * Card-to-detail FLIP zoom (Lusion M5, DOM version).
 *
 * Reduced-motion, mid-zoom and degenerate-rect clicks fall back to a
 * plain router.push. The overlay is always removed, even when the
 * navigation is redirected or aborted, via the push promise + failsafe.
 */
export function useCardZoom(): {
  zoomTo: (to: RouteLocationRaw, sourceEl: HTMLElement | null, cardId: string) => void
  zoomFromClick: (to: RouteLocationRaw, event: MouseEvent, cardId: string) => boolean
} {
  const router = useRouter()

  const zoomTo = (to: RouteLocationRaw, sourceEl: HTMLElement | null, cardId: string): void => {
    const fromPath = router.currentRoute.value.fullPath
    const toPath = router.resolve(to).fullPath
    // 焦点恢复的触发记录：与缩放动画无关——减少动态下 zoom 不启动，
    // 但返回时焦点仍要回到触发卡（锚点 2）。
    if (sourceEl) lastFocusOrigin = { cardId, fromPath, toPath }
    if (
      sourceEl &&
      !prefersReducedMotion() &&
      !cardZoomActive.value &&
      startZoom(sourceEl, 'in', CARD_ZOOM_DURATION_MS)
    ) {
      lastZoom = { cardId, fromPath, toPath }
      router.push(to).catch(() => cancelCardZoom(token))
      return
    }
    // 减少动态：不启动缩放动画，但仍记下返回锚点——返回时用 instant
    // 校正（无动画，不违反减少动态本意）把卡片放回参照位置，不做
    // 反向缩放（见 afterEach 的 skipReverseZoom）。
    if (sourceEl && prefersReducedMotion()) lastZoom = { cardId, fromPath, toPath }
    router.push(to).catch(() => undefined)
  }

  /**
   * Click-gated variant: modified clicks (new tab / new window) are left
   * alone, otherwise the card nearest the click target zooms. Returns
   * true when the click was consumed (caller must not navigate itself).
   */
  const zoomFromClick = (to: RouteLocationRaw, event: MouseEvent, cardId: string): boolean => {
    if (isModifiedClick(event)) return false
    event.preventDefault()
    const target = event.currentTarget as HTMLElement | null
    const cardEl = target?.closest<HTMLElement>('[data-card-zoom-id]') ?? null
    zoomTo(to, cardEl, cardId)
    return true
  }

  return { zoomTo, zoomFromClick }
}

/** Reverse-zoom bookkeeping. Called once from App.vue, alongside useRouteWipe. */
export function installCardZoom(router: Router): void {
  if (guardsInstalled) return
  guardsInstalled = true

  router.beforeEach((to) => {
    // 任何一次新导航都作废进行中的锚点等待（用户已走开，不再校正旧页）。
    returnGeneration += 1
    if (lastZoom) {
      if (to.fullPath === lastZoom.fromPath) {
        pendingReverse = lastZoom
        lastZoom = null
      } else if (to.fullPath !== lastZoom.toPath) {
        lastZoom = null
      }
    }
    if (lastFocusOrigin) {
      if (to.fullPath === lastFocusOrigin.fromPath) {
        pendingFocusRestore = lastFocusOrigin
        lastFocusOrigin = null
      } else if (to.fullPath !== lastFocusOrigin.toPath) {
        lastFocusOrigin = null
      }
    }
  })

  router.afterEach(() => {
    const origin = pendingReverse
    pendingReverse = null
    const focusOrigin = pendingFocusRestore
    pendingFocusRestore = null
    // 焦点恢复与运动偏好无关：减少动态下没有反向缩放，焦点照样回。
    const generation = ++returnGeneration
    if (focusOrigin && typeof document !== 'undefined') {
      restoreFocusToCard(focusOrigin, generation)
    }
    if (!origin || typeof document === 'undefined') return
    // 减少动态下也跑锚点校正（behavior: 'instant'，无动画），只是
    // 不做反向缩放：savedPosition 本身是被分流滚动污染过的值（1440-P6
    // 减少动态曾偏差 +499），跳过校正等于保留漂移。
    waitForAnchorCorrection(origin, generation, { skipReverseZoom: prefersReducedMotion() })
  })
}

/**
 * 返回时要聚焦的元素：卡片内指向详情页的触发链接（a[href=toPath]），
 * 没有时退回卡片根节点。链接优先于根节点——根节点（div/article）
 * 通常不可聚焦，focus() 会静默失败；链接一定可聚焦。
 * 用 href 逐个比对而不用属性选择器拼串，避免路径含引号时出错。
 */
export function resolveFocusTarget(cardEl: HTMLElement | null, toPath: string): HTMLElement | null {
  if (!cardEl) return null
  const links = cardEl.querySelectorAll('a[href]')
  for (const link of Array.from(links)) {
    if (link.getAttribute('href') === toPath) return link as HTMLElement
  }
  return cardEl
}

/**
 * 返回焦点恢复（锚点 2）：轮询等触发卡进 DOM 后把焦点放回触发链接
 * （没有时放回卡片根节点）。只做焦点恢复：不碰 history、不滚页面
 * （focus({ preventScroll: true })），不依赖反向缩放（减少动态下
 * 动画不跑，焦点照样回）。卡片进 DOM 时用户已自行聚焦别处
 * （activeElement 不是 body）时不抢焦点；新导航开始（代次变化）即放弃。
 */
function restoreFocusToCard(origin: CardZoomOrigin, generation: number): void {
  if (typeof document === 'undefined') return
  const startedAt = Date.now()
  const tick = (): void => {
    if (generation !== returnGeneration) return
    const cardEl = document.querySelector<HTMLElement>(`[data-card-zoom-id="${origin.cardId}"]`)
    if (!cardEl) {
      if (Date.now() - startedAt < REVERSE_POLL_TIMEOUT_MS) {
        setTimeout(tick, REVERSE_POLL_INTERVAL_MS)
      }
      return
    }
    const active = document.activeElement as HTMLElement | null
    if (active && active !== document.body) return
    resolveFocusTarget(cardEl, origin.toPath)?.focus({ preventScroll: true })
  }
  setTimeout(tick, 0)
}

/**
 * 返回锚点校正 + 反向缩放（M5 返回漂移修复，选项 A）。
 *
 * 为什么不能直接用 zoom 时的 rect / savedPosition：探针证实返回时的
 * scrollY 与卡片视口位置在点击与返回两端都会被带偏——
 * ① 点击卡片头/详情链接时，hover/click 的滚入视口在文档与嵌套滚动
 * 容器（.stripe-orbs 的 section.fp，scrollTop 可达 195）之间分摊，
 * document scrollY 一步 +261、section scrollTop 一步 +195；
 * ② 返回重挂载后 section scrollTop 归零（不在 savedPosition 里），
 * 且 Deferred 段在 100ms/500ms 两次长高，savedPosition 本身已是
 * 污染后的值。唯有卡片布局顶边全程恒定，所以返回时刻重测布局几何，
 * 用 computeCardAnchorScrollY 把卡片放回参照位置，再起反向缩放
 * （缩放量的就是校正后的 rect，不会缩到错位上）。
 *
 * 时序：轮询等卡片进 DOM 且几何连续两次采样不变（或超时 1000ms），
 * 再校正。用户中途滚轮/触摸/按键 = 接管意图，放弃校正、只做反向缩放。
 * 减少动态时同样校正（skipReverseZoom：instant 滚动无动画，只是不
 * 启动反向缩放 overlay），因为 savedPosition 本身已被污染。
 */
function waitForAnchorCorrection(
  origin: CardZoomOrigin,
  generation: number,
  options: { skipReverseZoom?: boolean } = {}
): void {
  if (typeof window === 'undefined') return
  const startedAt = Date.now()
  let lastSnapshot = ''
  let stableSamples = 0
  let finished = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let interrupted = false
  const interrupt = (): void => {
    interrupted = true
  }
  const interruptEvents: Array<'wheel' | 'touchmove' | 'keydown'> = [
    'wheel',
    'touchmove',
    'keydown'
  ]
  interruptEvents.forEach((event) => window.addEventListener(event, interrupt, { passive: true }))
  const cleanup = (): void => {
    finished = true
    if (timer !== undefined) clearTimeout(timer)
    interruptEvents.forEach((event) => window.removeEventListener(event, interrupt))
  }
  const startReverseZoom = (): void => {
    if (options.skipReverseZoom) return
    if (cardZoomActive.value) cancelCardZoom(token)
    const cardEl = document.querySelector<HTMLElement>(`[data-card-zoom-id="${origin.cardId}"]`)
    if (cardEl) startZoom(cardEl, 'out', CARD_ZOOM_REVERSE_DURATION_MS)
  }
  const finish = (geometry: CardAnchorGeometry | null): void => {
    if (finished) return
    cleanup()
    if (generation !== returnGeneration) return
    if (geometry && !interrupted) {
      // 减少动态下揭示过渡不生效（FeaturedProjects.vue 的 RM 媒体查询
      // 把未浮现卡的 transform 置 none），卡片视觉位置恒等于布局位置，
      // revealOffsetY（首页卡 12px 的浮现位移）不存在，须按 0 计；否则
      // 返回落点比减少动态下的参照（scrollIntoViewIfNeeded 实测值，
      // 1440-P6 为 2197）高 12px + 1px 舍入 = +13，超任务 ≤10px 的验收线。
      // 正常模式保持 12px（与第一轮 8 动线 ≤1px 的拟合一致，不动）。
      const target = computeCardAnchorScrollY({
        geometry: prefersReducedMotion() ? { ...geometry, revealOffsetY: 0 } : geometry,
        viewportHeight: window.innerHeight,
        scrollPaddingTop: readScrollPaddingTop(),
        scrollPaddingBottom: readScrollPaddingBottom(),
        maxScroll: document.documentElement.scrollHeight - window.innerHeight
      })
      // instant：绕开 :root[data-scroll-smooth] 的 CSS 平滑滚动，校正一步到位。
      window.scrollTo({ top: target, behavior: 'instant' })
    }
    startReverseZoom()
  }
  const tick = (): void => {
    if (finished) return
    if (generation !== returnGeneration) {
      cleanup()
      return
    }
    if (interrupted) {
      finish(null)
      return
    }
    const cardEl = document.querySelector<HTMLElement>(`[data-card-zoom-id="${origin.cardId}"]`)
    const elapsed = Date.now() - startedAt
    if (!cardEl) {
      if (elapsed < REVERSE_POLL_TIMEOUT_MS) {
        timer = setTimeout(tick, REVERSE_POLL_INTERVAL_MS)
      } else {
        cleanup()
      }
      return
    }
    const geometry = measureCardAnchorGeometry(cardEl)
    if (geometry.collapsedHeight <= 0) {
      if (elapsed < REVERSE_POLL_TIMEOUT_MS) {
        timer = setTimeout(tick, REVERSE_POLL_INTERVAL_MS)
      } else {
        finish(null)
      }
      return
    }
    const snapshot = [
      geometry.layoutTop,
      geometry.collapsedHeight,
      document.documentElement.scrollHeight
    ].join(':')
    stableSamples = snapshot === lastSnapshot ? stableSamples + 1 : 1
    lastSnapshot = snapshot
    if (
      (stableSamples >= CARD_ANCHOR_STABILITY_SAMPLES && elapsed >= CARD_ANCHOR_MIN_WAIT_MS) ||
      elapsed >= CARD_ANCHOR_WAIT_TIMEOUT_MS
    ) {
      finish(geometry)
      return
    }
    timer = setTimeout(tick, REVERSE_POLL_INTERVAL_MS)
  }
  timer = setTimeout(tick, 0)
}
