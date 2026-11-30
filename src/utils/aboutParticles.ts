/**
 * aboutParticles — About 粒子地形纯函数（M9）
 *
 * Lusion About 页是 512×512 FBO 两段 post effect + rock 实例化 + person /
 * terrain 模型（交接单 §4.5/§8.4），模型与 post 管线一件不能搬。本站候选是
 * 程序化高度场点云：x/z 网格 + 正弦叠加高度函数，颜色按高度在品牌蓝
 * #2563EB → 浅色之间映射；几何、颜色、点数全部由本文件纯函数决定，组件
 * 只负责 three.js 渲染与生命周期。
 *
 * 全局参数（交接单 §3 / §2.1，复用本站 useRenderQuality）：
 * - DPR 上限 1.5、像素预算 2560×1440（`@/utils/renderQuality`）
 * - 点数档位：桌面约 2000 点、低端设备减半（`LOW_END_PARTICLE_SCALE = 0.5`）
 * - 标题滚动映射 `u_scrollRatio = fit(t.ratio, -.75, .75, 0, 1)`（§4.5，
 *   L29649）：本站不做原版字符顶点动画，只用它驱动粒子群的轻微起伏。
 */

/** 品牌蓝（低处）#2563EB */
export const PARTICLE_COLOR_LOW: [number, number, number] = [0x25 / 255, 0x63 / 255, 0xeb / 255]
/** 浅色（高处）#DBEAFE */
export const PARTICLE_COLOR_HIGH: [number, number, number] = [0xdb / 255, 0xea / 255, 0xfe / 255]

/** 地形半边长（世界单位） */
export const TERRAIN_SIZE = 12
/** 桌面档点数（约 2000 点） */
export const PARTICLE_COUNT_DESKTOP = 2000
/** 低端档点数（减半，复用 renderQuality 的 0.5 系数） */
export const PARTICLE_COUNT_LOW_END = 1000

/**
 * 高度函数：三组正弦叠加，确定性、无随机种子。
 * 振幅之和为 1.6 + 0.9 + 0.5 = 3.0，故返回值恒在 [-3, 3] 内。
 */
export const heightAt = (x: number, z: number): number =>
  1.6 * Math.sin(x * 0.55) * Math.cos(z * 0.45) +
  0.9 * Math.sin((x + z) * 0.35) +
  0.5 * Math.cos(x * 0.9 - z * 0.6)

/** 高度场的理论上下界（振幅之和） */
export const HEIGHT_MIN = -3
export const HEIGHT_MAX = 3

/** 高度归一化到 0..1（越界钳制） */
export const normalizeHeight = (h: number): number =>
  Math.min(1, Math.max(0, (h - HEIGHT_MIN) / (HEIGHT_MAX - HEIGHT_MIN)))

const lerpChannel = (a: number, b: number, t: number): number => a + (b - a) * t

const toHexByte = (v: number): string =>
  Math.round(Math.min(1, Math.max(0, v)) * 255)
    .toString(16)
    .padStart(2, '0')

/**
 * 按高度取色：低处品牌蓝 → 高处浅色，线性插值。
 * 返回 `#rrggbb` 小写十六进制串。
 */
export const colorForHeight = (h: number): string => {
  const t = normalizeHeight(h)
  const r = lerpChannel(PARTICLE_COLOR_LOW[0], PARTICLE_COLOR_HIGH[0], t)
  const g = lerpChannel(PARTICLE_COLOR_LOW[1], PARTICLE_COLOR_HIGH[1], t)
  const b = lerpChannel(PARTICLE_COLOR_LOW[2], PARTICLE_COLOR_HIGH[2], t)
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`
}

/** 点数档位：低端设备减半，其余桌面档。 */
export const particleCountFor = (isLowEnd: boolean): number =>
  isLowEnd ? PARTICLE_COUNT_LOW_END : PARTICLE_COUNT_DESKTOP

export interface TerrainPoints {
  positions: Float32Array
  colors: Float32Array
}

/**
 * 生成高度场点云：count 个点按行列均匀铺在 [-SIZE/2, SIZE/2]² 网格上，
 * y 取 heightAt，颜色取 colorForHeight。行列数取 sqrt(count) 的平方根
 * 向上取整，多余点丢弃，保证点数恰好为 count（除非 count <= 0）。
 */
export const buildTerrainPoints = (count: number): TerrainPoints => {
  const safeCount = Math.max(0, Math.floor(count))
  const positions = new Float32Array(safeCount * 3)
  const colors = new Float32Array(safeCount * 3)
  if (safeCount === 0) return { positions, colors }
  const cols = Math.ceil(Math.sqrt(safeCount))
  const rows = Math.ceil(safeCount / cols)
  const stepX = cols > 1 ? TERRAIN_SIZE / (cols - 1) : 0
  const stepZ = rows > 1 ? TERRAIN_SIZE / (rows - 1) : 0
  let i = 0
  for (let r = 0; r < rows && i < safeCount; r++) {
    for (let c = 0; c < cols && i < safeCount; c++) {
      const x = -TERRAIN_SIZE / 2 + c * stepX
      const z = -TERRAIN_SIZE / 2 + r * stepZ
      const h = heightAt(x, z)
      const t = normalizeHeight(h)
      positions[i * 3] = x
      positions[i * 3 + 1] = h
      positions[i * 3 + 2] = z
      colors[i * 3] = lerpChannel(PARTICLE_COLOR_LOW[0], PARTICLE_COLOR_HIGH[0], t)
      colors[i * 3 + 1] = lerpChannel(PARTICLE_COLOR_LOW[1], PARTICLE_COLOR_HIGH[1], t)
      colors[i * 3 + 2] = lerpChannel(PARTICLE_COLOR_LOW[2], PARTICLE_COLOR_HIGH[2], t)
      i++
    }
  }
  return { positions, colors }
}

/**
 * 滚动比映射（交接单 §4.5，L29649）：`fit(t.ratio, -.75, .75, 0, 1)`，
 * 越界钳制到 [0, 1]。本站用它把面板在视口中的位置映射为粒子群起伏量。
 */
export const mapScrollRatio = (ratio: number): number =>
  Math.min(1, Math.max(0, (ratio + 0.75) / 1.5))
