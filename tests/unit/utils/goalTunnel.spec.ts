import { describe, expect, it } from 'vitest'

import {
  computeGoalFrameGeometry,
  computeGoalRanges,
  computeGoalRatios
} from '@/utils/astronautFall'
import {
  astronautEnvSize,
  BlackTunnelAdvance,
  blackTunnelParams,
  computeGoalFrameState,
  earthBackgroundParams,
  feedbackSize,
  goalPostParams,
  whiteTunnelEfx
} from '@/utils/goalTunnel'

const VW = 1440
const VH = 900
const GEOMETRY = computeGoalFrameGeometry(VW)
const RANGES = computeGoalRanges(4200 * VH, VH, 400, {
  inHeight: GEOMETRY.inScreen.height,
  outHeight: GEOMETRY.outScreen.height,
  inTopOffset: GEOMETRY.inScreen.top
})

const frameAt = (offsetY: number) =>
  computeGoalFrameState({
    viewportWidth: VW,
    viewportHeight: VH,
    offsetY,
    ranges: RANGES,
    ratios: computeGoalRatios(RANGES, offsetY),
    geometry: GEOMETRY,
    sectionLeft: 0,
    sectionTop: VH - GEOMETRY.inScreen.top - offsetY
  })

describe('goalTunnel — DOM 帧 grid 几何（清单 §3.1）', () => {
  it('1440 宽：padding-x 86.4、gap 28.8、入帧 inner 648×467.8、孔 inset 3.9%/5.4%/92.5%×89.5%', () => {
    expect(GEOMETRY.inInner.left).toBeCloseTo(86.4)
    expect(GEOMETRY.inInner.width).toBeCloseTo(648)
    expect(GEOMETRY.inInner.height).toBeCloseTo((648 * 1080) / 1496)
    expect(GEOMETRY.inScreen.left).toBeCloseTo(86.4 + 0.039 * 648)
    expect(GEOMETRY.inScreen.top).toBeCloseTo(0.054 * GEOMETRY.inInner.height)
    expect(GEOMETRY.inScreen.width).toBeCloseTo(0.925 * 648)
    expect(GEOMETRY.inScreen.height).toBeCloseTo(0.895 * GEOMETRY.inInner.height)
  })

  it('出帧 grid 2/12：inner 宽 100%+2gap、left −gap、孔 inset 2.2%/2.8%/95.7%×70.2%，排在入帧之后', () => {
    expect(GEOMETRY.outInner.top).toBeCloseTo(GEOMETRY.inInner.height)
    expect(GEOMETRY.outInner.width).toBeCloseTo(1108.8)
    expect(GEOMETRY.outInner.height).toBeCloseTo((1108.8 * 1537) / 2000)
    expect(GEOMETRY.outScreen.width).toBeCloseTo(0.957 * 1108.8)
    expect(GEOMETRY.outScreen.height).toBeCloseTo(0.702 * GEOMETRY.outInner.height)
    // 出帧孔近水平居中（g 小），入帧孔在左半幅（g 大）。
    const outCenter = GEOMETRY.outScreen.left + GEOMETRY.outScreen.width / 2
    expect(Math.abs(outCenter - VW / 2)).toBeLessThan(60)
    const inCenter = GEOMETRY.inScreen.left + GEOMETRY.inScreen.width / 2
    expect(inCenter).toBeLessThan(VW / 2)
  })

  it('移动 ≤812：满宽帧、inner 100%', () => {
    const mobile = computeGoalFrameGeometry(390)
    expect(mobile.inInner.left).toBe(25)
    expect(mobile.inInner.width).toBeCloseTo(390 - 50)
    expect(mobile.outInner.left).toBe(25)
    expect(mobile.outInner.width).toBeCloseTo(390 - 50)
  })
})

describe('goalTunnel — 窗口帧状态（GoalSection.update）', () => {
  it('入框前（blackFrameShow 中段）：E=0、p=1、f=0、遮罩可见、圆角、辉光黑', () => {
    const frame = frameAt(RANGES.items.blackFrameShow.count * 0.5)
    expect(frame.isInFrame).toBe(true)
    expect(frame.e).toBe(0)
    expect(frame.scale).toBe(1)
    expect(frame.rotate).toBe(0)
    expect(frame.visible).toBe(true)
    expect(frame.radiusScale).toBe(1)
    expect(frame.glowRadius).toBeCloseTo(0.11)
    expect(frame.bgColor).toBe('#f0f1fa')
    expect(frame.frameHeight).toBeCloseTo(GEOMETRY.inScreen.height)
  })

  it('钻框中（blackFrameIn 中点）：p=mix(1,对角线/帧短边,.5)、f=0.2、相机偏移减半', () => {
    const offsetY =
      RANGES.items.blackFrameIn.from + RANGES.items.blackFrameIn.count * 0.5
    const frame = frameAt(offsetY)
    const diagonal = Math.hypot(VW, VH)
    const expectedP = 1 + (diagonal / Math.min(GEOMETRY.inScreen.width, GEOMETRY.inScreen.height) - 1) * 0.5
    expect(frame.e).toBeCloseTo(0.5)
    expect(frame.scale).toBeCloseTo(expectedP)
    expect(frame.rotate).toBeCloseTo(0.2)
    expect(frame.cameraOffsetX).toBeCloseTo(frame.g * 0.5)
    expect(frame.visible).toBe(true)
  })

  it('E=1（blackTitle 段）：遮罩隐藏', () => {
    const frame = frameAt(RANGES.items.blackTitle.from + 100)
    expect(frame.e).toBe(1)
    expect(frame.visible).toBe(false)
  })

  it('白框出（whiteFrameOut 中点）：出帧、E=.5、f=−.15、直角孔、帧高为出帧高', () => {
    const offsetY =
      RANGES.items.whiteFrameOut.from + RANGES.items.whiteFrameOut.count * 0.5
    const frame = frameAt(offsetY)
    expect(frame.isInFrame).toBe(false)
    expect(frame.e).toBeCloseTo(0.5)
    expect(frame.rotate).toBeCloseTo(-0.15)
    expect(frame.radiusScale).toBe(0)
    expect(frame.visible).toBe(true)
    expect(frame.frameHeight).toBeCloseTo(GEOMETRY.outScreen.height)
  })

  it('掉落段：extraY 随 astronautDrop 推进、玻璃 ratio>0 且 fragmentScale 收缩、遮罩最终隐藏', () => {
    const breakMid =
      RANGES.items.whiteFrameBreak.from + RANGES.items.whiteFrameBreak.count * 0.5
    const frameBreak = frameAt(breakMid)
    expect(frameBreak.glassVisible).toBe(true)
    expect(frameBreak.glassRatio).toBeGreaterThan(0)
    expect(frameBreak.extraOffsetY).toBeCloseTo(0)
    const dropMid =
      RANGES.items.astronautDrop.from + RANGES.items.astronautDrop.count * 0.5
    const frameDrop = frameAt(dropMid)
    expect(frameDrop.extraOffsetY).toBeLessThan(0)
    expect(frameDrop.fragmentScale).toBeLessThan(1)
    const after = frameAt(RANGES.items.astronautDrop.to + 10)
    expect(after.visible).toBe(false)
    expect(after.glassVisible).toBe(false)
  })
})

describe('goalTunnel — 后期参数（syncProperties）', () => {
  it('bloomAmount：黑标题 30→6、白隧道 4→2、wait 保持 2（v5 防白屏洗白）', () => {
    expect(goalPostParams(computeGoalRatios(RANGES, 0)).bloomAmount).toBeCloseTo(30)
    const titleQuarter =
      RANGES.items.blackTitle.from + RANGES.items.blackTitle.count * 0.25
    expect(goalPostParams(computeGoalRatios(RANGES, titleQuarter)).bloomAmount).toBeCloseTo(6)
    const whiteStart = RANGES.items.whiteTunnel.from
    expect(goalPostParams(computeGoalRatios(RANGES, whiteStart)).bloomAmount).toBeCloseTo(4)
    const whiteMid = RANGES.items.whiteTunnel.from + RANGES.items.whiteTunnel.count * 0.5
    expect(goalPostParams(computeGoalRatios(RANGES, whiteMid)).bloomAmount).toBeCloseTo(2)
    const waitMid = RANGES.items.astronautWait.from + RANGES.items.astronautWait.count * 0.5
    expect(goalPostParams(computeGoalRatios(RANGES, waitMid)).bloomAmount).toBeCloseTo(2)
  })

  it('halo：v7 色散校准后入框 .06、黑隧道峰值约 .16、白段为 0；saturation 黑隧道 1→1.6', () => {
    const titleEnd = RANGES.items.blackTitle.to - 1
    expect(goalPostParams(computeGoalRatios(RANGES, titleEnd)).haloStrength).toBeCloseTo(0.06, 2)
    const tunnelMid = RANGES.items.blackTunnel.from + RANGES.items.blackTunnel.count * 0.5
    const mid = goalPostParams(computeGoalRatios(RANGES, tunnelMid))
    expect(mid.haloStrength).toBeCloseTo(0.16, 2)
    expect(mid.bloomSaturation).toBeCloseTo(1 + (0.5 / 0.7) * 0.6, 2)
    const white = RANGES.items.whiteTunnel.from + 100
    expect(goalPostParams(computeGoalRatios(RANGES, white)).haloStrength).toBe(0)
    expect(goalPostParams(computeGoalRatios(RANGES, white)).bloomSaturation).toBe(1)
  })

  it('clearAlpha：黑段 0、白段初 .3、wait 末 0', () => {
    expect(goalPostParams(computeGoalRatios(RANGES, 0)).clearAlpha).toBe(0)
    const white = RANGES.items.whiteTunnel.from + 100
    expect(goalPostParams(computeGoalRatios(RANGES, white)).clearAlpha).toBeCloseTo(0.3)
    expect(goalPostParams(computeGoalRatios(RANGES, RANGES.total)).clearAlpha).toBeCloseTo(0)
  })
})

describe('goalTunnel — 黑/白隧道参数', () => {
  it('颜色四段硬切：ratio .2 前第一组、末段第四组', () => {
    const at = (r: number) =>
      blackTunnelParams(
        computeGoalRatios(
          RANGES,
          RANGES.items.blackTunnel.from + RANGES.items.blackTunnel.count * r
        )
      )
    expect(at(0).color1).toBe('#0d2b27')
    expect(at(0).color2).toBe('#8c8c8c')
    expect(at(0.99).color1).toBe('#0099ff')
    expect(at(0.99).color2).toBe('#ff0000')
  })

  it('containerZ/showRatio/transform/outBloom 按 GoalBlackTunnel.update', () => {
    const at = (r: number) =>
      blackTunnelParams(
        computeGoalRatios(
          RANGES,
          RANGES.items.blackTunnel.from + RANGES.items.blackTunnel.count * r
        )
      )
    expect(at(0).containerZ).toBeCloseTo(-80)
    expect(at(0.2).containerZ).toBeCloseTo(0)
    expect(at(0).showRatio).toBe(0)
    expect(at(0.1).showRatio).toBeCloseTo(1)
    expect(at(0.6).transformRatio).toBeCloseTo(0)
    expect(at(1).transformRatio).toBeCloseTo(1)
    expect(at(0.7).outBloom[2]).toBeCloseTo(0.1)
    expect(at(0.8).outBloom[0]).toBeCloseTo(40)
    expect(at(0.8).outBloom[1]).toBe(70)
  })

  it('BlackTunnelAdvance：offsetZ 随时间推进且含 ratio×200 项', () => {
    const advance = new BlackTunnelAdvance()
    const ratios = computeGoalRatios(
      RANGES,
      RANGES.items.blackTunnel.from + RANGES.items.blackTunnel.count * 0.5
    )
    const delta = advance.update(ratios, 1 / 60, 1)
    expect(advance.offsetZ).toBeGreaterThan(0.5 * 200)
    expect(Number.isFinite(delta)).toBe(true)
    const before = advance.offsetZ
    advance.update(ratios, 1 / 60, 1)
    expect(advance.offsetZ).toBeGreaterThan(before)
  })

  it('whiteTunnelEfx：amount .75→1 段 1→0，offset clamp ±1', () => {
    expect(whiteTunnelEfx(0.5, 0.5).amount).toBe(1)
    expect(whiteTunnelEfx(1, 1).amount).toBe(0)
    expect(Math.abs(whiteTunnelEfx(0.1, 0).offsetZ)).toBeLessThanOrEqual(1)
  })

  it('地球背景：show/in 驱动 y/scale/rotation，in 完成隐藏', () => {
    const start = earthBackgroundParams(RANGES, 0)
    expect(start.y).toBeCloseTo(-12.5)
    expect(start.scale).toBeCloseTo(40)
    expect(start.visible).toBe(true)
    const done = earthBackgroundParams(RANGES, RANGES.items.blackFrameIn.to)
    expect(done.visible).toBe(false)
    expect(done.scale).toBeCloseTo(70)
    expect(done.rotationX).toBeCloseTo(-1)
  })

  it('反馈/环境 RT 尺寸公式', () => {
    expect(feedbackSize(2160, 1350)).toEqual({ width: 540, height: 337 })
    expect(astronautEnvSize(2160, 1350)).toEqual({ width: 1024, height: 512 })
  })
})
