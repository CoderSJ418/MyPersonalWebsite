/**
 * renderQuality — Lusion M15 响应式与性能策略的本站实现
 *
 * 移植自 Lusion numeric-ledger §1（只借策略，不借资产与文字）：
 * - DPR 上限：`DPR = Math.min(1.5, devicePixelRatio)`（2024 年的取舍；
 *   2026 年高端机可放宽到 2，但默认不放宽，见 `allowHighEnd`）
 * - 渲染像素上限：`MAX_PIXEL_COUNT = 2560 * 1440`，超出按比例降 DPR
 * - 移动端分界：`MOBILE_WIDTH = 812`（小屏档位信号，供移动端变体策略用）
 *
 * 本文件是纯函数，不依赖 Vue，方便单测；Vue 组件请用 `useRenderQuality`。
 */

export const MAX_DEVICE_PIXEL_RATIO = 1.5
export const MAX_DEVICE_PIXEL_RATIO_HIGH_END = 2
export const LOW_END_DEVICE_PIXEL_RATIO = 1
export const MAX_PIXEL_COUNT = 2560 * 1440
export const MOBILE_WIDTH = 812
export const LOW_END_PARTICLE_SCALE = 0.5

export interface RenderQualityOptions {
  /** 低端设备：DPR 进一步降到 1（默认 false） */
  isLowEnd?: boolean
  /**
   * 高端机放宽：DPR 上限从 1.5 放到 2。
   * 默认 false——Lusion 的 1.5 是 2024 年的取舍，原则不变；
   * 只有实测确认高端机有余量时才由调用方显式打开。
   */
  allowHighEnd?: boolean
}

export const getDevicePixelRatio = (): number => {
  if (typeof window === 'undefined') return 1
  return window.devicePixelRatio || 1
}

/** 不含像素预算的基础 DPR 上限：低端机 1，默认 min(dpr, 1.5)，高端放宽 min(dpr, 2)。 */
export const resolveBasePixelRatio = (options: RenderQualityOptions = {}): number => {
  const deviceRatio = getDevicePixelRatio()
  if (options.isLowEnd) return Math.min(deviceRatio, LOW_END_DEVICE_PIXEL_RATIO)
  const cap = options.allowHighEnd ? MAX_DEVICE_PIXEL_RATIO_HIGH_END : MAX_DEVICE_PIXEL_RATIO
  return Math.min(deviceRatio, cap)
}

/**
 * 像素预算钳制：宽×高×ratio² 超过 MAX_PIXEL_COUNT 时按比例降 ratio，
 * 使渲染像素恰好回到预算内；未超预算时原样返回。
 */
export const clampPixelRatioToBudget = (
  width: number,
  height: number,
  ratio: number
): number => {
  if (width <= 0 || height <= 0 || ratio <= 0) return ratio
  const pixels = width * ratio * (height * ratio)
  if (pixels <= MAX_PIXEL_COUNT) return ratio
  return ratio * Math.sqrt(MAX_PIXEL_COUNT / pixels)
}

/** 完整策略：基础 DPR 上限 + 像素预算钳制。渲染器 resize 时调用。 */
export const resolveCanvasPixelRatio = (
  width: number,
  height: number,
  options: RenderQualityOptions = {}
): number => clampPixelRatioToBudget(width, height, resolveBasePixelRatio(options))

/** 粒子数降级系数：低端机减半，其余不变。 */
export const resolveParticleScale = (options: { isLowEnd?: boolean }): number =>
  options.isLowEnd ? LOW_END_PARTICLE_SCALE : 1
