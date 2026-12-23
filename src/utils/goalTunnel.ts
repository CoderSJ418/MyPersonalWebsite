/**
 * goalTunnel — 宇航员段隧道/窗口/后期的纯数学层（第 2 步）
 *
 * 来源：复刻版 bundle 美化版（pretty 行号见各函数注释），清单
 * ~/workspace/personal-site-astronaut-replica/v2/INVENTORY.md §2–§4。
 * 本文件 three-free：窗口帧状态（GoalSection.update L25414–25468）、
 * 后期参数（GoalTunnels.syncProperties L25224）、黑隧道参数
 * （GoalBlackTunnel.update L23074–23097）、白隧道/玻璃/背景/粒子
 * 驱动量都在这里算，goalTunnelScene.ts 只负责把数值喂给 GPU。
 */
import {
  cUnMix,
  clamp01,
  ease,
  fit,
  mix,
  saturate,
  smoothstep,
  type GoalFrameGeometry,
  type GoalFrameRect,
  type GoalRanges,
  type GoalRatios
} from '@/utils/astronautFall'

export const GOAL_OFF_WHITE = '#f0f1fa'
export const GOAL_BLACK = '#000000'
export const GOAL_BLUE = '#1a2ffb'
/** u_globalRadius：复刻版解析 CSS --global-border-radius（桌面 20px、移动 10px）。 */
export const goalGlobalRadius = (viewportWidth: number): number => (viewportWidth <= 812 ? 10 : 20)

// ---------------------------------------------------------------------------
// 窗口/框状态（GoalSection.update）
// ---------------------------------------------------------------------------

export interface GoalFrameState {
  /** true=入帧（tablet），false=出帧（desktop）；分支条件 blackTunnel.ratio<1。 */
  isInFrame: boolean
  /** E：入帧 saturate(blackFrameIn.ratio)；出帧 fit(offsetY, whiteFrameOut.from,to,1,0)。 */
  e: number
  /** p = mix(1, 视口对角线/min(帧宽,帧高), E)：孔放大倍数（玻璃 domFrameScale 同值）。 */
  scale: number
  /** f：入 +0.4E / 出 −0.3E（rad）。 */
  rotate: number
  /** g/v：帧心到视口中心的偏移量（相机视口偏移 = (g,v)×(1−E)，孔偏移 = (g,v)×E）。 */
  g: number
  v: number
  cameraOffsetX: number
  cameraOffsetY: number
  /** 当前帧屏幕孔高（喂 FOV 公式 goalTunnels.frameHeight = w.height）。 */
  frameHeight: number
  /** 遮罩 syncRect + update 后的屏幕坐标：u_domXY = (w.left, w.top+K−scroll+u)。 */
  domX: number
  domY: number
  domWidth: number
  domHeight: number
  /** u_dom2Offset = inner 中心 − screen 中心；u_dom2WH = inner 尺寸。 */
  dom2OffsetX: number
  dom2OffsetY: number
  dom2Width: number
  dom2Height: number
  radiusScale: number
  glowRadius: number
  glowUpperBound: number
  glowPow: number
  glowTint: number
  /** 辉光色（hex 插值结果，调用方 setStyle 用）；入帧黑→offWhite，出帧蓝→黑/黑。 */
  glowColorFrom: string
  glowColorTo: string
  glowColorT: number
  /** 遮罩底色：总 ratio C<.5 offWhite，否则黑。 */
  bgColor: string
  visible: boolean
  /** 掉落推出（只作用于 PreUfx 层宇航员的偷换投影）。 */
  extraOffsetX: number
  extraOffsetY: number
  /** 碎玻璃：domFrameHeight/domFrameRotation/domFrameScale/ratio/fragmentScale。 */
  glassFrameHeight: number
  glassRotation: number
  glassScale: number
  glassRatio: number
  glassVisible: boolean
  fragmentScale: number
  /** screenPaintOffsetRatio = 1−E（本站无 ScreenPaint，留接口给下一步背景）。 */
  screenPaintOffsetRatio: number
}

export interface GoalFrameInput {
  viewportWidth: number
  viewportHeight: number
  /** offsetY = scrollY − baseY，baseY = imgIn.top − vh。 */
  offsetY: number
  ranges: GoalRanges
  ratios: GoalRatios
  /** 帧几何（left/top 相对段左上角；段左上角屏幕坐标由 sectionLeft/sectionTop 给）。 */
  geometry: GoalFrameGeometry
  sectionLeft: number
  /** 段顶屏幕坐标（rect.top，可为负）。 */
  sectionTop: number
}

/**
 * GoalSection.update 的帧驱动公式（L25441–25457）原式重实现。
 * 坐标系：w.left/w.top 为文档坐标（段文档顶 = sectionTop+scrollY，
 * scrollY = offsetY + baseY，baseY = imgIn 文档顶 − vh；化简后
 * w.top − scrollY = (w.top 段内偏移 − inScreen.top) + vh − offsetY）。
 */
export const computeGoalFrameState = (input: GoalFrameInput): GoalFrameState => {
  const { viewportWidth: vw, viewportHeight: vh, offsetY, ranges, ratios, geometry } = input
  const blackTunnelRaw = (offsetY - ranges.items.blackTunnel.from) / ranges.items.blackTunnel.count
  const blackFrameShowRaw =
    (offsetY - ranges.items.blackFrameShow.from) / ranges.items.blackFrameShow.count
  const dropCrossRaw =
    (offsetY - ranges.items.whiteFrameBreak.from) /
    (ranges.items.astronautDrop.to - ranges.items.whiteFrameBreak.from)
  const dropRaw =
    (offsetY - ranges.items.astronautDrop.from) / ranges.items.astronautDrop.count
  const totalRatio = saturate(ranges.total > 0 ? offsetY / ranges.total : 0)

  const isInFrame = blackTunnelRaw < 1
  let w: GoalFrameRect
  let inner: GoalFrameRect
  let e: number
  let rotate: number
  let radiusScale: number
  let glowRadius = 0
  let glowUpperBound = 0
  let glowPow = 0
  let glowTint = 0
  let glowColorFrom = GOAL_BLACK
  let glowColorTo = GOAL_BLACK
  let glowColorT = 0
  let u = 0
  let ce = 0

  if (isInFrame) {
    w = geometry.inScreen
    inner = geometry.inInner
    e = saturate((offsetY - ranges.items.blackFrameIn.from) / ranges.items.blackFrameIn.count)
    u = Math.max(0, offsetY - ranges.items.blackFrameIn.from)
    rotate = e * 0.4
    radiusScale = 1
    glowRadius = fit(e, 0, 1, 0.11, -0.5)
    glowUpperBound = fit(e, 0, 1, 0.25, 2)
    glowPow = fit(e, 0, 1, 0.06, 0.3)
    glowColorFrom = GOAL_BLACK
    glowColorTo = GOAL_OFF_WHITE
    glowColorT = e
  } else {
    w = geometry.outScreen
    inner = geometry.outInner
    // xe = −vh/2 − out.top + in.top − out.h/2（文档坐标差，段内偏移等价）。
    const xe = -vh * 0.5 - geometry.outScreen.top + geometry.inScreen.top - geometry.outScreen.height * 0.5
    u = offsetY + xe
    if (dropRaw < 1) u = Math.min(Math.max(u, 0), ranges.items.whiteFrameBreak.to + xe)
    e = fit(offsetY, ranges.items.whiteFrameOut.from, ranges.items.whiteFrameOut.to, 1, 0)
    ce = Math.max(0, offsetY - ranges.items.astronautDrop.from)
    rotate = e * -0.3
    radiusScale = 0
    if (dropCrossRaw < 0) {
      glowTint = 0.8
      glowColorFrom = GOAL_BLACK
      glowColorTo = GOAL_BLACK
      glowColorT = 0
    } else {
      glowRadius = -0.5
      glowUpperBound = fit(dropCrossRaw, 0, 0.15, 0, 0.8)
      glowUpperBound = fit(dropCrossRaw, 0.15, 0.3, glowUpperBound, 2)
      glowPow = fit(dropCrossRaw, 0, 0.1, 0.3, 1)
      glowPow = fit(dropCrossRaw, 0.1, 1, glowPow, 0.2)
      glowTint = 0.5
      let ee = fit(dropCrossRaw, 0, 0.1, 1, 0)
      ee = fit(dropCrossRaw, 0.1, 0.8, ee, 0.85)
      glowColorFrom = GOAL_BLUE
      glowColorTo = GOAL_BLACK
      glowColorT = ee
    }
  }

  const k = vh * 0.2 * (1 - saturate(blackFrameShowRaw))
  const diagonal = Math.hypot(vw, vh)
  const scale = mix(1, diagonal / Math.min(w.width, w.height), e)
  const wLeft = input.sectionLeft + w.left
  const g = dropRaw < 1 ? vw * 0.5 - wLeft - w.width * 0.5 : 0
  // w.top − scrollY = (w.top − inScreen.top) + vh − offsetY（见文件头化简）。
  const wTopMinusScroll = w.top - geometry.inScreen.top + vh - offsetY
  const v = -(wTopMinusScroll + k + w.height * 0.5 - vh * 0.5 + u)
  const visible = e < 1 && dropRaw < 1
  const glassRatio = fit(dropCrossRaw, 0, 1, 0, 1, ease.sineOut)

  return {
    isInFrame,
    e,
    scale,
    rotate,
    g,
    v,
    cameraOffsetX: g * (1 - e),
    cameraOffsetY: v * (1 - e),
    frameHeight: w.height,
    domX: wLeft,
    domY: wTopMinusScroll + k + u,
    domWidth: w.width,
    domHeight: w.height,
    dom2OffsetX: inner.left + inner.width * 0.5 - w.left - w.width * 0.5,
    dom2OffsetY: inner.top + inner.height * 0.5 - w.top - w.height * 0.5,
    dom2Width: inner.width,
    dom2Height: inner.height,
    radiusScale,
    glowRadius,
    glowUpperBound,
    glowPow,
    glowTint,
    glowColorFrom,
    glowColorTo,
    glowColorT,
    bgColor: totalRatio < 0.5 ? GOAL_OFF_WHITE : GOAL_BLACK,
    visible,
    extraOffsetX: -fit(dropCrossRaw, 0, 1, 0, -wLeft - w.width * 0.5 + vw * 0.5, ease.cubicInOut),
    extraOffsetY: -ce,
    glassFrameHeight: geometry.outScreen.height,
    glassRotation: rotate,
    glassScale: scale,
    glassRatio,
    glassVisible: !isInFrame && glassRatio > 0 && ratios.astronautDropRatio < 1,
    fragmentScale: fit(ratios.astronautDropRatio, 0.75, 1, 1, 0),
    screenPaintOffsetRatio: 1 - e
  }
}

// ---------------------------------------------------------------------------
// 后期参数（GoalTunnels.syncProperties L25224 + defaults L17781–17791）
// ---------------------------------------------------------------------------

export interface GoalPostParams {
  bloomAmount: number
  haloStrength: number
  bloomSaturation: number
  clearAlpha: number
  haloWidth: number
  haloRGBShift: number
  haloMaskInner: number
  haloMaskOuter: number
}

export const goalPostParams = (ratios: GoalRatios): GoalPostParams => {
  // v7 色散校准（2026-12-23 线上实测）：原版曲线 halo 峰值 .4 +
  // bloomSaturation 升至 3，在本站隧道反馈画面上把青绿/红推成
  // 纯绿/品红平色块溢出四角。曝光量（bloomAmount）不动，只收
  // 色彩通道：halo 整体 ×.4、RGB shift 减半、saturation 上限
  // 3→1.6，辉光保留但边缘干净。
  let haloStrength =
    ratios.blackFrameInRatio *
    (mix(0, 0.15, ratios.blackTitleRatio) + fit(ratios.blackTunnelRatio, 0.2, 0.4, 0, 0.25))
  haloStrength = fit(ratios.blackTunnelRatio, 0.65, 0.75, haloStrength, 0.08) * 0.4
  const bloomSaturation =
    ratios.blackTunnelRatio < 1 ? fit(ratios.blackTunnelRatio, 0, 0.7, 1, 1.6) : 1
  let bloomAmount: number
  let clearAlpha = 0
  if (ratios.isWhiteTunnelActive) {
    bloomAmount =
      ratios.astronautDropRatio < 1
        ? fit(ratios.whiteFrameRatio, 0, 0.05, 4, 2)
        // v5：原版 wait 段 bloom 0→20 靠 clearAlpha→0 + 白页脚滑入
        // 完成白闪退出；本站舞台不透明 + 白条 clip 退出，bloom 20
        // 只会把画布整幅洗白、宇航员白上白消失（pct95 起白屏实测）。
        // 保持 drop 段量级 2，挥手/贴纸在黑底正常呈现。
        : 2
    haloStrength = 0
    clearAlpha = fit(ratios.whiteTunnelWaitRatio, 0, 0.1, 0.3, 0)
  } else {
    bloomAmount = fit(ratios.blackTitleRatio, 0, 0.25, 30, 6)
  }
  return {
    bloomAmount,
    haloStrength,
    bloomSaturation,
    clearAlpha,
    haloWidth: 0.6,
    haloRGBShift: 0.007,
    haloMaskInner: 0.3,
    haloMaskOuter: 0.5
  }
}

// ---------------------------------------------------------------------------
// 黑隧道参数（GoalBlackTunnel.update L23074–23097）
// ---------------------------------------------------------------------------

export const BLACK_TUNNEL_GRID_SIZE = 20
export const BLACK_TUNNEL_COLOR_1 = ['#0d2b27', '#ba0000', '#00b5a6', '#0099ff']
export const BLACK_TUNNEL_COLOR_2 = ['#8c8c8c', '#008e6b', '#7e7f05', '#ff0000']

export interface BlackTunnelParams {
  containerZ: number
  showRatio: number
  outBloom: [number, number, number]
  transformRatio: number
  color1: string
  color2: string
}

export const blackTunnelParams = (ratios: GoalRatios): BlackTunnelParams => {
  const r = ratios.blackTunnelRatio
  let outZ = fit(r, 0.65, 0.75, 0, 0.2)
  outZ = fit(r, 0.75, 0.85, outZ, 0.15)
  outZ = fit(r, 0.85, 1, outZ, 0.15)
  let outX = fit(r, 0.75, 0.85, 20, 60)
  outX = fit(r, 0.9, 1, outX, 30)
  const t = BLACK_TUNNEL_COLOR_1.length * fit(r, 0.2, 1, 0, 1)
  const index = Math.min(
    BLACK_TUNNEL_COLOR_1.length - 1,
    Math.floor(t) + (t - Math.floor(t) > 0.5 ? 1 : 0)
  )
  return {
    containerZ: -80 * cUnMix(0.2, 0, r),
    showRatio: ratios.isBlackTunnelActive ? ease.expoIn(cUnMix(0, 0.1, r)) : 0,
    outBloom: [outX, 70, outZ],
    transformRatio: fit(r, 0.6, 1, 0, 1, ease.sineIn),
    color1: BLACK_TUNNEL_COLOR_1[index],
    color2: BLACK_TUNNEL_COLOR_2[index]
  }
}

/**
 * 黑隧道推进状态（timeBasedPulseTime/LinearTime，L23085–23091）：
 * offsetZ = (floor(pulse)+cubicInOut(fract))×20 + linear×20 + ratio×200；
 * 返回本帧 Δ(containerZ+offsetZ) 供 GoalTunnelEfx offsetPosition/Rotation。
 */
export class BlackTunnelAdvance {
  pulseTime = 0
  linearTime = 0
  offsetZ = 0
  private containerZ = 0

  update(ratios: GoalRatios, tunnelDeltaTime: number, scrollDirection: number): number {
    const params = blackTunnelParams(ratios)
    let delta = params.containerZ - this.containerZ
    this.containerZ = params.containerZ
    const u = (scrollDirection < 0 ? -1 : 1) * tunnelDeltaTime
    this.pulseTime +=
      u * cUnMix(0.1, 0.3, ratios.blackTunnelRatio) * fit(params.transformRatio, 0, 0.25, 1, 0.5)
    this.linearTime += u * fit(params.transformRatio, 0, 0.25, 1.5, 1)
    const floor = Math.floor(this.pulseTime)
    const next =
      (floor + ease.cubicInOut(this.pulseTime - floor)) * BLACK_TUNNEL_GRID_SIZE +
      this.linearTime * BLACK_TUNNEL_GRID_SIZE +
      ratios.blackTunnelRatio * BLACK_TUNNEL_GRID_SIZE * 10
    delta += next - this.offsetZ
    this.offsetZ = next
    return delta
  }
}

// ---------------------------------------------------------------------------
// 白隧道 / 背景 / 粒子贴纸驱动量
// ---------------------------------------------------------------------------

/** GoalWhiteTunnel.update（L24111–24114）的 Efx 量（dolly 60→0 在 goalDollyZoomOffset）。 */
export const whiteTunnelEfx = (
  whiteTunnelRatio: number,
  prevRatio: number
): { offsetZ: number; offsetRotationZ: number; amount: number } => {
  const t = whiteTunnelRatio - prevRatio
  const clampUnit = (value: number): number => Math.min(1, Math.max(-1, value))
  return {
    offsetZ: clampUnit(-t * fit(whiteTunnelRatio, 0, 0.9, 500, 0, ease.sineOut)),
    offsetRotationZ: clampUnit(-t * fit(whiteTunnelRatio, 0, 0.8, 45, 0, ease.sineOut)),
    amount: fit(whiteTunnelRatio, 0.75, 1, 1, 0)
  }
}

/** GoalTunnelsBackground.update（L24884–24887）。 */
export const earthBackgroundParams = (
  ranges: GoalRanges,
  offsetY: number
): { y: number; scale: number; rotationX: number; visible: boolean } => {
  const show = saturate(
    (offsetY - ranges.items.blackFrameShow.from) / ranges.items.blackFrameShow.count
  )
  const inRatio = saturate(
    (offsetY - ranges.items.blackFrameIn.from) / ranges.items.blackFrameIn.count
  )
  return {
    y: -(10 * (1 - show) + 2.5 + 30 * inRatio),
    scale: fit(inRatio, 0, 0.5, 40, 70),
    rotationX: fit(inRatio, 0, 0.5, 0, -1),
    visible: inRatio < 1
  }
}

/** 钻石/贴纸 activeRatio = fit(wait,0,.2,0,1)（L24958/L25162）。 */
export const waitParticlesActiveRatio = (ratios: GoalRatios): number =>
  fit(ratios.whiteTunnelWaitRatio, 0, 0.2, 0, 1)

/** 反馈 FBO 尺寸：floor(w×.25)×floor(h×.25)（L23076–23078）。 */
export const feedbackSize = (width: number, height: number): { width: number; height: number } => ({
  width: Math.max(1, Math.floor(width * 0.25)),
  height: Math.max(1, Math.floor(height * 0.25))
})

/**
 * 宇航员环境 RT 尺寸：powerTwoFloor(ceil(w×.5/2)×2)（清单 §2.4.2，
 * L23941–23944）。powerTwoFloor 取 ≤ 值的最大 2 的幂。
 */
export const astronautEnvSize = (
  width: number,
  height: number
): { width: number; height: number } => {
  const powerTwoFloor = (value: number): number => {
    const target = Math.ceil((value * 0.5) / 2) * 2
    let size = 1
    while (size * 2 <= target) size *= 2
    return Math.max(2, size)
  }
  return { width: powerTwoFloor(width), height: powerTwoFloor(height) }
}

export { clamp01, smoothstep }
