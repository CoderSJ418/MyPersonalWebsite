<template>
  <div
    ref="shellRef"
    class="shader-shell"
    @pointermove="updatePointer"
    @pointerleave="resetPointer"
  >
    <canvas ref="canvasRef" class="shader-canvas" aria-hidden="true"></canvas>
    <div v-if="!decorative" class="shader-copy">
      <span>REAL WEBGL</span>
      <strong>Motion / Shader / Responsive</strong>
      <p>原生 WebGL fragment shader · 无图片素材</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

import { useRenderQuality } from '@/composables/useRenderQuality'
import fragmentSource from '../../../shaders/labRibbon/fragment.glsl?raw'
import vertexSource from '../../../shaders/labRibbon/vertex.glsl?raw'

interface Props {
  decorative?: boolean
  speed?: number
  amplitude?: number
  pointerStrength?: number
}

const props = withDefaults(defineProps<Props>(), {
  decorative: false,
  speed: 0.42,
  amplitude: 0.22,
  pointerStrength: 0.18
})

const canvasRef = ref<HTMLCanvasElement | null>(null)
const shellRef = ref<HTMLElement | null>(null)
const pointer = { x: 0.5, y: 0.5 }
const { isLowEndDevice, pixelRatioFor } = useRenderQuality()
const prefersReducedMotion = ref(false)
let frame = 0
let observer: ResizeObserver | null = null
let viewObserver: IntersectionObserver | null = null
/** 是否在视口内：离屏时不排帧（dot 实测问题 ②）。初始 false，待 IO 首报。 */
let inView = false
let gl: WebGLRenderingContext | null = null
let timeLocation: WebGLUniformLocation | null = null
let resolutionLocation: WebGLUniformLocation | null = null
let pointerLocation: WebGLUniformLocation | null = null
let speedLocation: WebGLUniformLocation | null = null
let amplitudeLocation: WebGLUniformLocation | null = null
let pointerStrengthLocation: WebGLUniformLocation | null = null

const compile = (context: WebGLRenderingContext, type: number, source: string) => {
  const shader = context.createShader(type)
  if (!shader) return null
  context.shaderSource(shader, source)
  context.compileShader(shader)
  if (!context.getShaderParameter(shader, context.COMPILE_STATUS)) {
    context.deleteShader(shader)
    return null
  }
  return shader
}

const resize = () => {
  const canvas = canvasRef.value
  const shell = shellRef.value
  if (!canvas || !shell || !gl) return
  const ratio = pixelRatioFor(shell.clientWidth, shell.clientHeight)
  canvas.width = Math.max(1, Math.floor(shell.clientWidth * ratio))
  canvas.height = Math.max(1, Math.floor(shell.clientHeight * ratio))
  gl.viewport(0, 0, canvas.width, canvas.height)
}

const draw = (time: number) => {
  // 当前帧已触发：先清待处理标记，尾部再按需排下一帧。
  frame = 0
  const canvas = canvasRef.value
  if (!gl || !canvas) return
  gl.uniform1f(timeLocation, time * 0.001)
  gl.uniform2f(resolutionLocation, canvas.width, canvas.height)
  gl.uniform2f(pointerLocation, pointer.x, pointer.y)
  gl.uniform1f(speedLocation, props.speed)
  gl.uniform1f(amplitudeLocation, props.amplitude)
  gl.uniform1f(pointerStrengthLocation, props.pointerStrength)
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

  if (inView && !prefersReducedMotion.value && !isLowEndDevice.value) {
    scheduleDraw()
  }
}

/** 只在有 GL 且无待处理帧时排一帧；重复调用是空操作。 */
const scheduleDraw = () => {
  if (frame !== 0 || !gl) return
  frame = requestAnimationFrame(draw)
}

/** 取消待处理帧（离屏暂停 / 卸载时用），并清标记。 */
const cancelDraw = () => {
  if (frame !== 0) {
    cancelAnimationFrame(frame)
    frame = 0
  }
}

const updatePointer = (event: PointerEvent) => {
  if (!(event.currentTarget instanceof HTMLElement) || event.pointerType === 'touch') return
  const rect = event.currentTarget.getBoundingClientRect()
  pointer.x = (event.clientX - rect.left) / rect.width
  pointer.y = 1 - (event.clientY - rect.top) / rect.height
}

const resetPointer = () => {
  pointer.x = 0.5
  pointer.y = 0.5
}

onMounted(() => {
  prefersReducedMotion.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const canvas = canvasRef.value
  if (!canvas) return

  gl = canvas.getContext('webgl', { antialias: false, alpha: false })
  if (!gl) return

  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource)
  if (!vertex || !fragment) return

  const program = gl.createProgram()
  if (!program) return
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
  gl.useProgram(program)

  const buffer = gl.createBuffer()
  if (!buffer) return
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW
  )

  const position = gl.getAttribLocation(program, 'aPosition')
  if (position < 0) return
  gl.enableVertexAttribArray(position)
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

  timeLocation = gl.getUniformLocation(program, 'uTime')
  resolutionLocation = gl.getUniformLocation(program, 'uResolution')
  pointerLocation = gl.getUniformLocation(program, 'uPointer')
  speedLocation = gl.getUniformLocation(program, 'uSpeed')
  amplitudeLocation = gl.getUniformLocation(program, 'uAmplitude')
  pointerStrengthLocation = gl.getUniformLocation(program, 'uPointerStrength')

  observer = new ResizeObserver(resize)
  if (shellRef.value) observer.observe(shellRef.value)
  resize()
  // dot 实测问题 ②（2026-12-01 最小修复）：离屏暂停、入视口恢复。
  // 首页首屏时这块在 y≈1726、完全离屏，旧实现仍每帧绘制（800ms 内 39 次）。
  // IntersectionObserver 初始回调即上报当前可见性，离屏首访不排第一帧。
  viewObserver = new IntersectionObserver((entries) => {
    const entry = entries[0]
    if (!entry) return
    inView = entry.isIntersecting
    if (inView) {
      scheduleDraw()
    } else {
      cancelDraw()
    }
  })
  if (shellRef.value) viewObserver.observe(shellRef.value)
})

onUnmounted(() => {
  cancelDraw()
  observer?.disconnect()
  viewObserver?.disconnect()
})
</script>

<style scoped>
.shader-shell {
  position: relative;
  height: 100%;
  min-height: 20rem;
  overflow: hidden;
  border-radius: 1rem;
  background: #f8fbff;
}
.shader-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.shader-copy {
  position: absolute;
  left: 1.5rem;
  bottom: 1.5rem;
  display: grid;
  gap: 0.35rem;
  pointer-events: none;
}
.shader-copy span {
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.14em;
  color: #2563eb;
}
.shader-copy strong {
  font-size: 1.25rem;
  color: #0f172a;
}
.shader-copy p {
  margin: 0;
  font-size: 0.8rem;
  color: #64748b;
}
</style>
