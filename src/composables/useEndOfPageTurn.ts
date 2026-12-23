/**
 * useEndOfPageTurn — 8.8 滚到底转页（DOM 降级版，不接管滚动）
 *
 * 原版机制（交接单 §8.8 / §4.2）：PageManager 持有 scrollTargetPage，当前页
 * 滚到末段后由 endSection 接管，继续滚动即切到 pageList 下一页
 * （/ → /about → /projects）。本站不搬 ScrollManager 滚动劫持（交接单
 * §8.2 同样不建议搬：移动端、键盘导航、无障碍都是坑），降级为：
 * 页脚上方常驻“下一页”大块 + 点击切换；武装后先停顿、再累计
 * 足够的故意 overscroll（滚轮下滚 / 触摸上滑）才自动转页。路由跳转一律走 router.push，
 * 已有的 M6 对角 wipe 转场（useRouteWipe，全局接线）自然接管，
 * 本模块不写任何转场动画。
 *
 * 状态机是纯 TS（createPageTurnMachine），不依赖 Vue / DOM / router，
 * 全部守卫都可单测；useEndOfPageTurn 只做一层薄包装：把机器状态
 * 同步到 ref、接 reduced-motion、监听路由变化做冷却与复位。
 * DOM 接线（IntersectionObserver、wheel / touch / scroll 监听）在
 * EndOfPageTurn.vue 里，卸载时全部移除。
 *
 * 守卫总览（shouldTurn 全部为 false 时不转页）：
 * - 键盘（ArrowDown / PageDown / End / Space）绝不触发：组件根本不监听
 *   keydown，只让用户用 Tab 到“下一页”链接自己点；
 * - 减少动态：自动转页永不触发，只留静态链接（用户主动点击的普通导航）；
 * - 转场进行中（wipeActive）、预加载器显示中（preloaderVisible）不触发；
 * - 刚落到新页面时冷却期内（PAGE_TURN_COOLDOWN_MS）不触发；
 * - 武装后须先静置 PAGE_TURN_ARM_SETTLE_MS，且其后累计
 *   PAGE_TURN_OVERSHOOT_PX 的故意 overscroll 才触发（v6：400ms +
 *   一格滚轮曾在 footer 未及可读时跳页）；连续滚动的每一格都会
 *   重置静置计时，惯性永远攒不满；
 * - 同一页内触发一次后，须先向上滚动（noteScrollUp）解除武装才能再次武装。
 */

import { onUnmounted, ref, watch, type Ref } from 'vue'
import type { Router } from 'vue-router'
import type { PageTurnEntry } from '@/types/pageTurn'

/** 主缓动 ease.lusion，确证：交接单 §3.2，cubic-bezier(0.35, 0, 0, 1) */
export const PAGE_TURN_EASE = 'cubic-bezier(0.35, 0, 0, 1)'
/** 末段激活阈值，确证：交接单 §3.4，endSectionActiveThreshold 默认值 0.9 */
export const END_SECTION_ACTIVE_THRESHOLD = 0.9
/**
 * 落到新页面后的冷却期。替代：交接单未给本站值；取 wipe 默认 1.0s
 * （useRouteWipe）+ 0.5s 缓冲，覆盖转场与滚动恢复。
 */
export const PAGE_TURN_COOLDOWN_MS = 1500
/**
 * 武装后静置期（v6 由 400ms 提到 900ms）：滚到底那一波滚轮/触摸
 * 惯性仍在继续，footer 必须先完整露出来并停稳；静置期内任何
 * 向下意图都重置计时，连续滚动永远进不了累计阶段。
 */
export const PAGE_TURN_ARM_SETTLE_MS = 900
/**
 * 静置后须累计的故意 overscroll（px，滚轮 deltaY 归一化后）：
 * 约三格鼠标滚轮（120px/格）或一次明确触摸上滑。单格误触、
 * 触控板余震都攒不满。
 */
export const PAGE_TURN_OVERSHOOT_PX = 360
/** 累计阶段相邻意图的最大间隔；超时清零，零星误触不跨时累加。 */
export const PAGE_TURN_INTENT_GAP_MS = 700
/** 纯状态机单测默认的一格滚轮量。 */
export const PAGE_TURN_WHEEL_NOTCH_PX = 120
/** “接近底部”的容差。替代：交接单未给本站值；48px 容下移动端地址栏伸缩。 */
export const PAGE_TURN_NEAR_BOTTOM_PX = 48
/** 触摸上滑触发的最小位移。替代：交接单未给本站值；24px 约一次轻滑。 */
export const PAGE_TURN_TOUCH_SWIPE_PX = 24
/** 向上滚动解除武装的最小位移。替代：交接单未给本站值。 */
export const PAGE_TURN_UP_SCROLL_RESET_PX = 24

/** 向下滚动意图（唯一能触发转页的两类）与其它滚动意图 */
export type PageTurnIntent = 'wheel-down' | 'wheel-up' | 'touch-up' | 'touch-down' | 'keyboard'

export interface PageTurnGuardContext {
  nowMs: number
  wipeActive: boolean
  preloaderVisible: boolean
  prefersReducedMotion: boolean
  /**
   * 提示条是否对用户可见（DEFECT-1 回归守卫）。undefined = 未提供
   * 可见性信息（纯状态机单测 / 未接线时），视为可见、不拦截；
   * false = 实测提示条不在视口内，绝不触发下一页。
   */
  promptVisible?: boolean
}

export interface PageTurnMachineState {
  armed: boolean
  turnedOnce: boolean
  cooldownUntilMs: number
  armedAtMs: number
  armedScrollY: number
  /** 静置后已累计的故意 overscroll（px）。 */
  overshootPx: number
  /** 最近一次向下意图时刻（静置计时与累计间隔判定）。 */
  lastDownIntentAtMs: number
}

export interface PageTurnMachine {
  readonly state: PageTurnMachineState
  nextRoute: (currentPath: string) => PageTurnEntry | null
  arm: (visibleRatio: number, nearBottom: boolean, nowMs: number, scrollY: number) => boolean
  disarm: () => void
  noteScrollUp: (scrollY: number) => void
  shouldTurn: (
    intent: PageTurnIntent,
    ctx: PageTurnGuardContext,
    magnitudePx?: number,
    intentStartedAtMs?: number
  ) => boolean
  markTurned: (nowMs: number) => void
  resetForRoute: (nowMs: number) => void
}

/**
 * 归一化路由 path：去查询串与 hash、去末尾斜杠（根路径 "/" 除外）。
 * route.path 本来就不带查询串，这里是防御性处理，详情页判定不受影响。
 */
export function normalizePagePath(path: string): string {
  const withoutQuery = path.split('?')[0]?.split('#')[0] ?? ''
  if (withoutQuery.length <= 1) return '/'
  return withoutQuery.endsWith('/') ? withoutQuery.slice(0, -1) : withoutQuery
}

/**
 * 当前 path → 下一页；详情页（/projects/:id、/blog/:id、/lab/*）与 404
 * 不在页序里，返回 null（不参与自动转页）；Lab 是最后一页，返回 null
 * （不循环回首页，避免用户迷路）。取舍见 LOG。
 */
export function computeNextRoute(
  currentPath: string,
  pages: readonly PageTurnEntry[]
): PageTurnEntry | null {
  const current = normalizePagePath(currentPath)
  const index = pages.findIndex((page) => normalizePagePath(page.path) === current)
  if (index === -1 || index === pages.length - 1) return null
  const next = pages[index + 1]
  return next === undefined ? null : next
}

/** 末段可见比例 ≥ 0.9 且已滚动到接近底部时武装（交接单 §3.4 阈值 0.9）。 */
export function shouldArm(visibleRatio: number, nearBottom: boolean): boolean {
  return visibleRatio >= END_SECTION_ACTIVE_THRESHOLD && nearBottom
}

/** scrollY + 视口高 ≥ 文档高 − 容差时算“接近底部”。 */
export function isNearBottom(
  scrollY: number,
  viewportHeight: number,
  documentHeight: number,
  tolerancePx: number = PAGE_TURN_NEAR_BOTTOM_PX
): boolean {
  return scrollY + viewportHeight >= documentHeight - tolerancePx
}

/** 纯状态机：不碰 Vue / DOM / router，全部行为可单测。 */
export function createPageTurnMachine(pages: readonly PageTurnEntry[]): PageTurnMachine {
  const state: PageTurnMachineState = {
    armed: false,
    turnedOnce: false,
    cooldownUntilMs: 0,
    armedAtMs: 0,
    armedScrollY: 0,
    overshootPx: 0,
    lastDownIntentAtMs: 0
  }

  const nextRoute = (currentPath: string): PageTurnEntry | null =>
    computeNextRoute(currentPath, pages)

  const arm = (visibleRatio: number, nearBottom: boolean, nowMs: number, scrollY: number): boolean => {
    // 同一页内已触发过一次：先向上滚动解除武装，才能再次武装。
    if (state.turnedOnce) return false
    if (!shouldArm(visibleRatio, nearBottom)) return false
    // 已武装时不重置 armedAt：哨兵因提示块布局/观察回调重复命中时，
    // 静置计时从第一次武装算起，不被反复推迟。
    if (!state.armed) {
      state.armed = true
      state.armedAtMs = nowMs
      state.armedScrollY = scrollY
      state.overshootPx = 0
    }
    return true
  }

  const disarm = (): void => {
    state.armed = false
    state.overshootPx = 0
  }

  const noteScrollUp = (scrollY: number): void => {
    // 向上滚动超过阈值：解除武装，并清掉“已触发一次”的锁，
    // 用户再滚到底可以重新武装、重新触发。
    if (scrollY < state.armedScrollY - PAGE_TURN_UP_SCROLL_RESET_PX) {
      state.armed = false
      state.turnedOnce = false
      state.overshootPx = 0
    }
  }

  const shouldTurn = (
    intent: PageTurnIntent,
    ctx: PageTurnGuardContext,
    magnitudePx: number = PAGE_TURN_WHEEL_NOTCH_PX,
    intentStartedAtMs: number = ctx.nowMs
  ): boolean => {
    // 只有向下滚动意图能触发；键盘意图（ArrowDown / PageDown / End /
    // Space）与向上滚动一律不触发——键盘用户用 Tab 到链接自己点。
    if (intent !== 'wheel-down' && intent !== 'touch-up') return false
    const previousIntentAtMs = state.lastDownIntentAtMs
    state.lastDownIntentAtMs = ctx.nowMs
    const blocked =
      !state.armed ||
      state.turnedOnce ||
      // DEFECT-1：提示块对用户不可见（或被舞台/顶栏盖住）时绝不触发。
      ctx.promptVisible === false ||
      ctx.nowMs < state.cooldownUntilMs ||
      ctx.wipeActive ||
      ctx.preloaderVisible ||
      // 减少动态：自动转页永不触发，静态“下一页”链接本身保留。
      ctx.prefersReducedMotion
    if (blocked) {
      state.overshootPx = 0
      return false
    }
    // 手势在静置期结束前就已开始（把页面滚到底的那一滑）：不计数，
    // 且它把静置计时推到现在，惯性尾巴攒不满。
    if (intentStartedAtMs < state.armedAtMs + PAGE_TURN_ARM_SETTLE_MS) {
      state.overshootPx = 0
      return false
    }
    if (state.overshootPx === 0) {
      // 累计阶段入口：距武装与上一次向下意图都须静置满额。
      const quietBaseMs = Math.max(state.armedAtMs, previousIntentAtMs)
      if (ctx.nowMs - quietBaseMs < PAGE_TURN_ARM_SETTLE_MS) return false
    } else if (ctx.nowMs - previousIntentAtMs > PAGE_TURN_INTENT_GAP_MS) {
      // 累计中断：间隔 700–900ms 的这一格不计数并重新静置；
      // 间隔已满静置期的则作为新一轮累计的第一格。
      state.overshootPx = 0
      if (ctx.nowMs - previousIntentAtMs < PAGE_TURN_ARM_SETTLE_MS) return false
    }
    state.overshootPx += Math.max(0, magnitudePx)
    return state.overshootPx >= PAGE_TURN_OVERSHOOT_PX
  }

  const markTurned = (nowMs: number): void => {
    state.armed = false
    state.turnedOnce = true
    state.overshootPx = 0
    state.cooldownUntilMs = nowMs + PAGE_TURN_COOLDOWN_MS
  }

  const resetForRoute = (nowMs: number): void => {
    state.armed = false
    state.turnedOnce = false
    state.armedAtMs = 0
    state.armedScrollY = 0
    state.overshootPx = 0
    state.lastDownIntentAtMs = 0
    // 刚落到新页面：冷却期内不接受任何触发意图。
    state.cooldownUntilMs = nowMs + PAGE_TURN_COOLDOWN_MS
  }

  return { state, nextRoute, arm, disarm, noteScrollUp, shouldTurn, markTurned, resetForRoute }
}

export interface UseEndOfPageTurnOptions {
  pages: readonly PageTurnEntry[]
  /** 转场进行中（App 传入 wipePhase !== 'idle'）；转场中不触发。 */
  wipeActive?: Ref<boolean>
  /** 预加载器显示中（App 传入 showPreloader）；显示中不触发。 */
  preloaderVisible?: Ref<boolean>
  /**
   * 提示条可见性实测（组件传入，读提示条 getBoundingClientRect）。
   * 未提供时视为可见。DEFECT-1 回归守卫的另一半。
   */
  promptVisible?: () => boolean
}

export interface UseEndOfPageTurnReturn {
  armed: Ref<boolean>
  nextRoute: Ref<PageTurnEntry | null>
  prefersReducedMotion: Ref<boolean>
  /** 哨兵可见性回调：末段可见比例 + 是否接近底部 + 当前 scrollY。 */
  armFromObserver: (visibleRatio: number, nearBottom: boolean, scrollY: number) => boolean
  /** 向上滚动回调：scrollY 下降超过阈值时解除武装。 */
  noteScrollUp: (scrollY: number) => void
  /**
   * 向下滚动意图回调：守卫全过则 router.push 下一页并返回 true，
   * 否则返回 false（不导航）。键盘意图不要传进来。
   */
  tryTurn: (
    intent: PageTurnIntent,
    magnitudePx?: number,
    intentStartedAtMs?: number
  ) => boolean
}

function readPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * 薄包装：机器状态 → ref、reduced-motion 监听、路由变化时复位 + 冷却。
 * DOM 监听（observer / wheel / touch / scroll）由 EndOfPageTurn.vue 持有，
 * 卸载时移除；本函数只在 onUnmounted 里拆 reduced-motion 监听。
 */
export function useEndOfPageTurn(
  router: Router,
  options: UseEndOfPageTurnOptions
): UseEndOfPageTurnReturn {
  const machine = createPageTurnMachine(options.pages)
  const armed = ref(false)
  const nextRoute = ref<PageTurnEntry | null>(
    machine.nextRoute(router.currentRoute.value.path)
  )
  const prefersReducedMotion = ref(readPrefersReducedMotion())

  // 初次落到页面同样进冷却：刚加载就滚到底也不应立刻转页。
  machine.resetForRoute(Date.now())

  const syncArmed = (): void => {
    armed.value = machine.state.armed
  }

  const armFromObserver = (visibleRatio: number, nearBottom: boolean, scrollY: number): boolean => {
    if (nextRoute.value === null) return false
    const armedNow = machine.arm(visibleRatio, nearBottom, Date.now(), scrollY)
    syncArmed()
    return armedNow
  }

  const noteScrollUp = (scrollY: number): void => {
    machine.noteScrollUp(scrollY)
    syncArmed()
  }

  const tryTurn = (
    intent: PageTurnIntent,
    magnitudePx?: number,
    intentStartedAtMs?: number
  ): boolean => {
    const next = nextRoute.value
    if (next === null) return false
    const ctx: PageTurnGuardContext = {
      nowMs: Date.now(),
      wipeActive: options.wipeActive?.value ?? false,
      preloaderVisible: options.preloaderVisible?.value ?? false,
      prefersReducedMotion: prefersReducedMotion.value,
      promptVisible: options.promptVisible?.() ?? true
    }
    if (!machine.shouldTurn(intent, ctx, magnitudePx, intentStartedAtMs)) return false
    machine.markTurned(ctx.nowMs)
    syncArmed()
    // 跳转走 router.push，M6 对角 wipe 全局接线自然接管；导航被守卫
    // 中断时不抛未处理 rejection。
    void router.push(next.path).catch(() => undefined)
    return true
  }

  watch(
    () => router.currentRoute.value.path,
    (path) => {
      nextRoute.value = machine.nextRoute(path)
      machine.resetForRoute(Date.now())
      syncArmed()
    }
  )

  let mediaQuery: MediaQueryList | null = null
  const handleReducedMotionChange = (event: MediaQueryListEvent): void => {
    prefersReducedMotion.value = event.matches
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleReducedMotionChange)
    }
  }

  onUnmounted(() => {
    if (mediaQuery !== null && typeof mediaQuery.removeEventListener === 'function') {
      mediaQuery.removeEventListener('change', handleReducedMotionChange)
    }
  })

  return { armed, nextRoute, prefersReducedMotion, armFromObserver, noteScrollUp, tryTurn }
}
