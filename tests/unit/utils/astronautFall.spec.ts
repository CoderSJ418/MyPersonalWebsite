import { describe, expect, it } from 'vitest'
import * as THREE from 'three'

import { tunnelCopyOpacityForRect } from '@/utils/tunnelScene'
import {
  astronautClonesShowRatio,
  astronautCopyOpacityForRect,
  astronautShowRatio,
  BrownianMotion,
  clamp01,
  computeGoalRanges,
  computeGoalRatios,
  dampProgress,
  ease,
  fit,
  goalBackgroundColor,
  goalCameraFov,
  goalCameraLookStrength,
  goalCopyTransform,
  goalCopyVisible,
  goalDollyZoomOffset,
  goalExitPushPx,
  goalRangeRatio,
  goalReadout,
  GOAL_COPY_ORIGIN,
  GOAL_COPY_TRANSFORM_ORIGIN,
  GOAL_TOTAL_WEIGHT,
  loopChannel1,
  loopChannel2Frame,
  loopLinearBlend,
  rootFrameForRatios,
  sampleRootAnimation,
  SecondOrderDynamicsVec3,
  stageOpacityForRect,
  tunnelTitleTransform,
  type RootAnimationData
} from '@/utils/astronautFall'

const VH = 900
/** 1440×900 真实跑道：段高 4200vh = 3,780,000px，页脚约 400px。 */
const SECTION_HEIGHT = 4200 * VH
const BELOW_HEIGHT = 400

const ranges = (): ReturnType<typeof computeGoalRanges> =>
  computeGoalRanges(SECTION_HEIGHT, VH, BELOW_HEIGHT)

describe('astronautFall — 复刻版 9 段 ranges（G1/G2）', () => {
  it('权重段合计占跑道主体：blackFrameIn 1 / blackTitle 5 / blackTunnel 12 / whiteTunnel 2 / whiteFrameOut 1 / whiteFrameBreak 1.5', () => {
    const r = ranges()
    const weighted = SECTION_HEIGHT - 0.5 * VH
    expect(r.items.blackFrameIn.count).toBeCloseTo((weighted * 1) / 22.5)
    expect(r.items.blackTitle.count).toBeCloseTo((weighted * 5) / 22.5)
    expect(r.items.blackTunnel.count).toBeCloseTo((weighted * 12) / 22.5)
    expect(r.items.whiteTunnel.count).toBeCloseTo((weighted * 2) / 22.5)
    expect(r.items.whiteFrameOut.count).toBeCloseTo((weighted * 1) / 22.5)
    expect(r.items.whiteFrameBreak.count).toBeCloseTo((weighted * 1.5) / 22.5)
  })

  it('像素段：blackFrameShow 0.75vh、astronautDrop 1.75vh、astronautWait 为段下内容高', () => {
    const r = ranges()
    expect(r.items.blackFrameShow.count).toBe(0.75 * VH)
    expect(r.items.astronautDrop.count).toBe(1.75 * VH)
    expect(r.items.astronautWait.count).toBe(BELOW_HEIGHT)
  })

  it('权重总和为 22.5（复刻版动态求和）：时间轴总长覆盖整个跑道，无末段死区', () => {
    expect(GOAL_TOTAL_WEIGHT).toBe(22.5)
    const r = ranges()
    // 总长 = 0.75vh + (4200−0.5)vh + 1.75vh + 段下内容高。
    expect(r.total).toBeCloseTo(SECTION_HEIGHT + 2 * VH + BELOW_HEIGHT, 0)
  })

  it('总长约 4202vh（≈42 个视口高；复刻版 padding-bottom 4200vh）', () => {
    const r = ranges()
    expect(r.total / VH).toBeGreaterThan(4200)
    expect(r.total / VH).toBeLessThan(4210)
  })

  it('段首 offsetY=0 时全部 ratio 为 0，段尾 offsetY=total 时全部 ratio 为 1', () => {
    const r = ranges()
    const start = computeGoalRatios(r, 0)
    expect(start.goalRatio).toBe(0)
    expect(start.blackFrameInRatio).toBe(0)
    expect(start.astronautDropRatio).toBe(0)
    const end = computeGoalRatios(r, r.total)
    expect(end.goalRatio).toBe(1)
    expect(end.blackFrameInRatio).toBe(1)
    expect(end.blackTitleRatio).toBe(1)
    expect(end.blackTunnelRatio).toBe(1)
    expect(end.astronautDropRatio).toBe(1)
  })

  it('astronautDropRatio 横跨 whiteFrameBreak→astronautDrop 两段', () => {
    const r = ranges()
    const atBreakStart = r.items.whiteFrameBreak.from
    expect(goalRangeRatio(r, atBreakStart, 'whiteFrameBreak', 'astronautDrop')).toBe(0)
    const atDropEnd = r.items.astronautDrop.to
    expect(goalRangeRatio(r, atDropEnd, 'whiteFrameBreak', 'astronautDrop')).toBe(1)
  })

  it('段激活顺序：blackTitle → blackTunnel → whiteTunnel，同一时刻最多一段激活', () => {
    const r = ranges()
    const inTitle = computeGoalRatios(r, r.items.blackTitle.from + 100)
    expect(inTitle.isBlackTitleActive).toBe(true)
    expect(inTitle.isBlackTunnelActive).toBe(false)
    expect(inTitle.isWhiteTunnelActive).toBe(false)
    const inTunnel = computeGoalRatios(r, r.items.blackTunnel.from + 100)
    expect(inTunnel.isBlackTitleActive).toBe(false)
    expect(inTunnel.isBlackTunnelActive).toBe(true)
    expect(inTunnel.isWhiteTunnelActive).toBe(false)
    const inWhite = computeGoalRatios(r, r.items.whiteTunnel.from + 100)
    expect(inWhite.isBlackTitleActive).toBe(false)
    expect(inWhite.isBlackTunnelActive).toBe(false)
    expect(inWhite.isWhiteTunnelActive).toBe(true)
  })
})

describe('astronautFall — 根动画采样（G3/G4/G6）', () => {
  // in-animation：帧 0 (0,−0.7,23) 朝向 X 轴约 10°；帧 99 (0,0,13) 约 180°。
  const inAnim: RootAnimationData = {
    positions: new Float32Array([0, -0.7, 23, 0, -0.35, 18, 0, 0, 13]),
    orients: new Float32Array([0.087, 0, 0, 0.996, 0, -0.7, 0.24, 0.67, 0, -0.985, 0.174, 0]),
    frameCount: 3
  }

  it('sampleRootAnimation 在帧间插值位置、四元数 slerp', () => {
    const start = sampleRootAnimation(inAnim, 0)
    expect(start.position[0]).toBeCloseTo(0, 3)
    expect(start.position[1]).toBeCloseTo(-0.7, 3)
    expect(start.position[2]).toBeCloseTo(23, 3)
    expect(start.quaternion[0]).toBeCloseTo(0.087, 3)
    const mid = sampleRootAnimation(inAnim, 1.5)
    expect(mid.position[1]).toBeCloseTo(-0.175, 3)
    expect(mid.position[2]).toBeCloseTo(15.5, 3)
    const end = sampleRootAnimation(inAnim, 2)
    expect(end.position[0]).toBeCloseTo(0, 3)
    expect(end.position[1]).toBeCloseTo(0, 3)
    expect(end.position[2]).toBeCloseTo(13, 3)
  })

  it('进场帧号 = 100 × cubicIn(blackTitleRatio)，与掉落段无关', () => {
    const r = ranges()
    const ratios = computeGoalRatios(r, r.items.blackTitle.from + r.items.blackTitle.count * 0.5)
    expect(ratios.blackTitleRatio).toBeCloseTo(0.5)
    const { useOut, frame } = rootFrameForRatios(ratios)
    expect(useOut).toBe(false)
    expect(frame).toBeCloseTo(100 * ease.cubicIn(0.5))
  })

  it('白隧道激活后改用 out-animation：whiteTunnelRatio<1 时 0–79 帧，否则按 astronautDropRatio 走 79–99 帧', () => {
    const r = ranges()
    const white = computeGoalRatios(r, r.items.whiteTunnel.from + r.items.whiteTunnel.count * 0.5)
    expect(white.isWhiteTunnelActive).toBe(true)
    const first = rootFrameForRatios(white)
    expect(first.useOut).toBe(true)
    expect(first.frame).toBeCloseTo(39.5)
    const dropped = computeGoalRatios(r, r.items.astronautDrop.from + r.items.astronautDrop.count * 0.5)
    const second = rootFrameForRatios(dropped)
    expect(second.useOut).toBe(true)
    expect(second.frame).toBeGreaterThan(79)
    expect(second.frame).toBeLessThanOrEqual(99)
  })
})

describe('astronautFall — 循环骨骼动画通道（G8/G26）', () => {
  it('dropRatio<0.5 时通道 1 为 0–89 帧、速度随 blackTitleRatio smoothstep；≥0.5 时为 140–287 帧', () => {
    const r = ranges()
    const early = computeGoalRatios(r, r.items.blackTitle.from + r.items.blackTitle.count * 0.5)
    const earlyChannel = loopChannel1(early)
    expect(earlyChannel.from).toBe(0)
    expect(earlyChannel.to).toBe(89)
    // smoothstep(−.3, 1, .5) ≈ 0.67，×0.75 ≈ 0.50。
    expect(earlyChannel.speed).toBeCloseTo(0.5025, 3)
    const late = computeGoalRatios(r, r.items.astronautDrop.from + r.items.astronautDrop.count * 0.5)
    expect(loopChannel1(late).from).toBe(140)
    expect(loopChannel1(late).to).toBe(287)
  })

  it('通道 2 帧号由 whiteFrameOutRatio + astronautDropRatio 经 quartIn 映射到 90–139', () => {
    const r = ranges()
    const start = computeGoalRatios(r, r.items.whiteTunnel.from)
    expect(loopChannel2Frame(start)).toBeCloseTo(90)
    const end = computeGoalRatios(r, r.items.astronautDrop.to)
    expect(loopChannel2Frame(end)).toBeCloseTo(139)
  })

  it('双通道混合系数：两端为 0、中段为 1', () => {
    expect(loopLinearBlend(0)).toBe(0)
    expect(loopLinearBlend(0.5)).toBe(1)
    expect(loopLinearBlend(1)).toBe(0)
  })
})

describe('astronautFall — 镜头（G10/G27）', () => {
  it('动态 FOV：blackFrameIn 起点约 79°、完成时 45°（虚拟帧高 0.5vh）', () => {
    const r = ranges()
    const start = computeGoalRatios(r, r.items.blackFrameIn.from)
    expect(goalCameraFov(start, VH, 0.5 * VH)).toBeCloseTo(79.3, 0)
    const done = computeGoalRatios(r, r.items.blackFrameIn.to)
    expect(goalCameraFov(done, VH, 0.5 * VH)).toBeCloseTo(45, 0)
  })

  it('鼠标视差强度：goal 段约 0.02 起、随 blackTitleRatio 升到 0.1', () => {
    const r = ranges()
    const start = computeGoalRatios(r, 0)
    expect(goalCameraLookStrength(start)).toBeCloseTo(0.02, 2)
    const done = computeGoalRatios(r, r.items.blackTitle.to)
    expect(goalCameraLookStrength(done)).toBeCloseTo(0.1, 2)
  })

  it('dollyZoom：白隧道 60→0；黑隧道为正弦摆动', () => {
    const r = ranges()
    const white = computeGoalRatios(r, r.items.whiteTunnel.from)
    expect(goalDollyZoomOffset(white, 0)).toBeCloseTo(60)
    const whiteEnd = computeGoalRatios(r, r.items.whiteFrameOut.to)
    expect(goalDollyZoomOffset(whiteEnd, 0)).toBeCloseTo(0)
    const black = computeGoalRatios(r, r.items.blackTunnel.from + r.items.blackTunnel.count * 0.5)
    expect(Math.abs(goalDollyZoomOffset(black, 0))).toBeLessThanOrEqual(7.5)
  })

  it('出场推出量：astronautDrop 段前为 0，之后随 offsetY 增长', () => {
    const r = ranges()
    expect(goalExitPushPx(r, r.items.astronautDrop.from)).toBe(0)
    expect(goalExitPushPx(r, r.items.astronautDrop.from + 500)).toBe(500)
  })
})

describe('astronautFall — 显隐与背景（G11/G23）', () => {
  it('showRatio：非白隧道为 1；白隧道内按 whiteTunnelAstronautRatio 淡入', () => {
    const r = ranges()
    const black = computeGoalRatios(r, r.items.blackTunnel.from + 100)
    expect(astronautShowRatio(black)).toBe(1)
    const whiteStart = computeGoalRatios(r, r.items.whiteTunnel.from)
    expect(astronautShowRatio(whiteStart)).toBe(0)
    const whiteMid = computeGoalRatios(r, r.items.whiteTunnel.from + r.items.whiteTunnel.count)
    expect(astronautShowRatio(whiteMid)).toBe(1)
  })

  it('克隆淡入：blackTunnelRatio 0.2→0.4 之间 0→1', () => {
    const r = ranges()
    const before = computeGoalRatios(r, r.items.blackTunnel.from)
    expect(astronautClonesShowRatio(before)).toBe(0)
    const after = computeGoalRatios(r, r.items.blackTunnel.from + r.items.blackTunnel.count * 0.4)
    expect(astronautClonesShowRatio(after)).toBe(1)
  })

  it('背景：黑段黑、白隧道白、掉落完成转黑', () => {
    const r = ranges()
    expect(goalBackgroundColor(computeGoalRatios(r, r.items.blackTunnel.from + 100))).toBe('#000000')
    expect(goalBackgroundColor(computeGoalRatios(r, r.items.whiteTunnel.from + 100))).toBe('#ffffff')
    expect(goalBackgroundColor(computeGoalRatios(r, r.total))).toBe('#000000')
  })

  it('% 读数（G14 有意偏差保留）：总进度 0→100', () => {
    const r = ranges()
    expect(goalReadout(r, 0)).toBe(0)
    expect(goalReadout(r, r.total / 2)).toBe(50)
    expect(goalReadout(r, r.total)).toBe(100)
  })
})

describe('astronautFall — 文案（G12/G13）', () => {
  it('goal 文案在 blackFrameIn 完成时隐藏（visibility 切换点）', () => {
    const r = ranges()
    expect(goalCopyVisible(computeGoalRatios(r, r.items.blackFrameIn.from))).toBe(true)
    expect(goalCopyVisible(computeGoalRatios(r, r.items.blackFrameIn.to))).toBe(false)
  })

  it('goal 文案缩放 1→2、旋转 0→0.4rad（终值 2.0 为站内收敛，复刻版公式值约 3.55）', () => {
    expect(goalCopyTransform(0)).toEqual({
      scale: 1,
      rotate: 0,
      translateX: 0,
      translateY: 0
    })
    expect(goalCopyTransform(1)).toEqual({
      scale: 2,
      rotate: 0.4,
      translateX: 24,
      translateY: 34
    })
    expect(goalCopyTransform(0.5).scale).toBeCloseTo(1.5)
  })

  it('goal 文案平移锚点：锚点随 E 从文案块中心送到视口中心（防绕容器中心甩出画外）', () => {
    // 原点在文案块中心而非容器中心；E=1 时原点 + 平移恰为视口中心 50%/50%。
    expect(GOAL_COPY_ORIGIN).toEqual({ x: 26, y: 16 })
    expect(GOAL_COPY_TRANSFORM_ORIGIN).toBe('26% 16%')
    for (const e of [0, 0.25, 0.5, 0.75, 1]) {
      const t = goalCopyTransform(e)
      expect(GOAL_COPY_ORIGIN.x + t.translateX).toBeCloseTo(26 + 24 * e)
      expect(GOAL_COPY_ORIGIN.y + t.translateY).toBeCloseTo(16 + 34 * e)
    }
    const end = goalCopyTransform(1)
    expect(GOAL_COPY_ORIGIN.x + end.translateX).toBe(50)
    expect(GOAL_COPY_ORIGIN.y + end.translateY).toBe(50)
    // 越界钳制：E<0 恒等、E>1 停在终值（隐藏由 goalCopyVisible 负责）。
    expect(goalCopyTransform(-0.5)).toEqual(goalCopyTransform(0))
    expect(goalCopyTransform(1.5)).toEqual(goalCopyTransform(1))
  })

  it('隧道标题只在 blackTitle 段内可见：r 0.25 前后不可见，scale 峰值 12，末段淡出', () => {
    const before = tunnelTitleTransform(0.2)
    expect(before.visible).toBe(false)
    const mid = tunnelTitleTransform(0.8)
    expect(mid.visible).toBe(true)
    expect(mid.scale).toBeGreaterThan(1)
    expect(mid.scale).toBeLessThanOrEqual(12)
    const end = tunnelTitleTransform(1)
    expect(end.visible).toBe(false)
    expect(end.opacity).toBe(0)
  })
})

describe('astronautFall — 二阶弹簧与布朗抖动（G9）', () => {
  it('SecondOrderDynamics 追踪目标不发散：阶跃后收敛到目标附近', () => {
    const dyn = new SecondOrderDynamicsVec3([0, 0, 0], 1, 0.65, 1.3)
    for (let i = 0; i < 600; i += 1) dyn.update(1 / 60, [1, 0.5, -0.25])
    expect(dyn.value[0]).toBeCloseTo(1, 1)
    expect(dyn.value[1]).toBeCloseTo(0.5, 1)
    expect(dyn.value[2]).toBeCloseTo(-0.25, 1)
  })

  it('BrownianMotion 输出有界、随时间变化（种子固定可复现）', () => {
    const a = new BrownianMotion({ positionAmplitude: 5, rotationAmplitude: 60, seed: 42 })
    const b = new BrownianMotion({ positionAmplitude: 5, rotationAmplitude: 60, seed: 42 })
    a.update(1 / 60)
    b.update(1 / 60)
    expect(a.position).toEqual(b.position)
    expect(a.euler).toEqual(b.euler)
    for (let i = 0; i < 600; i += 1) a.update(1 / 60)
    for (const v of a.position) expect(Math.abs(v)).toBeLessThanOrEqual(5 * 1.34)
  })

  it('dampProgress 仍为一阶平滑（tunnelScene 复用）', () => {
    const next = dampProgress(0, 1)
    expect(next).toBeGreaterThan(0)
    expect(next).toBeLessThan(1)
    expect(dampProgress(1, 1)).toBe(1)
  })
})

describe('astronautFall — 缓动与映射', () => {
  it('clamps progress to [0, 1]', () => {
    expect(clamp01(-0.5)).toBe(0)
    expect(clamp01(1.5)).toBe(1)
    expect(clamp01(0.4)).toBe(0.4)
  })

  it('fit 与复刻版 math.fit 一致（含缓动）', () => {
    expect(fit(0.5, 0, 1, 0, 100)).toBe(50)
    expect(fit(0.5, 0, 1, 0, 100, ease.cubicIn)).toBeCloseTo(12.5)
    expect(fit(-1, 0, 1, 0, 100)).toBe(0)
    expect(fit(2, 0, 1, 0, 100)).toBe(100)
  })
})

describe('stageOpacityForRect — 页底淡影根因回归（第三批 ③，机制保留）', () => {
  // 1440×900、段高 260vh = 2340：滚到底时 rect.bottom = vh − 页脚高。
  const SECTION_HEIGHT_OLD = 2340

  it('复现：旧式在页底算出 0.138，新式归零', () => {
    // 页脚约 388px → 段底 rect.bottom = 900 − 388 = 512。
    const rectBottom = 512
    const rectTop = rectBottom - SECTION_HEIGHT_OLD
    // 旧式 exit = (512 − 450) / 450 ≈ 0.138，高过 10% 死区，即报出的淡影。
    expect(clamp01((rectBottom - VH * 0.5) / (VH * 0.5))).toBeCloseTo(0.138, 2)
    expect(stageOpacityForRect(rectTop, rectBottom, VH)).toBe(0)
  })

  it('滚到底时不透明度归零，与页脚多高无关', () => {
    for (const footerHeight of [0, 100, 388, 600, 800]) {
      const rectBottom = VH - footerHeight
      const rectTop = rectBottom - SECTION_HEIGHT_OLD
      expect(stageOpacityForRect(rectTop, rectBottom, VH)).toBe(0)
    }
    // 375×812 手机：页脚再高也一样（段底恒在视口底边之上）。
    for (const footerHeight of [200, 500, 700]) {
      const rectBottom = 812 - footerHeight
      expect(stageOpacityForRect(rectBottom - SECTION_HEIGHT_OLD, rectBottom, 812)).toBe(0)
    }
  })

  it('段中完全可见为 1；淡出窗口起/中/止为 1 / 0.5 / 0', () => {
    expect(stageOpacityForRect(-1000, 1340, VH)).toBeCloseTo(0.978, 3)
    expect(stageOpacityForRect(-990, 1350, VH)).toBe(1) // 淡出起点 rect.bottom = 1.5vh
    expect(stageOpacityForRect(-1215, 1125, VH)).toBe(0.5) // 淡出中点 rect.bottom = 1.25vh
    expect(stageOpacityForRect(-1440, 900, VH)).toBe(0) // 淡出终点 rect.bottom = vh
  })

  it('淡入：段顶刚碰视口底为 0，半屏后为 1', () => {
    expect(stageOpacityForRect(900, 3240, VH)).toBe(0)
    expect(stageOpacityForRect(450, 2790, VH)).toBe(1)
  })

  it('死区：低于 10% 归零，恰 10% 保留', () => {
    expect(stageOpacityForRect(-1404, 936, VH)).toBe(0) // exit = 0.08
    expect(stageOpacityForRect(-1395, 945, VH)).toBe(0.1) // exit = 0.1
  })

  it('视口高非法时归零', () => {
    expect(stageOpacityForRect(-100, 1000, 0)).toBe(0)
    expect(stageOpacityForRect(-100, 1000, -50)).toBe(0)
  })
})

describe('astronautCopyOpacityForRect（P4-I1：文案与舞台解耦）', () => {
  it('段顶 ≤ 0.5vh 时为 1，≥ 0.75vh 时为 0，中点 0.625vh 为 0.5', () => {
    expect(astronautCopyOpacityForRect(450, VH)).toBe(1)
    expect(astronautCopyOpacityForRect(675, VH)).toBe(0)
    expect(astronautCopyOpacityForRect(562.5, VH)).toBe(0.5)
    expect(astronautCopyOpacityForRect(900, VH)).toBe(0)
    expect(astronautCopyOpacityForRect(-100, VH)).toBe(1)
  })

  it('视口高非法时归零', () => {
    expect(astronautCopyOpacityForRect(100, 0)).toBe(0)
    expect(astronautCopyOpacityForRect(100, -50)).toBe(0)
  })

  it('与隧道文案淡出窗口衔接：同一边界处最多一段文案 opacity > 0', () => {
    // 隧道底 = 宇航员顶（0 间隙）：隧道文案看 rectBottom，宇航员文案看
    // rectTop，两者是同一数值；逐 25px 扫过边界，断言不同时 > 0。
    for (let edge = 400; edge <= 950; edge += 25) {
      const tunnel = tunnelCopyOpacityForRect(edge, VH)
      const astronaut = astronautCopyOpacityForRect(edge, VH)
      expect(tunnel > 0 && astronaut > 0).toBe(false)
    }
  })
})

describe('矩阵尺度不变性 — compose/decompose 尺度复用陷阱（2026-12-11 黑屏根因）', () => {
  // useAstronautFall 每帧对主宇航员 + 4 克隆各做一次 compose→multiply→
  // decompose。曾把同一个 tmpScale 既当 compose 输入又当 decompose 输出：
  // 每轮把尺度误差平方（s→s²），约 6 帧内尺度炸到 1e161→Infinity/NaN，
  // 主组矩阵报废、宇航员永久消失。复刻版每次 compose 前都用全新单位向量。
  const runCycles = (reuseDecomposedScale: boolean, cycles: number): number => {
    const shared = new THREE.Vector3(1, 1, 1)
    const unit = new THREE.Vector3(1, 1, 1)
    const scratch = new THREE.Vector3(1, 1, 1)
    const m1 = new THREE.Matrix4()
    const m2 = new THREE.Matrix4()
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.5, 0))
    const pos = new THREE.Vector3(0, 0, 13)
    const outPos = new THREE.Vector3()
    const outQuat = new THREE.Quaternion()
    for (let i = 0; i < cycles; i += 1) {
      const scaleIn = reuseDecomposedScale ? shared : unit
      m1.compose(pos, q, scaleIn)
      m2.compose(pos, q, scaleIn)
      m1.multiply(m2)
      m1.decompose(outPos, outQuat, shared)
      if (!reuseDecomposedScale) scratch.copy(shared)
    }
    return reuseDecomposedScale ? shared.x : scratch.x
  }

  it('复用 decompose 输出作下一次 compose 的尺度：60 轮后偏离 1 超过 6 个数量级（炸大或塌到 0 都致命）', () => {
    const scale = runCycles(true, 60)
    expect(Math.abs(Math.log10(Math.abs(scale)))).toBeGreaterThan(6)
  })

  it('compose 恒用单位尺度时：60 轮后尺度仍为 1', () => {
    expect(runCycles(false, 60)).toBeCloseTo(1, 4)
  })
})
