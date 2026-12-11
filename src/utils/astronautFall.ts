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
 * - 文案：GoalSection.update（L25313–25501）goal 文案在 blackFrameIn
 *   完成时 visibility:hidden；HomeGoalSectionTunnelTitle.update
 *   （L25238–25306）隧道标题 scale 1→12 + 淡出。
 *
 * 与复刻版不同的站内适配（见 IMPL-LOG §4）：
 * - 不搬 ScrollManager 接管（交接单 §8.2 已定）：ranges 用原生滚动实现，
 *   offsetY = vh − sectionRect.top；跑道为 4200vh 的 DOM 高度。
 * - 复刻版的 DOM 帧（#home-goal-image-in/out）本站没有：帧高取虚拟值
 *   0.5vh（用于 FOV 公式与像素换算），相机视口偏移的帧居中分量取 0
 *   （帧视为视口居中），只保留出场推出分量 extraCameraViewportOffsetY。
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
  sineInOut: (t: number): number => 0.5 * (1 - Math.cos(Math.PI * t)),
  backInOut: (t: number): number => {
    const c = 2.5949095
    const u = t * 2
    return u < 1
      ? 0.5 * u * u * ((c + 1) * u - c)
      : 0.5 * ((u - 2) * (u - 2) * ((c + 1) * (u - 2) + c) + 2)
  }
}

/** 一阶平滑（tunnelScene 复用；宇航员主运动已改用下面的二阶弹簧）。 */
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

/**
 * 文案淡入窗口（P4-I1：与舞台解耦，防隧道→宇航员边界两段文案重叠）：
 * 宇航员文案在段顶进入视口后半屏内淡入——段顶 ≤ 0.5vh 时 1，≥ 0.75vh
 * 时 0；与隧道文案的淡出窗口在隧道底 = 宇航员顶（0 间隙）处衔接。
 */
export const astronautCopyOpacityForRect = (
  rectTop: number,
  viewportHeight: number
): number => {
  if (viewportHeight <= 0) return 0
  return clamp01((viewportHeight * 0.75 - rectTop) / (viewportHeight * 0.25))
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
/** 虚拟帧高（复刻版 #home-goal-image-in/out 的站内替代值，见文件头）。 */
export const GOAL_FRAME_HEIGHT_VH = 0.5
/** 窄屏判定阈值（宽高比）：低于它即竖屏手机，相机拉远用。 */
export const NARROW_SCREEN_ASPECT = 0.7
/** 窄屏宇航员缩放：0.75，配合拉远的相机让模型不贴满左右边。 */
export const NARROW_ASTRONAUT_SCALE = 0.75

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
}

/**
 * 9 段 ranges 的像素换算（复刻版 GoalSectionRanges.resize 的站内版）：
 * baseY = 段顶 − vh；blackFrameShow = (vh + 帧高)/2；astronautDrop =
 * (vh + 帧高)/2 + vh；权重段合计 c = 段高 − 帧高/2…按公式 c = 段高 + vh
 * − (vh+帧高)/2 − (vh+帧高)/2 = 段高 − 帧高；astronautWait = 段底之
 * 下的内容高度（页脚高）。offsetY = scrollY − baseY = vh − rect.top。
 */
export const computeGoalRanges = (
  sectionHeight: number,
  viewportHeight: number,
  belowHeight: number
): GoalRanges => {
  const vh = Math.max(0, viewportHeight)
  const frameHeight = GOAL_FRAME_HEIGHT_VH * vh
  const blackFrameShow = ((vh + frameHeight) * 0.5)
  const astronautDropCount = ((vh + frameHeight) * 0.5) + vh
  const weightedTotal = Math.max(0, sectionHeight - frameHeight)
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
  return { total: cursor, items, viewportHeight: vh }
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

/** 舞台背景：黑标题/黑隧道黑；白隧道白（掉落完成前）→黑；其余黑。 */
export const goalBackgroundColor = (ratios: GoalRatios): string => {
  if (ratios.isWhiteTunnelActive) return ratios.astronautDropRatio < 1 ? '#ffffff' : '#000000'
  return '#000000'
}

/** % 读数（G14 有意偏差：复刻版无，个人站保留）：9 段总进度。 */
export const goalReadout = (ranges: GoalRanges, offsetY: number): number =>
  Math.round(saturate(ranges.total > 0 ? offsetY / ranges.total : 0) * 100)

// ---------------------------------------------------------------------------
// 文案（G12/G13）
// ---------------------------------------------------------------------------

/** goal 文案可见：blackFrameIn 完成（E=1）即隐藏；掉落完成也隐藏。 */
export const goalCopyVisible = (ratios: GoalRatios): boolean =>
  ratios.blackFrameInRatio < 1 && ratios.astronautDropRatio < 1

/**
 * goal 文案变换原点（容器百分比）：文案块（左上 max-w-2xl，桌面
 * 1440×900 下约 x 40–712、y 40–245）中心约在容器 26% / 16% 处。
 * 缩放/旋转必须绕这个锚点做——绕容器中心（默认 50% / 50%）会把
 * 左上角文案甩出画外（2026-12-11 独立验证：%3 时标题 y=−224、
 * %5 时 y=−561，opacity=1 却不可读）。
 */
export const GOAL_COPY_ORIGIN = { x: 26, y: 16 } as const
export const GOAL_COPY_TRANSFORM_ORIGIN = `${GOAL_COPY_ORIGIN.x}% ${GOAL_COPY_ORIGIN.y}%`

/**
 * goal 文案帧内缩放/旋转/平移（复刻版 GoalSection.update）：
 * scale = mix(1, G/min(帧边), E)，rotate = E×0.4，且变换带平移
 * 锚点——复刻版 `translate3d(N, he+le) scale(p) rotate(f)
 * translate3d(-N+gE, -he+vE)`（transformOrigin 0 0）把文案绕
 * 视口/帧中心缩放进平板帧位置，E=1 时才 visibility:hidden，
 * 全程保持可见。本站无 DOM 帧，锚点取文案块中心
 * （GOAL_COPY_ORIGIN），平移随 E 把锚点送到视口中心
 * （translate 单位为容器百分比：终值 50−26=24 / 50−16=34），
 * 绕锚点缩放/旋转，文案在 blackFrameIn 全程留在画内。
 * 复刻版帧 #home-goal-image-in 在 1440×900 下约 685×478px，
 * G=1698，scale 公式终值约 3.55；本站无帧画面里 3.55 倍读作
 * 文字炸开，故终值收敛为 2.0（有意收敛，见日志），旋转
 * 0.4rad 按复刻版保留。E=1 时文案由 goalCopyVisible 隐藏。
 */
export const goalCopyTransform = (
  blackFrameInRatio: number
): { scale: number; rotate: number; translateX: number; translateY: number } => {
  const e = saturate(blackFrameInRatio)
  return {
    scale: mix(1, 2.0, e),
    rotate: e * 0.4,
    translateX: mix(0, 50 - GOAL_COPY_ORIGIN.x, e),
    translateY: mix(0, 50 - GOAL_COPY_ORIGIN.y, e)
  }
}

/** 隧道标题（复刻版 HomeGoalSectionTunnelTitle.update）：仅 blackTitle 段内可见。 */
export const tunnelTitleTransform = (
  blackTitleRatio: number
): { ratio: number; visible: boolean; scale: number; opacity: number; spread: number } => {
  const r = fit(blackTitleRatio, 0.25, 1, 0, 1)
  const scale =
    fit(r, 0.5, 1, 1, 12, ease.cubicIn) * fit(r, 0, 0.15, 0.85, 1, ease.cubicOut)
  const opacity = fit(r, 0.9, 1, 1, 0) * fit(r, 0, 0.05, 0, 1)
  const spread = fit(r, 0.4, 0.6, 0, 1, ease.cubicInOut)
  return { ratio: r, visible: r > 0 && r < 1, scale, opacity, spread }
}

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
  return { from: 140, to: 287, speed: fit(ratios.astronautDropRatio, 0.9, 1, 0, 1) }
}

/** 循环骨骼动画第 2 通道浮点帧号（90–139，quartIn）。 */
export const loopChannel2Frame = (ratios: GoalRatios): number =>
  fit(ratios.whiteFrameOutRatio + ratios.astronautDropRatio, 0.9, 2, 90, 139, ease.quartIn)

/** 双通道混合系数（复刻版 u_loopLinearBlend）。 */
export const loopLinearBlend = (astronautDropRatio: number): number =>
  fit(astronautDropRatio, 0, 0.1, 0, 1) * fit(astronautDropRatio, 0.9, 1, 1, 0)

/** 胸前卡片是否激活（fit(dropRatio, .9, 1, 0, 1, cubicIn) > 0；可见另需 ≥ 0.95）。 */
export const cardActiveAmount = (astronautDropRatio: number): number =>
  fit(astronautDropRatio, 0.9, 1, 0, 1, ease.cubicIn)
