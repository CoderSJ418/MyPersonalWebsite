import { describe, expect, it } from 'vitest'

import * as THREE from 'three'

import {
  DESKTOP_GROUP_X_FRAC,
  DESKTOP_GROUP_Y_FRAC,
  DESKTOP_RING_DIAMETER_FRAC,
  HERO_MAIN_RING_OUTER_DIAMETER,
  HERO_CORE_COLOR,
  HERO_CORE_OFFSET,
  HERO_CORE_RADIUS,
  HERO_FORM_END_S,
  HERO_FORM_START_S,
  HERO_MAIN_RING_COLOR,
  HERO_MAIN_RING_RADIUS,
  HERO_MAIN_RING_TILT_X,
  HERO_MAIN_RING_TILT_Y,
  HERO_MAIN_RING_TUBE,
  HERO_RIM_LIGHT_COLOR,
  HERO_RIM_LIGHT_INTENSITY,
  HERO_RING_MAX_Z,
  HERO_SCULPT_EXTENT,
  HERO_SPINE_COLLAR_COLOR,
  HERO_SPINE_COLLAR_OFFSETS,
  HERO_SPINE_COLLAR_RADIUS,
  HERO_SPINE_COLOR,
  HERO_SPINE_RADIUS,
  HERO_WARM_BEAD_COLOR,
  HERO_WARM_BEAD_RADIUS,
  HERO_FOV,
  POINTER_MAX_ANGLE,
  SecondOrderDynamics,
  backOut,
  buildHeroScene,
  decideHeroMode,
  dollyCompensation,
  introCameraZ,
  introFovOffset,
  isSaturatedBrandBlue,
  layoutHeroGroup,
  medianPixelColor,
  narrowDistanceFactor,
  ringRimMaxZ,
  sculptFormProgress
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

  it('buildHeroScene: 主环嵌合切面核心 + 连续脊柱 + 暖色端珠 + 2 套环，3 灯，无粒子无轨道环', () => {
    const { scene, group, mainRing, core } = buildHeroScene()
    // 灯光 3 只：方向主光 1 + 青蓝轮廓光 1（背面）+ 半球柔和补光 1，
    // 不许出现点光/聚光。
    const lights = [] as THREE.Light[]
    scene.traverse((object) => {
      if ((object as THREE.Light).isLight) lights.push(object as THREE.Light)
    })
    expect(lights).toHaveLength(3)
    expect(lights.filter((light) => light instanceof THREE.DirectionalLight)).toHaveLength(2)
    expect(lights.filter((light) => light instanceof THREE.HemisphereLight)).toHaveLength(1)
    const rim = lights.find(
      (light) => light instanceof THREE.DirectionalLight && light.position.z < 0
    ) as THREE.DirectionalLight
    expect(rim).toBeDefined()
    expect(rim.color.getHex()).toBe(HERO_RIM_LIGHT_COLOR)
    expect(rim.intensity).toBe(HERO_RIM_LIGHT_INTENSITY)
    // 组内共 6 件：主环 + 核心 + 脊柱 + 暖色端珠 + 2 套环。
    expect(group.children).toHaveLength(6)
    // 无粒子、无轨道环：组内没有 Points，没有第二只环。
    expect(group.children.filter((child) => child instanceof THREE.Points)).toHaveLength(0)
    const rings = group.children.filter(
      (child) => child instanceof THREE.Mesh && child.geometry instanceof THREE.TorusGeometry
    )
    // 主环（R 3.0）+ 2 只脊柱套环（R 0.5），共 3 只环形件；套环是接头件，
    // 不是轨道。
    expect(rings).toHaveLength(3)
    // 主环：深钴蓝，受光材质，近乎正对相机（倾角 ≤ 0.6 rad）。
    expect(mainRing.geometry).toBeInstanceOf(THREE.TorusGeometry)
    const ringGeo = mainRing.geometry as THREE.TorusGeometry
    expect(ringGeo.parameters.radius).toBe(HERO_MAIN_RING_RADIUS)
    expect(ringGeo.parameters.tube).toBe(HERO_MAIN_RING_TUBE)
    expect((mainRing.material as THREE.MeshStandardMaterial).color.getHex()).toBe(HERO_MAIN_RING_COLOR)
    expect(Math.abs(mainRing.rotation.x)).toBeLessThanOrEqual(0.6)
    // 切面核心：二十面体，偏心嵌合（非对称），flatShading 切面。
    expect(core.geometry).toBeInstanceOf(THREE.IcosahedronGeometry)
    expect((core.geometry as THREE.IcosahedronGeometry).parameters.radius).toBe(HERO_CORE_RADIUS)
    expect((core.material as THREE.MeshStandardMaterial).color.getHex()).toBe(HERO_CORE_COLOR)
    expect((core.material as THREE.MeshStandardMaterial).flatShading).toBe(true)
    expect([core.position.x, core.position.y, core.position.z]).toEqual([...HERO_CORE_OFFSET])
    expect(Math.hypot(core.position.x, core.position.y)).toBeGreaterThan(0.3)
    // 连续脊柱：TubeGeometry 一根，穿过核心中心（曲线过核心偏置点）。
    const spine = group.children.find(
      (child) => child instanceof THREE.Mesh && child.geometry instanceof THREE.TubeGeometry
    ) as THREE.Mesh
    expect(spine).toBeDefined()
    expect((spine.geometry as THREE.TubeGeometry).parameters.radius).toBe(HERO_SPINE_RADIUS)
    expect((spine.material as THREE.MeshStandardMaterial).color.getHex()).toBe(HERO_SPINE_COLOR)
    // 暖色端珠：全件唯一暖色球，落在脊柱上端。
    const beads = group.children.filter(
      (child) =>
        child instanceof THREE.Mesh &&
        child.geometry instanceof THREE.SphereGeometry &&
        (child.material as THREE.MeshStandardMaterial).color.getHex() === HERO_WARM_BEAD_COLOR
    ) as THREE.Mesh[]
    expect(beads).toHaveLength(1)
    expect((beads[0].geometry as THREE.SphereGeometry).parameters.radius).toBe(HERO_WARM_BEAD_RADIUS)
    expect(beads[0].position.y).toBeGreaterThan(1.5)
    // 两只脊柱套环：深色，半径 0.5，沿脊柱方向分列核心两侧。
    const collars = rings.filter(
      (ring) =>
        Math.abs((ring.geometry as THREE.TorusGeometry).parameters.radius - HERO_SPINE_COLLAR_RADIUS) <
        0.01
    ) as THREE.Mesh[]
    expect(collars).toHaveLength(2)
    collars.forEach((collar) => {
      expect((collar.material as THREE.MeshStandardMaterial).color.getHex()).toBe(HERO_SPINE_COLLAR_COLOR)
    })
    expect(HERO_SPINE_COLLAR_OFFSETS).toEqual([-1.5, 1.5])
    // 全部受光材质 + 同色自发光托底，无 MeshBasicMaterial。
    group.children.forEach((child) => {
      if (child instanceof THREE.Mesh) {
        expect(child.material).toBeInstanceOf(THREE.MeshStandardMaterial)
        const material = child.material as THREE.MeshStandardMaterial
        expect(material.emissive.getHex()).toBe(material.color.getHex())
        expect(material.emissiveIntensity).toBeGreaterThan(0)
      }
    })
  })

  it('ringRimMaxZ: 入场转角 0.25–0.7 rad 内主环环缘 z 均 < 2.4（粗线回归）', () => {
    for (let rotY = 0.25; rotY <= 0.7; rotY += 0.05) {
      expect(
        ringRimMaxZ(
          HERO_MAIN_RING_RADIUS,
          HERO_MAIN_RING_TILT_X,
          HERO_MAIN_RING_TILT_Y,
          rotY
        )
      ).toBeLessThan(HERO_RING_MAX_Z)
    }
    // 对照：旧侧立环在同样转角下会越线，证明该断言真能抓住缺陷。
    expect(ringRimMaxZ(3.2, Math.PI / 2.6 + 0.35, 0.5, 0.4)).toBeGreaterThanOrEqual(HERO_RING_MAX_Z)
  })

  it('sculptFormProgress: 文字先可读、雕塑后成形——0.8s 前为 0，2.0s 到 1，单调', () => {
    expect(HERO_FORM_START_S).toBe(0.8)
    expect(HERO_FORM_END_S).toBe(2.0)
    // t=0 文字即刻可读时雕塑未现形；0.4s 入场帧仍为 0。
    expect(sculptFormProgress(0)).toBe(0)
    expect(sculptFormProgress(0.4)).toBe(0)
    expect(sculptFormProgress(0.8)).toBe(0)
    expect(sculptFormProgress(2.0)).toBe(1)
    expect(sculptFormProgress(3.0)).toBe(1)
    expect(sculptFormProgress(10)).toBe(1)
    // 中段成形中：1.2s 约 0.26，1.4s（中点）为 0.5。
    expect(sculptFormProgress(1.2)).toBeGreaterThan(0.15)
    expect(sculptFormProgress(1.2)).toBeLessThan(0.4)
    expect(sculptFormProgress(1.4)).toBeCloseTo(0.5, 10)
    // 单调不减。
    let prev = 0
    for (let t = 0; t <= 2.0; t += 0.1) {
      const value = sculptFormProgress(t)
      expect(value).toBeGreaterThanOrEqual(prev)
      prev = value
    }
  })

  it('layoutHeroGroup 桌面：v3 巨物量级——中心 72%/48%、环径 46vw、右缘贴边', () => {
    // 画布高 = 视口高 − 72px 顶栏（Hero 段高逻辑）。
    const cases: Array<[number, number]> = [
      [1440, 828],
      [1920, 1008]
    ]
    cases.forEach(([width, height]) => {
      const { group } = buildHeroScene()
      layoutHeroGroup(group, width, height, false)
      const distance = 17.5
      const halfHeight = Math.tan(THREE.MathUtils.degToRad(HERO_FOV / 2)) * distance
      const halfWidth = halfHeight * (width / height)
      // 视觉中心屏占比：x 72%、y 48%（画布高口径，约 52% 屏高）。
      expect(0.5 + group.position.x / (2 * halfWidth)).toBeCloseTo(DESKTOP_GROUP_X_FRAC, 10)
      expect(0.5 - group.position.y / (2 * halfHeight)).toBeCloseTo(DESKTOP_GROUP_Y_FRAC, 10)
      // 主环外径 = 46vw（缩放反推），且缩放确实大于旧固定值 1。
      const ringDiameterFrac =
        (group.scale.x * HERO_MAIN_RING_OUTER_DIAMETER) / (2 * halfWidth)
      expect(ringDiameterFrac).toBeCloseTo(DESKTOP_RING_DIAMETER_FRAC, 10)
      expect(group.scale.x).toBeGreaterThan(1.5)
      // 环左缘约 49%：不压副题/正文右缘（约 45%），只与大字轻微对撞带相邻。
      const ringLeftFrac = DESKTOP_GROUP_X_FRAC - DESKTOP_RING_DIAMETER_FRAC / 2
      expect(ringLeftFrac).toBeGreaterThan(0.45)
      // 外廓右缘贴右边距线之外（>95%），巨物贴边裁切感成立。
      const rightFrac =
        0.5 + (group.position.x + HERO_SCULPT_EXTENT * group.scale.x) / (2 * halfWidth)
      expect(rightFrac).toBeGreaterThan(0.95)
      // 指针极端摆动（±0.12 rad）下外廓左缘最坏位移仍在屏宽 40% 之外，
      // 不吞掉左侧文案主体（h1 宽约 22vw、起于 5vw 边距）。
      const leftFrac =
        0.5 + (group.position.x - HERO_SCULPT_EXTENT * group.scale.x) / (2 * halfWidth)
      const worstLeftFrac =
        leftFrac -
        (HERO_SCULPT_EXTENT * group.scale.x * Math.sin(POINTER_MAX_ANGLE)) / (2 * halfWidth)
      expect(worstLeftFrac).toBeGreaterThan(0.4)
    })
  })

  it('layoutHeroGroup 窄屏三档：管组在右上口袋，不压联系按钮与 CTA（不靠缩放）', () => {
    // 旧右下布局中心屏占比 y≈0.875，正压联系按钮（375 宽 y 684–732）；
    // 新布局中心须在画布上部（y 占比 < 0.2）、右部（x 占比 0.7–0.85）。
    // three.js 里 +Y 朝上，屏占比 y = 0.5 − posY/(2·半高）——“靠上”
    // 必须是正 posY；负值是靠下（返工第一轮实拍证实），断言须锁住符号。
    // 本测试不断言缩放值——位置重构才是解法。
    // 封面重做未动窄屏分支：本测试自返工 ① 起原文保留。
    const cases: Array<[number, number]> = [
      [360, 800],
      [375, 812],
      [390, 844]
    ]
    cases.forEach(([width, height]) => {
      const { group } = buildHeroScene()
      layoutHeroGroup(group, width, height, true)
      const distance = 17.5 * 2.2
      const halfHeight = Math.tan(THREE.MathUtils.degToRad(HERO_FOV / 2)) * distance
      const halfWidth = halfHeight * (width / height)
      const fracX = 0.5 + group.position.x / (2 * halfWidth)
      const fracY = 0.5 - group.position.y / (2 * halfHeight)
      expect(group.position.y).toBeGreaterThan(0.6 * halfHeight)
      expect(fracX).toBeGreaterThan(0.7)
      expect(fracX).toBeLessThan(0.85)
      expect(fracY).toBeLessThan(0.2)
      expect(fracY).toBeGreaterThan(0)
    })
  })

  it('medianPixelColor: 按通道取中位数，空数组返回黑', () => {
    // 像素：纯蓝 (37,99,235) ×2 + 白 (255,255,255) ×1 → 中位仍是纯蓝。
    expect(
      medianPixelColor([37, 99, 235, 255, 37, 99, 235, 255, 255, 255, 255, 255])
    ).toEqual([37, 99, 235])
    expect(medianPixelColor([])).toEqual([0, 0, 0])
    expect(medianPixelColor([10, 20, 30, 255, 30, 40, 50, 255])).toEqual([20, 30, 40])
  })

  it('isSaturatedBrandBlue: 品牌蓝与手机旧读数通过，M2 淡蓝灰不通过', () => {
    expect(isSaturatedBrandBlue([37, 99, 235])).toBe(true)
    expect(isSaturatedBrandBlue([85, 115, 183])).toBe(true)
    expect(isSaturatedBrandBlue([167, 187, 233])).toBe(false)
    expect(isSaturatedBrandBlue([164, 180, 220])).toBe(false)
    expect(isSaturatedBrandBlue([242, 230, 201])).toBe(false)
  })
})
