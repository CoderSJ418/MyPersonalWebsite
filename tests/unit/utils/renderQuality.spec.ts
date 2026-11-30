import { afterEach, describe, expect, it } from 'vitest'

import {
  MAX_PIXEL_COUNT,
  clampPixelRatioToBudget,
  resolveBasePixelRatio,
  resolveCanvasPixelRatio,
  resolveParticleScale
} from '@/utils/renderQuality'

const setDevicePixelRatio = (value: number) => {
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value })
}

describe('renderQuality (Lusion M15)', () => {
  afterEach(() => {
    setDevicePixelRatio(1)
  })

  it('caps DPR at 1.5 by default', () => {
    setDevicePixelRatio(3)
    expect(resolveBasePixelRatio()).toBe(1.5)
    setDevicePixelRatio(2)
    expect(resolveBasePixelRatio()).toBe(1.5)
    setDevicePixelRatio(1.25)
    expect(resolveBasePixelRatio()).toBe(1.25)
    setDevicePixelRatio(1)
    expect(resolveBasePixelRatio()).toBe(1)
  })

  it('drops low-end devices to DPR 1', () => {
    setDevicePixelRatio(3)
    expect(resolveBasePixelRatio({ isLowEnd: true })).toBe(1)
  })

  it('only widens the cap to 2 when allowHighEnd is explicit', () => {
    setDevicePixelRatio(3)
    expect(resolveBasePixelRatio({ allowHighEnd: true })).toBe(2)
    expect(resolveBasePixelRatio({ allowHighEnd: false })).toBe(1.5)
    setDevicePixelRatio(1.5)
    expect(resolveBasePixelRatio({ allowHighEnd: true })).toBe(1.5)
  })

  it('keeps the ratio when the frame fits the 2560x1440 budget', () => {
    expect(clampPixelRatioToBudget(1280, 800, 1.5)).toBe(1.5)
    expect(clampPixelRatioToBudget(1920, 1080, 1)).toBe(1)
  })

  it('scales the ratio down so 1920x1080 lands exactly on the budget', () => {
    // 1920 * 1080 * 1.5^2 = 4,665,600 > 3,686,400；降到 4/3 后恰为 2560x1440
    const ratio = clampPixelRatioToBudget(1920, 1080, 1.5)
    expect(ratio).toBeCloseTo(4 / 3, 5)
    expect(1920 * ratio * (1080 * ratio)).toBeCloseTo(MAX_PIXEL_COUNT, 0)
  })

  it('scales the ratio down to 1 for a 2560x1440 frame', () => {
    const ratio = clampPixelRatioToBudget(2560, 1440, 1.5)
    expect(ratio).toBeCloseTo(1, 5)
    expect(2560 * ratio * (1440 * ratio)).toBeCloseTo(MAX_PIXEL_COUNT, 0)
  })

  it('resolves the full policy: base cap first, then the pixel budget', () => {
    setDevicePixelRatio(3)
    expect(resolveCanvasPixelRatio(1280, 800)).toBe(1.5)
    expect(resolveCanvasPixelRatio(2560, 1440)).toBeCloseTo(1, 5)
    expect(resolveCanvasPixelRatio(1280, 800, { isLowEnd: true })).toBe(1)
    expect(resolveCanvasPixelRatio(1920, 1080, { allowHighEnd: true })).toBeCloseTo(4 / 3, 5)
  })

  it('leaves degenerate sizes and ratios untouched', () => {
    expect(clampPixelRatioToBudget(0, 800, 1.5)).toBe(1.5)
    expect(clampPixelRatioToBudget(1280, 0, 1.5)).toBe(1.5)
    expect(clampPixelRatioToBudget(1280, 800, 0)).toBe(0)
  })

  it('halves the particle count on low-end devices', () => {
    expect(resolveParticleScale({ isLowEnd: true })).toBe(0.5)
    expect(resolveParticleScale({ isLowEnd: false })).toBe(1)
    expect(resolveParticleScale({})).toBe(1)
  })
})
