/**
 * useFeaturedCardMotion — Featured 卡片入场/悬停/页脚字效驱动（返工第 4 步）
 *
 * 机制（INVENTORY-CARDS-MOUSE.md §2/§3，参数纯函数在
 * `@/utils/projectCardMotion`）：
 * - 入场不是滚动 scrub、不是淡入：卡片与视口任意交叠起 showTime
 *   计时，遮罩盒 70%→100% 扩张 + 内图 UV 0.75→1 + 整卡 ±5%vw
 *   横移/∓0.05rad 旋转归位（expoOut 1.5s/2s）；滚出清零重播；
 *   两卡无人工错峰（各自进视口时机差即错峰）。
 * - 滚动 ripple（easedScrollStrength 衰减）+ 内图滚动视差（下滑
 *   内图相对卡框向下、比例不变）。
 * - 悬停：hoverRatio 1s 线性、头 0.3s shiftXY 随机抖动、焦点
 *   二阶弹簧 (1,0.6,2) 分层位移（无深度图降级，见 util 文件头）、
 *   zoom 弹簧 (2.2,0.7,3)、页脚标题右移（hoverRatio2 2.5/s）。
 *   无 MagicCard 光晕、无整图刚性平移 scale(1.08)（原版没有）。
 * - 页脚：类目乱码打字 + 标题逐字升起，与入场同步。
 * - reduced-motion：直接终态（showTime 置满、无抖动/视差/ripple）；
 *   触屏：入场照播，悬停不启用。
 * - M5 FLIP 安全：整卡 transform 只在入场归位期非零，克隆时
 *   useCardZoom 强制 transform none（与旧 reveal 同款边界）。
 */
import {
  onUnmounted,
  reactive,
  type CSSProperties
} from 'vue'
import { secondOrderStep, type SecondOrderState } from '@/composables/useCardParallax'
import { isTouch as isTouchDevice } from '@/utils/deviceDetection'
import {
  DEPTH_PARALLAX_UV,
  FOCUS_SPRING,
  FOOTER_HOVER_RATE,
  HOVER_SHIFT_UV,
  ZOOM_SPRING,
  cardEntranceState,
  crossedShiftThreshold,
  hoverInnerScale,
  hoverShiftAmplitude,
  innerScrollParallaxY,
  rippleStrength,
  scrambleText,
  stepHoverRatio,
  stepScrollStrength,
  titleCharRise
} from '@/utils/projectCardMotion'

export interface FeaturedCardMotionState {
  /** 入场计时（s），滚出视口清零。 */
  showTime: number
  inView: boolean
  isHover: boolean
  hoverRatio: number
  footerHoverRatio: number
  /** 焦点弹簧位移（px，前景层）。 */
  focusX: number
  focusY: number
  /** shiftXY 抖动当前值（px）。 */
  shiftX: number
  shiftY: number
  zoomRatio: number
  /** 内图滚动视差位移（px）。 */
  parallaxY: number
  /** 滚动 ripple skew（rad，带方向）。 */
  rippleSkew: number
}

interface CardRuntime {
  state: FeaturedCardMotionState
  el: HTMLElement | null
  focusStateX: SecondOrderState
  focusStateY: SecondOrderState
  zoomState: SecondOrderState
  focusTargetX: number
  focusTargetY: number
  shiftTargetX: number
  shiftTargetY: number
  bandWidth: number
}

const freshState = (): FeaturedCardMotionState => ({
  showTime: 0,
  inView: false,
  isHover: false,
  hoverRatio: 0,
  footerHoverRatio: 0,
  focusX: 0,
  focusY: 0,
  shiftX: 0,
  shiftY: 0,
  zoomRatio: 0,
  parallaxY: 0,
  rippleSkew: 0
})

export function useFeaturedCardMotion(): {
  registerCard: (el: unknown, index: number) => void
  cardStyle: (index: number) => CSSProperties
  bandClipStyle: (index: number) => CSSProperties
  innerStyle: (index: number) => CSSProperties
  backgroundStyle: (index: number) => CSSProperties
  titleGroupStyle: (index: number) => CSSProperties
  titleCharStyle: (index: number, charIndex: number) => CSSProperties
  categoryText: (index: number, text: string) => string
  handlePointerMove: (index: number, event: PointerEvent) => void
  handlePointerEnter: (index: number, event: PointerEvent) => void
  handlePointerLeave: (index: number) => void
  stateOf: (index: number) => FeaturedCardMotionState
} {
  // 普通数组存运行时对象，state 单独 reactive（渲染期 ensure 不触发数组更新）
  const cards: CardRuntime[] = []
  let observer: IntersectionObserver | null = null
  let rafId: number | null = null
  let lastTime = 0
  let lastScrollY = typeof window !== 'undefined' ? window.scrollY : 0
  let easedScrollStrength = 0
  let scrollDirection = 1

  const reducedMotion = (): boolean =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const ensureCard = (index: number): CardRuntime => {
    while (cards.length <= index) {
      cards.push({
        state: reactive(freshState()),
        el: null,
        focusStateX: { x: 0, xd: 0 },
        focusStateY: { x: 0, xd: 0 },
        zoomState: { x: 0, xd: 0 },
        focusTargetX: 0,
        focusTargetY: 0,
        shiftTargetX: 0,
        shiftTargetY: 0,
        bandWidth: 0
      })
    }
    return cards[index] as CardRuntime
  }

  const anyActive = (): boolean =>
    cards.some(
      (card) =>
        card.state.inView ||
        card.state.isHover ||
        card.state.hoverRatio > 0 ||
        card.state.footerHoverRatio > 0
    )

  const tick = (now: number): void => {
    rafId = null
    const dt = lastTime === 0 ? 1 / 60 : Math.min(0.05, (now - lastTime) / 1000)
    lastTime = now
    const reduced = reducedMotion()
    const vh = window.innerHeight
    const vw = window.innerWidth

    // 滚动强度：本帧滚动屏数 → easedScrollStrength（衰减 1−exp(−10dt)）
    const scrollDelta = window.scrollY - lastScrollY
    lastScrollY = window.scrollY
    if (scrollDelta !== 0) scrollDirection = Math.sign(scrollDelta)
    easedScrollStrength = stepScrollStrength(
      easedScrollStrength,
      scrollDelta / Math.max(1, vh),
      dt
    )
    const ripple = reduced ? 0 : rippleStrength(easedScrollStrength)

    for (const card of cards) {
      const s = card.state
      if (reduced) {
        s.showTime = 99
        s.parallaxY = 0
        s.rippleSkew = 0
        s.shiftX = 0
        s.shiftY = 0
        s.focusX = 0
        s.focusY = 0
        continue
      }
      if (s.inView) {
        s.showTime += dt
        if (card.el) {
          const rect = card.el.getBoundingClientRect()
          card.bandWidth = rect.width
          const offsetRatio = (vh / 2 - (rect.top + rect.height / 2)) / Math.max(1, vh)
          s.parallaxY = innerScrollParallaxY(offsetRatio)
        }
        // ripple：原版横向剪切的 DOM 近似，skew 上限约 0.15×0.35 rad
        s.rippleSkew = -scrollDirection * ripple * 0.35
      }
      // 悬停：hoverRatio / footerHoverRatio 线性爬升回落
      const prevHover = s.hoverRatio
      s.hoverRatio = stepHoverRatio(s.hoverRatio, s.isHover, dt)
      s.footerHoverRatio = stepHoverRatio(
        s.footerHoverRatio,
        s.isHover,
        dt,
        FOOTER_HOVER_RATE
      )
      if (s.isHover && crossedShiftThreshold(prevHover, s.hoverRatio)) {
        const angle = Math.random() * Math.PI * 2
        const amp =
          hoverShiftAmplitude(s.hoverRatio) * HOVER_SHIFT_UV * Math.max(1, card.bandWidth)
        card.shiftTargetX = Math.cos(angle) * amp
        card.shiftTargetY = Math.sin(angle) * amp
      }
      if (!s.isHover) {
        card.shiftTargetX = 0
        card.shiftTargetY = 0
        card.focusTargetX = 0
        card.focusTargetY = 0
      }
      // shiftXY 以 0.2/帧 lerp 追赶（§3.2）
      s.shiftX += (card.shiftTargetX - s.shiftX) * 0.2
      s.shiftY += (card.shiftTargetY - s.shiftY) * 0.2
      // 焦点弹簧 (1,0.6,2) + 头 0.3s 高频颤动（hoverRatio>0.3 消失）
      const tremorAmp =
        s.isHover && s.hoverRatio < 0.3
          ? (1 - s.hoverRatio / 0.3) * 0.003 * Math.max(1, card.bandWidth)
          : 0
      const tremorX = Math.cos(now / 1000 * 20) * tremorAmp
      const tremorY = Math.sin(now / 1000 * 30) * tremorAmp
      const nextFocusX = secondOrderStep(
        card.focusStateX,
        card.focusTargetX + tremorX,
        0,
        dt,
        FOCUS_SPRING.f,
        FOCUS_SPRING.zeta,
        FOCUS_SPRING.r
      )
      const nextFocusY = secondOrderStep(
        card.focusStateY,
        card.focusTargetY + tremorY,
        0,
        dt,
        FOCUS_SPRING.f,
        FOCUS_SPRING.zeta,
        FOCUS_SPRING.r
      )
      card.focusStateX = nextFocusX
      card.focusStateY = nextFocusY
      s.focusX = nextFocusX.x
      s.focusY = nextFocusY.x
      // zoom 弹簧 (2.2,0.7,3)，悬停目标 1
      const nextZoom = secondOrderStep(
        card.zoomState,
        s.isHover ? 1 : 0,
        0,
        dt,
        ZOOM_SPRING.f,
        ZOOM_SPRING.zeta,
        ZOOM_SPRING.r
      )
      card.zoomState = nextZoom
      s.zoomRatio = nextZoom.x
      void vw
    }

    if (anyActive()) {
      rafId = requestAnimationFrame(tick)
    } else {
      lastTime = 0
    }
  }

  const startLoop = (): void => {
    if (rafId === null && typeof window !== 'undefined') {
      lastTime = 0
      lastScrollY = window.scrollY
      rafId = requestAnimationFrame(tick)
    }
  }

  const ensureObserver = (): IntersectionObserver | null => {
    if (observer !== null) return observer
    if (typeof IntersectionObserver === 'undefined') return null
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const index = Number((entry.target as HTMLElement).dataset.cardMotionIndex ?? -1)
          if (index < 0) continue
          const card = ensureCard(index)
          if (entry.isIntersecting) {
            card.state.inView = true
          } else {
            // 滚出清零重播（L22576）
            card.state.inView = false
            card.state.showTime = 0
            card.state.parallaxY = 0
            card.state.rippleSkew = 0
          }
        }
        if (anyActive()) startLoop()
      },
      { threshold: 0 }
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
    const card = ensureCard(index)
    card.el = target
    target.dataset.cardMotionIndex = String(index)
    if (reducedMotion()) {
      card.state.showTime = 99
      card.state.inView = true
      return
    }
    ensureObserver()?.observe(target)
  }

  const entranceOf = (index: number) => {
    const card = ensureCard(index)
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
    return cardEntranceState(index, card.state.showTime, vw)
  }

  /** 整卡横移/旋转归位（无 opacity 淡入）。 */
  const cardStyle = (index: number): CSSProperties => {
    if (reducedMotion()) return {}
    const e = entranceOf(index)
    if (e.settleRatio >= 1) return {}
    return {
      transform: `translate3d(${e.translateXPx.toFixed(2)}px, 0, 0) rotate(${e.rotationRad.toFixed(5)}rad)`,
      willChange: 'transform'
    }
  }

  /** 封面带遮罩盒扩张：clip-path inset 15%→0（圆角随扩张收至卡片圆角）。 */
  const bandClipStyle = (index: number): CSSProperties => {
    if (reducedMotion()) return {}
    const e = entranceOf(index)
    if (e.showRatio >= 1) return {}
    const inset = e.maskInsetPercent.toFixed(3)
    return {
      // 底边与页脚相接不圆角（原版图片独立四角圆，本站卡片结构适配）
      clipPath: `inset(${inset}% ${inset}% round 20px 20px 0 0)`,
      willChange: 'clip-path'
    }
  }

  /**
   * 内层（前景）变换：入场 scale 1.333→1 × 悬停 UV scale + 滚动
   * 视差 + 焦点/抖动位移 + ripple skew。
   */
  const innerStyle = (index: number): CSSProperties => {
    const card = ensureCard(index)
    const s = card.state
    if (reducedMotion()) return {}
    const e = entranceOf(index)
    const scale = e.innerScale * hoverInnerScale(s.zoomRatio)
    const x = s.focusX + s.shiftX
    const y = s.parallaxY + s.focusY + s.shiftY
    return {
      transform:
        `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) ` +
        `skewX(${s.rippleSkew.toFixed(5)}rad) scale(${scale.toFixed(5)})`,
      willChange: 'transform'
    }
  }

  /** 背景层变换：同入场/视差，焦点位移取前景 35%（深度分层近似）。 */
  const backgroundStyle = (index: number): CSSProperties => {
    const card = ensureCard(index)
    const s = card.state
    if (reducedMotion()) return {}
    const e = entranceOf(index)
    const scale = e.innerScale * hoverInnerScale(s.zoomRatio)
    const x = s.focusX * 0.35 + s.shiftX
    const y = s.parallaxY * 0.6 + s.focusY * 0.35 + s.shiftY
    return {
      transform:
        `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) ` +
        `skewX(${s.rippleSkew.toFixed(5)}rad) scale(${scale.toFixed(5)})`,
      willChange: 'transform'
    }
  }

  /** 页脚标题右移让出箭头位（原版 1.5em 按本站标题字号折算 0.75em，见日志）。 */
  const titleGroupStyle = (index: number): CSSProperties => {
    const s = ensureCard(index).state
    if (reducedMotion() || s.footerHoverRatio <= 0) return {}
    return {
      transform: `translate3d(${(s.footerHoverRatio * 0.75).toFixed(3)}em, 0, 0)`
    }
  }

  /** 标题逐字升起（overflow hidden 行内 translateY 110%→0）。 */
  const titleCharStyle = (index: number, charIndex: number): CSSProperties => {
    if (reducedMotion()) return {}
    const s = ensureCard(index).state
    const rise = titleCharRise(s.showTime, charIndex)
    if (rise >= 1) return {}
    return {
      transform: `translate3d(0, ${((1 - rise) * 110).toFixed(2)}%, 0)`,
      display: 'inline-block',
      willChange: 'transform'
    }
  }

  /** 类目行乱码打字文本。 */
  const categoryText = (index: number, text: string): string => {
    if (reducedMotion()) return text
    return scrambleText(text, ensureCard(index).state.showTime)
  }

  const updateFocusTarget = (index: number, event: PointerEvent): void => {
    const card = ensureCard(index)
    if (!card.el) return
    const rect = card.el.getBoundingClientRect()
    card.bandWidth = rect.width
    const nx = rect.width > 0 ? ((event.clientX - rect.left) / rect.width) * 2 - 1 : 0
    const ny = rect.height > 0 ? ((event.clientY - rect.top) / rect.height) * 2 - 1 : 0
    // 焦点目标方向与原版 T.x 取负号一致（前景反向错开，§3.2）
    card.focusTargetX = -nx * DEPTH_PARALLAX_UV * rect.width
    card.focusTargetY = -ny * DEPTH_PARALLAX_UV * rect.width * 0.5
  }

  const handlePointerEnter = (index: number, event: PointerEvent): void => {
    if (event.pointerType === 'touch' || isTouchDevice() || reducedMotion()) return
    const card = ensureCard(index)
    card.state.isHover = true
    updateFocusTarget(index, event)
    startLoop()
  }

  const handlePointerMove = (index: number, event: PointerEvent): void => {
    if (event.pointerType === 'touch' || isTouchDevice() || reducedMotion()) return
    const card = ensureCard(index)
    if (!card.state.isHover) card.state.isHover = true
    updateFocusTarget(index, event)
    startLoop()
  }

  const handlePointerLeave = (index: number): void => {
    const card = ensureCard(index)
    card.state.isHover = false
    startLoop()
  }

  const stateOf = (index: number): FeaturedCardMotionState => ensureCard(index).state

  onUnmounted(() => {
    if (rafId !== null) cancelAnimationFrame(rafId)
    observer?.disconnect()
    observer = null
  })

  return {
    registerCard,
    cardStyle,
    bandClipStyle,
    innerStyle,
    backgroundStyle,
    titleGroupStyle,
    titleCharStyle,
    categoryText,
    handlePointerMove,
    handlePointerEnter,
    handlePointerLeave,
    stateOf
  }
}
