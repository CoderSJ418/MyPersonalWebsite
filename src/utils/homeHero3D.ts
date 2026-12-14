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
 *
 * 封面重做（2026-12-01，桌面首屏当原创作品集封面重做）：
 * 旧十字管 + 双轨道环 + 120 颗粒子在 1440×900 稳态下只有约 250px，
 * 像塑料管拼装，橙环抢主体、右侧空。整件替换为一件连续、非对称的
 * 工程雕塑——主环嵌合切面核心（见 buildHeroScene）：
 * 一只深钴蓝主环（雕塑本体，不是轨道）+ 一颗偏心嵌合的切面核心
 * （二十面体，flatShading）+ 一根穿过环与核心的连续脊柱（TubeGeometry
 * 沿 CatmullRom 曲线，一件成形）+ 脊柱上端一颗极小暖色端珠（全件唯一
 * 暖色）+ 两只脊柱套环（核心出入处的接头件）。无粒子、无轨道环、
 * 无多套轨道。配色统一深钴蓝主体 + 青蓝高光 + 极少量暖色；灯光为
 * 方向主光 + 青蓝轮廓光（背面）+ 半球柔和补光；材质全部
 * MeshStandardMaterial，有明暗层次，不用 MeshBasicMaterial。
 *
 * 入场镜头/时序数值一律不动（相机 z 25→17.5 / 0.3–2.0s、FOV 偏移
 * 100→0 / 0.3–3.0s、back-out、dolly 补偿、SOD f=1.5/ζ=0.8/r=2、
 * DPR 上限 1.5）。循环启停逻辑不在本文件。
 * 成形时序（本站自定，见 sculptFormProgress）：文字在预加载器退出
 * 后即刻可读（t=0），雕塑 0.8s 才开始成形、2.0s 成形完毕——先读到
 * 内容，再看见主体成形；成形只改缩放，不动相机/入场计时。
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

/** 雕塑成形窗口（秒，本站自定）：0.8s 开始、2.0s 成形完毕。
 * 文字在 t=0 即刻可读，雕塑晚于文字可读时刻成形；成形只改缩放。 */
export const HERO_FORM_START_S = 0.8
export const HERO_FORM_END_S = 2.0

/** 主环：半径 3.0、管 0.55，倾角 x 0.45 / y −0.30（近乎正对相机，
 * 环缘 z 见 ringRimMaxZ 锁定 < 2.4；旧侧立环是入场粗线冲出的根因）。 */
export const HERO_MAIN_RING_RADIUS = 3.0
export const HERO_MAIN_RING_TUBE = 0.55
export const HERO_MAIN_RING_TILT_X = 0.45
export const HERO_MAIN_RING_TILT_Y = -0.3
/** 主环缘 z 上限：相机初段 z≈3.27，环缘须 < 2.4 才安全。 */
export const HERO_RING_MAX_Z = 2.4
/** 主环色：深钴蓝（雕塑主体色）。 */
export const HERO_MAIN_RING_COLOR = 0x1e40af

/** 切面核心：二十面体半径 1.35，偏心嵌合在主环内（非对称的来源），
 * flatShading 切面 catches 主光与轮廓光。 */
export const HERO_CORE_RADIUS = 1.35
export const HERO_CORE_COLOR = 0x2563eb
export const HERO_CORE_OFFSET: readonly [number, number, number] = [0.45, -0.35, 0.15]

/** 连续脊柱：沿 CatmullRom 曲线的一根 Tube，穿过主环与核心，
 * 全件唯一的连续贯穿件；管 0.34，青蓝色。 */
export const HERO_SPINE_RADIUS = 0.34
export const HERO_SPINE_COLOR = 0x3b82f6
export const HERO_SPINE_POINTS: ReadonlyArray<readonly [number, number, number]> = [
  [-3.4, -2.0, 0.5],
  [-1.2, -0.7, 0.25],
  [0.45, -0.35, 0.15],
  [1.8, 0.9, -0.1],
  [3.0, 1.9, -0.4]
]
/** 脊柱上端暖色端珠：全件唯一暖色，半径 0.42，暮光橙。 */
export const HERO_WARM_BEAD_RADIUS = 0.42
export const HERO_WARM_BEAD_COLOR = 0xe8915a
/** 脊柱套环：核心出入处各一只（接头件），半径 0.5、管 0.09，深色。 */
export const HERO_SPINE_COLLAR_RADIUS = 0.5
export const HERO_SPINE_COLLAR_TUBE = 0.09
export const HERO_SPINE_COLLAR_COLOR = 0x1e3a8a
/** 套环中心沿脊柱方向的位置（距核心中心的有向距离）：−1.5 / +1.5。 */
export const HERO_SPINE_COLLAR_OFFSETS = [-1.5, 1.5] as const

/** 雕塑外廓半径：最远部件点到组中心的距离（主环 3.0+0.55=3.55；
 * 脊柱端点 (3.0,1.9,−0.4) 模 ≈ 3.57；取 3.95 含暖色端珠与指针摆动余量）。
 * 供布局断言：左缘屏占比与指针极端态不得穿进文字区。 */
export const HERO_SCULPT_EXTENT = 3.95

/** 灯光：方向主光 1.15（相机侧 5,7,9）+ 青蓝轮廓光 0.85（背面 −6,4,−7）
 * + 半球柔和补光 0.5；配合 emissive 下限，明暗层次与饱和品牌蓝兼得。 */
export const HERO_KEY_LIGHT_INTENSITY = 1.15
export const HERO_RIM_LIGHT_INTENSITY = 0.85
export const HERO_RIM_LIGHT_COLOR = 0x7dd3fc
export const HERO_HEMISPHERE_INTENSITY = 0.5
export const HERO_EMISSIVE_INTENSITY = 0.3
/** 桌面布局（v3 设计体系 §3.1）：雕塑视觉中心落在屏宽 72%、屏高约 52%
 * （画布高 = 视口高 − 72px 顶栏，52% 屏高换算为画布高约 48%），
 * 主环外径约 46vw——巨物量级，左缘约 49% 屏宽、右缘约 95%（贴右边距
 * 线），与左侧 display 大字对撞；h1 右字与环体可轻微重叠（≤10% 字宽）。
 * 缩放由目标环径反推（见 layoutHeroGroup），不再是固定 1。 */
export const DESKTOP_GROUP_X_FRAC = 0.72
export const DESKTOP_GROUP_Y_FRAC = 0.48
/** 主环外径目标（占视口宽比例） */
export const DESKTOP_RING_DIAMETER_FRAC = 0.46
/** 主环外径（世界单位，未缩放）：2 × (半径 3.0 + 管 0.55) = 7.1 */
export const HERO_MAIN_RING_OUTER_DIAMETER =
  2 * (HERO_MAIN_RING_RADIUS + HERO_MAIN_RING_TUBE)
/** 窄屏布局：管组放右上口袋（0.62 × 半宽，+0.77 × 半高），贴近标题
 * 右上方、悬浮联系按钮与两个 CTA 之上；缩放保持 0.7 不动——位置重构
 * 才是解法，不许再缩（旧值右下 (0.68, −0.75) 正压在联系按钮上）。
 * 注意符号：three.js 里 +Y 朝上，屏占比 y = 0.5 − posY/(2·半高），
 * 所以“靠上”必须是 +0.77（−0.77 是靠下，返工第一轮实拍已证实）。 */
export const NARROW_GROUP_X_FRAC = 0.62
export const NARROW_GROUP_Y_FRAC = 0.77
export const NARROW_GROUP_SCALE = 0.7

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
 * 雕塑成形进度（本站自定）：入场 t=0 时文字即刻可读，雕塑在
 * HERO_FORM_START_S（0.8s）前为 0（未现形），到 HERO_FORM_END_S
 *（2.0s）平滑到 1（成形完毕）；smoothstep，单调不减。
 * 只用作组缩放系数，不动相机、FOV 与入场计时。
 */
export const sculptFormProgress = (elapsedS: number): number => {
  const p = windowProgress(elapsedS, HERO_FORM_START_S, HERO_FORM_END_S)
  return p * p * (3 - 2 * p)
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
  /** 主环（雕塑本体），供组件在入场中保持其姿态（不另转）。 */
  mainRing: THREE.Mesh
  /** 切面核心。 */
  core: THREE.Mesh
}

/**
 * 原创工程雕塑“主环嵌合切面核心”：一只深钴蓝主环（R 3.0 / 管 0.55，
 * 近乎正对相机）+ 一颗偏心嵌合的切面核心（二十面体 r 1.35，flatShading，
 * 偏置 (0.45,−0.35,0.15)）+ 一根穿过环与核心的连续脊柱（TubeGeometry
 * 沿 CatmullRom 曲线，管 0.34）+ 脊柱上端一颗暖色端珠（全件唯一暖色）
 * + 两只脊柱套环（核心出入处的接头件）。无粒子、无轨道环、无多套轨道。
 * 材质全部 MeshStandardMaterial（粗糙 0.32–0.45、低金属、同色自发光
 * 0.3 作颜色下限）；场景配方向主光 + 青蓝轮廓光（背面）+ 半球柔和补光。
 * 浅色底由组件 CSS 渐变提供。组内共 6 件。
 */
export const buildHeroScene = (): HeroSceneParts => {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(HERO_FOV, 1, HERO_NEAR, HERO_FAR)
  camera.position.set(0, 0, INTRO_CAMERA_Z_END)
  const group = new THREE.Group()
  const keyLight = new THREE.DirectionalLight(0xffffff, HERO_KEY_LIGHT_INTENSITY)
  keyLight.position.set(5, 7, 9)
  scene.add(keyLight)
  const rimLight = new THREE.DirectionalLight(HERO_RIM_LIGHT_COLOR, HERO_RIM_LIGHT_INTENSITY)
  rimLight.position.set(-6, 4, -7)
  scene.add(rimLight)
  scene.add(new THREE.HemisphereLight(0xffffff, 0xdbeafe, HERO_HEMISPHERE_INTENSITY))
  const standard = (
    color: number,
    roughness = 0.4,
    metalness = 0.2,
    emissiveIntensity = HERO_EMISSIVE_INTENSITY,
    flatShading = false
  ): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      emissive: color,
      emissiveIntensity,
      flatShading
    })
  // 主环：雕塑本体，不是轨道。近乎正对相机，环缘 z 由 ringRimMaxZ 锁定。
  const mainRing = new THREE.Mesh(
    new THREE.TorusGeometry(HERO_MAIN_RING_RADIUS, HERO_MAIN_RING_TUBE, 24, 128),
    standard(HERO_MAIN_RING_COLOR, 0.35, 0.25)
  )
  mainRing.rotation.x = HERO_MAIN_RING_TILT_X
  mainRing.rotation.y = HERO_MAIN_RING_TILT_Y
  group.add(mainRing)
  // 切面核心：偏心嵌合，非对称的来源；切面 catch 主光与轮廓光。
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(HERO_CORE_RADIUS, 0),
    standard(HERO_CORE_COLOR, 0.42, 0.15, HERO_EMISSIVE_INTENSITY, true)
  )
  core.position.set(...HERO_CORE_OFFSET)
  core.rotation.set(0.3, 0.5, 0.15)
  group.add(core)
  // 连续脊柱：沿 CatmullRom 曲线的一根管，穿过主环与核心，一件成形。
  const spineCurve = new THREE.CatmullRomCurve3(
    HERO_SPINE_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z))
  )
  const spine = new THREE.Mesh(
    new THREE.TubeGeometry(spineCurve, 64, HERO_SPINE_RADIUS, 24, false),
    standard(HERO_SPINE_COLOR, 0.38, 0.2)
  )
  group.add(spine)
  // 暖色端珠：脊柱上端，全件唯一暖色。
  const beadEnd = HERO_SPINE_POINTS[HERO_SPINE_POINTS.length - 1]
  const bead = new THREE.Mesh(
    new THREE.SphereGeometry(HERO_WARM_BEAD_RADIUS, 24, 18),
    standard(HERO_WARM_BEAD_COLOR, 0.45, 0.1, 0.25)
  )
  bead.position.set(...beadEnd)
  group.add(bead)
  // 两只脊柱套环：核心出入处的接头件，环面垂直于脊柱方向。
  const spineDir = new THREE.Vector3(6.4, 3.9, -0.9).normalize()
  const collarGeometry = new THREE.TorusGeometry(
    HERO_SPINE_COLLAR_RADIUS,
    HERO_SPINE_COLLAR_TUBE,
    16,
    48
  )
  const collarMaterial = standard(HERO_SPINE_COLLAR_COLOR, 0.55, 0.15, 0.25)
  HERO_SPINE_COLLAR_OFFSETS.forEach((offset) => {
    const collar = new THREE.Mesh(collarGeometry, collarMaterial)
    collar.position.set(
      HERO_CORE_OFFSET[0] + spineDir.x * offset,
      HERO_CORE_OFFSET[1] + spineDir.y * offset,
      HERO_CORE_OFFSET[2] + spineDir.z * offset
    )
    collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), spineDir)
    group.add(collar)
  })
  scene.add(group)
  return { scene, camera, group, mainRing, core }
}

/**
 * 主环缘 z 上限（纯函数，供单测锁定入场粗线缺陷）：环面法线经 tiltX/tiltY、
 * 再经整组绕 Y 转 groupRotY 后，环缘点 z 的最大值 = r·√(1 − (n·ẑ)²)。
 * 入场转角范围约 0.25–0.7 rad（闲置 0.4→0.55 + 指针弹簧 ±0.15），
 * 该区间内主环的上限都须 < HERO_RING_MAX_Z（2.4），相机初段 z≈3.27。
 */
export const ringRimMaxZ = (
  radius: number,
  tiltX: number,
  tiltY: number,
  groupRotY: number
): number => {
  // 环面法线初值 (0,0,1)，先绕 X 转 tiltX、再绕 Y 转 tiltY（three.js
  // Euler 'XYZ'：R = Rx·Ry·Rz，法线 → (sin y, −sin x·cos y, cos x·cos y)），
  // 再随整组绕 Y 转 groupRotY。
  const nx = Math.sin(tiltY)
  const nz = Math.cos(tiltY) * Math.cos(tiltX)
  const cosY = Math.cos(groupRotY)
  const sinY = Math.sin(groupRotY)
  const nzAfter = -sinY * nx + cosY * nz
  return radius * Math.sqrt(Math.max(0, 1 - nzAfter * nzAfter))
}

export type RgbTuple = readonly [number, number, number]

/**
 * 终态像素中位色：对 RGBA 平铺数组按通道取中位数（抗边缘/抗锯齿噪点，
 * 比均值更能代表管体主体面）。空数组返回 [0, 0, 0]。
 */
export const medianPixelColor = (pixels: ArrayLike<number>): [number, number, number] => {
  const count = Math.floor(pixels.length / 4)
  if (count === 0) return [0, 0, 0]
  const channels: Array<Array<number>> = [[], [], []]
  for (let i = 0; i < count; i++) {
    channels[0].push(pixels[i * 4])
    channels[1].push(pixels[i * 4 + 1])
    channels[2].push(pixels[i * 4 + 2])
  }
  return channels.map((values) => {
    const sorted = values.sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    return sorted.length % 2 === 1
      ? sorted[mid]
      : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
  }) as [number, number, number]
}

/**
 * 饱和品牌蓝判定（M2 缺陷 3 的验收线）：B ≥ 180 且 B−R ≥ 90 且 R ≤ 120。
 * 品牌蓝 (37,99,235)：B−R=198 → 通过；M2 淡蓝灰 (167,187,233)：
 * B−R=66、R=167 → 不通过；手机旧读数 (85,115,183)：B−R=98 → 通过。
 */
export const isSaturatedBrandBlue = (rgb: RgbTuple): boolean => {
  const [r, , b] = rgb
  return b >= 180 && b - r >= 90 && r <= 120
}

/**
 * 组合布局：桌面（宽高比 ≥ 1.1 且非小屏）按 v3 规格——中心屏占比
 * (0.72, 0.48)、主环外径 46vw，缩放 = 目标环径世界宽 / 环外径 7.1
 * （1440×828 画布约 1.63、1920×1008 约 1.79）；离屏门控与 DPR cap
 * 在 HomeHero3D 内，不受缩放影响。入场成形缩放乘在基准缩放之上，
 * 成形期相机 z 仍远大于放大后的环缘 z，无粗线冲出（见 ringRimMaxZ）。
 * 窄屏放右上口袋：中心 (0.62 × 半宽，+0.77 × 半高），缩放保持 0.7。
 * 375×812 实测：标题/副标题在左，右上是徽章右方到标题上方的空口袋；
 * 旧右下 (0.68, −0.75) 正压在悬浮联系按钮（375 宽：x 307–355、
 * y 684–732）上，且擦到两个 CTA 下缘——位置重构，不靠缩小。
 * 窄屏分支自返工 ① 起未变，见单测“窄屏三档”锁定。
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
    const halfWidth = halfHeight * aspect
    group.position.set(
      (DESKTOP_GROUP_X_FRAC * 2 - 1) * halfWidth,
      (1 - DESKTOP_GROUP_Y_FRAC * 2) * halfHeight,
      0
    )
    group.scale.setScalar(
      (DESKTOP_RING_DIAMETER_FRAC * 2 * halfWidth) / HERO_MAIN_RING_OUTER_DIAMETER
    )
  } else {
    group.position.set(
      halfHeight * aspect * NARROW_GROUP_X_FRAC,
      halfHeight * NARROW_GROUP_Y_FRAC,
      0
    )
    group.scale.setScalar(NARROW_GROUP_SCALE)
  }
}

/** 释放场景内全部几何体、材质与贴图（渲染器本身由调用方 dispose）。 */
export const disposeHeroScene = (scene: THREE.Scene): void => {
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined
    const disposeOne = (item: THREE.Material): void => {
      const withMap = item as THREE.MeshStandardMaterial
      if (withMap.map) withMap.map.dispose()
      item.dispose()
    }
    if (Array.isArray(material)) material.forEach(disposeOne)
    else if (material) disposeOne(material)
  })
}
