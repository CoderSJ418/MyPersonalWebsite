import { describe, expect, it } from 'vitest'

import {
  SCREEN_PAINT_PARAMS,
  brushRadius,
  brushRadiusInPaintPx,
  dissipatePaintData,
  lowSize,
  maxBrushRadius,
  paintSize,
  shouldDrawBrush,
  stepPaintVelocity
} from '@/utils/screenPaint'

describe('ScreenPaint 参数表（清单 §1.5 defaults）', () => {
  it('照抄源码参数，不做强', () => {
    expect(SCREEN_PAINT_PARAMS.pushStrength).toBe(25)
    expect(SCREEN_PAINT_PARAMS.velocityDissipation).toBe(0.975)
    expect(SCREEN_PAINT_PARAMS.weight1Dissipation).toBe(0.95)
    expect(SCREEN_PAINT_PARAMS.weight2Dissipation).toBe(0.8)
    expect(SCREEN_PAINT_PARAMS.curlScale).toBe(0.02)
    expect(SCREEN_PAINT_PARAMS.curlStrength).toBe(3)
    expect(SCREEN_PAINT_PARAMS.distortionAmount).toBe(3)
    expect(SCREEN_PAINT_PARAMS.distortionMultiplier).toBe(5)
    expect(SCREEN_PAINT_PARAMS.distortionRGBShift).toBe(0.5)
    expect(SCREEN_PAINT_PARAMS.distortionColorMultiplier).toBe(10)
    expect(SCREEN_PAINT_PARAMS.radiusDistanceRange).toBe(100)
  })
})

describe('RT 尺寸（>>2 / >>3，L19222）', () => {
  it('paint 1/4、low 1/8 分辨率', () => {
    expect(paintSize(1440, 900)).toEqual({ width: 360, height: 225 })
    expect(lowSize(1440, 900)).toEqual({ width: 180, height: 112 })
    expect(paintSize(1, 1)).toEqual({ width: 1, height: 1 })
  })
})

describe('笔刷半径随帧间距离（L19235 / L33591）', () => {
  it('maxRadius = max(40, vw/20)', () => {
    expect(maxBrushRadius(1440)).toBe(72)
    expect(maxBrushRadius(1920)).toBe(96)
    expect(maxBrushRadius(390)).toBe(40)
  })

  it('dist 0→0、50→半、≥100→上限', () => {
    expect(brushRadius(0, 1440)).toBe(0)
    expect(brushRadius(50, 1440)).toBe(36)
    expect(brushRadius(100, 1440)).toBe(72)
    expect(brushRadius(500, 1440)).toBe(72)
  })

  it('换算到 paint RT 像素', () => {
    expect(brushRadiusInPaintPx(72, 900, 225)).toBe(18)
    expect(brushRadiusInPaintPx(72, 0, 225)).toBe(0)
  })
})

describe('衰减（按帧 0.975/0.95/0.8）', () => {
  it('速度向零速编码 0.5 衰减、权重向 0 衰减', () => {
    const next = dissipatePaintData({ x: 0.7, y: 0.3, z: 1, w: 1 })
    expect(next.x).toBeCloseTo(0.5 + 0.2 * 0.975, 10)
    expect(next.y).toBeCloseTo(0.5 - 0.2 * 0.975, 10)
    expect(next.z).toBeCloseTo(0.95, 10)
    expect(next.w).toBeCloseTo(0.8, 10)
  })

  it('零速/零权重保持不变，小权重保底步长不粘住', () => {
    expect(dissipatePaintData({ x: 0.5, y: 0.5, z: 0, w: 0 })).toEqual({
      x: 0.5,
      y: 0.5,
      z: 0,
      w: 0
    })
    let data = { x: 0.5, y: 0.5, z: 0.01, w: 0.01 }
    for (let i = 0; i < 60; i += 1) data = dissipatePaintData(data)
    expect(data.z).toBe(0)
    expect(data.w).toBe(0)
  })
})

describe('速度注入惯性（accelerationDissipation 0.8）', () => {
  it('vel = vel×0.8 + (to−from)×dt×0.8', () => {
    const next = stepPaintVelocity({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: -5 }, 1 / 60)
    expect(next.x).toBeCloseTo(10 * (1 / 60) * 0.8, 10)
    expect(next.y).toBeCloseTo(-5 * (1 / 60) * 0.8, 10)
    const decay = stepPaintVelocity({ x: 1, y: 1 }, { x: 0, y: 0 }, { x: 0, y: 0 }, 1 / 60)
    expect(decay).toEqual({ x: 0.8, y: 0.8 })
  })
})

describe('绘制守卫（静止不画/触屏按下/reduced-motion）', () => {
  const base = {
    moved: true,
    isTouchPointer: false,
    pointerDown: false,
    needsMouseDown: false,
    reducedMotion: false,
    scrollDeltaScreens: 0
  }
  it('桌面悬停滑动即画，不需按键', () => {
    expect(shouldDrawBrush(base)).toBe(true)
  })
  it('静止且无滚动不画；滚动本身刷轨迹', () => {
    expect(shouldDrawBrush({ ...base, moved: false })).toBe(false)
    expect(shouldDrawBrush({ ...base, moved: false, scrollDeltaScreens: 0.2 })).toBe(true)
    // offsetRatio=0 段（About/Goal 进框）滚动不刷：调用方传 0
    expect(shouldDrawBrush({ ...base, moved: false, scrollDeltaScreens: 0 })).toBe(false)
  })
  it('触屏须按下拖动才画', () => {
    expect(shouldDrawBrush({ ...base, isTouchPointer: true })).toBe(false)
    expect(
      shouldDrawBrush({ ...base, isTouchPointer: true, pointerDown: true })
    ).toBe(true)
  })
  it('reduced-motion 不注入轨迹', () => {
    expect(shouldDrawBrush({ ...base, reducedMotion: true })).toBe(false)
  })
})
