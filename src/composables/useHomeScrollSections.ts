/**
 * useHomeScrollSections — M3→Batch3② 首页三段联动场景叙事
 *
 * 本站三段映射（Phase 1 定稿，对照 Lusion 首页 homePage，交接单 §4.2；
 * 本站只取其中三段，Reel 段已随 Phase 1 移除——无自有片源，不造内容凑数）：
 *   Hero（HeroSection + M2 的 3D 主视觉）→ Featured（FeaturedProjects）
 *   → Goal（AstronautFall 收尾 + 页脚 CTA）。
 * HomeMotionShowcase 与 DeferredHomeSections 是既有内容段，不在三段编排内。
 *
 * 手法（Batch3②，替代 M3 的 once 入场）：原生滚动 + 每帧按实时滚动位置
 * 重算的连续进度，不用 ScrollTrigger、不做滚动劫持、不搬原版 ScrollManager
 * 滚动接管，也不搬滚到底自动转页（交接单 §8.2 / §8.8）。
 *
 * 每段一个连续进度 0..1（纯函数，见 sectionEntranceProgresses）：
 * 段顶进入视口 75% 线时进度开始走，之后 0.3 个视口高的滚动距离内走满。
 * 标题区状态是进度的函数，可逆、跳滚安全：
 *   - 入场：opacity 0→1、y 24→0，按 ease.lusion 缓动；
 *   - 交接：下一段进度起来时，上一段标题区交叉淡出（opacity →0.15、
 *     y →-20），下一段标题区同时升起——段与段之间是连续关键帧序列，
 *     不是各自独立的单向触发器；
 *   - 同段内多元素按进度错开 0.12（替代 M3 的 0.1s stagger，时间 stagger
 *     在 scrub 驱动下没有意义，改成滚动进度 stagger）。
 * 背景：恒 offWhite #f0f1fa 纯色平涂（复刻版默认底），本 composable
 * 不再驱动任何 tint/渐变；底色类（is-white/black/blue-bg）由
 * usePageBackground 按探针几何同步，段间硬切。
 *
 * 只动标题区：每段只对段首标题区（eyebrow + h2/h1 + 副文案）与段尾 CTA
 * 做进度驱动；项目卡片、宇航员、MagicCard / NumberTicker 等交互
 * 元素一律不动——卡片缩放（M5）与数字滚动依赖点击时测量的几何状态。
 * Goal 段例外：AstronautFall 用自己的滚动逻辑（fixed stage + 跑道），
 * 本 composable 不对它及其祖先加任何 transform / opacity，
 * 因此 Goal 段不做标题 tween。
 *
 * 减少动态：prefers-reduced-motion 时不创建任何监听、不写任何内联样式，
 * 各段内容直接可见；GSAP 运行时失败时同样清掉已写入的初始态，保证可见。
 * 清理：onUnmounted 里移除监听、清掉已写入的 opacity / transform。
 * 另见 setup 内注释：DeferredHomeSections 异步载入会撑高页面，.home 高度
 * 变化时用 ResizeObserver 重算一次当前场景状态（几何每帧现测，本来就
 * 跳滚安全，observer 只是补一次同步）。
 */

import { onMounted, onUnmounted } from 'vue'
import { gsap } from 'gsap'
import { CustomEase } from 'gsap/CustomEase'

gsap.registerPlugin(CustomEase)

export type HomeScrollSectionId = 'hero' | 'featured' | 'goal'

export interface HomeScrollSectionConfig {
  id: HomeScrollSectionId
  /** 段根元素选择器：全部取各段已有的稳定 class / data 属性，不改子组件 */
  rootSelector: string
  /** 段首标题区内要入场的元素（相对 root）；Goal 段为 null（见文件头注释） */
  headerSelector: string | null
  /** 段尾 CTA（相对 root）；无段尾 CTA 的段为 null */
  ctaSelector: string | null
  /** 是否做标题进度驱动；Goal 段为 false */
  animateTitle: boolean
}

/** 主缓动 ease.lusion，确证：交接单 §3.2，cubic-bezier(0.35, 0, 0, 1) */
export const HOME_SCROLL_EASE = 'cubic-bezier(0.35, 0, 0, 1)'
/**
 * 传给 GSAP 的缓动名。GSAP 不解析 CSS cubic-bezier 字串——传字串时它
 * 静默回退到默认 power1.out，25% 处输出 43.75%，而参考曲线应为
 * 48.03%（dot 实测问题 ①，2026-12-01 最小修复）。CustomEase 按
 * 同一曲线注册后传注册名。HOME_SCROLL_EASE 仍保留为设计 token
 *（CSS 侧与文档用）。CustomEase 3.13 起免费可用，无需 Club 授权。
 * 运行时标题状态用下面的纯函数 lusionEaseValue 算（与注册曲线同一条），
 * 不依赖 GSAP 的 ease 解析，跳滚/反滚时逐帧可复算。
 */
export const HOME_SCROLL_GSAP_EASE = 'lusion'
CustomEase.create(HOME_SCROLL_GSAP_EASE, 'M0,0 C0.35,0 0,1 1,1')
/** 触发点，替代：交接单未给本站触发点，取段顶进入视口 75% 时激活 */
export const HOME_SCROLL_TRIGGER_START = 'top 75%'
/** 触发线相对视口高的位置（与 HOME_SCROLL_TRIGGER_START 同一条线） */
export const HOME_SCROLL_TRIGGER_LINE = 0.75
/**
 * 入场滚动窗：进度从触发点起，在 0.3 个视口高内走满（桌面 270px /
 * 手机约 244px）。替代：交接单未给段入场时长；M3 的 0.7s 是时间量，
 * scrub 驱动下改成滚动距离量——标题在段顶越过 75% 线后不久即完整呈现，
 * 又不至于一越线就弹满。
 */
export const HOME_SCROLL_ENTRANCE_WINDOW_VH = 0.3
/**
 * 同段内多元素进度 stagger：每后一个元素进度滞后 0.12（约 0.3 视口高
 * 的 12%，桌面约 32px 滚动距离）。替代：交接单 §3.2 的每项 0.1 是
 * 时间 stagger，scrub 驱动下改成进度 stagger，保留“逐项升起”的编排感。
 */
export const HOME_SCROLL_STAGGER_PROGRESS = 0.12
/** 入场位移 y 24→0（px），替代：原版标题位移 1.7→0em（交接单 §3.2） */
export const HOME_SCROLL_Y_OFFSET = 24
/** 交接时上一段标题区上浮的位移（px）：y 0→-20，同时淡出 */
export const HOME_SCROLL_EXIT_Y_OFFSET = -20
/** 交接走满时上一段标题区残留的不透明度（不归零，避免边界处硬闪） */
export const HOME_SCROLL_EXIT_OPACITY_FLOOR = 0.15

/** 三段映射表（顺序即页面顺序） */
export const HOME_SCROLL_SECTIONS: readonly HomeScrollSectionConfig[] = [
  {
    id: 'hero',
    rootSelector: '[data-effect-consumer="shader-ribbon"]',
    headerSelector: '.hero-cover__eyebrow, .hero-cover__title',
    ctaSelector: '.hero-cover__ctas',
    animateTitle: true
  },
  {
    id: 'featured',
    rootSelector: '.stripe-section--projects',
    headerSelector: '.fp__header > *',
    ctaSelector: '.fp__cta-link',
    animateTitle: true
  },
  {
    id: 'goal',
    rootSelector: '[data-testid="astronaut-section"]',
    headerSelector: null,
    ctaSelector: null,
    animateTitle: false
  }
]

/** 进度驱动配置（纯数据，供单测与实现共用） */
export const HOME_SCROLL_ENTRANCE = {
  start: HOME_SCROLL_TRIGGER_START,
  triggerLine: HOME_SCROLL_TRIGGER_LINE,
  windowVh: HOME_SCROLL_ENTRANCE_WINDOW_VH,
  staggerProgress: HOME_SCROLL_STAGGER_PROGRESS,
  ease: HOME_SCROLL_GSAP_EASE,
  yOffset: HOME_SCROLL_Y_OFFSET,
  exitYOffset: HOME_SCROLL_EXIT_Y_OFFSET,
  exitOpacityFloor: HOME_SCROLL_EXIT_OPACITY_FLOOR
} as const

/** 把任意数值钳到 [0, 1] */
export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0
  return value <= 0 ? 0 : value >= 1 ? 1 : value
}

/**
 * ease.lusion 的纯函数实现：cubic-bezier(0.35, 0, 0, 1)。
 * 与 GSAP CustomEase 注册的是同一条曲线；采样 25% → 0.4803、
 * 50% → 0.8661、75% → 0.9747（与注册缓动的单测值一致）。
 * 牛顿迭代 + 二分兜底求解 x(t)，再算 y(t)。
 */
export function lusionEaseValue(progress: number): number {
  const x = clamp01(progress)
  if (x === 0 || x === 1) return x
  // 三次贝塞尔：P0(0,0) P1(0.35,0) P2(0,1) P3(1,1)
  const sampleX = (t: number): number => {
    const u = 1 - t
    return 3 * u * u * t * 0.35 + 3 * u * t * t * 0 + t * t * t
  }
  const sampleY = (t: number): number => {
    const u = 1 - t
    return 3 * u * t * t * 1 + t * t * t
  }
  const sampleDerivativeX = (t: number): number => {
    const u = 1 - t
    return 3 * u * u * 0.35 + 6 * u * t * 0 + 3 * t * t * 1
  }
  let t = x
  for (let i = 0; i < 8; i++) {
    const dx = sampleX(t) - x
    if (Math.abs(dx) < 1e-6) return clamp01(sampleY(t))
    const d = sampleDerivativeX(t)
    if (Math.abs(d) < 1e-6) break
    t -= dx / d
    t = clamp01(t)
  }
  let lo = 0
  let hi = 1
  t = x
  while (hi - lo > 1e-6) {
    if (sampleX(t) < x) lo = t
    else hi = t
    t = (lo + hi) / 2
  }
  return clamp01(sampleY(t))
}

/**
 * 纯函数：按“段顶进入视口 75%”的线，挑当前应激活的段。
 * 取页面顺序里最后一道已越过该线的段顶——滚到底/反滚/瞬间大跳
 * （End 键、历史恢复、锚点）都算得对，不依赖逐段经过触发点。
 * @param sectionTops 各段根元素顶边相对视口的位置（页面顺序，与映射表一致）
 */
export function pickActiveSectionId(
  sectionTops: readonly number[],
  viewportHeight: number
): HomeScrollSectionId | null {
  const line = viewportHeight * HOME_SCROLL_TRIGGER_LINE
  let active: HomeScrollSectionId | null = null
  HOME_SCROLL_SECTIONS.forEach((section, index) => {
    const top = sectionTops[index]
    if (top !== undefined && top <= line) active = section.id
  })
  return active
}

/**
 * 纯函数：某段的触发滚动位置（段顶文档坐标 − 视口高 × 0.75）。
 * Hero 段顶在首屏内时触发值为负，加载时 scrollY=0 已越过，进度为 1。
 */
export function sectionTriggerScrollY(sectionTop: number, viewportHeight: number): number {
  return sectionTop - viewportHeight * HOME_SCROLL_TRIGGER_LINE
}

/**
 * 纯函数：单段入场进度 0..1。scrollY 未到触发点为 0，触发点后
 * 0.3 个视口高的滚动距离内走满，之后保持 1。只依赖 scrollY 与几何，
 * 反滚、跳滚（End 键直达底部）都落在同一函数值上。
 */
export function entranceProgress(
  scrollY: number,
  triggerScrollY: number,
  viewportHeight: number
): number {
  const windowPx = viewportHeight * HOME_SCROLL_ENTRANCE_WINDOW_VH
  if (!(windowPx > 0)) return scrollY >= triggerScrollY ? 1 : 0
  return clamp01((scrollY - triggerScrollY) / windowPx)
}

/**
 * 纯函数：三段各自的入场进度（页面顺序）。
 * @param triggerScrollYs 各段触发滚动位置（页面顺序，与映射表一致）
 */
export function sectionEntranceProgresses(
  scrollY: number,
  triggerScrollYs: readonly number[],
  viewportHeight: number
): number[] {
  return HOME_SCROLL_SECTIONS.map((_, index) =>
    entranceProgress(scrollY, triggerScrollYs[index] ?? Number.POSITIVE_INFINITY, viewportHeight)
  )
}

/**
 * 纯函数：同段内第 index 个元素的错开进度（进度 stagger）。
 * 每后一个元素滞后 HOME_SCROLL_STAGGER_PROGRESS。
 */
export function laggedProgress(rawProgress: number, index: number): number {
  return clamp01(rawProgress - index * HOME_SCROLL_STAGGER_PROGRESS)
}

/**
 * 纯函数：标题区在给定入场进度（已缓动）与交接进度（已缓动，指下一段
 * 的入场进度）下的视觉状态。入场：opacity 0→1、y 24→0；交接：上一段
 * 标题区淡出到 0.15、y 0→-20。同一输入恒得同一输出，可逆。
 */
export function headerVisualState(
  easedEntrance: number,
  easedExit: number
): { opacity: number; y: number } {
  const entrance = clamp01(easedEntrance)
  const exit = clamp01(easedExit)
  return {
    opacity: entrance * (1 - (1 - HOME_SCROLL_EXIT_OPACITY_FLOOR) * exit),
    y: HOME_SCROLL_Y_OFFSET * (1 - entrance) + HOME_SCROLL_EXIT_Y_OFFSET * exit
  }
}

export function resolveHomeScrollSections(prefersReducedMotion: boolean): HomeScrollSectionConfig[] {
  return prefersReducedMotion ? [] : [...HOME_SCROLL_SECTIONS]
}

export function useHomeScrollSections() {
  /** 每段标题区目标（页面顺序；Goal 段为空数组） */
  const sectionTargets: Element[][] = []
  let homeEl: HTMLElement | null = null
  let homeResizeObserver: ResizeObserver | null = null
  let refreshQueued = false
  let syncTicking = false

  /**
   * DeferredHomeSections 是异步分包：首屏只占 min-h-[40rem] 占位，
   * 内容载入后把页高撑大约 1.4k px，Goal 段随之下移。几何每帧现测，
   * 本来就跳滚安全；高度变化时补一次同步即可。
   */
  const queueRefresh = (): void => {
    if (refreshQueued) return
    refreshQueued = true
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        refreshQueued = false
        syncScenes()
      })
    } else {
      refreshQueued = false
      syncScenes()
    }
  }

  const prefersReducedMotion = (): boolean => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  /**
   * 场景同步：唯一的状态来源就是当前滚动位置。每帧现测三段根的文档
   * 顶边 → 触发滚动位置 → 每段入场进度 → 标题区视觉状态。
   * 不用 ScrollTrigger onToggle / once：单次滚动跳过多段时（End 键、
   * 历史恢复）被整段越过的触发器不回调，进度函数则跳多远都算得对；
   * 反滚时同一 scrollY 得同一状态，天然可逆。
   * 只写标题区目标；不碰 AstronautFall 及其祖先的 transform / opacity。
   */
  const syncScenes = (): void => {
    if (!homeEl) return
    const viewportHeight = window.innerHeight
    const scrollY = window.scrollY
    const triggerScrollYs = HOME_SCROLL_SECTIONS.map((section) => {
      const root = document.querySelector(section.rootSelector)
      if (!root) return Number.POSITIVE_INFINITY
      return sectionTriggerScrollY(root.getBoundingClientRect().top + scrollY, viewportHeight)
    })
    const progresses = sectionEntranceProgresses(scrollY, triggerScrollYs, viewportHeight)
    HOME_SCROLL_SECTIONS.forEach((section, index) => {
      const targets = sectionTargets[index] ?? []
      if (targets.length === 0) return
      const nextProgress = progresses[index + 1] ?? 0
      const easedExit = lusionEaseValue(nextProgress)
      targets.forEach((target, targetIndex) => {
        const state = headerVisualState(
          lusionEaseValue(laggedProgress(progresses[index] ?? 0, targetIndex)),
          easedExit
        )
        gsap.set(target, { opacity: state.opacity, y: state.y })
      })
    })
  }

  const onScrollSyncScenes = (): void => {
    if (syncTicking) return
    syncTicking = true
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        syncTicking = false
        syncScenes()
      })
    } else {
      syncTicking = false
      syncScenes()
    }
  }

  const setup = (): void => {
    // 减少动态：不创建任何监听、不写任何内联样式，各段内容保持直接可见。
    if (prefersReducedMotion()) return
    homeEl = document.querySelector('.home')
    if (!homeEl) return
    try {
      for (const section of resolveHomeScrollSections(false)) {
        const root = document.querySelector(section.rootSelector)
        if (!root) {
          sectionTargets.push([])
          continue
        }
        // 标题进度驱动：只动标题区 + 段尾 CTA。Goal 段跳过（见文件头注释）。
        if (!section.animateTitle) {
          sectionTargets.push([])
          continue
        }
        const headerTargets = section.headerSelector
          ? Array.from(root.querySelectorAll(section.headerSelector))
          : []
        const ctaTargets = section.ctaSelector
          ? Array.from(root.querySelectorAll(section.ctaSelector))
          : []
        sectionTargets.push([...headerTargets, ...ctaTargets])
      }
      syncScenes()
      window.addEventListener('scroll', onScrollSyncScenes, { passive: true })
      window.addEventListener('resize', onScrollSyncScenes)
      if (typeof ResizeObserver !== 'undefined') {
        homeResizeObserver = new ResizeObserver(queueRefresh)
        homeResizeObserver.observe(homeEl)
      }
    } catch {
      // GSAP 运行时失败：清掉已写入的初始态，保证内容可见；不留半截动画。
      destroy()
      const allTargets = sectionTargets.flat()
      if (allTargets.length > 0) {
        gsap.set(allTargets, { clearProps: 'opacity,transform' })
      }
    }
  }

  const destroy = (): void => {
    homeResizeObserver?.disconnect()
    homeResizeObserver = null
    window.removeEventListener('scroll', onScrollSyncScenes)
    window.removeEventListener('resize', onScrollSyncScenes)
    const allTargets = sectionTargets.flat()
    if (allTargets.length > 0) {
      gsap.set(allTargets, { clearProps: 'opacity,transform' })
    }
    sectionTargets.length = 0
  }

  onMounted(setup)
  onUnmounted(destroy)

  return { setup, destroy, prefersReducedMotion }
}
