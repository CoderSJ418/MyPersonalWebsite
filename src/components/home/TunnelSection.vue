<script setup lang="ts">
/**
 * TunnelSection — 首页 M11 隧道穿越（Featured 与 Goal 之间的过渡段）
 *
 * 落点：Home.vue 里 DeferredHomeSections 之后、AstronautFall 之前。
 * 深色段：offWhite 首页向 Goal（宇航员）过渡，舞台纯黑平涂；
 * 底色类经 data-stage-* 发布给 usePageBackground 同步页眉。
 * 手法只学技术、不搬资产：滚动驱动相机穿行自建圆环 + 纵向发光线，
 * 滚回即后退；fixed 舞台 + 淡入淡出，与宇航员同一模式。反馈 FBO 不做
 * （本站简化版程序化隧道）。运行时会话见 @/utils/tunnelScene 的
 * createTunnelSession。2026-12-11 用户要求删除本段全部自编叙事文案，
 * 不放替代文案：段内只留 canvas、静态回退、左下 % 读数与功能性提示
 * （减少动态 / 无 WebGL）。
 */
import { onMounted, onUnmounted, ref } from 'vue'

import { useRenderQuality } from '@/composables/useRenderQuality'
import { TUNNEL_RUNWAY_VH, createTunnelSession } from '@/utils/tunnelScene'
import type { TunnelMode, TunnelSession } from '@/utils/tunnelScene'

const sectionRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const progressRef = ref<HTMLSpanElement | null>(null)
const reducedMotion = ref(false)
const webglUnavailable = ref(false)
const stageOpacity = ref(0)
const mode = ref<TunnelMode>('webgl')
const { particleScale, pixelRatioFor } = useRenderQuality()

let session: TunnelSession | null = null

onMounted(() => {
  const section = sectionRef.value
  const canvas = canvasRef.value
  if (!section || !canvas) {
    mode.value = 'static'
    return
  }
  session = createTunnelSession({
    section,
    canvas,
    progressEl: progressRef.value,
    pixelRatioFor,
    particleScale: particleScale.value,
    callbacks: {
      onStageOpacity: (value) => {
        stageOpacity.value = value
      },
      onMode: (value) => {
        mode.value = value
      },
      onWebglUnavailable: () => {
        webglUnavailable.value = true
      },
      onReducedMotion: (value) => {
        reducedMotion.value = value
      }
    }
  })
  session.mount()
})

onUnmounted(() => {
  session?.unmount()
  session = null
})
</script>

<template>
  <section
    ref="sectionRef"
    data-testid="tunnel-section"
    class="relative"
    :style="{ height: `${TUNNEL_RUNWAY_VH}vh` }"
    aria-label="隧道过渡"
  >
    <div
      data-testid="tunnel-stage"
      :data-stage-opacity="stageOpacity"
      data-stage-background="#000000"
      data-stage-clip="0"
      data-stage-black-ratio="1"
      class="pointer-events-none fixed inset-x-0 top-0 h-screen overflow-hidden bg-black"
      :style="{ opacity: stageOpacity }"
    >
      <canvas
        v-show="mode !== 'static'"
        ref="canvasRef"
        class="absolute inset-0 block h-full w-full"
        aria-hidden="true"
      ></canvas>
      <div
        v-if="mode === 'static'"
        class="tunnel__fallback absolute inset-0"
        aria-hidden="true"
      ></div>

      <!-- 功能性提示（非叙事文案）：减少动态 / 无 WebGL 时才出现。
           与宇航员段一致：pt-24 避开页眉带（旧 sm:p-10 覆盖 pt-20
           使提示压住 Logo），深色胶囊底保证可读。 -->
      <div
        v-if="reducedMotion || webglUnavailable"
        class="pointer-events-none absolute inset-x-0 top-0 px-6 pt-24 sm:px-10"
      >
        <p
          v-if="reducedMotion"
          class="mb-2 w-fit rounded-full bg-black/55 px-3 py-1.5 text-sm text-white/90"
        >
          已按减少动态偏好静止显示。
        </p>
        <p
          v-if="webglUnavailable"
          class="mb-2 w-fit rounded-full bg-black/55 px-3 py-1.5 text-sm text-white/90"
        >
          当前环境不支持 WebGL，隧道效果未显示。
        </p>
      </div>

      <!-- P4-I2：进度读数在左下（原右下被常驻联系气泡全程盖住），
           同一个 progressRef span，session 代码不动。 -->
      <div
        class="pointer-events-none absolute inset-x-0 bottom-0 flex items-end px-6 pb-12 sm:p-10"
      >
        <p
          data-testid="tunnel-progress"
          class="font-mono text-sm text-cyan-300"
          aria-hidden="true"
        >
          <span ref="progressRef">0</span>%
        </p>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 静态回退：纯黑平涂底 + 同心圆环图形（无 WebGL 时用，0 报错；
   底色纯黑对位 Goal 黑隧道，无青黑径向渐变） */
.tunnel__fallback {
  background-color: var(--color-black);
  background-image: repeating-radial-gradient(
    circle at 50% 50%,
    transparent 0 34px,
    rgba(255, 255, 255, 0.35) 34px 36px,
    transparent 36px 68px
  );
}
</style>
