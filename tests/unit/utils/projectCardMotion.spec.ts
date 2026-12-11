import { describe, expect, it } from 'vitest'

import {
  cardEntranceState,
  crossedShiftThreshold,
  expoOut,
  hoverInnerScale,
  hoverShiftAmplitude,
  innerScrollParallaxY,
  rippleStrength,
  scrambleText,
  showRatioAt,
  stepHoverRatio,
  stepScrollStrength,
  titleCharRise
} from '@/utils/projectCardMotion'

describe('expoOut / showRatio 曲线（L18615 / L22571）', () => {
  it('expoOut 端点与中段', () => {
    expect(expoOut(0)).toBe(0)
    expect(expoOut(1)).toBe(1)
    expect(expoOut(0.5)).toBeCloseTo(1 - Math.pow(2, -5), 10)
    expect(expoOut(-1)).toBe(0)
    expect(expoOut(2)).toBe(1)
  })

  it('showRatio 1.5s expoOut：0.5s 已约 0.90、1.5s 满', () => {
    expect(showRatioAt(0)).toBe(0)
    expect(showRatioAt(0.5)).toBeCloseTo(0.901, 2)
    expect(showRatioAt(1.5)).toBe(1)
    expect(showRatioAt(99)).toBe(1)
  })
})

describe('cardEntranceState 入场三件套', () => {
  it('t=0：遮罩 70%（inset 15%）、内图 UV 0.75（scale 1.333）', () => {
    const e = cardEntranceState(0, 0, 1440)
    expect(e.maskScale).toBeCloseTo(0.7, 10)
    expect(e.maskInsetPercent).toBeCloseTo(15, 10)
    expect(e.innerUvScale).toBeCloseTo(0.75, 10)
    expect(e.innerScale).toBeCloseTo(4 / 3, 10)
  })

  it('偶数卡从 +5%vw / −0.05rad 起，奇数卡镜像', () => {
    const even = cardEntranceState(0, 0, 1440)
    const odd = cardEntranceState(1, 0, 1440)
    expect(even.translateXPx).toBeCloseTo(72, 10)
    expect(even.rotationRad).toBeCloseTo(-0.05, 10)
    expect(odd.translateXPx).toBeCloseTo(-72, 10)
    expect(odd.rotationRad).toBeCloseTo(0.05, 10)
  })

  it('2s 后完全归位（横移/旋转 0、遮罩/内图 1）', () => {
    const e = cardEntranceState(0, 2, 1440)
    expect(e.translateXPx).toBe(0)
    expect(e.rotationRad).toBe(0)
    expect(e.maskScale).toBe(1)
    expect(e.innerScale).toBe(1)
  })

  it('无人工错峰：同 showTime 两卡 showRatio 相同', () => {
    expect(cardEntranceState(0, 0.3, 1440).showRatio).toBe(
      cardEntranceState(1, 0.3, 1440).showRatio
    )
  })
})

describe('ripple / 滚动强度', () => {
  it('rippleStrength = min(0.15, strength×0.5)', () => {
    expect(rippleStrength(0)).toBe(0)
    expect(rippleStrength(0.1)).toBeCloseTo(0.05, 10)
    expect(rippleStrength(1)).toBe(0.15)
    expect(rippleStrength(-1)).toBe(0)
  })

  it('stepScrollStrength：+=|scrollViewDelta| 后 1−exp(−10dt) 衰减、上限 1', () => {
    const up = stepScrollStrength(0, 0.3, 1 / 60)
    expect(up).toBeGreaterThan(0.2)
    expect(up).toBeLessThan(0.3)
    expect(stepScrollStrength(0.9, 0.5, 1 / 60)).toBe(1)
    let v = 0.3
    for (let i = 0; i < 120; i += 1) v = stepScrollStrength(v, 0, 1 / 60)
    expect(v).toBeCloseTo(0, 3)
  })
})

describe('内图滚动视差方向（对照：下滑内图相对卡框向下）', () => {
  it('卡在视口中心下方（offsetRatio<0）内图上移预置，中心对齐为 0', () => {
    expect(innerScrollParallaxY(-0.5)).toBeLessThan(0)
    expect(innerScrollParallaxY(0)).toBe(0)
  })

  it('下滑后卡上行（offsetRatio>0）内图向下，钳制半屏幅度', () => {
    expect(innerScrollParallaxY(0.25)).toBeGreaterThan(0)
    expect(innerScrollParallaxY(2)).toBe(innerScrollParallaxY(0.5))
  })
})

describe('悬停状态量', () => {
  it('hoverRatio 1s 线性爬满/退完并钳制', () => {
    expect(stepHoverRatio(0, true, 0.5)).toBeCloseTo(0.5, 10)
    expect(stepHoverRatio(0.9, true, 0.5)).toBe(1)
    expect(stepHoverRatio(0.5, false, 0.25)).toBeCloseTo(0.25, 10)
    expect(stepHoverRatio(0.1, false, 1)).toBe(0)
    // footerHoverRatio 2.5/s
    expect(stepHoverRatio(0, true, 0.2, 2.5)).toBeCloseTo(0.5, 10)
  })

  it('shift 阈值 [0,0.2,0.3] 跨越判定与幅度衰减', () => {
    expect(crossedShiftThreshold(0, 0.01)).toBe(true)
    expect(crossedShiftThreshold(0.19, 0.21)).toBe(true)
    expect(crossedShiftThreshold(0.21, 0.29)).toBe(false)
    expect(crossedShiftThreshold(0.29, 0.31)).toBe(true)
    expect(hoverShiftAmplitude(0)).toBe(1)
    expect(hoverShiftAmplitude(0.3)).toBeCloseTo(0.5, 10)
    expect(hoverShiftAmplitude(0.6)).toBe(0)
  })

  it('hoverInnerScale：UV 0.975→1 的倒数 1.0256→1', () => {
    expect(hoverInnerScale(0)).toBeCloseTo(1 / 0.975, 10)
    expect(hoverInnerScale(1)).toBe(1)
  })
})

describe('页脚字效', () => {
  it('乱码打字：40 字/s 揭示、前沿随机、其后空格占位', () => {
    const rand = () => 0
    expect(scrambleText('企业官网', 0, rand)).toHaveLength(4)
    expect(scrambleText('企业官网', 0, rand)).not.toBe('企业官网')
    expect(scrambleText('企业官网', 1, rand)).toBe('企业官网')
    const mid = scrambleText('abcdefghij', 0.1, rand) // 揭示 4 字
    expect(mid.startsWith('abcd')).toBe(true)
    expect(mid).toHaveLength(10)
  })

  it('标题逐字升起：0→1 且逐字有延迟差', () => {
    expect(titleCharRise(0, 0)).toBe(0)
    expect(titleCharRise(10, 0)).toBe(1)
    expect(titleCharRise(10, 5)).toBe(1)
    const a = titleCharRise(0.8, 0)
    const b = titleCharRise(0.8, 3)
    expect(a).toBeGreaterThan(0)
    expect(a).not.toBe(b)
  })
})
