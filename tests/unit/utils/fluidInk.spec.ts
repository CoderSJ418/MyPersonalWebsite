import { describe, expect, it } from 'vitest'
import { fluidGridSize, inkSubtractColor, pointerToUv } from '@/utils/fluidInk'

describe('fluidInk 纯函数', () => {
  it('网格短边固定、长边按宽高比展开并封顶', () => {
    expect(fluidGridSize(4, 96, 256)).toEqual({ width: 256, height: 96 })
    expect(fluidGridSize(1.5, 96, 256)).toEqual({ width: 144, height: 96 })
    expect(fluidGridSize(0.5, 96, 256)).toEqual({ width: 96, height: 192 })
  })

  it('减法墨为 max(bg − 目标色, 0) × 强度', () => {
    const ink = inkSubtractColor([0.941, 0.945, 0.98], [0.102, 0.184, 1], 0.5)
    expect(ink[0]).toBeCloseTo(0.4195, 6)
    expect(ink[1]).toBeCloseTo(0.3805, 6)
    expect(ink[2]).toBe(0)
  })

  it('指针坐标换算到带内 uv 且 y 翻转', () => {
    expect(
      pointerToUv(150, 75, { left: 50, top: 25, width: 200, height: 100 })
    ).toEqual({ u: 0.5, v: 0.5 })
    expect(
      pointerToUv(50, 25, { left: 50, top: 25, width: 200, height: 100 })
    ).toEqual({ u: 0, v: 1 })
  })
})
