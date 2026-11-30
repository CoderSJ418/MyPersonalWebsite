import { describe, expect, it } from 'vitest'

import {
  HERO_FOV,
  SecondOrderDynamics,
  backOut,
  decideHeroMode,
  dollyCompensation,
  introCameraZ,
  introFovOffset,
  narrowDistanceFactor
} from '@/utils/homeHero3D'

describe('homeHero3D', () => {
  it('backOut: 0 → 0, 1 → 1, 中段过冲 > 1', () => {
    expect(backOut(0)).toBe(0)
    expect(backOut(1)).toBeCloseTo(1, 10)
    expect(backOut(0.5)).toBeGreaterThan(1)
    expect(backOut(0.5)).toBeCloseTo(1.0877, 3)
  })

  it('introCameraZ: t=0/0.3 为 25，t=2.0 及之后为 17.5', () => {
    expect(introCameraZ(0)).toBe(25)
    expect(introCameraZ(0.3)).toBe(25)
    expect(introCameraZ(2.0)).toBe(17.5)
    expect(introCameraZ(3.0)).toBe(17.5)
    expect(introCameraZ(10)).toBe(17.5)
  })

  it('introFovOffset: t=0/0.3 为 100，t=3.0 及之后为 0', () => {
    expect(introFovOffset(0)).toBe(100)
    expect(introFovOffset(0.3)).toBe(100)
    expect(introFovOffset(3.0)).toBe(0)
    expect(introFovOffset(5)).toBe(0)
  })

  it('dollyCompensation: fov 不变时为 0；fov 变宽时为负（相机靠近）、收窄时为正', () => {
    expect(dollyCompensation(17.5, 45, 45)).toBe(0)
    // 旧 fov 45 → 新 fov 145（入场起点 fov 变宽）：补偿为负，相机靠近
    expect(dollyCompensation(25, 45, 145)).toBeLessThan(0)
    expect(dollyCompensation(25, 45, 145)).toBeCloseTo(-21.73, 1)
    // fov 变宽 → 补偿后 z 减小
    expect(17.5 + dollyCompensation(17.5, 45, 60)).toBeLessThan(17.5)
    expect(dollyCompensation(25, 145, 45)).toBeGreaterThan(0)
    expect(dollyCompensation(17.5, 35, 45)).toBeLessThan(0)
    expect(dollyCompensation(10, 60, 30)).toBeCloseTo(
      10 * (Math.tan((30 * Math.PI) / 180) / Math.tan((15 * Math.PI) / 180) - 1),
      10
    )
  })

  it('dolly-zoom 入场起点：t=0.3s 时补偿后 z ≈ 3.3（旧=基准 45、新=145）', () => {
    const baseZ = introCameraZ(0.3)
    const fovOffset = introFovOffset(0.3)
    expect(baseZ).toBe(25)
    expect(fovOffset).toBe(100)
    const z = baseZ + dollyCompensation(baseZ, HERO_FOV, HERO_FOV + fovOffset)
    expect(Math.abs(z - 3.3)).toBeLessThan(0.5)
  })

  it('narrowDistanceFactor: 1440×900 为 1，375×812 为 2.2', () => {
    expect(narrowDistanceFactor(1440, 900)).toBe(1)
    expect(narrowDistanceFactor(375, 812)).toBe(2.2)
    expect(narrowDistanceFactor(800, 800)).toBeCloseTo(1.1, 10)
    expect(narrowDistanceFactor(0, 800)).toBe(1)
  })

  it('SecondOrderDynamics: 步进 120 帧后收敛到目标，误差 < 0.01', () => {
    const spring = new SecondOrderDynamics()
    for (let i = 0; i < 120; i++) {
      spring.update(1 / 60, 1)
    }
    expect(Math.abs(spring.current - 1)).toBeLessThan(0.01)
  })

  it('SecondOrderDynamics: dt 钳制在 0.05s 内，大步长不发散', () => {
    const spring = new SecondOrderDynamics()
    for (let i = 0; i < 120; i++) {
      spring.update(1, 1)
    }
    expect(Number.isFinite(spring.current)).toBe(true)
    expect(Math.abs(spring.current - 1)).toBeLessThan(0.01)
  })

  it('decideHeroMode: 无 WebGL → static；减少动态 → reduced；其余 → webgl', () => {
    expect(decideHeroMode({ webglSupported: false, prefersReducedMotion: false })).toBe('static')
    expect(decideHeroMode({ webglSupported: false, prefersReducedMotion: true })).toBe('static')
    expect(decideHeroMode({ webglSupported: true, prefersReducedMotion: true })).toBe('reduced')
    expect(decideHeroMode({ webglSupported: true, prefersReducedMotion: false })).toBe('webgl')
  })
})
