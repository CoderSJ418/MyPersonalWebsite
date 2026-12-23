<!--
  InkFluidBand — divergence 式墨水流体带（v6 自研 stable fluids）。
  两种形态：band（文章段与关于我之间的整幅背景带）与 demo
  （第二屏第四个真演示）。底色精确等于 offWhite，无墨处与纸面
  同色；canvas pointer-events none，不挡任何 CTA。指针经 window
  passive 监听换算到带内 uv 注入；闲置自动落墨保证静止时也活着；
  IntersectionObserver 离屏停 rAF；reduced-motion 预注入后静帧；
  无 WebGL2/浮点 FBO 时只渲染 offWhite 平涂，0 报错。
-->
<template>
  <div
    ref="rootRef"
    class="ink-fluid"
    :class="`ink-fluid--${variant}`"
    data-testid="ink-fluid"
    aria-hidden="true"
  >
    <canvas ref="canvasRef" class="ink-fluid__canvas" />
    <span v-if="variant === 'demo' && !supported" class="ink-fluid__fallback">
      这台设备不支持 WebGL2，墨水流体跑不起来。
    </span>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { createFluidInk, pointerToUv, type FluidInk } from '@/utils/fluidInk'
import { useRenderQuality } from '@/composables/useRenderQuality'

withDefaults(
  defineProps<{
    variant?: 'band' | 'demo'
  }>(),
  { variant: 'band' }
)

const rootRef = ref<HTMLDivElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const supported = ref(true)
const { isLowEndDevice, pixelRatioFor } = useRenderQuality()

/** offWhite #f0f1fa 与站内蓝/深蓝/紫（减法墨目标色）。 */
const BACKGROUND: [number, number, number] = [0.941, 0.945, 0.98]
const INKS: Array<[number, number, number]> = [
  [0.102, 0.184, 1],
  [0.027, 0.106, 0.875],
  [0.533, 0.196, 0.969]
]

let fluid: FluidInk | null = null
let rafId = 0
let lastTime = 0
let visible = false
let reducedMotion = false
let inkIndex = 0
let currentInk: [number, number, number] = INKS[0] as [number, number, number]
let lastInkChangeAt = 0
let lastPointer: { u: number; v: number; time: number } | null = null
let lastAutoDropAt = 0
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null
let cancelled = false

const nextInk = (): [number, number, number] => {
  const ink = INKS[inkIndex % INKS.length] ?? INKS[0]
  inkIndex += 1
  currentInk = ink as [number, number, number]
  lastInkChangeAt = performance.now()
  return currentInk
}

/** 指针划动时同色保持一段，避免每帧换色成彩虹条纹。 */
const pointerInk = (): [number, number, number] =>
  performance.now() - lastInkChangeAt > 1400 ? nextInk() : currentInk

const seedInk = (): void => {
  if (!fluid) return
  const seeds: Array<[number, number, number, number]> = [
    [0.14, 0.58, 0.26, 0.05],
    [0.3, 0.36, -0.14, 0.16],
    [0.46, 0.62, 0.2, -0.1],
    [0.62, 0.4, -0.18, 0.12],
    [0.78, 0.6, 0.16, -0.06],
    [0.9, 0.42, -0.22, 0.05]
  ]
  for (const [u, v, velocityU, velocityV] of seeds) {
    fluid.splat(u, v, velocityU, velocityV, pointerInk(), 0.55)
  }
  for (let i = 0; i < 36; i += 1) fluid.step(1 / 60)
}

const resize = (): void => {
  const root = rootRef.value
  if (!fluid || !root) return
  const width = root.clientWidth
  const height = root.clientHeight
  if (width <= 0 || height <= 0) return
  fluid.resize(width, height, pixelRatioFor(width, height))
  if (reducedMotion) fluid.render()
}

const tick = (now: number): void => {
  if (cancelled || !fluid || !visible || reducedMotion) return
  rafId = requestAnimationFrame(tick)
  const dt = lastTime === 0 ? 1 / 60 : Math.min(0.033, (now - lastTime) / 1000)
  lastTime = now
  // 闲置自动落墨：触屏与静止阅读时带子也不是死的。
  if (now - lastAutoDropAt > 1800) {
    lastAutoDropAt = now
    const u = 0.12 + Math.random() * 0.76
    const v = 0.25 + Math.random() * 0.5
    fluid.splat(
      u,
      v,
      (Math.random() - 0.5) * 0.24,
      (Math.random() - 0.5) * 0.16,
      nextInk(),
      0.6
    )
  }
  fluid.step(dt)
  fluid.render()
}

const startLoop = (): void => {
  if (cancelled || !fluid || reducedMotion || !visible) return
  cancelAnimationFrame(rafId)
  lastTime = 0
  lastAutoDropAt = performance.now()
  rafId = requestAnimationFrame(tick)
}

const onPointerMove = (event: PointerEvent): void => {
  const root = rootRef.value
  if (!fluid || !root || reducedMotion || event.pointerType === 'touch') return
  const rect = root.getBoundingClientRect()
  const margin = 80
  if (
    event.clientX < rect.left - margin ||
    event.clientX > rect.right + margin ||
    event.clientY < rect.top - margin ||
    event.clientY > rect.bottom + margin
  ) {
    lastPointer = null
    return
  }
  const { u, v } = pointerToUv(event.clientX, event.clientY, rect)
  const now = performance.now()
  if (lastPointer) {
    const dt = Math.max(8, now - lastPointer.time) / 1000
    const velocityU = ((u - lastPointer.u) / dt) * 0.32
    const velocityV = ((v - lastPointer.v) / dt) * 0.32
    const speed = Math.hypot(velocityU, velocityV)
    if (speed > 0.02) {
      fluid.splat(u, v, velocityU, velocityV, pointerInk(), Math.min(0.75, 0.3 + speed * 0.25))
      lastAutoDropAt = now
    }
  }
  lastPointer = { u, v, time: now }
}

const onVisibilityChange = (): void => {
  if (document.hidden) {
    cancelAnimationFrame(rafId)
  } else {
    startLoop()
  }
}

onMounted(() => {
  const canvas = canvasRef.value
  const root = rootRef.value
  if (!canvas || !root) return
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  fluid = createFluidInk(canvas, {
    background: BACKGROUND,
    lowEnd: isLowEndDevice.value
  })
  if (!fluid) {
    supported.value = false
    return
  }
  resize()
  seedInk()
  fluid.render()

  resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(root)
  intersectionObserver = new IntersectionObserver(
    (entries) => {
      visible = entries.some((entry) => entry.isIntersecting)
      if (visible) startLoop()
      else cancelAnimationFrame(rafId)
    },
    { rootMargin: '120px 0px', threshold: 0.01 }
  )
  intersectionObserver.observe(root)
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onUnmounted(() => {
  cancelled = true
  cancelAnimationFrame(rafId)
  resizeObserver?.disconnect()
  intersectionObserver?.disconnect()
  window.removeEventListener('pointermove', onPointerMove)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  fluid?.dispose()
  fluid = null
})
</script>

<style scoped>
.ink-fluid {
  position: relative;
  overflow: hidden;
  background: var(--color-off-white, #f0f1fa);
}

.ink-fluid--band {
  height: clamp(20rem, 42vh, 32rem);
}

.ink-fluid--demo {
  width: 100%;
  height: 100%;
  min-height: 100%;
}

.ink-fluid__canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.ink-fluid__fallback {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 2rem;
  font-size: 0.95rem;
  color: rgb(0 0 0 / 62%);
  text-align: center;
}
</style>
