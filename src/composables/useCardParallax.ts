/**
 * useCardParallax — M4 卡片墙视差 / 景深卡片（DOM 版）
 *
 * 移植来源：交接单 §8.3 / §4.3（Lusion UfxMesh 卡片视差）与
 * `lusion-modules-for-personal-site.md` M4 一节（第 3 名优先项、DOM 版三件事）。
 * 原版是 WebGL（UfxMesh 32×32 分段 + home/depth 双图 + GLSL 采样），本站
 * 6 个项目没有深度图、只有 1 张真实封面图（项目 6 的 .webp 脱敏预览），
 * 所以本批只做 DOM 版：指针位置 → 视差位移（弹簧平滑）+ 滚动 stagger 浮现。
 * WebGL depth 版待每项目补封面图与深度图后另立单子。
 *
 * 安全边界（M5 FLIP 保护）：
 * - 视差 transform 只作用在卡片**内层**元素（封面内层）或卡片**外层 wrapper**
 *   div 上，绝不动带 `data-card-zoom-id` 的卡片根节点。M5 的 `useCardZoom`
 *   在点击时才量根节点 `getBoundingClientRect()`、克隆时强制 `transform: none`，
 *   所以内层/外层位移不会破坏放大进详情的起点几何。
 * - 鼠标视差只在非触摸设备启用（project-rules §5.1，先判 isTouch）；
 *   `prefers-reduced-motion` 时全部关闭（project-rules §9.4）。
 */

import { computed, onUnmounted, reactive, ref, watch, type CSSProperties } from 'vue'
import { useMobilePerformance } from '@/composables/useMobilePerformance'
import { isTouch as isTouchDevice } from '@/utils/deviceDetection'

/** 全站主缓动 ease.lusion（交接单 §3.2，确证）。 */
export const LUSION_EASE = 'cubic-bezier(0.35, 0, 0, 1)'
/** 原版 UfxMesh 材质 defines：视差采样数（交接单 §3.4）。DOM 版不采样，仅登记。 */
export const PARALLAX_SAMPLES = 12
/** 原版 UfxMesh 材质 defines：模糊采样数（交接单 §3.4）。DOM 版不采样，仅登记。 */
export const BLUR_SAMPLES = 6
/** 原版 UfxMesh 分段（交接单 §8.3）。DOM 版无网格，仅登记。 */
export const UFX_MESH_SEGMENTS = 32
/** 封面内层视差上限（px）。原版无本站值，替代：10px 配 scale(1.08) 防露边。 */
export const COVER_PARALLAX_MAX_PX = 10
/** 整卡 wrapper 视差上限（px）。替代：6px，小到不干扰阅读与 FLIP 测量。 */
export const CARD_PARALLAX_MAX_PX = 6
/** 滚动浮现 stagger 步进（ms）。交接单 §3.2：每项 0.1，确证。 */
export const REVEAL_STAGGER_MS = 100
/** 滚动浮现 stagger 上限（ms）。替代：避免长列表末尾等太久。 */
export const REVEAL_MAX_DELAY_MS = 500
/** SecondOrderDynamics 默认频率 f（Hz，交接单 §3.3，确证）。 */
export const SPRING_FREQUENCY_HZ = 1.5
/** SecondOrderDynamics 默认阻尼比 ζ（交接单 §3.3，确证）。 */
export const SPRING_DAMPING_RATIO = 0.8
/** SecondOrderDynamics 默认响应 r（交接单 §3.3，确证）。 */
export const SPRING_RESPONSE = 2
/** 弹簧积分步长上限（s）。替代：后台切回等大 dt 下钳制，保证数值稳定。 */
export const SPRING_MAX_DT_S = 0.05

/** 二阶弹簧的一维状态：位置 x 与速度 xd。 */
export interface SecondOrderState {
  x: number
  xd: number
}

/** `pointerToOffset` 的输入矩形（`getBoundingClientRect()` 的子集）。 */
export interface PointerRect {
  left: number
  top: number
  width: number
  height: number
}

/** 视差位移（px）。 */
export interface ParallaxOffset {
  x: number
  y: number
}

/** 视差启用守卫的输入（触摸 / 减少动态）。 */
export interface ParallaxGuards {
  isTouch: boolean
  prefersReducedMotion: boolean
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * 指针位置 → 卡片视差位移（纯函数）。
 *
 * 指针在卡片中心时位移 0，移到边缘时位移到 ±maxOffset；指针在卡片外时
 * 按边缘钳制；零尺寸矩形返回 0。方向：内层朝指针方向移动（前景感）；
 * 原版 GLSL 的 focusPos 方向未逐行核对，记为替代（见 LOG 参数对照表）。
 */
export function pointerToOffset(
  clientX: number,
  clientY: number,
  rect: PointerRect,
  maxOffset: number = COVER_PARALLAX_MAX_PX
): ParallaxOffset {
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 }
  const nx = clamp(((clientX - rect.left) / rect.width) * 2 - 1, -1, 1)
  const ny = clamp(((clientY - rect.top) / rect.height) * 2 - 1, -1, 1)
  return { x: nx * maxOffset, y: ny * maxOffset }
}

/**
 * SecondOrderDynamics 单步积分（纯函数）。
 *
 * 系数取交接单 §3.3 的 `setFZR` 定义：k1 = ζ/(πf)、k2 = 1/(2πf)²、
 * k3 = rζ/(2πf)；更新式为通用二阶动力学半隐式积分
 *（`xd += dt·(target + k3·targetVelocity − x − k1·xd)/k2`，`x += dt·xd`），
 * 与 Lusion 同构（bundle 行号处的积分体未逐行抄录，公式本身是公开的
 * 二阶系统标准形式，记为“确证（系数）/ 替代（积分体表述）”）。
 * dt 被钳制到 [0, SPRING_MAX_DT_S]，防止后台切回时的大步长发散。
 */
export function secondOrderStep(
  state: SecondOrderState,
  target: number,
  targetVelocity: number,
  dt: number,
  f: number = SPRING_FREQUENCY_HZ,
  zeta: number = SPRING_DAMPING_RATIO,
  r: number = SPRING_RESPONSE
): SecondOrderState {
  const step = clamp(dt, 0, SPRING_MAX_DT_S)
  if (step === 0) return { x: state.x, xd: state.xd }
  const k1 = zeta / (Math.PI * f)
  const k2 = 1 / (2 * Math.PI * f) ** 2
  const k3 = (r * zeta) / (2 * Math.PI * f)
  const xd = state.xd + (step * (target + k3 * targetVelocity - state.x - k1 * state.xd)) / k2
  const x = state.x + step * xd
  return { x, xd }
}

/**
 * 滚动浮现 stagger 延迟（纯函数）：第 index 张卡片延迟 index×100ms，
 * 上限 500ms；负 index 按 0 计。
 */
export function scrollRevealDelay(
  index: number,
  staggerMs: number = REVEAL_STAGGER_MS,
  maxDelayMs: number = REVEAL_MAX_DELAY_MS
): number {
  return clamp(Math.max(0, Math.floor(index)) * staggerMs, 0, maxDelayMs)
}

/**
 * 视差启用守卫（纯函数）：触摸设备或减少动态时关闭。
 * 对应 project-rules §5.1（先判 isTouch）与 §9.4（尊重复 prefers-reduced-motion）。
 */
export function shouldEnableParallax(guards: ParallaxGuards): boolean {
  return !guards.isTouch && !guards.prefersReducedMotion
}

/**
 * 是否为真实封面图（纯函数）：栅格图（webp/png/jpg）算真实封面，用 SafeImage；
 * SVG 占位图（渐变 + 烘焙标题文字）不算，改用渐变 + 项目名大字占位。
 * 本站现状：6 个项目里只有项目 6 的 agricultural-machinery.webp 是真实
 * （脱敏）产品预览，其余 5 张 coverImage 全是渐变标题 SVG。
 */
export function isRealCoverImage(src: string | undefined): boolean {
  if (!src) return false
  return /\.(webp|png|jpe?g)(\?|#|$)/i.test(src)
}

/**
 * data-color-shadow（0–1）→ 悬停阴影透明度（纯函数）：
 * alpha = clamp(shadow, 0, 1) × 0.22，阴影本体为深灰 rgba(15,23,42,alpha)。
 */
export function cardShadowAlpha(shadow: number): number {
  return clamp(shadow, 0, 1) * 0.22
}

export interface UseCardParallaxOptions {
  /** 视差上限（px），默认封面内层 10。 */
  maxOffset?: number
  /**
   * 是否给内层加 scale(1.08) 防露边：封面内层 true（位移时边缘不露底），
   * 整卡 wrapper false（整卡不需要也不应该缩放）。
   */
  overscan?: boolean
}

/**
 * 单卡视差 composable：指针移动 → 目标位移 → SecondOrderDynamics 弹簧平滑
 * → `parallaxStyle`（`translate3d`）。rAF 循环只在目标变化时启动、
 * 收敛后自动停止；`onUnmounted` 取消 rAF（GSAP/动画清理规则的同款要求）。
 *
 * 必须在组件 setup 内调用（内部用了 `useMobilePerformance` 的生命周期钩子）。
 */
export function useCardParallax(options: UseCardParallaxOptions = {}): {
  /** 视差当前是否启用（非触摸且非减少动态）。 */
  enabled: ReturnType<typeof computed<boolean>>
  /** 当前弹簧平滑后的位移（px）。 */
  offset: ReturnType<typeof ref<ParallaxOffset>>
  /** 绑到视差层元素的 style（禁用时为空对象，无 transform）。 */
  parallaxStyle: ReturnType<typeof computed<CSSProperties>>
  /** 指针在卡片上移动时调用（传卡片元素的 `getBoundingClientRect` 宿主）。 */
  handlePointerMove: (event: PointerEvent, el: HTMLElement | null) => void
  /** 指针离开卡片时调用：目标回 0，弹簧滑回原位。 */
  handlePointerLeave: () => void
  /** 立即归零并停掉循环（禁用切换 / 卸载时用）。 */
  reset: () => void
} {
  const { maxOffset = COVER_PARALLAX_MAX_PX, overscan = true } = options
  // 注意：`useMobilePerformance` 不提供 isTouch（它只返回 isMobile /
  // isLowEndDevice / prefersReducedMotion）。触摸判定用 `@/utils/deviceDetection`
  // 的同步函数 `isTouch()`（本站其余鼠标追踪 composable 如 useCard3D、
  // useCursor、useMagneticButton、useProjectPrefetch 都是这个约定），
  // 而不是在 setup 里解构一个不存在的 ref。
  const { prefersReducedMotion } = useMobilePerformance()

  const enabled = computed<boolean>(() =>
    shouldEnableParallax({
      isTouch: isTouchDevice(),
      prefersReducedMotion: prefersReducedMotion.value
    })
  )

  const offset = ref<ParallaxOffset>({ x: 0, y: 0 })
  const target: ParallaxOffset = { x: 0, y: 0 }
  const stateX: SecondOrderState = { x: 0, xd: 0 }
  const stateY: SecondOrderState = { x: 0, xd: 0 }
  let rafId: number | null = null
  let lastTime = 0

  const tick = (time: number): void => {
    const dt = lastTime === 0 ? 1 / 60 : (time - lastTime) / 1000
    lastTime = time
    const nextX = secondOrderStep(stateX, target.x, 0, dt)
    const nextY = secondOrderStep(stateY, target.y, 0, dt)
    stateX.x = nextX.x
    stateX.xd = nextX.xd
    stateY.x = nextY.x
    stateY.xd = nextY.xd
    offset.value = { x: stateX.x, y: stateY.x }
    const settled =
      Math.abs(stateX.x - target.x) < 0.05 &&
      Math.abs(stateX.xd) < 0.05 &&
      Math.abs(stateY.x - target.y) < 0.05 &&
      Math.abs(stateY.xd) < 0.05
    if (settled) {
      offset.value = { x: target.x, y: target.y }
      stateX.xd = 0
      stateY.xd = 0
      rafId = null
      return
    }
    rafId = requestAnimationFrame(tick)
  }

  const startLoop = (): void => {
    if (rafId === null) {
      lastTime = 0
      rafId = requestAnimationFrame(tick)
    }
  }

  const stopLoop = (): void => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId)
      rafId = null
    }
  }

  const reset = (): void => {
    stopLoop()
    target.x = 0
    target.y = 0
    stateX.x = 0
    stateX.xd = 0
    stateY.x = 0
    stateY.xd = 0
    offset.value = { x: 0, y: 0 }
  }

  const handlePointerMove = (event: PointerEvent, el: HTMLElement | null): void => {
    if (!enabled.value || !el || event.pointerType === 'touch') return
    const next = pointerToOffset(
      event.clientX,
      event.clientY,
      el.getBoundingClientRect(),
      maxOffset
    )
    target.x = next.x
    target.y = next.y
    startLoop()
  }

  const handlePointerLeave = (): void => {
    if (!enabled.value) return
    target.x = 0
    target.y = 0
    startLoop()
  }

  const parallaxStyle = computed<CSSProperties>(() => {
    if (!enabled.value) return {}
    const transform =
      `translate3d(${offset.value.x.toFixed(2)}px, ${offset.value.y.toFixed(2)}px, 0)` +
      (overscan ? ' scale(1.08)' : '')
    return { transform, willChange: 'transform' }
  })

  // 启用状态翻转为关闭时（如用户中途改了减少动态偏好），立即归零不残留位移。
  watch(enabled, (next) => {
    if (!next) reset()
  })

  onUnmounted(() => {
    stopLoop()
  })

  return { enabled, offset, parallaxStyle, handlePointerMove, handlePointerLeave, reset }
}

/**
 * 卡片墙滚动浮现（stagger）composable：IntersectionObserver 驱动，
 * 卡片进入视口时按 `scrollRevealDelay(index)` 依次轻微浮现（opacity 0→1、
 * translateY(12px)→0，ease.lusion 0.7s）。
 *
 * 浮现只改卡片根节点的 opacity/transform（M5 克隆时会强制 opacity 1 /
 * transform none，所以点中途的卡片也不会克隆出半透明残影），且
 * `transition-delay` 只在未浮现态生效（`--reveal-delay` 变量），浮现后
 * 不再延迟卡片自身的 hover 过渡。
 *
 * `registerCard` 供模板 `:ref` 回调用：传组件实例或 DOM 元素都行，
 * 内部解包 `$el`；`el` 为 null（卸载）时忽略。无 IntersectionObserver
 * 或减少动态时全部直接可见。
 */
export function useCardReveal(): {
  /** 注册一张卡片（模板 `:ref="(el) => registerCard(el, index)"`）。 */
  registerCard: (el: unknown, index: number) => void
  /** 该卡片是否已浮现（可见）。 */
  isRevealed: (index: number) => boolean
  /** 该卡片的浮现延迟 style（只设 `--reveal-delay` 变量）。 */
  revealDelayStyle: (index: number) => CSSProperties
} {
  const { prefersReducedMotion } = useMobilePerformance()
  const revealed = reactive(new Set<number>())
  let observer: IntersectionObserver | null = null

  const prefersReducedMotionSync = (): boolean => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  const ensureObserver = (): IntersectionObserver | null => {
    if (observer !== null) return observer
    if (typeof IntersectionObserver === 'undefined') return null
    observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          const index = Number((entry.target as HTMLElement).dataset.revealIndex ?? -1)
          if (index >= 0) revealed.add(index)
          observer?.unobserve(entry.target)
        })
      },
      { threshold: 0.1, rootMargin: '0px 0px -40px 0px' }
    )
    return observer
  }

  const registerCard = (el: unknown, index: number): void => {
    if (el === null || el === undefined) return
    const dom =
      typeof el === 'object' && el !== null && '$el' in el
        ? (el as { $el: unknown }).$el
        : el
    if (!(dom instanceof Element)) return
    const target = dom as HTMLElement
    target.dataset.revealIndex = String(index)
    if (prefersReducedMotion.value || prefersReducedMotionSync()) {
      revealed.add(index)
      return
    }
    ensureObserver()?.observe(target)
  }

  const isRevealed = (index: number): boolean =>
    prefersReducedMotion.value || prefersReducedMotionSync() || revealed.has(index)

  const revealDelayStyle = (index: number): CSSProperties =>
    ({ '--reveal-delay': `${scrollRevealDelay(index)}ms` }) as CSSProperties

  onUnmounted(() => {
    observer?.disconnect()
    observer = null
  })

  return { registerCard, isRevealed, revealDelayStyle }
}
