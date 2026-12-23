<!--
  InkFluidBand — 墨水流体带（v8 重做）。
  两种形态：band（文章段与关于我之间的整幅背景带）与 demo
  （第二屏第四个真演示）。v7 的问题是墨不消散、周期掉团，
  画面成静止污渍；v8 改为三条持续游走的落墨轨迹小剂量注入，
  墨边流边淡，静止阅读时也一直有墨带在动。指针划过搅动并
  带出一笔；离屏停 rAF；reduced-motion 预滚后静帧；无
  WebGL2/浮点 FBO 时只渲染 offWhite 平涂，0 报错。canvas
  pointer-events none，不挡任何 CTA。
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
import {
  createFluidInk,
  inkEmitterState,
  pointerToUv,
  type FluidInk
} from '@/utils/fluidInk'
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

/** offWhite #f0f1fa。墨色：深靛、黛青、深紫——浓处沉、淡处青灰，
 *  不用高饱和亮蓝抢字。 */
const BACKGROUND: [number, number, number] = [0.941, 0.945, 0.98]
const INKS: Array<[number, number, number]> = [
  [0.04, 0.09, 0.45],
  [0.02, 0.16, 0.28],
  [0.13, 0.07, 0.36]
]

/** 每条轨迹的注入速率（剂量/秒）与半径倍率：两条主墨带 +
 *  一条大半径淡 wash，层次靠剂量差而不是饱和度。 */
const EMITTER_RATES = [5.2, 4.6, 2.4]
const EMITTER_RADII = [0.9, 0.75, 1.5]

let fluid: FluidInk | null = null
let rafId = 0
let lastTime = 0
let visible = false
let reducedMotion = false
let inkIndex = 0
let currentInk: [number, number, number] = INKS[0] as [number, number, number]
let lastInkChangeAt = 0
let lastPointer: { u: number; v: number; time: number } | null = null
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null
let cancelled = false
let seeded = false
let seedRemaining = 0
/** 轨迹时钟：随机起点避免每次刷新同一构图；离屏暂停时冻结。 */
let emitterTime = Math.random() * 120

const nextInk = (): [number, number, number] => {
  const ink = INKS[inkIndex % INKS.length] ?? INKS[0]
  inkIndex += 1
  currentInk = ink as [number, number, number]
  lastInkChangeAt = performance.now()
  return currentInk
}

/** 指针划动时同色保持一段，避免每帧换色成彩虹条纹。 */
const pointerInk = (): [number, number, number] =>
  performance.now() - lastInkChangeAt > 1600 ? nextInk() : currentInk

/** 沿三条轨迹注入一帧的墨量；速度放大为推墨方向。 */
const emitInk = (dt: number): void => {
  if (!fluid) return
  for (let i = 0; i < EMITTER_RATES.length; i += 1) {
    const state = inkEmitterState(emitterTime, i)
    const ink = INKS[i % INKS.length] as [number, number, number]
    fluid.splat(
      state.u,
      state.v,
      state.velocityU * 3.2,
      state.velocityV * 3.2,
      ink,
      (EMITTER_RATES[i] ?? 3) * dt,
      EMITTER_RADII[i] ?? 1
    )
  }
}

/** 预滚约 2.4 秒轨迹，首帧就是流动中的墨带而非空白或几团种子。
 *  动画模式下分帧补滚（每帧 6 步），不阻塞滚动进入视口的那一帧；
 *  reduced-motion 静帧需要完整预滚，同步完成。 */
const seedStep = (): void => {
  if (!fluid) return
  const dt = 1 / 20
  emitterTime += dt
  emitInk(dt)
  fluid.step(dt)
}
const seedInkSync = (): void => {
  for (let i = 0; i < 48; i += 1) seedStep()
}

const resize = (): void => {
  const root = rootRef.value
  if (!fluid || !root) return
  const width = root.clientWidth
  const height = root.clientHeight
  if (width <= 0 || height <= 0) return
  fluid.resize(width, height, pixelRatioFor(width, height))
  if (reducedMotion) fluid.render(emitterTime)
}

const tick = (now: number): void => {
  if (cancelled || !fluid || !visible || reducedMotion) return
  rafId = requestAnimationFrame(tick)
  const dt = lastTime === 0 ? 1 / 60 : Math.min(0.033, (now - lastTime) / 1000)
  lastTime = now
  for (let i = 0; i < 6 && seedRemaining > 0; i += 1) {
    seedRemaining -= 1
    seedStep()
  }
  emitterTime += dt
  emitInk(dt)
  fluid.step(dt)
  fluid.render(emitterTime)
}

const startLoop = (): void => {
  if (cancelled || !fluid || reducedMotion || !visible) return
  cancelAnimationFrame(rafId)
  lastTime = 0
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
    const velocityU = ((u - lastPointer.u) / dt) * 0.6
    const velocityV = ((v - lastPointer.v) / dt) * 0.6
    const speed = Math.hypot(velocityU, velocityV)
    if (speed > 0.02) {
      // 沿指针路段插值注入，快速划动也是连续一笔而非点阵。
      const distance = Math.hypot(u - lastPointer.u, v - lastPointer.v)
      const steps = Math.min(6, Math.max(1, Math.ceil(distance / 0.02)))
      const strength = Math.min(0.42, 0.14 + speed * 0.3) / steps
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps
        fluid.splat(
          lastPointer.u + (u - lastPointer.u) * t,
          lastPointer.v + (v - lastPointer.v) * t,
          velocityU,
          velocityV,
          pointerInk(),
          strength,
          0.85
        )
      }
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
  // 预滚推迟到首次进入视口：离屏实例不阻塞首屏加载。

  resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(root)
  intersectionObserver = new IntersectionObserver(
    (entries) => {
      visible = entries.some((entry) => entry.isIntersecting)
      if (visible && !seeded) {
        seeded = true
        if (reducedMotion) {
          seedInkSync()
          fluid?.render(emitterTime)
        } else {
          seedRemaining = 48
        }
      }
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
