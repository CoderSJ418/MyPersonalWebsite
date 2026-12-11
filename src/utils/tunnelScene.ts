/**
 * tunnelScene — 首页 M11 隧道穿越的纯函数 + three 场景搭建
 *
 * 参数来源（唯一）：~/workspace/research/lusion-tech-handoff.md
 * - §4.6（GoalBlackTunnel，L22978/L23091/L24124）：隧道内相机
 *   PerspectiveCamera(60, 1)；黑隧道 dollyZoom 偏移
 *   cameraDollyZoomFovOffset = sin(ratio×10 + time) × 7.5 × smoothstep(0, .2, ratio)
 * - §4.8（LINES_DATA_LIST，L20847）：line_goal #94fffb → #1285dc、
 *   line_reel #5a90ff → #2a38ee
 * - §2.1：DPR 上限 min(1.5, dpr)、像素预算 2560×1440（复用 useRenderQuality）
 * - §2.2：相机 near 0.1 / far 200（全局相机默认值）
 *
 * 替代（本站简化版程序化隧道，如实标注）：
 * - 反馈 FBO 不做（原版 MirroredRepeatWrapping + greeble 贴图 + grid 几何，
 *   模型/贴图是 Lusion 的，一件不能搬）；本站用自建圆环 + 纵向发光线 +
 *   尘点 + 指数雾，相机穿行即相对运动
 * - 跑道高 220vh、环数/间距/半径、相机起止 z、雾密度、尘点数、纵向线数、
 *   轻微横向摆动均为本站自定
 * - ease.lusion 本段未单独使用：相机进度须与滚动严格可逆（线性映射），
 *   无独立入场 tween；滚动平滑复用宇航员的一阶 dampProgress（factor 0.12）。
 * - 2026-12-11 用户要求删除本段全部自编叙事文案及其专属逻辑
 *   （文案淡入淡出回调一并移除），不放替代文案。
 *
 * 本文件除 buildTunnelScene / disposeTunnelScene / createTunnelSession 外是
 * 纯函数，不依赖 Vue，方便单测；three 函数只做场景搭建与释放，不含动画
 * 时序；createTunnelSession 是框架无关的运行时会话（renderer / 循环 /
 * 监听器），组件只做接线与模板，保持 < 200 行。
 */

import * as THREE from 'three'

import { dampProgress } from '@/utils/astronautFall'
import { isWebGLAvailable } from '@/utils/webglSupport'
import { ScreenPaintPass } from '@/utils/screenPaint'

export { isWebGLAvailable }

/** 隧道内相机 FOV（交接单 §4.6，L24124，确证） */
export const TUNNEL_FOV = 60
/** near / far（交接单 §2.2 全局相机默认值，确证） */
export const TUNNEL_NEAR = 0.1
export const TUNNEL_FAR = 200
/** 跑道高度（vh）：本站自定，替代。比宇航员的 260vh 短——隧道只是过渡段。 */
export const TUNNEL_RUNWAY_VH = 220
/** 圆环数 / 间距 / 半径 / 管径（世界单位）：本站自定，替代 */
export const TUNNEL_RING_COUNT = 24
export const TUNNEL_RING_SPACING = 2
export const TUNNEL_RING_RADIUS = 3
export const TUNNEL_RING_TUBE = 0.035
/** 相机 z 起止：起段在首环前方 8 单位，末段穿过末环 4 单位（本站自定，替代） */
export const TUNNEL_CAMERA_Z_START = 10
export const TUNNEL_CAMERA_Z_END = -40
/** 首环 z（相机起段前方 8 单位处） */
export const TUNNEL_FIRST_RING_Z = 2
/** dolly zoom 公式系数（交接单 §4.6，L23091，确证） */
export const TUNNEL_DOLLY_AMPLITUDE = 7.5
export const TUNNEL_DOLLY_FREQUENCY = 10
/** 指数雾密度：本站自定，替代。远环渐隐，只留近处环与纵线。 */
export const TUNNEL_FOG_DENSITY = 0.045
/** 尘点数 / 纵向发光线数：本站自定，替代 */
export const TUNNEL_DUST_COUNT = 300
export const TUNNEL_LINE_COUNT = 6
/** 线条色（交接单 §4.8，LINES_DATA_LIST，确证） */
export const LINE_GOAL_COLOR_0 = '#94fffb'
export const LINE_GOAL_COLOR_1 = '#1285dc'
export const LINE_REEL_COLOR_0 = '#5a90ff'
export const LINE_REEL_COLOR_1 = '#2a38ee'
/** 隧道深色底（本站自有色值，与宇航员深色段同系） */
export const TUNNEL_BACKGROUND = '#020617'

export type TunnelMode = 'webgl' | 'reduced' | 'static'

export interface TunnelCameraState {
  x: number
  y: number
  z: number
  fov: number
}

export const clamp01 = (value: number): number => (value <= 0 ? 0 : value >= 1 ? 1 : value)

export const clampNumber = (value: number, min: number, max: number): number =>
  value <= min ? min : value >= max ? max : value

/** 标准 smoothstep：edge0 → 0，edge1 → 1，区间外钳制。 */
export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  if (edge1 <= edge0) return x < edge0 ? 0 : 1
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

const hexToRgb = (hex: string): [number, number, number] => {
  const clean = hex.replace('#', '')
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ]
}

const toHexByte = (v: number): string =>
  Math.round(clampNumber(v, 0, 255))
    .toString(16)
    .padStart(2, '0')

/** 两色线性插值，t 越界钳制到 [0, 1]，返回小写 #rrggbb。 */
export const lerpHexColor = (color0: string, color1: string, t: number): string => {
  const p = clamp01(t)
  const [r0, g0, b0] = hexToRgb(color0)
  const [r1, g1, b1] = hexToRgb(color1)
  return `#${toHexByte(r0 + (r1 - r0) * p)}${toHexByte(g0 + (g1 - g0) * p)}${toHexByte(
    b0 + (b1 - b0) * p
  )}`
}

/** 第 i 个圆环的颜色：沿 line_goal #94fffb → #1285dc 渐变。 */
export const ringColorAt = (index: number, count: number): string =>
  lerpHexColor(LINE_GOAL_COLOR_0, LINE_GOAL_COLOR_1, count <= 1 ? 0 : index / (count - 1))

/** 第 i 条纵向发光线的颜色：偶数线走 line_goal、奇数线走 line_reel 渐变。 */
export const lineColorAt = (index: number, count: number): string => {
  const t = count <= 1 ? 0 : index / (count - 1)
  return index % 2 === 0
    ? lerpHexColor(LINE_GOAL_COLOR_0, LINE_GOAL_COLOR_1, t)
    : lerpHexColor(LINE_REEL_COLOR_0, LINE_REEL_COLOR_1, t)
}

/**
 * 段内滚动进度：0 = 该段刚进入视口底部，1 = 该段已完全滚过视口顶部。
 * 与宇航员 sectionScrollProgress 同式（只读原生滚动位置，不做滚动劫持）。
 */
export const tunnelProgress = (
  sectionTop: number,
  sectionHeight: number,
  viewportHeight: number
): number => {
  if (sectionHeight <= 0 || viewportHeight <= 0) return 0
  return clamp01((viewportHeight - sectionTop) / (viewportHeight + sectionHeight))
}

/**
 * 黑隧道 dolly zoom 偏移（交接单 §4.6，L23091，确证）：
 * sin(ratio×10 + time) × 7.5 × smoothstep(0, .2, ratio)。
 * ratio 为 0 时 smoothstep 为 0，偏移恒为 0；幅值恒 ≤ 7.5。
 */
export const dollyZoomFovOffset = (ratio: number, timeSeconds: number): number => {
  const offset =
    Math.sin(clamp01(ratio) * TUNNEL_DOLLY_FREQUENCY + timeSeconds) *
    TUNNEL_DOLLY_AMPLITUDE *
    smoothstep(0, 0.2, ratio)
  // sin 为负时 ×0 得 -0，归一化为 0（fov 计算不受影响，但 -0 会让单测的 toBe 失败）。
  return offset === 0 ? 0 : offset
}

/**
 * 滚动进度 → 相机状态，可逆（滚回即后退）。
 * z 从起段线性穿到末段；fov = 60 + dolly 偏移；x/y 为本站自定的
 * 轻微横向摆动（替代，防画面过直，幅值 ≤ 0.25 / 0.1 世界单位）。
 */
export const cameraStateForProgress = (
  progress: number,
  timeSeconds: number
): TunnelCameraState => {
  const p = clamp01(progress)
  return {
    x: 0.25 * Math.sin(p * Math.PI * 2),
    y: 0.1 * Math.sin(p * Math.PI),
    z: TUNNEL_CAMERA_Z_START + (TUNNEL_CAMERA_Z_END - TUNNEL_CAMERA_Z_START) * p,
    fov: TUNNEL_FOV + dollyZoomFovOffset(p, timeSeconds)
  }
}

/**
 * 舞台不透明度（与宇航员 updateStageOpacity 同式）：段顶进入视口后
 * 半屏内淡入，段底进入视口后半屏内淡出；低于 10% 直接归零，防页底残影。
 */
export const stageOpacityForRect = (
  rectTop: number,
  rectBottom: number,
  viewportHeight: number
): number => {
  if (viewportHeight <= 0) return 0
  const enter = clamp01((viewportHeight - rectTop) / (viewportHeight * 0.5))
  const exit = clamp01((rectBottom - viewportHeight * 0.5) / (viewportHeight * 0.5))
  const opacity = Math.min(enter, exit)
  return opacity < 0.1 ? 0 : opacity
}

/** 回退判定：无 WebGL → 静态；有 WebGL 但减少动态 → 单帧；其余 → 完整滚动驱动。 */
export const decideTunnelMode = (options: {
  webglSupported: boolean
  prefersReducedMotion: boolean
}): TunnelMode => {
  if (!options.webglSupported) return 'static'
  if (options.prefersReducedMotion) return 'reduced'
  return 'webgl'
}

export interface TunnelSceneParts {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  rings: THREE.Mesh[]
  lines: THREE.Line[]
  dust: THREE.Points
}

/**
 * 自建程序化隧道（原创组合，不搬 Lusion 的 grid 几何与 greeble 贴图）：
 * 24 个圆环沿 -z 排布 + 6 条纵向发光线 + 筒内尘点 + 指数雾；
 * MeshBasicMaterial / LineBasicMaterial 不用灯光；深色底由场景自带。
 */
export const buildTunnelScene = (dustCount: number): TunnelSceneParts => {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(TUNNEL_BACKGROUND)
  scene.fog = new THREE.FogExp2(TUNNEL_BACKGROUND, TUNNEL_FOG_DENSITY)
  const camera = new THREE.PerspectiveCamera(TUNNEL_FOV, 1, TUNNEL_NEAR, TUNNEL_FAR)
  camera.position.set(0, 0, TUNNEL_CAMERA_Z_START)

  const rings: THREE.Mesh[] = []
  for (let i = 0; i < TUNNEL_RING_COUNT; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(TUNNEL_RING_RADIUS, TUNNEL_RING_TUBE, 8, 64),
      new THREE.MeshBasicMaterial({ color: ringColorAt(i, TUNNEL_RING_COUNT) })
    )
    ring.position.z = TUNNEL_FIRST_RING_Z - i * TUNNEL_RING_SPACING
    scene.add(ring)
    rings.push(ring)
  }

  const lines: THREE.Line[] = []
  for (let i = 0; i < TUNNEL_LINE_COUNT; i++) {
    const angle = (i / TUNNEL_LINE_COUNT) * Math.PI * 2
    const x = Math.cos(angle) * TUNNEL_RING_RADIUS
    const y = Math.sin(angle) * TUNNEL_RING_RADIUS
    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x, y, TUNNEL_FIRST_RING_Z),
      new THREE.Vector3(x, y, TUNNEL_FIRST_RING_Z - (TUNNEL_RING_COUNT - 1) * TUNNEL_RING_SPACING)
    ])
    const line = new THREE.Line(
      geometry,
      new THREE.LineBasicMaterial({
        color: lineColorAt(i, TUNNEL_LINE_COUNT),
        transparent: true,
        opacity: 0.9
      })
    )
    scene.add(line)
    lines.push(line)
  }

  const count = Math.max(0, Math.floor(dustCount))
  const positions = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const radius = Math.sqrt(Math.random()) * (TUNNEL_RING_RADIUS - 0.2)
    const angle = Math.random() * Math.PI * 2
    positions[i * 3] = Math.cos(angle) * radius
    positions[i * 3 + 1] = Math.sin(angle) * radius
    positions[i * 3 + 2] =
      TUNNEL_FIRST_RING_Z - Math.random() * (TUNNEL_RING_COUNT - 1) * TUNNEL_RING_SPACING
  }
  const dustGeometry = new THREE.BufferGeometry()
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const dust = new THREE.Points(
    dustGeometry,
    new THREE.PointsMaterial({
      color: LINE_GOAL_COLOR_0,
      size: 0.06,
      transparent: true,
      opacity: 0.7,
      sizeAttenuation: true
    })
  )
  scene.add(dust)

  return { scene, camera, rings, lines, dust }
}

/** 释放场景内全部几何体与材质（渲染器本身由调用方 dispose）。 */
export const disposeTunnelScene = (scene: THREE.Scene): void => {
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined
    if (Array.isArray(material)) material.forEach((item) => item.dispose())
    else if (material) material.dispose()
  })
}

export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

export interface TunnelSessionCallbacks {
  onStageOpacity: (value: number) => void
  onMode: (mode: TunnelMode) => void
  onWebglUnavailable: () => void
  onReducedMotion: (value: boolean) => void
}

export interface TunnelSessionOptions {
  section: HTMLElement
  canvas: HTMLCanvasElement
  progressEl: HTMLSpanElement | null
  pixelRatioFor: (width: number, height: number) => number
  particleScale: number
  callbacks: TunnelSessionCallbacks
}

export interface TunnelSession {
  mount: () => void
  unmount: () => void
}

/**
 * 隧道运行时会话（框架无关，组件只传 DOM 与回调）：
 * fixed 舞台 + 滚动驱动相机穿行 + IntersectionObserver 暂停循环 +
 * ResizeObserver 重测（.home 撑高时重算尺寸与进度，参考 M3）。
 * 滚动/显隐接线与 WebGL 无关：静态回退的舞台也要随滚动淡入淡出。
 * 减少动态：静止在首帧（只渲染一帧）；无 WebGL：探针失败直接回静态。
 */
export const createTunnelSession = (options: TunnelSessionOptions): TunnelSession => {
  const { section, canvas, progressEl, pixelRatioFor, particleScale, callbacks } = options
  let renderer: THREE.WebGLRenderer | null = null
  /** 全站鼠标 ScreenPaint 扭曲（返工第 4 步）：本段 context 内一份 paint RT。 */
  let screenPaint: ScreenPaintPass | null = null
  let lastLoopNow = 0
  let scene: THREE.Scene | null = null
  let camera: THREE.PerspectiveCamera | null = null
  let frame = 0
  let visible = false
  let running = false
  let cancelled = false
  let startTime = 0
  let targetProgress = 0
  let currentProgress = 0
  let reduced = false
  /** P4-I3：静态回退（无 WebGL）无循环写读数，onScroll 里直接按公式同步读数。 */
  let staticMode = false
  let resizeObserver: ResizeObserver | null = null
  let homeResizeObserver: ResizeObserver | null = null
  let viewObserver: IntersectionObserver | null = null

  const applyCamera = (progress: number, timeSeconds: number): void => {
    if (!camera) return
    const state = cameraStateForProgress(progress, timeSeconds)
    camera.position.set(state.x, state.y, state.z)
    camera.fov = state.fov
    camera.updateProjectionMatrix()
  }

  const renderOnce = (dt = 1 / 60): void => {
    if (!renderer || !scene || !camera) return
    if (screenPaint) {
      // 隧道舞台 fixed 全屏，指针映射即视口；reduced-motion 时 pass 直出。
      screenPaint.renderScene(renderer, scene, camera, {
        dt,
        clearColor: TUNNEL_BACKGROUND,
        clearAlpha: 1
      })
    } else {
      renderer.render(scene, camera)
    }
  }

  const updateReadout = (): void => {
    if (progressEl) progressEl.textContent = `${Math.round(currentProgress * 100)}`
  }

  const loop = (now: number): void => {
    if (cancelled || !renderer || !scene || !camera || !visible) {
      running = false
      return
    }
    frame = requestAnimationFrame(loop)
    const dt = lastLoopNow === 0 ? 1 / 60 : Math.min(0.05, (now - lastLoopNow) / 1000)
    lastLoopNow = now
    currentProgress = dampProgress(currentProgress, targetProgress)
    applyCamera(currentProgress, (now - startTime) / 1000)
    updateReadout()
    renderOnce(dt)
  }

  const startLoop = (): void => {
    if (running || !visible || !camera || cancelled) return
    running = true
    frame = requestAnimationFrame(loop)
  }

  const emitStageOpacity = (rect: DOMRect): void => {
    callbacks.onStageOpacity(stageOpacityForRect(rect.top, rect.bottom, window.innerHeight))
  }

  const onScroll = (): void => {
    const rect = section.getBoundingClientRect()
    emitStageOpacity(rect)
    // P4-I3：先算目标进度再看是否提前返回——减少动态/静态下无循环写读数，
    // 直接把读数同步到公式值（只写读数，不动相机首帧）。
    targetProgress = tunnelProgress(rect.top, section.offsetHeight, window.innerHeight)
    if (reduced || staticMode) {
      currentProgress = targetProgress
      updateReadout()
      if (reduced) return
    }
    startLoop()
  }

  const onResize = (): void => {
    if (!renderer || !camera) return
    const width = Math.max(1, section.clientWidth)
    const height = Math.max(1, window.innerHeight)
    const pixelRatio = pixelRatioFor(width, height)
    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(width, height, false)
    screenPaint?.resize(width * pixelRatio, height * pixelRatio)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    applyCamera(currentProgress, 0)
    renderOnce()
  }

  /** 高度变化时重算：DeferredHomeSections 载入撑高页面、段位置下移时，
   * 不等下一次滚动就重测尺寸与进度（M3 的 ResizeObserver 做法）。 */
  const refresh = (): void => {
    onResize()
    onScroll()
  }

  const disposeAll = (): void => {
    cancelAnimationFrame(frame)
    if (scene) disposeTunnelScene(scene)
    screenPaint?.dispose()
    screenPaint = null
    if (renderer) {
      renderer.dispose()
    }
    scene = null
    camera = null
    renderer = null
  }

  const toStatic = (): void => {
    staticMode = true
    callbacks.onMode('static')
    callbacks.onWebglUnavailable()
    onScroll()
  }

  const mount = (): void => {
    reduced = prefersReducedMotion()
    callbacks.onReducedMotion(reduced)
    startTime = performance.now()
    window.addEventListener('scroll', onScroll, { passive: true })
    viewObserver = new IntersectionObserver(
      (entries) => {
        visible = entries.some((entry) => entry.isIntersecting)
        const rect = entries[0]?.boundingClientRect
        if (rect) emitStageOpacity(rect)
        if (visible) {
          onScroll()
          if (reduced && camera) {
            applyCamera(0, 0)
            renderOnce()
          }
        } else if (running) {
          cancelAnimationFrame(frame)
          running = false
        }
      },
      { threshold: 0.01 }
    )
    viewObserver.observe(section)
    resizeObserver = new ResizeObserver(onResize)
    resizeObserver.observe(section)
    if (typeof ResizeObserver !== 'undefined') {
      const homeEl = document.querySelector('.home')
      if (homeEl) {
        homeResizeObserver = new ResizeObserver(refresh)
        homeResizeObserver.observe(homeEl)
      }
    }

    const mode = decideTunnelMode({
      webglSupported: isWebGLAvailable(),
      prefersReducedMotion: reduced
    })
    callbacks.onMode(mode)
    if (mode === 'static') {
      staticMode = true
      callbacks.onWebglUnavailable()
      onScroll()
      return
    }
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
    } catch {
      toStatic()
      return
    }
    if (!renderer.getContext()) {
      disposeAll()
      toStatic()
      return
    }
    screenPaint = new ScreenPaintPass()
    const parts = buildTunnelScene(Math.round(TUNNEL_DUST_COUNT * particleScale))
    scene = parts.scene
    camera = parts.camera
    onResize()
    if (reduced) {
      // 先 onScroll：把读数同步到公式值（P4-I3），再定格首帧相机。
      onScroll()
      applyCamera(0, 0)
      renderOnce()
      return
    }
    onScroll()
  }

  const unmount = (): void => {
    cancelled = true
    window.removeEventListener('scroll', onScroll)
    resizeObserver?.disconnect()
    homeResizeObserver?.disconnect()
    viewObserver?.disconnect()
    resizeObserver = null
    homeResizeObserver = null
    viewObserver = null
    disposeAll()
  }

  return { mount, unmount }
}
