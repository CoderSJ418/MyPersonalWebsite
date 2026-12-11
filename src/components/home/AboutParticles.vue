<script setup lang="ts">
/**
 * AboutParticles — About 面板背后的粒子地形（M9，3D 档）
 *
 * Lusion About 页是 512×512 FBO 两段 post effect + rock 实例化 + person /
 * terrain 模型（交接单 §4.5/§8.4），模型与 post 管线一件不能搬。本站候选是
 * 自建程序化高度场点云（数学见 `@/utils/aboutParticles`）：缓慢自转 +
 * 鼠标视差走 SecondOrderDynamics 二阶弹簧（交接单 §3.3，f=1.5Hz、ζ=0.8、
 * r=2，复用 M2 的实现，不改 M2 文件）；DPR 上限 1.5 与像素预算
 * 2560×1440 复用 useRenderQuality。
 *
 * 挂载位置：AboutSnapshot 面板内绝对定位，canvas 在文字背后
 * （pointer-events: none，不挡文字、不抢点击）。AboutSnapshot 由
 * DeferredHomeSections 懒加载（IntersectionObserver，rootMargin 160px），
 * 本组件只在挂载后初始化，卸载时彻底清理（cancelAnimationFrame、dispose
 * renderer/geometry/material、移除监听器、断开 ResizeObserver）。
 * 减少动态：只渲染一帧静态画面；无 WebGL：try/catch 降级为静态 CSS 回退。
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import * as THREE from 'three'

import { useRenderQuality } from '@/composables/useRenderQuality'
import { isTouch } from '@/utils/deviceDetection'
import { SecondOrderDynamics } from '@/utils/homeHero3D'
import { ScreenPaintPass } from '@/utils/screenPaint'
import {
  buildTerrainPoints,
  mapScrollRatio,
  particleCountFor
} from '@/utils/aboutParticles'

type ParticleMode = 'webgl' | 'reduced' | 'static'

/** 相机基准（交接单 §2.2 确证）：fov 45、near 0.1、far 200 */
const CAMERA_FOV = 45
const CAMERA_NEAR = 0.1
const CAMERA_FAR = 200
const CAMERA_POSITION: [number, number, number] = [0, 4.5, 11]
/** 闲置自转速度（rad/s） */
const IDLE_ROTATION_SPEED = 0.03
/** 指针视差最大倾角（rad） */
const POINTER_MAX_TILT = 0.1
/** 滚动映射驱动的粒子群上下起伏幅度（世界单位） */
const SCROLL_BOB_AMPLITUDE = 0.4
/** 粒子点大小（世界单位，随距离衰减） */
const POINT_SIZE = 0.07

const rootRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const mode = ref<ParticleMode>('webgl')

const { isLowEndDevice, pixelRatioFor } = useRenderQuality()

let renderer: THREE.WebGLRenderer | null = null
/** 全站鼠标 ScreenPaint（返工第 4 步，About 段覆盖见 tick）。 */
let screenPaint: ScreenPaintPass | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let group: THREE.Group | null = null
let geometry: THREE.BufferGeometry | null = null
let material: THREE.PointsMaterial | null = null
let rafId = 0
let lastTime = 0
let cancelled = false
let loopStarted = false
let resizeObserver: ResizeObserver | null = null
let pointerTargetX = 0
let pointerTargetY = 0
const springX = new SecondOrderDynamics()
const springY = new SecondOrderDynamics()

/** 静态回退：offWhite 平涂（无 WebGL 时用，0 报错；无渐变/图案底） */
const fallbackStyle = computed(() => ({
  backgroundColor: 'var(--color-off-white)'
}))

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * 先探针后创建：直接 `new THREE.WebGLRenderer` 会在无 WebGL 时由 three
 * 自己向 console 打错误（即使 try/catch 接住也一样）。先用一张临时
 * canvas 探针，拿不到 context 就直接走静态回退，全程 0 console 报错。
 */
const webglAvailable = (): boolean => {
  if (typeof document === 'undefined') return false
  const probe = document.createElement('canvas')
  return (
    probe.getContext('webgl2') !== null || probe.getContext('webgl') !== null
  )
}

const size = (): { width: number; height: number } => ({
  width: rootRef.value?.clientWidth ?? 0,
  height: rootRef.value?.clientHeight ?? 0
})

const renderOnce = (): void => {
  if (!renderer || !scene || !camera) return
  renderer.render(scene, camera)
}

/**
 * ScreenPaint 扭曲渲染：RT 以面板白底不透明清屏（--us-material-
 * elevated-bg = white），拖影不采透明黑。About 段覆盖（清单 §1.5）：
 * offsetRatio=0（滚动不刷轨迹）、rgbShift=0.1（虹彩压低）。
 */
const renderPainted = (dt: number): void => {
  if (!renderer || !scene || !camera) return
  if (!screenPaint || !rootRef.value) {
    renderer.render(scene, camera)
    return
  }
  const rect = rootRef.value.getBoundingClientRect()
  screenPaint.renderScene(renderer, scene, camera, {
    dt,
    offsetRatio: 0,
    rgbShift: 0.1,
    rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
    clearColor: '#ffffff',
    clearAlpha: 1
  })
}

/** 面板中心相对视口中心的滚动比（交接单 §4.5 的 fit 区间输入） */
const scrollRatio = (): number => {
  if (!rootRef.value) return 0
  const rect = rootRef.value.getBoundingClientRect()
  const panelCenter = rect.top + rect.height / 2
  const viewportCenter = window.innerHeight / 2
  return (viewportCenter - panelCenter) / window.innerHeight
}

const resize = (): void => {
  if (!renderer || !camera || !rootRef.value) return
  const { width, height } = size()
  if (width <= 0 || height <= 0) return
  const pixelRatio = pixelRatioFor(width, height)
  renderer.setPixelRatio(pixelRatio)
  renderer.setSize(width, height, false)
  screenPaint?.resize(width * pixelRatio, height * pixelRatio)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  if (mode.value === 'reduced') renderOnce()
}

const tick = (now: number): void => {
  if (cancelled || !renderer || !scene || !camera || !group) return
  rafId = requestAnimationFrame(tick)
  const dt = lastTime === 0 ? 0.016 : Math.min((now - lastTime) / 1000, 0.05)
  lastTime = now
  group.rotation.y += IDLE_ROTATION_SPEED * dt
  group.rotation.x = springX.update(dt, pointerTargetX)
  group.rotation.z = springY.update(dt, pointerTargetY)
  group.position.y = (mapScrollRatio(scrollRatio()) - 0.5) * SCROLL_BOB_AMPLITUDE
  renderPainted(dt)
}

const onPointerMove = (event: PointerEvent): void => {
  pointerTargetY = (event.clientX / window.innerWidth - 0.5) * 2 * POINTER_MAX_TILT
  pointerTargetX = -(event.clientY / window.innerHeight - 0.5) * 2 * POINTER_MAX_TILT
}

const onPointerLeave = (): void => {
  pointerTargetX = 0
  pointerTargetY = 0
}

const startLoop = (): void => {
  if (cancelled || loopStarted) return
  loopStarted = true
  lastTime = 0
  rafId = requestAnimationFrame(tick)
}

const disposeAll = (): void => {
  cancelAnimationFrame(rafId)
  geometry?.dispose()
  material?.dispose()
  screenPaint?.dispose()
  screenPaint = null
  if (renderer) {
    renderer.dispose()
  }
  geometry = null
  material = null
  renderer = null
  scene = null
  camera = null
  group = null
}

onMounted(() => {
  if (!canvasRef.value || !rootRef.value) {
    mode.value = 'static'
    return
  }
  const reduced = prefersReducedMotion()
  if (!webglAvailable()) {
    mode.value = 'static'
    return
  }
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: canvasRef.value,
      antialias: true,
      alpha: true
    })
  } catch {
    mode.value = 'static'
    return
  }
  if (!renderer.getContext()) {
    mode.value = 'static'
    disposeAll()
    return
  }

  screenPaint = new ScreenPaintPass()
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, CAMERA_NEAR, CAMERA_FAR)
  camera.position.set(CAMERA_POSITION[0], CAMERA_POSITION[1], CAMERA_POSITION[2])
  camera.lookAt(0, 0, 0)

  const points = buildTerrainPoints(particleCountFor(isLowEndDevice.value))
  geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(points.positions, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(points.colors, 3))
  material = new THREE.PointsMaterial({
    size: POINT_SIZE,
    vertexColors: true,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.9,
    depthWrite: false
  })
  group = new THREE.Group()
  group.add(new THREE.Points(geometry, material))
  scene.add(group)

  resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(rootRef.value)
  resize()

  if (!isTouch()) {
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerleave', onPointerLeave)
  }

  if (reduced) {
    mode.value = 'reduced'
    renderOnce()
    return
  }
  mode.value = 'webgl'
  startLoop()
})

onUnmounted(() => {
  cancelled = true
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerleave', onPointerLeave)
  resizeObserver?.disconnect()
  resizeObserver = null
  disposeAll()
})
</script>

<template>
  <div
    ref="rootRef"
    class="pointer-events-none absolute inset-0 overflow-hidden"
    aria-hidden="true"
    data-about-particles
  >
    <canvas v-show="mode !== 'static'" ref="canvasRef" class="block h-full w-full" />
    <div v-if="mode === 'static'" class="absolute inset-0" :style="fallbackStyle" />
  </div>
</template>
