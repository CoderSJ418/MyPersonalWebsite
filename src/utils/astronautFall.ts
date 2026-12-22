/**
 * astronautFall — 宇航员滚动掉落的纯数学核心（复刻版 GoalTunnelAstronauts /
 * GoalSectionRanges / GoalTunnels 的行为重实现，不搬源码）
 *
 * 来源（复刻版 bundle `mirror/_pretty/hoisted.CUO_IjfL.js`）：
 * - 9 段 ranges：GoalSectionRanges.itemList（L24719–24760），权重总和 22.5；
 *   像素换算见 resize（L24779–24814）。
 * - 运动：GoalTunnelAstronauts.updateTransforms / updateAnimation
 *   （L23661–24048）：in-animation 由 blackTitleRatio 以 cubicIn 驱动，
 *   out-animation 两段线性；288 帧骨骼循环双通道混合；Z 向接近/远离
 *   （23↔13）+ baked 四元数翻转；y dip −0.4（桌面）；二阶弹簧 +
 *   布朗抖动；4 克隆；胸前卡片 astronautDropRatio ≥ 0.95 可见。
 * - 镜头：GoalTunnels.updateRatios（L25213–25224）动态 FOV 重算；
 *   CameraControls.update（L23576–23604）dollyZoom + 视口偏移 + 鼠标视差。
 * - 2026-12-11 用户要求删除宇航员段与隧道段的全部自编叙事文案及其
 *   专属逻辑，不放替代文案；blackTitle 等段名只是动画时间轴分段，
 *   与文案无关，保留。
 *
 * 与复刻版不同的站内适配（见 IMPL-LOG §4）：
 * - 不搬 ScrollManager 接管（交接单 §8.2 已定）：ranges 用原生滚动实现，
 *   offsetY = vh − sectionRect.top；跑道为 4200vh 的 DOM 高度。
 * - DOM 帧（#home-goal-image-in/out 等价占位，AstronautFall.vue 内按
 *   复刻版 grid 几何排布）：帧高/帧位由真实量测驱动 ranges 像素换算、
 *   FOV 公式与窗口遮罩（第 2 步，见 goalTunnel.ts computeGoalFrameState）；
 *   量测不可用时用 computeGoalFrameGeometry 的同公式几何兜底。
 * - fixed 舞台的进/出淡入淡出（stageOpacityForRect）保留：复刻版没有
 *   fixed 舞台，纯复刻机制在页底盖不住页脚；舞台淡入淡出只负责页边
 *   让位，宇航员自身的显隐改由 showRatio / 克隆可见性 / 视口偏移负责。
 */

export const clamp01 = (value: number): number => (value <= 0 ? 0 : value >= 1 ? 1 : value)

export const saturate = (value: number): number => clamp01(value)

export const mix = (a: number, b: number, t: number): number => a * (1 - t) + b * t

/** 复刻版 math.fit：先钳制到 [inMin, inMax] 再映射，可选缓动。 */
export const fit = (
  value: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number,
  easeFn?: (t: number) => number
): number => {
  let t = inMax === inMin ? 0 : clamp01((value - inMin) / (inMax - inMin))
  if (easeFn) t = easeFn(t)
  return outMin + t * (outMax - outMin)
}

export const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = clamp01((value - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

export const linearStep = (edge0: number, edge1: number, value: number): number =>
  clamp01((value - edge0) / (edge1 - edge0))

/** 复刻版 math.cUnMix(e,t,r) = clamp((r-e)/(t-e),0,1)（可反向区间）。 */
export const cUnMix = (from: number, to: number, value: number): number =>
  to === from ? 0 : clamp01((value - from) / (to - from))

export const ease = {
  cubicIn: (t: number): number => t * t * t,
  cubicOut: (t: number): number => {
    const u = t - 1
    return u * u * u + 1
  },
  cubicInOut: (t: number): number => {
    const u = t * 2
    return u < 1 ? 0.5 * u * u * u : 0.5 * ((u - 2) * (u - 2) * (u - 2) + 2)
  },
  quartIn: (t: number): number => t * t * t * t,
  sineOut: (t: number): number => Math.sin((t * Math.PI) / 2),
  sineIn: (t: number): number => 1 - Math.cos((t * Math.PI) / 2),
  expoIn: (t: number): number => (t === 0 ? 0 : Math.pow(1024, t - 1)),
  sineInOut: (t: number): number => 0.5 * (1 - Math.cos(Math.PI * t)),
  backInOut: (t: number): number => {
    const c = 2.5949095
    const u = t * 2
    return u < 1
      ? 0.5 * u * u * ((c + 1) * u - c)
      : 0.5 * ((u - 2) * (u - 2) * ((c + 1) * (u - 2) + c) + 2)
  }
}

/** 一阶平滑（宇航员主运动已改用下面的二阶弹簧，此函数保留作通用平滑）。 */
export const dampProgress = (current: number, target: number, factor = 0.12): number =>
  current + (target - current) * factor

// ---------------------------------------------------------------------------
// 舞台进/出（站内适配，保留旧函数与旧语义，见文件头说明）
// ---------------------------------------------------------------------------

/** 舞台淡入淡出窗口（视口高倍数）：淡入/淡出各用半屏滚动距离完成。 */
export const STAGE_FADE_VH = 0.5

/**
 * 舞台不透明度（纯函数）：段顶进入视口后半屏内淡入；段底进入视口后
 * 半屏内淡出；低于 10% 直接归零。零点在 rect.bottom = vh（段底贴到
 * 视口底边），滚到底恒可达，与页脚多高无关（2026-12-01 页底 13.8%
 * 淡影根因修法，保留）。
 */
export const stageOpacityForRect = (
  rectTop: number,
  rectBottom: number,
  viewportHeight: number
): number => {
  if (viewportHeight <= 0) return 0
  const enter = clamp01((viewportHeight - rectTop) / (viewportHeight * STAGE_FADE_VH))
  const exit = clamp01((rectBottom - viewportHeight) / (viewportHeight * STAGE_FADE_VH))
  const opacity = Math.min(enter, exit)
  return opacity < 0.1 ? 0 : opacity
}

// ---------------------------------------------------------------------------
// 9 段 ranges（G1/G2）
// ---------------------------------------------------------------------------

export type GoalSegmentId =
  | 'blackFrameShow'
  | 'blackFrameIn'
  | 'blackTitle'
  | 'blackTunnel'
  | 'whiteTunnel'
  | 'whiteFrameOut'
  | 'whiteFrameBreak'
  | 'astronautDrop'
  | 'astronautWait'

const GOAL_WEIGHTED_SEGMENTS: Array<{ id: GoalSegmentId; weight: number }> = [
  { id: 'blackFrameIn', weight: 1 },
  { id: 'blackTitle', weight: 5 },
  { id: 'blackTunnel', weight: 12 },
  { id: 'whiteTunnel', weight: 2 },
  { id: 'whiteFrameOut', weight: 1 },
  { id: 'whiteFrameBreak', weight: 1.5 }
]

/**
 * 权重总和：复刻版 GoalSectionRanges.init 里对带 weight 的段动态求和
 *（`r.weight && (this.totalTunnelWeight += r.weight)`），= 22.5。
 * 注意：早期实现误写为 23.5，导致时间轴总长比跑道短约 179vh、
 * 末段 176vh 滚动无变化；2026-12-11 对照 bundle 修正为动态求和。
 */
export const GOAL_TOTAL_WEIGHT = GOAL_WEIGHTED_SEGMENTS.reduce(
  (sum, segment) => sum + segment.weight,
  0
)
/** 复刻版 goal 段跑道：padding-bottom 4200vh，约 44 个视口高。 */
export const GOAL_RUNWAY_VH = 4200
/**
 * v4（图六/七）：挥手停留段（vh 倍数）。宇航员抬头后挥手通道速度
 * 原只在 dropRatio 0.9–1 ramp（约 0.2vh 滚动），紧接着 wait 段
 * 白条就压缩切掉。astronautDrop 段加此停留量、权重段等量扣除，
 * 总长不变（% 仍恰在页底到 100），挥手有约 1.7vh 完整呈现。
 */
export const GOAL_WAVE_HOLD_VH = 1.5
/** 窄屏判定阈值（宽高比）：低于它即竖屏手机，相机拉远用。 */
export const NARROW_SCREEN_ASPECT = 0.7
/** 窄屏宇航员缩放：0.75，配合拉远的相机让模型不贴满左右边。 */
export const NARROW_ASTRONAUT_SCALE = 0.75

/** DOM 帧矩形（CSS px；left/top 相对段左上角，top 为段内偏移）。 */
export interface GoalFrameRect {
  left: number
  top: number
  width: number
  height: number
}

export interface GoalFrameGeometry {
  /** 入帧屏幕孔（#home-goal-image-in）。 */
  inScreen: GoalFrameRect
  /** 入帧设备图矩形（#home-goal-image-in-inner，tablet.png 1496×1080）。 */
  inInner: GoalFrameRect
  /** 出帧屏幕孔（#home-goal-image-out）。 */
  outScreen: GoalFrameRect
  /** 出帧设备图矩形（#home-goal-image-out-inner，desktop.png 2000×1537）。 */
  outInner: GoalFrameRect
}

/**
 * 复刻版 DOM 帧 grid 几何（port CSS，清单 §3.1）：12 列、grid-gap 2vw、
 * padding-x max(6vw,60px)；入帧 outer grid 1/7、inner 宽 100%+gap、
 * 高宽比 1080/1496、屏幕孔 inset left 3.9%/top 5.4%/92.5%×89.5%；
 * 出帧 outer grid 2/12、inner 宽 100%+2gap 且 left −gap、高宽比
 * 1537/2000、孔 inset 2.2%/2.8%/95.7%×70.2%。出帧在文档流中排在
 * 入帧之后（top = 入帧 inner 高）。移动（≤812px）：6 列、gap 4vw、
 * padding-x 25px、outer 1/span 6（满宽）、inner 宽 100%/left 0。
 * AstronautFall.vue 的占位 DOM 用同一组 CSS，运行时以量测矩形为准，
 * 本函数是量测不可用（单测/首帧）时的同公式兜底与纯函数测试对象。
 */
export const computeGoalFrameGeometry = (viewportWidth: number): GoalFrameGeometry => {
  const vw = Math.max(1, viewportWidth)
  const mobile = vw <= 812
  const pad = mobile ? 25 : Math.max(0.06 * vw, 60)
  const gap = (mobile ? 0.04 : 0.02) * vw
  const cols = mobile ? 6 : 12
  const col = (vw - pad * 2 - gap * (cols - 1)) / cols
  const span = (n: number): number => n * col + (n - 1) * gap

  const inOuterLeft = pad
  const inOuterWidth = span(6)
  const inInnerWidth = mobile ? inOuterWidth : inOuterWidth + gap
  const inInnerHeight = (inInnerWidth * 1080) / 1496
  const inInner: GoalFrameRect = { left: inOuterLeft, top: 0, width: inInnerWidth, height: inInnerHeight }
  const inScreen: GoalFrameRect = {
    left: inInner.left + 0.039 * inInnerWidth,
    top: inInner.top + 0.054 * inInnerHeight,
    width: 0.925 * inInnerWidth,
    height: 0.895 * inInnerHeight
  }

  const outOuterTop = inInnerHeight
  const outOuterLeft = mobile ? pad : pad + span(1) + gap
  const outOuterWidth = mobile ? span(6) : span(10)
  const outInnerWidth = mobile ? outOuterWidth : outOuterWidth + gap * 2
  const outInnerHeight = (outInnerWidth * 1537) / 2000
  const outInner: GoalFrameRect = {
    left: mobile ? outOuterLeft : outOuterLeft - gap,
    top: outOuterTop,
    width: outInnerWidth,
    height: outInnerHeight
  }
  const outScreen: GoalFrameRect = {
    left: outInner.left + 0.022 * outInnerWidth,
    top: outInner.top + 0.028 * outInnerHeight,
    width: 0.957 * outInnerWidth,
    height: 0.702 * outInnerHeight
  }
  return { inScreen, inInner, outScreen, outInner }
}

export interface GoalRangeItem {
  id: GoalSegmentId
  from: number
  to: number
  count: number
}

export interface GoalRanges {
  total: number
  items: Record<GoalSegmentId, GoalRangeItem>
  viewportHeight: number
  /** 入/出帧屏幕孔真实高（px），FOV 公式与窗口遮罩共用。 */
  frameInHeight: number
  frameOutHeight: number
}

/**
 * 9 段 ranges 的像素换算（复刻版 GoalSectionRanges.resize 原式）：
 * baseY = imgIn.top − vh（offsetY = scrollY − baseY）；
 * c = goal.bottom − baseY − (vh+imgIn.h)/2 − (vh+imgOut.h)/2，
 * 其中 goal.bottom − baseY = sectionHeight − inTopOffset + vh，
 * inTopOffset = imgIn 屏幕孔顶相对段顶的偏移；
 * blackFrameShow = (vh+imgIn.h)/2；astronautDrop = (vh+imgOut.h)/2+vh；
 * 权重段 pixelCount = c×weight/22.5；astronautWait = 段底之下内容高
 * （复刻版 footer.bottom − goal.bottom）。
 * 站内适配（2026-12-11 线上对照校准）：本站页脚远矮于复刻版，
 * 原式总长比可滚动 offsetY 上限多 2vh，掉落/贴纸/wait 段永远
 * 走不完（% 顶 95–96、LED 卡与贴纸不可见）。故权重段合计
 * c 减 2vh，使时间轴恰在页底走完（% 100、白条压缩退出完整
 * 呈现）；段间比例不变。
 * v4（图六/七挥手时间不够）：astronautDrop 段再加
 * GOAL_WAVE_HOLD_VH 挥手停留，权重段等量多扣，总长不变。
 */
export const computeGoalRanges = (
  sectionHeight: number,
  viewportHeight: number,
  belowHeight: number,
  frame: { inHeight: number; outHeight: number; inTopOffset: number }
): GoalRanges => {
  const vh = Math.max(0, viewportHeight)
  const inHeight = Math.max(0, frame.inHeight)
  const outHeight = Math.max(0, frame.outHeight)
  const blackFrameShow = (vh + inHeight) * 0.5
  const astronautDropCount = (vh + outHeight) * 0.5 + vh + GOAL_WAVE_HOLD_VH * vh
  const weightedTotal = Math.max(
    0,
    sectionHeight -
      frame.inTopOffset +
      vh -
      blackFrameShow -
      (vh + outHeight) * 0.5 -
      (2 + GOAL_WAVE_HOLD_VH) * vh
  )
  const astronautWait = Math.max(0, belowHeight)
  const items = {} as Record<GoalSegmentId, GoalRangeItem>
  let cursor = 0
  const push = (id: GoalSegmentId, count: number): void => {
    items[id] = { id, from: cursor, to: cursor + count, count }
    cursor += count
  }
  push('blackFrameShow', blackFrameShow)
  for (const segment of GOAL_WEIGHTED_SEGMENTS) {
    push(segment.id, (weightedTotal * segment.weight) / GOAL_TOTAL_WEIGHT)
  }
  push('astronautDrop', astronautDropCount)
  push('astronautWait', astronautWait)
  return { total: cursor, items, viewportHeight: vh, frameInHeight: inHeight, frameOutHeight: outHeight }
}

/** 单段或跨段 ratio（复刻版 GoalSectionRanges.getRange().ratio）。 */
export const goalRangeRatio = (
  ranges: GoalRanges,
  offsetY: number,
  fromId: GoalSegmentId,
  toId: GoalSegmentId = fromId
): number => {
  const from = ranges.items[fromId]
  const to = ranges.items[toId]
  const count = to.to - from.from
  if (count <= 0) return offsetY >= from.from ? 1 : 0
  return (offsetY - from.from) / count
}

export interface GoalRatios {
  goalRatio: number
  blackFrameInRatio: number
  blackTitleRatio: number
  blackTunnelRatio: number
  /** whiteTunnel 段自身 ratio（复刻版 updateRatios 里的 whiteFrameRatio）。 */
  whiteFrameRatio: number
  whiteFrameOutRatio: number
  whiteFrameBreakRatio: number
  astronautDropRatio: number
  /** 跨 whiteTunnel→whiteFrameOut（复刻版 whiteTunnelRatio）。 */
  whiteTunnelRatio: number
  /** 跨 whiteTunnel→whiteFrameBreak。 */
  whiteTunnelAstronautRatio: number
  /** 跨 whiteFrameBreak→astronautWait。 */
  whiteTunnelAstronautOutRatio: number
  whiteTunnelWaitRatio: number
  isBlackTitleActive: boolean
  isBlackTunnelActive: boolean
  isWhiteTunnelActive: boolean
}

/** 全部 ratio 一次算出（复刻版 GoalTunnels.updateRatios 的站内版）。 */
export const computeGoalRatios = (ranges: GoalRanges, offsetY: number): GoalRatios => {
  const ratio = (from: GoalSegmentId, to?: GoalSegmentId): number =>
    saturate(goalRangeRatio(ranges, offsetY, from, to))
  const blackFrameInRatio = ratio('blackFrameIn')
  const blackTitleRatio = ratio('blackTitle')
  const blackTunnelRatio = ratio('blackTunnel')
  const whiteFrameRatio = ratio('whiteTunnel')
  const whiteTunnelRatio = ratio('whiteTunnel', 'whiteFrameOut')
  const isBlackTitleActive = blackTitleRatio < 1
  const isBlackTunnelActive = blackTunnelRatio < 1 && !isBlackTitleActive
  const isWhiteTunnelActive =
    whiteTunnelRatio <= 1 && !isBlackTunnelActive && !isBlackTitleActive
  return {
    goalRatio: ranges.total > 0 ? saturate(offsetY / ranges.total) : 0,
    blackFrameInRatio,
    blackTitleRatio,
    blackTunnelRatio,
    whiteFrameRatio,
    whiteFrameOutRatio: ratio('whiteFrameOut'),
    whiteFrameBreakRatio: ratio('whiteFrameBreak'),
    astronautDropRatio: ratio('whiteFrameBreak', 'astronautDrop'),
    whiteTunnelRatio,
    whiteTunnelAstronautRatio: ratio('whiteTunnel', 'whiteFrameBreak'),
    whiteTunnelAstronautOutRatio: ratio('whiteFrameBreak', 'astronautWait'),
    whiteTunnelWaitRatio: ratio('astronautWait'),
    isBlackTitleActive,
    isBlackTunnelActive,
    isWhiteTunnelActive
  }
}

// ---------------------------------------------------------------------------
// 镜头（G10/G27）
// ---------------------------------------------------------------------------

/** 动态 FOV（复刻版 GoalTunnels.updateRatios 的公式；相机到注视点距离 a=1）。 */
export const goalCameraFov = (
  ratios: GoalRatios,
  viewportHeight: number,
  frameHeightPx: number
): number => {
  const vh = Math.max(1, viewportHeight)
  const mixT = ratios.blackFrameInRatio < 1 ? ratios.blackFrameInRatio : 1 - ratios.whiteFrameRatio
  const r = mix(Math.max(1, frameHeightPx), vh, mixT)
  const l = Math.tan(((45 / 2) * Math.PI) / 180) * 2 * vh / r
  return (Math.atan(l / 2) * 2 * 180) / Math.PI
}

/** dollyZoom FOV 偏移：黑隧道正弦摆动 / 白隧道 60→0（复刻版 L23091 / L24112）。 */
export const goalDollyZoomOffset = (ratios: GoalRatios, tunnelTime: number): number => {
  if (ratios.isBlackTunnelActive) {
    return (
      Math.sin(ratios.blackTunnelRatio * 10 + tunnelTime) *
      7.5 *
      smoothstep(0, 0.2, ratios.blackTunnelRatio)
    )
  }
  if (ratios.isWhiteTunnelActive) return fit(ratios.whiteTunnelRatio, 0, 1, 60, 0)
  return 0
}

/** 鼠标视差强度（复刻版 GoalTunnels.syncProperties；goal 段约 0.02–0.1）。 */
export const goalCameraLookStrength = (ratios: GoalRatios): number => {
  let strength = 0.08 * smoothstep(0.5, 1, ratios.blackTitleRatio) + 0.02
  if (ratios.whiteTunnelRatio > 0) {
    strength *= fit(ratios.whiteTunnelAstronautOutRatio, 0.75, 1, 0, 0.5)
  }
  return fit(ratios.whiteTunnelWaitRatio, 0, 0.1, strength, 0.05)
}

/** 出场推出量 ce = max(0, offsetY − astronautDrop.pixelFrom)，经视口偏移推出画面。 */
export const goalExitPushPx = (ranges: GoalRanges, offsetY: number): number =>
  Math.max(0, offsetY - ranges.items.astronautDrop.from)

// ---------------------------------------------------------------------------
// 显隐与背景（G11/G23）
// ---------------------------------------------------------------------------

/** 宇航员 showRatio：白隧道时 smoothstep(0, .15, whiteTunnelAstronautRatio)，否则 1。 */
export const astronautShowRatio = (ratios: GoalRatios): number =>
  ratios.isWhiteTunnelActive ? smoothstep(0, 0.15, ratios.whiteTunnelAstronautRatio) : 1

/** 克隆淡入：smoothstep(.2, .4, blackTunnelRatio)。 */
export const astronautClonesShowRatio = (ratios: GoalRatios): number =>
  smoothstep(0.2, 0.4, ratios.blackTunnelRatio)

/**
 * 舞台背景：仅白隧道段本体为白，其余黑。v5 洗灰修复配套：
 * 此前 isWhiteTunnelActive 在 break/drop 段仍为 true，舞台底恒白，
 * 靠 stageOpacity 退出淡出透出黑色页面底才显黑；淡出取消后白底
 * 整幅盖住白色宇航员（白上白）。掉落段背景应为黑（改前对照帧
 * pct94/96 均为黑底），白只属于白隧道内部。
 */
export const goalBackgroundColor = (ratios: GoalRatios): string =>
  ratios.whiteFrameRatio > 0 && ratios.whiteFrameRatio < 1 ? '#ffffff' : '#000000'

/**
 * 舞台黑色覆盖率 0..1（页眉翻色与 % 读数配色用）：入框窗口段舞台
 * 底虽恒黑，但 frameBg 遮罩把框外画成 offWhite，画面以浅底为主，
 * 覆盖率即钻框进度 blackFrameInRatio（0=平板窗口、1=钻框完成
 * 全黑）；白隧道（掉落完成前）为 0；其余（黑标题/黑隧道/掉落/
 * wait）为 1。usePageBackground 以 STAGE_BLACK_RATIO_THRESHOLD
 * （0.25，实帧标定）为界：低于它页眉黑字，达到它翻白字。
 */
export const goalStageBlackRatio = (ratios: GoalRatios): number => {
  if (ratios.blackFrameInRatio < 1) return ratios.blackFrameInRatio
  if (ratios.whiteFrameRatio > 0 && ratios.whiteFrameRatio < 1) return 0
  return 1
}

/** % 读数（G14 有意偏差：复刻版无，个人站保留）：9 段总进度。 */
export const goalReadout = (ranges: GoalRanges, offsetY: number): number =>
  Math.round(saturate(ranges.total > 0 ? offsetY / ranges.total : 0) * 100)

// ---------------------------------------------------------------------------
// 1D 噪声 / 布朗抖动 / 二阶弹簧（复刻版 Simple1DNoise / BrownianMotion /
// SecondOrderDynamics 的重实现，three-free，单测友好）
// ---------------------------------------------------------------------------

export type Vec3Tuple = [number, number, number]

const mulberry32 = (seed: number): (() => number) => {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 复刻版 Simple1DNoise：512 点随机表 + smoothstep 插值 + fbm。 */
export class Simple1DNoise {
  static readonly MAX_VERTICES = 512
  private readonly table: number[]
  private scale = 1
  private amplitude = 1

  constructor(seed?: number) {
    const random = seed === undefined ? Math.random : mulberry32(seed)
    this.table = Array.from({ length: Simple1DNoise.MAX_VERTICES }, () => random() - 0.5)
  }

  getVal(x: number): number {
    const t = x * this.scale
    const i = Math.floor(t)
    const f = t - i
    const a = f * f * (3 - 2 * f)
    const mask = Simple1DNoise.MAX_VERTICES - 1
    const l = i & mask
    const c = (l + 1) & mask
    return mix(this.table[l], this.table[c], a) * this.amplitude
  }

  getFbm(x: number, levels: number): number {
    let sum = 0
    let n = 0.5
    let v = x
    for (let i = 0; i < levels; i += 1) {
      sum += n * this.getVal(v)
      v *= 2
      n *= 0.5
    }
    return sum
  }
}

export interface BrownianOptions {
  positionFrequency?: number
  rotationFrequency?: number
  positionAmplitude?: number
  rotationAmplitude?: number
  positionScale?: Vec3Tuple
  rotationScale?: Vec3Tuple
  seed?: number
}

/** 复刻版 BrownianMotion：位置/旋转各 3 路 fbm 噪声，矩阵由调用方合成。 */
export class BrownianMotion {
  static readonly FBM_NORM = 1 / 0.75
  positionFrequency: number
  rotationFrequency: number
  positionAmplitude: number
  rotationAmplitude: number
  positionScale: Vec3Tuple
  rotationScale: Vec3Tuple
  position: Vec3Tuple = [0, 0, 0]
  /** 旋转欧拉角（弧度），rotationScale 默认 (1, 1, 0) 即不绕 Z 抖。 */
  euler: Vec3Tuple = [0, 0, 0]
  private readonly times: Float32Array = new Float32Array(6)
  private readonly noise: Simple1DNoise

  constructor(options: BrownianOptions = {}) {
    this.positionFrequency = options.positionFrequency ?? 0.25
    this.rotationFrequency = options.rotationFrequency ?? 0.25
    this.positionAmplitude = options.positionAmplitude ?? 0.3
    this.rotationAmplitude = options.rotationAmplitude ?? 0.003
    this.positionScale = options.positionScale ?? [1, 1, 1]
    this.rotationScale = options.rotationScale ?? [1, 1, 0]
    this.noise = new Simple1DNoise(options.seed)
    const random = options.seed === undefined ? Math.random : mulberry32((options.seed ?? 0) + 7)
    for (let i = 0; i < 6; i += 1) this.times[i] = random() * -1e4
  }

  update(dtSeconds: number): void {
    const dt = dtSeconds === undefined ? 1 / 60 : dtSeconds
    for (let i = 0; i < 3; i += 1) this.times[i] += this.positionFrequency * dt
    for (let i = 0; i < 3; i += 1) {
      this.position[i] =
        this.noise.getFbm(this.times[i], 3) *
        this.positionScale[i] *
        this.positionAmplitude *
        BrownianMotion.FBM_NORM
    }
    for (let i = 0; i < 3; i += 1) this.times[i + 3] += this.rotationFrequency * dt
    for (let i = 0; i < 3; i += 1) {
      this.euler[i] =
        this.noise.getFbm(this.times[i + 3], 3) *
        this.rotationScale[i] *
        this.rotationAmplitude *
        BrownianMotion.FBM_NORM
    }
  }
}

/**
 * 复刻版 SecondOrderDynamics（向量版，鲁棒稳定系数）：
 * k1 = ζ/(πf)；k2 = 1/(2πf)²；k3 = rζ/(2πf)。
 * 宇航员位置用 f=1, ζ=0.65, r=1.3；旋转用 f=1, ζ=0.85, r=1.1。
 */
export class SecondOrderDynamicsVec3 {
  value: Vec3Tuple
  valueVel: Vec3Tuple = [0, 0, 0]
  private prevTarget: Vec3Tuple
  private readonly k1: number
  private readonly k2: number
  private readonly k3: number
  private readonly w: number
  private readonly z: number
  private readonly d: number
  private k1Stable = 0
  private k2Stable = 0

  constructor(initial: Vec3Tuple, f = 1.5, z = 0.8, r = 2) {
    this.value = [initial[0], initial[1], initial[2]]
    this.prevTarget = [initial[0], initial[1], initial[2]]
    const w = Math.PI * 2 * f
    this.w = w
    this.z = z
    this.d = w * Math.sqrt(Math.abs(z * z - 1))
    this.k1 = z / (Math.PI * f)
    this.k2 = 1 / (w * w)
    this.k3 = (r * z) / w
  }

  private computeStableCoefficients(dt: number): void {
    if (this.w * dt < this.z) {
      this.k1Stable = this.k1
      this.k2Stable = Math.max(this.k2, (dt * dt) / 2 + (dt * this.k1) / 2, dt * this.k1)
    } else {
      const t = Math.exp(-this.z * this.w * dt)
      const r = 2 * t * (this.z <= 1 ? Math.cos(dt * this.d) : Math.cosh(dt * this.d))
      const n = t * t
      const a = dt / (1 + n - r)
      this.k1Stable = (1 - n) * a
      this.k2Stable = dt * a
    }
  }

  update(dt: number, target: Vec3Tuple): void {
    if (dt <= 0) return
    const targetVel: Vec3Tuple = [
      (target[0] - this.prevTarget[0]) / dt,
      (target[1] - this.prevTarget[1]) / dt,
      (target[2] - this.prevTarget[2]) / dt
    ]
    this.prevTarget = [target[0], target[1], target[2]]
    this.computeStableCoefficients(dt)
    for (let i = 0; i < 3; i += 1) {
      this.value[i] += this.valueVel[i] * dt
      this.valueVel[i] +=
        ((target[i] + targetVel[i] * this.k3 - this.value[i] - this.valueVel[i] * this.k1Stable) * dt) /
        this.k2Stable
    }
  }
}

// ---------------------------------------------------------------------------
// 骨骼/根动画采样（G3/G4/G8/G26）
// ---------------------------------------------------------------------------

export interface RootAnimationData {
  positions: Float32Array
  orients: Float32Array
  frameCount: number
}

export interface RootPose {
  position: Vec3Tuple
  quaternion: [number, number, number, number]
}

const quatSlerp = (
  a: [number, number, number, number],
  b: [number, number, number, number],
  t: number
): [number, number, number, number] => {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  let bx = b[0]
  let by = b[1]
  let bz = b[2]
  let bw = b[3]
  if (dot < 0) {
    dot = -dot
    bx = -bx
    by = -by
    bz = -bz
    bw = -bw
  }
  if (dot > 0.9995) {
    const out: [number, number, number, number] = [
      a[0] + t * (bx - a[0]),
      a[1] + t * (by - a[1]),
      a[2] + t * (bz - a[2]),
      a[3] + t * (bw - a[3])
    ]
    const len = Math.hypot(out[0], out[1], out[2], out[3]) || 1
    return [out[0] / len, out[1] / len, out[2] / len, out[3] / len]
  }
  const theta = Math.acos(Math.min(1, dot))
  const sinTheta = Math.sin(theta)
  const wa = Math.sin((1 - t) * theta) / sinTheta
  const wb = Math.sin(t * theta) / sinTheta
  return [
    a[0] * wa + bx * wb,
    a[1] * wa + by * wb,
    a[2] * wa + bz * wb,
    a[3] * wa + bw * wb
  ]
}

/** 在 in/out 动画（100 帧）中按浮点帧号插值位置 + 四元数（复刻版 updateTransforms）。 */
export const sampleRootAnimation = (anim: RootAnimationData, frame: number): RootPose => {
  const max = anim.frameCount - 1
  const clamped = Math.min(Math.max(frame, 0), max)
  const i0 = Math.min(Math.floor(clamped), max)
  const i1 = Math.min(Math.ceil(clamped), max)
  const t = clamped - i0
  return {
    position: [
      mix(anim.positions[i0 * 3], anim.positions[i1 * 3], t),
      mix(anim.positions[i0 * 3 + 1], anim.positions[i1 * 3 + 1], t),
      mix(anim.positions[i0 * 3 + 2], anim.positions[i1 * 3 + 2], t)
    ],
    quaternion: quatSlerp(
      [
        anim.orients[i0 * 4],
        anim.orients[i0 * 4 + 1],
        anim.orients[i0 * 4 + 2],
        anim.orients[i0 * 4 + 3]
      ],
      [
        anim.orients[i1 * 4],
        anim.orients[i1 * 4 + 1],
        anim.orients[i1 * 4 + 2],
        anim.orients[i1 * 4 + 3]
      ],
      t
    )
  }
}

/** 主宇航员根帧号：白隧道用 out-animation，否则 in-animation（cubicIn）。 */
export const rootFrameForRatios = (ratios: GoalRatios): { useOut: boolean; frame: number } => {
  if (ratios.isWhiteTunnelActive) {
    const frame =
      ratios.whiteFrameRatio < 1
        ? fit(ratios.whiteFrameRatio, 0, 1, 0, 79)
        : fit(ratios.astronautDropRatio, 0, 1, 79, 99)
    return { useOut: true, frame }
  }
  return { useOut: false, frame: 100 * ease.cubicIn(ratios.blackTitleRatio) }
}

/** 循环骨骼动画第 1 通道区间与速度（复刻版 updateAnimation）。 */
export const loopChannel1 = (
  ratios: GoalRatios
): { from: number; to: number; speed: number } => {
  if (ratios.astronautDropRatio < 0.5) {
    return { from: 0, to: 89, speed: smoothstep(-0.3, 1, ratios.blackTitleRatio) * 0.75 }
  }
  // v5（2026-12-22 变形修复）：挥手速度 ramp 推迟到混合完成之后
  // （0.97–1）。混合窗内挥手帧须停在起始姿势（≈通道2 终帧 139），
  // 否则慢滚时挥手相位跑远、与过渡姿势相差达 2.6 单位，顶点混合
  // 把手臂/手指拉成飘带。混合完成后加速，wait 段全速挥手。
  return { from: 140, to: 287, speed: fit(ratios.astronautDropRatio, 0.97, 1, 0, 1) }
}

/** 循环骨骼动画第 2 通道浮点帧号（90–139，quartIn）。 */
export const loopChannel2Frame = (ratios: GoalRatios): number =>
  fit(ratios.whiteFrameOutRatio + ratios.astronautDropRatio, 0.9, 2, 90, 139, ease.quartIn)

/**
 * 双通道混合系数（复刻版 u_loopLinearBlend，v5 收窄出口窗）：
 * 原版 0.9–1 与挥手速度 ramp 同窗，靠快速滚过时两姿势接近而不露馅；
 * 本站 v4 拉长停留段后慢滚会长时间停在半混合、挥手相位跑远而拉伸
 * 肢体（2026-12-22 用户录屏 97–98%）。出口窗收窄到 0.9–0.97，
 * 且挥手速度 ramp 推迟到 0.97 后（loopChannel1），混合全程挥手帧
 * 停在起始姿势，与通道2 终帧几乎重合，混合无拉伸。
 */
export const loopLinearBlend = (astronautDropRatio: number): number =>
  fit(astronautDropRatio, 0, 0.1, 0, 1) * fit(astronautDropRatio, 0.9, 0.97, 1, 0)

/** 胸前卡片是否激活（fit(dropRatio, .9, 1, 0, 1, cubicIn) > 0；可见另需 ≥ 0.95）。 */
export const cardActiveAmount = (astronautDropRatio: number): number =>
  fit(astronautDropRatio, 0.9, 1, 0, 1, ease.cubicIn)
