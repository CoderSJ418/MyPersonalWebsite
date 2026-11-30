import { describe, expect, it } from 'vitest'

import {
  astronautPose,
  clamp01,
  dampProgress,
  narrowFallY,
  NARROW_ASTRONAUT_SCALE,
  sectionScrollProgress
} from '@/utils/astronautFall'

describe('astronautFall (Lusion M9 手法移植)', () => {
  it('clamps progress to [0, 1]', () => {
    expect(clamp01(-0.5)).toBe(0)
    expect(clamp01(1.5)).toBe(1)
    expect(clamp01(0.4)).toBe(0.4)
  })

  it('is 0 when the section just touches the viewport bottom', () => {
    expect(sectionScrollProgress(800, 2000, 800)).toBe(0)
  })

  it('is 1 when the section has fully scrolled past', () => {
    expect(sectionScrollProgress(-2000, 2000, 800)).toBe(1)
  })

  it('is 0.5 halfway through the runway', () => {
    expect(sectionScrollProgress(-600, 2000, 800)).toBeCloseTo(0.5)
  })

  it('falls from top to bottom and tumbles two full turns', () => {
    const start = astronautPose(0)
    const end = astronautPose(1)
    expect(start.y).toBeGreaterThan(end.y)
    expect(start.rotationZ).toBe(0)
    expect(end.rotationZ).toBeCloseTo(Math.PI * 4)
    expect(astronautPose(0.5).y).toBeCloseTo(0)
  })

  it('returns to the start when scrolled back (reversible)', () => {
    expect(astronautPose(0)).toEqual(astronautPose(0))
    expect(astronautPose(0.25).y).toBeGreaterThan(astronautPose(0.75).y)
  })

  it('damps toward the target without overshooting', () => {
    const next = dampProgress(0, 1)
    expect(next).toBeGreaterThan(0)
    expect(next).toBeLessThan(1)
    expect(dampProgress(1, 1)).toBe(1)
  })

  it('narrowFallY keeps the same endpoints as the desktop fall', () => {
    expect(narrowFallY(0)).toBeCloseTo(2.6)
    expect(narrowFallY(1)).toBeCloseTo(-2.6)
  })

  it('narrowFallY drops faster early so the astronaut clears the mobile text block', () => {
    // 390×844：文字底边约世界 y=0.6，宇航员竖向半幅 0.95×0.75；
    // 起/中/尾三帧顶部都须在文字底边之下（y + 半幅 < 0.6 - 0.15 余量）。
    const halfExtent = 0.95 * NARROW_ASTRONAUT_SCALE
    for (const p of [0.25, 0.28, 0.5, 0.72, 0.75]) {
      expect(narrowFallY(p) + halfExtent).toBeLessThan(0.45)
    }
    expect(narrowFallY(0.28)).toBeLessThan(astronautPose(0.28).y)
  })

  it('narrowFallY never rises mid-fall and keeps the astronaut off the bottom hint row', () => {
    let previous = narrowFallY(0)
    for (let i = 1; i <= 100; i += 1) {
      const current = narrowFallY(i / 100)
      expect(current).toBeLessThan(previous)
      previous = current
    }
    // 底部提示行顶边约世界 y=-2.56，尾帧底部须在其上（y - 半幅 > -2.45）。
    const halfExtent = 0.95 * NARROW_ASTRONAUT_SCALE
    for (const p of [0.5, 0.72, 0.75]) {
      expect(narrowFallY(p) - halfExtent).toBeGreaterThan(-2.45)
    }
  })
})
