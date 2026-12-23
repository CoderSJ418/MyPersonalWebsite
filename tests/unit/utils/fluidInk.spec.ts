import { describe, expect, it } from 'vitest'
import {
  fluidGridSize,
  inkEmitterState,
  inkSubtractColor,
  pointerToUv
} from '@/utils/fluidInk'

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

  it('落墨轨迹始终在带内且持续移动（闲置自流）', () => {
    for (let index = 0; index < 3; index += 1) {
      let travelled = 0
      let prev = inkEmitterState(0, index)
      for (let t = 0.5; t <= 60; t += 0.5) {
        const state = inkEmitterState(t, index)
        expect(state.u).toBeGreaterThanOrEqual(0.03)
        expect(state.u).toBeLessThanOrEqual(0.97)
        expect(state.v).toBeGreaterThanOrEqual(0.16)
        expect(state.v).toBeLessThanOrEqual(0.84)
        travelled += Math.hypot(state.u - prev.u, state.v - prev.v)
        prev = state
      }
      // 60 秒内走出多倍带宽的路程，不是原地抖动。
      expect(travelled).toBeGreaterThan(2)
    }
  })

  it('轨迹速度与位置导数一致', () => {
    const dt = 0.001
    for (let index = 0; index < 3; index += 1) {
      const a = inkEmitterState(7.3, index)
      const b = inkEmitterState(7.3 + dt, index)
      expect((b.u - a.u) / dt).toBeCloseTo(a.velocityU, 1)
      expect((b.v - a.v) / dt).toBeCloseTo(a.velocityV, 1)
    }
  })
})
