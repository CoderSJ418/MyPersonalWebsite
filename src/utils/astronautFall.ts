/**
 * astronautFall — 宇航员滚动掉落的纯姿态映射（Lusion 手法移植，不搬资产）
 *
 * 手法来源：滚动进度驱动位置与姿态（Lusion About 页的滚动驱动思路，
 * 见 ~/workspace/research/lusion-modules-for-personal-site.md M9）；
 * 不用滚动劫持（M3 明确不搬），只读原生滚动位置。
 *
 * 本文件是纯函数，不依赖 Vue / three，方便单测。
 * 坐标系：相机在 z ≈ 5.2、fov 42°，视口内可见高约 4 个世界单位，
 * 所以 y 从 +2.6（画外上方）落到 -2.6（画外下方）。
 */

export interface AstronautPose {
  /** 水平漂移（世界单位） */
  x: number
  /** 下落高度（世界单位），+2.6 顶部 → -2.6 底部 */
  y: number
  /** 绕 z 轴翻转（弧度）：全程翻两圈 */
  rotationZ: number
  /** 绕 y 轴摆动（弧度） */
  rotationY: number
  /** 固定前倾（弧度） */
  rotationX: number
}

export const FALL_TOP_Y = 2.6
export const FALL_BOTTOM_Y = -2.6
/** 全程翻转圈数 */
export const TUMBLE_TURNS = 2
/**
 * 窄屏判定阈值（宽高比）：低于它即竖屏手机。桌面相机半高 2.0、半宽由
 * 宽高比决定；竖屏时相机已拉远（useAstronautFall.onResize），文字区
 * 占满全宽，宇航员下落路径必然穿过文字区，故改走窄屏映射。
 */
export const NARROW_SCREEN_ASPECT = 0.7
/** 窄屏宇航员缩放：0.75 让翻转时的竖向半幅从 0.95 降到 0.71，配合下移让出文字区。 */
export const NARROW_ASTRONAUT_SCALE = 0.75

export const clamp01 = (value: number): number =>
  value <= 0 ? 0 : value >= 1 ? 1 : value

/**
 * 段内滚动进度：0 = 该段刚进入视口底部，1 = 该段已完全滚过视口顶部。
 * 用 section 的 getBoundingClientRect().top 与自身高度算，不依赖页面总高。
 */
export const sectionScrollProgress = (
  sectionTop: number,
  sectionHeight: number,
  viewportHeight: number
): number => {
  if (sectionHeight <= 0 || viewportHeight <= 0) return 0
  return clamp01((viewportHeight - sectionTop) / (viewportHeight + sectionHeight))
}

/** 滚动进度 → 宇航员姿态：下落 + 翻转 + 左右漂移，可逆（滚回即升回）。 */
export const astronautPose = (progress: number): AstronautPose => {
  const p = clamp01(progress)
  return {
    x: Math.sin(p * Math.PI * 2) * 0.5,
    y: FALL_TOP_Y + (FALL_BOTTOM_Y - FALL_TOP_Y) * p,
    rotationZ: p * Math.PI * 2 * TUMBLE_TURNS,
    rotationY: Math.sin(p * Math.PI) * 0.6,
    rotationX: 0.3
  }
}

/** 一阶平滑（Lusion SecondOrderDynamics 的极简替代）：每帧向目标靠近。 */
export const dampProgress = (current: number, target: number, factor = 0.12): number =>
  current + (target - current) * factor

/** 舞台淡入淡出窗口（视口高倍数）：淡入/淡出各用半屏滚动距离完成。 */
export const STAGE_FADE_VH = 0.5

/**
 * 舞台不透明度（纯函数，useAstronautFall.updateStageOpacity 的本体）：
 * 段顶进入视口后半屏内淡入；段底进入视口后半屏内淡出；低于 10% 直接归零。
 *
 * 根因（2026-12-01 页底 13.8% 淡影）：旧退出式是
 * `exit = clamp01((rect.bottom - vh*0.5) / (vh*0.5))`，零点在
 * rect.bottom = 0.5vh；但滚到底时段底只能到 rect.bottom = vh − 页脚高
 * （1440×900 下页脚约 388px，rect.bottom ≈ 512px > 450px），零点根本
 * 到不了，exit 算出 (512−450)/450 ≈ 0.138，高过 10% 死区，标题淡影
 * 就残留在页脚上方。新式把退出窗口整体上移半屏：
 * `exit = clamp01((rect.bottom - vh) / (vh*0.5))`，零点在
 * rect.bottom = vh（段底贴到视口底边），淡出时长仍是 0.5vh 滚动距离；
 * 滚到底时 rect.bottom = vh − 页脚高 < vh 恒成立，与页脚多高无关，
 * 不透明度必归零。淡出窗口对应段进度约 0.58–0.84，模型中心已落到
 * 视口中部以下（见单测），收尾路径与顶部副标题带无交集，故不改
 * narrowFallY / astronautPose、不动 DEFECT-2 底衬。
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
 * 文案不透明度（P4-I1：与舞台解耦，防隧道→宇航员边界两段文案重叠）：
 * 宇航员文案在段顶进入视口后半屏内淡入——段顶 ≤ 0.5vh 时 1，≥ 0.75vh
 * 时 0；与隧道文案的淡出窗口（rectBottom ≥ vh 时 1，≤ 0.75vh 时 0）
 * 在隧道底 = 宇航员顶（0 间隙）处恰好衔接：同一时刻最多一段文案
 * 的 opacity > 0，3D 舞台交叉本身保留。
 */
export const astronautCopyOpacityForRect = (
  rectTop: number,
  viewportHeight: number
): number => {
  if (viewportHeight <= 0) return 0
  return clamp01((viewportHeight * 0.75 - rectTop) / (viewportHeight * 0.25))
}

/**
 * 窄屏下落映射：只改 y，不改翻转与漂移，起/落端点与桌面一致（2.6 → -2.6）。
 *
 * 形状是线性 + 一个只在起中段隆起的凸包：`0.8·sin(πp)·(1−p)²`，
 * 起段快落（p=0.28 时已到 y≈−0.5，顶部余量约 60px）、中段缓落、
 * 尾段凸包收尽后恢复线性下落。实测 390×844：p=0.25/0.5/0.72 三帧
 * 宇航员顶部都在文字底边（约 335px）之下、底部都在提示行（约 792px）
 * 之上；g(p) 在 [0,1] 上严格递增（最小斜率约 0.2），下落全程单调、
 * 不会中途回升。桌面与减少动态以外的进度一律不用它。
 */
export const narrowFallY = (progress: number): number => {
  const p = clamp01(progress)
  const eased = p + 0.8 * Math.sin(Math.PI * p) * (1 - p) * (1 - p)
  return FALL_TOP_Y + (FALL_BOTTOM_Y - FALL_TOP_Y) * eased
}
