import { describe, expect, it } from 'vitest'

import { tunnelCopyOpacityForRect } from '@/utils/tunnelScene'
import {
  astronautCopyOpacityForRect,
  astronautPose,
  clamp01,
  dampProgress,
  narrowFallY,
  NARROW_ASTRONAUT_SCALE,
  sectionScrollProgress,
  stageOpacityForRect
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

describe('stageOpacityForRect — 页底淡影根因回归（第三批 ③）', () => {
  // 1440×900、段高 260vh = 2340：滚到底时 rect.bottom = vh − 页脚高。
  const VH = 900
  const SECTION_HEIGHT = 2340

  it('复现：旧式在页底算出 0.138，新式归零', () => {
    // 页脚约 388px → 段底 rect.bottom = 900 − 388 = 512。
    const rectBottom = 512
    const rectTop = rectBottom - SECTION_HEIGHT
    // 旧式 exit = (512 − 450) / 450 ≈ 0.138，高过 10% 死区，即报出的淡影。
    expect(clamp01((rectBottom - VH * 0.5) / (VH * 0.5))).toBeCloseTo(0.138, 2)
    expect(stageOpacityForRect(rectTop, rectBottom, VH)).toBe(0)
  })

  it('滚到底时不透明度归零，与页脚多高无关', () => {
    for (const footerHeight of [0, 100, 388, 600, 800]) {
      const rectBottom = VH - footerHeight
      const rectTop = rectBottom - SECTION_HEIGHT
      expect(stageOpacityForRect(rectTop, rectBottom, VH)).toBe(0)
    }
    // 375×812 手机：页脚再高也一样（段底恒在视口底边之上）。
    for (const footerHeight of [200, 500, 700]) {
      const rectBottom = 812 - footerHeight
      expect(stageOpacityForRect(rectBottom - SECTION_HEIGHT, rectBottom, 812)).toBe(0)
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

  it('淡出窗口内模型收尾路径已避开顶部副标题带（不靠底衬）', () => {
    // 淡出窗口对应段进度约 0.58–0.84：桌面与窄屏模型中心都已落到
    // 视口中部以下（世界 y < −0.4），顶部副标题带（y > 0.6 一带）无交集。
    for (let i = 59; i <= 84; i += 1) {
      const p = i / 100
      expect(astronautPose(p).y).toBeLessThan(-0.4)
      expect(narrowFallY(p)).toBeLessThan(-0.9)
    }
  })
})

describe('astronautCopyOpacityForRect（P4-I1：文案与舞台解耦）', () => {
  const VH = 900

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
