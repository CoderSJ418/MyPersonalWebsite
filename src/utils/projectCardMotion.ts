/**
 * projectCardMotion — Featured 卡片入场/悬停纯函数（返工第 4 步）
 *
 * 参数来源：INVENTORY-CARDS-MOUSE.md §2/§3（复刻版 bundle 行号见清单）。
 * 本站无深度图（0 张）、封面仅 1 张真图，走清单 §2.6 路线 A（DOM 等价）：
 * - 入场：u_showRatio = fit(showTime,0,1.5,0,1,expoOut) 驱动遮罩盒
 *   70%→100% 居中扩张（clip-path inset 15%→0）与内图 UV 0.75→1
 *   （DOM 内层 scale 1/0.75→1）；归位 C = fit(showTime,0,2,0,1,expoOut)
 *   驱动横移 ±5%vw + 旋转 ∓0.05rad。无 opacity 淡入（原版 alpha 只
 *   来自遮罩 SDF 抗锯齿边）。滚出视口 showTime 清零、再入重播。
 * - 滚动 ripple：u_rippleStrength = min(0.15, easedScrollStrength×0.5)，
 *   easedScrollStrength 以 1−exp(−10dt) 衰减；DOM 用内层 skewX 近似
 *   原版 baseUv.x 横向剪切（偏差见 STEP4-LOG）。
 * - 内图滚动视差（线上对照确认）：下滑时内图相对卡框向下移动、比例
 *   不变无缩放；DOM 用内层 translateY（过扫描层防露边）实现。
 * - 悬停（源码机制，深度图降级）：hoverRatio 1s 线性爬升/回落；
 *   shiftXY 抖动阈值 [0,0.2,0.3]、幅度 0.015 UV；焦点二阶弹簧
 *   (f=1, ζ=0.6, r=2) 跟随指针做分层位移（无深度图时以背景/前景
 *   两层差速近似 12 步景深步进）；zoom 弹簧 (2.2, 0.7, 3) 驱动
 *   UV mix(0.975,1,zoom)；DOF 分区模糊无深度图不做（线上实测亦
 *   未观察到悬停缩放/扭曲/光晕，强度保持克制）。
 * - 页脚：类目行乱码打字（40 字/s、前沿 5 字随机）、标题逐字升起
 *   （domFooterLine2Time += dt×0.8、expoInOut、逐字延迟 cos/20 近似）。
 */

/** 入场 showRatio 时长（s，L22571）。 */
export const SHOW_RATIO_DURATION_S = 1.5
/** 入场归位（横移/旋转）时长（s，L22573）。 */
export const SETTLE_DURATION_S = 2
/** 遮罩盒起始尺寸比例（L22420 mix(0.7,1,u_showRatio)）。 */
export const MASK_START_SCALE = 0.7
/** 内图 UV 起始比例（L22420 mix(0.75,1,u_showRatio)）。 */
export const INNER_UV_START = 0.75
/** 入场横移幅度（视口宽比例，L22574：±5%vw）。 */
export const ENTRANCE_SHIFT_VW = 0.05
/** 入场旋转幅度（rad，L22574：∓0.05）。 */
export const ENTRANCE_ROTATION_RAD = 0.05
/** ripple 强度上限（L22574 min(0.15, …)）。 */
export const RIPPLE_MAX = 0.15
/** easedScrollStrength 衰减系数（L31466：1−exp(−10dt)）。 */
export const SCROLL_STRENGTH_DECAY = 10
/** 内图滚动视差幅度（px，卡中心偏离视口中心半屏时达到；对照标定）。 */
export const INNER_SCROLL_PARALLAX_PX = 22
/** hoverRatio 爬升/回落速率（/s，L22563：±dt 钳制 0..1）。 */
export const HOVER_RATIO_RATE = 1
/** 页脚标题 hoverRatio2 速率（/s，L22522：2.5/s）。 */
export const FOOTER_HOVER_RATE = 2.5
/** shiftXY 抖动触发阈值（L22427）。 */
export const HOVER_SHIFT_THRESHOLDS = [0, 0.2, 0.3] as const
/** shiftXY 最大位移（UV，L22420：uv += u_shiftXY×0.015）。 */
export const HOVER_SHIFT_UV = 0.015
/** 焦点弹簧参数（L22436：SecondOrderDynamics f=1, ζ=0.6, r=2）。 */
export const FOCUS_SPRING = { f: 1, zeta: 0.6, r: 2 } as const
/** zoom 弹簧参数（L22436：f=2.2, ζ=0.7, r=3）。 */
export const ZOOM_SPRING = { f: 2.2, zeta: 0.7, r: 3 } as const
/** 悬停 UV 缩放起点（mix(0.975,1,zoomRatio)，§3.2）。 */
export const HOVER_UV_START = 0.975
/** 深度视差前景最大位移（卡宽比例；由 zMultiplier=0.15h、cameraDepth=5h 估算）。 */
export const DEPTH_PARALLAX_UV = 0.015
/** 乱码打字速率（字/s，L22421 LETTER_PER_SECOND=40）。 */
export const SCRAMBLE_LETTERS_PER_SECOND = 40
/** 乱码前沿随机字数上限（L22423 MAX_RAND_LETTER_COUNT=5）。 */
export const SCRAMBLE_MAX_RAND = 5
/** 标题逐字升起计时速率（domFooterLine2Time += dt×0.8，L22538）。 */
export const TITLE_RISE_RATE = 0.8
/** 标题逐字延迟分母（TEXT_STAGGER=20，L22538）。 */
export const TITLE_STAGGER = 20

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** ease.expoOut（L18615）：1 − 2^(−10t)，t 钳制 0..1。 */
export function expoOut(t: number): number {
  const x = clamp01(t)
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)
}

/** ease.expoInOut（标题逐字升起用）。 */
export function expoInOut(t: number): number {
  const x = clamp01(t)
  if (x === 0 || x === 1) return x
  return x < 0.5
    ? Math.pow(2, 20 * x - 10) / 2
    : (2 - Math.pow(2, -20 * x + 10)) / 2
}

/** fit(v, inMin, inMax, outMin, outMax, ease?)（原版 math.fit 语义）。 */
export function fit(
  value: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number,
  ease?: (t: number) => number
): number {
  const t = clamp01((value - inMin) / (inMax - inMin))
  return outMin + (outMax - outMin) * (ease ? ease(t) : t)
}

/** u_showRatio（L22571）：showTime 0..1.5s expoOut。 */
export function showRatioAt(showTime: number): number {
  return fit(showTime, 0, SHOW_RATIO_DURATION_S, 0, 1, expoOut)
}

/** 归位进度 C（L22573）：showTime 0..2s expoOut。 */
export function settleRatioAt(showTime: number): number {
  return fit(showTime, 0, SETTLE_DURATION_S, 0, 1, expoOut)
}

export interface CardEntranceState {
  showRatio: number
  settleRatio: number
  /** 遮罩盒尺寸比例 0.7→1。 */
  maskScale: number
  /** clip-path inset 百分比（每边 (1−maskScale)/2×100）。 */
  maskInsetPercent: number
  /** 内图 UV 比例 0.75→1。 */
  innerUvScale: number
  /** DOM 内层 scale = 1/innerUvScale（1.333→1）。 */
  innerScale: number
  /** 整卡横移 px（偶数卡 +5%vw 起、奇数卡 −5%vw 起）。 */
  translateXPx: number
  /** 整卡旋转 rad（偶数卡 −0.05 起、奇数卡 +0.05 起）。 */
  rotationRad: number
}

/** 入场三件套（L22571–22574 + L22420 遮罩/UV）。 */
export function cardEntranceState(
  index: number,
  showTime: number,
  viewportWidth: number
): CardEntranceState {
  const showRatio = showRatioAt(showTime)
  const settle = settleRatioAt(showTime)
  const side = (index % 2) - 0.5
  const maskScale = MASK_START_SCALE + (1 - MASK_START_SCALE) * showRatio
  const innerUvScale = INNER_UV_START + (1 - INNER_UV_START) * showRatio
  return {
    showRatio,
    settleRatio: settle,
    maskScale,
    maskInsetPercent: ((1 - maskScale) / 2) * 100,
    innerUvScale,
    innerScale: 1 / innerUvScale,
    translateXPx: (1 - settle) * side * -viewportWidth * ENTRANCE_SHIFT_VW * 2 + 0,
    rotationRad: (1 - settle) * side * ENTRANCE_ROTATION_RAD * 2 + 0
  }
}

/** u_rippleStrength（L22574）：min(0.15, easedScrollStrength×0.5)。 */
export function rippleStrength(easedScrollStrength: number): number {
  return Math.min(RIPPLE_MAX, Math.max(0, easedScrollStrength) * 0.5)
}

/**
 * easedScrollStrength 单步（L31466 原式）：先 += |scrollViewDelta|
 *（本帧滚动屏数），再以 1−exp(−10dt) 向 0 衰减，上限 1。
 */
export function stepScrollStrength(
  current: number,
  scrollDeltaScreens: number,
  dt: number
): number {
  let v = current + Math.abs(scrollDeltaScreens)
  v += (0 - v) * (1 - Math.exp(-SCROLL_STRENGTH_DECAY * Math.max(0, dt)))
  return Math.min(v, 1)
}

/**
 * 内图滚动视差位移（px）：卡中心在视口中心下方（刚露头）时内图上移
 * 预置、下滑卡上行时内图相对卡框向下移动（对照确认方向），中心对齐
 * 时为 0。offsetRatio = (viewportCenter − cardCenter)/viewportHeight。
 */
export function innerScrollParallaxY(offsetRatio: number): number {
  return clamp(offsetRatio, -0.5, 0.5) * 2 * INNER_SCROLL_PARALLAX_PX
}

/** hoverRatio 单步（L22563）：悬停 +dt、离开 −dt，钳制 0..1。 */
export function stepHoverRatio(
  current: number,
  isHover: boolean,
  dt: number,
  rate: number = HOVER_RATIO_RATE
): number {
  return clamp01(current + (isHover ? 1 : -1) * rate * Math.max(0, dt))
}

/**
 * shiftXY 抖动幅度系数（§3.2）：fit(hoverRatio,0,0.6,1,0)——
 * 跨满三档阈值后减半归零。实际 UV 位移再乘 HOVER_SHIFT_UV。
 */
export function hoverShiftAmplitude(hoverRatio: number): number {
  return fit(hoverRatio, 0, 0.6, 1, 0)
}

/** 本帧 hoverRatio 上升是否跨过某个抖动阈值（L22427）。 */
export function crossedShiftThreshold(prev: number, next: number): boolean {
  return HOVER_SHIFT_THRESHOLDS.some((t) => prev < t && next >= t) ||
    (prev === 0 && next > 0)
}

/** 悬停内层 scale（UV mix(0.975,1,zoom) 的 DOM 倒数：1.0256→1）。 */
export function hoverInnerScale(zoomRatio: number): number {
  const uv = HOVER_UV_START + (1 - HOVER_UV_START) * clamp01(zoomRatio)
  return 1 / uv
}

const SCRAMBLE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#%&*+'

/**
 * 类目行乱码打字（L22524–22528）：每秒揭示 40 字，揭示前沿至多
 * 5 个字为随机 ASCII；未揭示部分以空格占位（保持行宽不跳动）。
 * rand 注入便于单测；showTime 为卡片入场计时（秒）。
 */
export function scrambleText(
  text: string,
  showTime: number,
  rand: () => number = Math.random
): string {
  const chars = Array.from(text)
  const revealed = Math.floor(showTime * SCRAMBLE_LETTERS_PER_SECOND)
  if (revealed >= chars.length) return text
  return chars
    .map((ch, i) => {
      if (i < revealed) return ch
      if (i < revealed + SCRAMBLE_MAX_RAND && ch !== ' ') {
        return SCRAMBLE_CHARS[Math.floor(rand() * SCRAMBLE_CHARS.length)] ?? ch
      }
      return ' '
    })
    .join('')
}

/**
 * 标题逐字升起进度（L22538–22541）：domFooterLine2Time 以 0.8/s
 * 计时，每字延迟 cos(phase)/20（phase 取字序相位近似），
 * fit(g,0,1,·,·,expoInOut)。返回 0..1（0=藏在行下、1=到位）。
 */
export function titleCharRise(showTime: number, charIndex: number): number {
  const time = showTime * TITLE_RISE_RATE
  const delay = Math.abs(Math.cos(charIndex * 0.7)) / TITLE_STAGGER
  return fit(time - delay, 0, 1, 0, 1, expoInOut)
}
