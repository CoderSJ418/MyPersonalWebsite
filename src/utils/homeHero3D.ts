/**
 * homeHero3D — 首页 Hero 3D 主视觉的纯函数（Lusion 手法移植，不搬资产）
 *
 * 参数来源：~/workspace/research/lusion-tech-handoff.md
 * - §2.2（相机默认值）：fov 45、near 0.1、far 200 —— 确证
 * - §4.1（WebGL Hero 入场）：相机 z 25 → 17.5（back-out，0.3–2.0s）、
 *   FOV 偏移 100 → 0（back-out，0.3–3.0s）—— 确证
 * - §3.3（SecondOrderDynamics）：默认 f=1.5Hz、ζ=0.8、r=2，
 *   k1=ζ/(πf)、k2=1/(2πf)²、k3=rζ/(2πf) —— 确证
 * - §3.2：ease.backOut 为标准 back-out，但交接单未给常数，
 *   c1=1.70158 取标准值 —— 替代
 * - 窄屏拉远：交接单只给“按宽高比拉远”的方向，未给公式；
 *   clamp(1.1 / aspect, 1, 2.2) 为本站自定 —— 替代
 * - 指针目标角速度上限 ±0.12 rad、闲置自转 0.05 rad/s —— 替代
 *
 * 本文件是纯函数，不依赖 Vue / three，方便单测。
 * 几何与画面本身是原创组合（切面水晶 + 细圆环 + 轻粒子），
 * 不复制 Lusion 的十字管造型、模型、贴图与文案。
 *
 * 例外：文件末尾的 buildHeroScene / layoutHeroGroup / disposeHeroScene
 * 依赖 three，仅为让 HomeHero3D.vue 保持 < 200 行而放在此处；
 * 它们不含动画时序逻辑，只做场景搭建、布局与释放。
 *
 * 入场门控（HomeHero3D.vue 的 waitForPreloader 用到本文件的常量）：
 * 预加载器 overlay 没有 id（全仓无 id="preloader"），只能按
 * PRELOADER_OVERLAY_SELECTOR（class 含 --z-preloader，唯一出现处
 * 在 Preloader.vue）定位，MutationObserver 等它从 DOM 移除才开始入场；
 * 兜底 PRELOADER_FALLBACK_MS = 7000 大于预加载器自身的 FAILSAFE 6s
 *（usePreloader.ts），正常路径下观察器先触发，兜底只是保险。
 */

import * as THREE from 'three'

export const HERO_FOV = 45
export const HERO_NEAR = 0.1
export const HERO_FAR = 200

/** 入场：相机 z 起点 / 终点（交接单 §4.1，确证） */
export const INTRO_CAMERA_Z_START = 25
export const INTRO_CAMERA_Z_END = 17.5
/** 入场：相机 z 的时间窗口（秒，交接单 §4.1，确证） */
export const INTRO_CAMERA_START_S = 0.3
export const INTRO_CAMERA_END_S = 2.0
/** 入场：FOV 偏移起点（交接单 §4.1，确证） */
export const INTRO_FOV_OFFSET_START = 100
/** 入场：FOV 偏移的时间窗口（秒，交接单 §4.1，确证） */
export const INTRO_FOV_START_S = 0.3
export const INTRO_FOV_END_S = 3.0

/**
 * 标准 back-out 常数。交接单 §3.2 只写了“back-out”未给常数，
 * 取 Robert Penner 标准值 —— 替代。
 */
export const BACK_OUT_C1 = 1.70158

/** 窄屏拉远的宽高比阈值与系数上限 —— 替代（见文件头） */
export const NARROW_ASPECT_THRESHOLD = 1.1
export const NARROW_FACTOR_MAX = 2.2

/** 指针响应目标角上限（弧度）与闲置自转角速度（弧度/秒）—— 替代 */
export const POINTER_MAX_ANGLE = 0.12
export const IDLE_ROTATION_SPEED = 0.05

/** 粒子总数；低端机按 renderQuality 的 particleScale 减半 */
export const PARTICLE_COUNT = 200

/** SecondOrderDynamics 默认值（交接单 §3.3，确证） */
export const SOD_FREQUENCY = 1.5
export const SOD_DAMPING = 0.8
export const SOD_RESPONSE = 2

/**
 * 预加载器 overlay 的定位选择器：overlay 根 div 没有 id，只能按 class 里
 * 唯一的 `--z-preloader`（只在 Preloader.vue 出现一次，定义在 main.css）
 * 用属性选择器定位。不要用 `#preloader`——该 id 不存在，恒为 null。
 */
export const PRELOADER_OVERLAY_SELECTOR = '[class*="--z-preloader"]'

/**
 * 兜底超时：预加载器 7s 内未卸载也开始入场。必须大于预加载器自身的
 * FAILSAFE 6s（usePreloader.ts）：3s 兜底会在加载卡住时让入场跑在遮罩
 * 后面；正常路径下 MutationObserver 先触发，兜底只是保险。
 */
export const PRELOADER_FALLBACK_MS = 7000

/** 相机 z 钳制：下限 2（见 dolly-zoom 注释）/ 上限 80。 */
export const HERO_CAMERA_Z_MIN = 2
export const HERO_CAMERA_Z_MAX = 80

export type HeroMode = 'webgl' | 'static' | 'reduced'

export const clampNumber = (value: number, min: number, max: number): number =>
  value <= min ? min : value >= max ? max : value

const clamp01 = (value: number): number => clampNumber(value, 0, 1)

/** 标准 back-out：t=0 → 0，t=1 → 1，中段过冲 > 1。常数见 BACK_OUT_C1（替代）。 */
export const backOut = (t: number): number => {
  const p = clamp01(t)
  if (p === 0) return 0
  if (p === 1) return 1
  const c1 = BACK_OUT_C1
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2)
}

/** 区间进度：t 未到起点为 0，过了终点为 1。 */
const windowProgress = (t: number, start: number, end: number): number =>
  clamp01((t - start) / (end - start))

/** 入场相机 z：0.3–2.0s 内 25 → 17.5（back-out，确证）。 */
export const introCameraZ = (t: number): number => {
  const p = windowProgress(t, INTRO_CAMERA_START_S, INTRO_CAMERA_END_S)
  return INTRO_CAMERA_Z_START + (INTRO_CAMERA_Z_END - INTRO_CAMERA_Z_START) * backOut(p)
}

/** 入场 FOV 偏移：0.3–3.0s 内 100 → 0（back-out，确证）。 */
export const introFovOffset = (t: number): number => {
  const p = windowProgress(t, INTRO_FOV_START_S, INTRO_FOV_END_S)
  return INTRO_FOV_OFFSET_START * (1 - backOut(p))
}

/**
 * dolly-zoom 补偿：fov 变化时沿视线平移相机，使主体取景稳定。
 * 位移 = distance × (tan(fovBefore/2) / tan(fovAfter/2) − 1)，
 * fovBefore/fovAfter 为角度制；fov 不变时位移为 0。
 * fov 变宽（fovAfter > fovBefore，比值 < 1）时位移为负，即相机向主体
 * 靠近；fov 收窄时位移为正，相机远离。调用时旧 fov 必须是加偏移前
 * 的基准 fov、新 fov 是加偏移后的 fov——顺序反了会把相机推远，
 * 与 dolly-zoom 完全相反（入场起点：dollyCompensation(25, 45, 145)
 * ≈ −21.7，z ≈ 3.3；而反向调用会得到 +166，z 被钳制到上限）。
 */
export const dollyCompensation = (
  distance: number,
  fovBeforeDeg: number,
  fovAfterDeg: number
): number => {
  const before = Math.tan(((fovBeforeDeg / 2) * Math.PI) / 180)
  const after = Math.tan(((fovAfterDeg / 2) * Math.PI) / 180)
  if (after === 0) return 0
  return distance * (before / after - 1)
}

/**
 * 窄屏拉远系数：aspect < 1.1 时相机 z 乘以 clamp(1.1 / aspect, 1, 2.2)。
 * 1440×900（aspect 1.6）→ 1；375×812（aspect ≈ 0.46）→ 2.2。
 * 公式为本站自定 —— 替代。
 */
export const narrowDistanceFactor = (width: number, height: number): number => {
  if (width <= 0 || height <= 0) return 1
  const aspect = width / height
  if (aspect >= NARROW_ASPECT_THRESHOLD) return 1
  return clampNumber(NARROW_ASPECT_THRESHOLD / aspect, 1, NARROW_FACTOR_MAX)
}

/**
 * 回退判定：无 WebGL → 静态（CSS 渐变 + SVG 轮廓）；
 * 有 WebGL 但用户偏好减少动态 → 单帧最终姿态；
 * 其余 → 完整 WebGL 入场与指针响应。
 */
export const decideHeroMode = (options: {
  webglSupported: boolean
  prefersReducedMotion: boolean
}): HeroMode => {
  if (!options.webglSupported) return 'static'
  if (options.prefersReducedMotion) return 'reduced'
  return 'webgl'
}

/** 入场完成后的相机静止距离（含窄屏拉远系数）。 */
export const finalCameraDistance = (width: number, height: number): number =>
  INTRO_CAMERA_Z_END * narrowDistanceFactor(width, height)

/**
 * SecondOrderDynamics 二阶弹簧（交接单 §3.3，确证）：
 * 默认 f=1.5Hz、ζ=0.8、r=2；系数 k1=ζ/(πf)、k2=1/(2πf)²、k3=rζ/(2πf)；
 * 半隐式欧拉更新，dt 钳制到 0.05s 以内。
 */
export class SecondOrderDynamics {
  private value: number
  private velocity = 0
  private prevTarget: number
  private readonly frequency: number
  private readonly damping: number
  private readonly response: number

  constructor(
    frequency: number = SOD_FREQUENCY,
    damping: number = SOD_DAMPING,
    response: number = SOD_RESPONSE,
    initial: number = 0
  ) {
    this.frequency = frequency
    this.damping = damping
    this.response = response
    this.value = initial
    this.prevTarget = initial
  }

  get current(): number {
    return this.value
  }

  reset(value: number): void {
    this.value = value
    this.velocity = 0
    this.prevTarget = value
  }

  update(dt: number, target: number): number {
    const step = clampNumber(dt, 0, 0.05)
    if (step === 0) return this.value
    const k1 = this.damping / (Math.PI * this.frequency)
    const k2 = 1 / Math.pow(2 * Math.PI * this.frequency, 2)
    const k3 = (this.response * this.damping) / (2 * Math.PI * this.frequency)
    const targetVelocity = (target - this.prevTarget) / step
    this.prevTarget = target
    const acceleration =
      (target + k3 * targetVelocity - this.value - k1 * this.velocity) / k2
    this.velocity += acceleration * step
    this.value += this.velocity * step
    return this.value
  }
}

/* ---- three 场景搭建（仅为 HomeHero3D.vue 保持 < 200 行而放此处） ---- */

export const HERO_BRAND_BLUE = 0x2563eb
export const HERO_WARM_BEIGE = 0xf2e6c9
export const HERO_DUSK_ORANGE = 0xe8915a

export interface HeroSceneParts {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  group: THREE.Group
  rings: THREE.Mesh[]
}

/**
 * 原创组合：切面水晶（Icosahedron detail 0 + flatShading，品牌蓝为主，
 * 暖米八面体 + 暮光橙四面体点缀）+ 2 个细圆环轨道 + 轻粒子；
 * 半球光 + 主方向光 + 品牌蓝点光。浅色底由组件的 CSS 渐变提供。
 */
export const buildHeroScene = (particleCount: number): HeroSceneParts => {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(HERO_FOV, 1, HERO_NEAR, HERO_FAR)
  camera.position.set(0, 0, INTRO_CAMERA_Z_END)
  scene.add(new THREE.HemisphereLight(0xffffff, 0xdbeafe, 0.35))
  const sun = new THREE.DirectionalLight(0xffffff, 0.7)
  sun.position.set(5, 8, 6)
  scene.add(sun)
  const accent = new THREE.PointLight(HERO_BRAND_BLUE, 40, 0, 2)
  accent.position.set(-4, 2, 4)
  scene.add(accent)
  const group = new THREE.Group()
  group.add(
    new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.6, 0),
      new THREE.MeshStandardMaterial({
        color: HERO_BRAND_BLUE,
        flatShading: true,
        roughness: 1,
        metalness: 0.1,
        // 粗糙度 0.35 时切面镜面高光把白光反射进相机，主体面被冲淡成
        // (164,180,220) 淡蓝灰；改为 1.0 消除镜面泛光，只留漫反射 +
        // 自发光，主体面应读作品牌蓝（协调人复核后一次调整）。
        // 自发光 0.3：桌面终态终面曾被半球光 + 方向光冲淡成淡蓝灰，
        // 加一点品牌蓝自发光让主体面在任何朝向都一眼读作品牌蓝。
        // 注：只加自发光不够——实测终态中位色仍为 (167,187,233) 淡蓝灰，
        // 白光（半球 0.75 + 方向 1.2）才是冲淡主因，故同轮把半球光
        // 0.75 → 0.35、方向光 1.2 → 0.7；此后再不调灯光。
        emissive: HERO_BRAND_BLUE,
        emissiveIntensity: 0.3
      })
    )
  )
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.55, 0),
    new THREE.MeshStandardMaterial({ color: HERO_WARM_BEIGE, flatShading: true, roughness: 0.6 })
  )
  core.position.set(0.9, 0.7, 0.9)
  group.add(core)
  const ember = new THREE.Mesh(
    new THREE.TetrahedronGeometry(0.42, 0),
    new THREE.MeshStandardMaterial({ color: HERO_DUSK_ORANGE, flatShading: true, roughness: 0.5 })
  )
  ember.position.set(-1.1, -0.8, 0.7)
  group.add(ember)
  const rings = [2.6, 3.2].map((radius, index) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.02, 8, 128),
      new THREE.MeshBasicMaterial({ color: index === 0 ? 0x93c5fd : HERO_DUSK_ORANGE })
    )
    ring.rotation.x = Math.PI / 2.6 + index * 0.35
    ring.rotation.y = index * 0.5
    group.add(ring)
    return ring
  })
  const count = Math.max(1, Math.round(particleCount))
  const positions = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const radius = 2.5 + Math.random() * 4
    const theta = Math.random() * Math.PI * 2
    const phi = Math.acos(2 * Math.random() - 1)
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta)
    positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta)
    positions[i * 3 + 2] = radius * Math.cos(phi)
  }
  const particleGeometry = new THREE.BufferGeometry()
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  group.add(
    new THREE.Points(
      particleGeometry,
      new THREE.PointsMaterial({ color: HERO_BRAND_BLUE, size: 0.06, transparent: true, opacity: 0.55 })
    )
  )
  scene.add(group)
  return { scene, camera, group, rings }
}

/**
 * 组合布局：桌面（宽高比 ≥ 1.1 且非小屏）放右侧，x=3.1；
 * 窄屏放右下角：中心 (0.68 × 半宽，-0.75 × 半高），缩放 0.7。
 * 375×812 实测：两颗 CTA 上下叠放、右缘约 x=250、下缘约 y=645，
 * 右下角是唯一既偏下又不压标题/CTA 的空位（实测环边 x≥267、底 ≤636）。
 */
export const layoutHeroGroup = (
  group: THREE.Group,
  width: number,
  height: number,
  smallScreen: boolean
): void => {
  if (width <= 0 || height <= 0) return
  const aspect = width / height
  const distance = finalCameraDistance(width, height)
  const halfHeight = Math.tan(THREE.MathUtils.degToRad(HERO_FOV / 2)) * distance
  if (aspect >= NARROW_ASPECT_THRESHOLD && !smallScreen) {
    group.position.set(3.1, 0.3, 0)
    group.scale.setScalar(1)
  } else {
    group.position.set(halfHeight * aspect * 0.68, -halfHeight * 0.75, 0)
    group.scale.setScalar(0.7)
  }
}

/** 释放场景内全部几何体与材质（渲染器本身由调用方 dispose）。 */
export const disposeHeroScene = (scene: THREE.Scene): void => {
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined
    if (Array.isArray(material)) material.forEach((item) => item.dispose())
    else if (material) material.dispose()
  })
}
