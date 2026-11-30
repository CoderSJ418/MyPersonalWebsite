<script setup lang="ts">
/**
 * HomeHero3D — 首页 Hero 3D 主视觉（M2，原创几何，不搬 Lusion 资产）
 * 切面水晶（品牌蓝 #2563EB 为主，暖米 / 暮光橙点缀）+ 2 细圆环 + 轻粒子；
 * 半球光 + 主方向光 + 品牌蓝点光；浅色底（--us-bg #FAFAFA → #F5F5F7）。
 * 入场在预加载器 overlay 从 DOM 移除后开始（MutationObserver 监听
 * PRELOADER_OVERLAY_SELECTOR + 7s 兜底；overlay 没有 id，不要用
 * #preloader）；reduced-motion 渲染最终姿态单帧；无 WebGL 显示静态
 * 回退，不抛错。参数见 homeHero3D.ts。
 */
import { onMounted, onUnmounted, ref } from 'vue'
import * as THREE from 'three'

import { useRenderQuality } from '@/composables/useRenderQuality'
import { isTouch } from '@/utils/deviceDetection'
import {
  HERO_CAMERA_Z_MAX,
  HERO_CAMERA_Z_MIN,
  HERO_FOV,
  IDLE_ROTATION_SPEED,
  PARTICLE_COUNT,
  POINTER_MAX_ANGLE,
  PRELOADER_FALLBACK_MS,
  PRELOADER_OVERLAY_SELECTOR,
  SecondOrderDynamics,
  buildHeroScene,
  clampNumber,
  decideHeroMode,
  disposeHeroScene,
  dollyCompensation,
  finalCameraDistance,
  introCameraZ,
  introFovOffset,
  layoutHeroGroup,
  narrowDistanceFactor, type HeroMode, type HeroSceneParts
} from '@/utils/homeHero3D'

const rootRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const mode = ref<HeroMode>('webgl')

const { pixelRatioFor, particleScale, isSmallScreen } = useRenderQuality()

let renderer: THREE.WebGLRenderer | null = null
let parts: HeroSceneParts | null = null
let rafId = 0, introStart = 0, lastTime = 0
let idleAngle = 0.4
let pointerTargetX = 0, pointerTargetY = 0
let cancelled = false
let loopStarted = false
let observer: MutationObserver | null = null
let fallbackTimer: ReturnType<typeof setTimeout> | null = null
let resizeObserver: ResizeObserver | null = null
const springX = new SecondOrderDynamics()
const springY = new SecondOrderDynamics()

const reportMode = (next: HeroMode): void => {
  mode.value = next; rootRef.value?.closest('section')?.setAttribute('data-hero3d', next)
}

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const size = (): { width: number; height: number } => ({
  width: rootRef.value?.clientWidth ?? 0, height: rootRef.value?.clientHeight ?? 0
})

const resize = (): void => {
  if (!renderer || !parts || !rootRef.value) return
  const { width, height } = size()
  if (width <= 0 || height <= 0) return
  renderer.setPixelRatio(pixelRatioFor(width, height))
  renderer.setSize(width, height, false)
  parts.camera.aspect = width / height
  parts.camera.updateProjectionMatrix()
  layoutHeroGroup(parts.group, width, height, isSmallScreen())
  if (mode.value === 'reduced') renderer.render(parts.scene, parts.camera)
}

const tick = (now: number): void => {
  if (cancelled || !renderer || !parts) return
  rafId = requestAnimationFrame(tick)
  const dt = lastTime === 0 ? 0.016 : Math.min((now - lastTime) / 1000, 0.05)
  lastTime = now
  const elapsed = (now - introStart) / 1000
  const baseZ = introCameraZ(elapsed)
  const fovOffset = introFovOffset(elapsed)
  const { width, height } = size()
  const factor = narrowDistanceFactor(width, height)
  // dolly-zoom：旧 fov = 基准 HERO_FOV，新 fov = 加偏移后的当前 fov；
  // fov 变宽时补偿为负、相机靠近（入场起点 z ≈ 3.3）。顺序勿反。
  const z = (baseZ + dollyCompensation(baseZ, HERO_FOV, HERO_FOV + fovOffset)) * factor
  // 下限 2 而非 8：修正后的入场起点 z ≈ 3.3，下限 8 会把它顶回、
  // 扭曲入场前 1 秒的取景；near=0.1，上限 80 不动。
  parts.camera.position.z = clampNumber(z, HERO_CAMERA_Z_MIN, HERO_CAMERA_Z_MAX)
  parts.camera.fov = HERO_FOV + fovOffset
  parts.camera.updateProjectionMatrix()
  parts.group.rotation.y = idleAngle + springY.update(dt, pointerTargetY)
  parts.group.rotation.x = springX.update(dt, pointerTargetX)
  idleAngle += IDLE_ROTATION_SPEED * dt
  parts.rings.forEach((ring, index) => {
    ring.rotation.z += dt * (index === 0 ? 0.08 : -0.05)
  })
  renderer.render(parts.scene, parts.camera)
}

const onPointerMove = (event: PointerEvent): void => {
  pointerTargetY = (event.clientX / window.innerWidth - 0.5) * 2 * POINTER_MAX_ANGLE
  pointerTargetX = -(event.clientY / window.innerHeight - 0.5) * 2 * POINTER_MAX_ANGLE
}

const onPointerLeave = (): void => { pointerTargetX = 0; pointerTargetY = 0 }

const startLoop = (): void => {
  if (cancelled || loopStarted) return
  loopStarted = true
  introStart = performance.now()
  lastTime = 0
  rafId = requestAnimationFrame(tick)
}

const waitForPreloader = (): void => {
  // 预加载器 overlay 没有 id（全仓无 id="preloader"），按 class 里唯一的
  // --z-preloader 定位它；挂载时不存在则直接开始（覆盖减少动态用户
  // 根本没有预加载器的情况），存在则观察直到它从 DOM 移除才开始。
  if (!document.querySelector(PRELOADER_OVERLAY_SELECTOR)) {
    startLoop()
    return
  }
  observer = new MutationObserver(() => {
    if (!document.querySelector(PRELOADER_OVERLAY_SELECTOR)) {
      observer?.disconnect()
      observer = null
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer)
      startLoop()
    }
  })
  observer.observe(document.body, { childList: true, subtree: true })
  fallbackTimer = window.setTimeout(() => {
    observer?.disconnect()
    observer = null
    startLoop()
  }, PRELOADER_FALLBACK_MS)
}

onMounted(() => {
  const canvas = canvasRef.value
  if (!canvas) { reportMode('static'); return }
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  } catch {
    reportMode('static')
    return
  }
  parts = buildHeroScene(PARTICLE_COUNT * particleScale.value)
  reportMode(decideHeroMode({ webglSupported: true, prefersReducedMotion: prefersReducedMotion() }))
  resizeObserver = new ResizeObserver(resize)
  if (rootRef.value) resizeObserver.observe(rootRef.value)
  resize()
  if (mode.value === 'reduced') {
    const { width, height } = size()
    parts.camera.position.z = finalCameraDistance(width, height)
    parts.camera.fov = HERO_FOV
    parts.camera.updateProjectionMatrix()
    parts.group.rotation.set(0, 0.4, 0)
    renderer.render(parts.scene, parts.camera)
    return
  }
  if (!isTouch()) {
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onPointerLeave)
  }
  waitForPreloader()
})

onUnmounted(() => {
  cancelled = true
  cancelAnimationFrame(rafId)
  observer?.disconnect()
  if (fallbackTimer !== null) window.clearTimeout(fallbackTimer)
  resizeObserver?.disconnect()
  window.removeEventListener('pointermove', onPointerMove)
  document.documentElement.removeEventListener('pointerleave', onPointerLeave)
  if (parts) disposeHeroScene(parts.scene)
  renderer?.dispose()
  renderer = null
  parts = null
})
</script>

<template>
  <div ref="rootRef" class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    <div class="absolute inset-0 bg-[linear-gradient(160deg,#FAFAFA_0%,#F5F5F7_100%)]"></div>
    <canvas v-show="mode !== 'static'" ref="canvasRef" class="absolute inset-0 block h-full w-full"></canvas>
    <div
      v-if="mode === 'static'"
      class="absolute inset-0 flex items-end justify-center pb-10 sm:items-center sm:justify-end sm:pb-0 sm:pr-[12%]"
    >
      <svg width="220" height="220" viewBox="0 0 220 220" fill="none" role="img" aria-label="水晶轮廓">
        <polygon points="110,12 188,78 164,196 56,196 32,78" stroke="#2563EB" stroke-width="2" fill="#DBEAFE" fill-opacity="0.45" />
        <polygon points="110,12 110,196 164,196 188,78" stroke="#2563EB" stroke-width="1.5" fill="#2563EB" fill-opacity="0.12" />
        <polygon points="110,12 56,196 32,78" stroke="#E8915A" stroke-width="1.5" fill="#E8915A" fill-opacity="0.15" />
        <circle cx="110" cy="108" r="72" stroke="#93C5FD" stroke-width="1.5" /><circle cx="110" cy="108" r="92" stroke="#E8915A" stroke-width="1.5" />
      </svg>
    </div>
  </div>
</template>
