<script setup lang="ts">
/**
 * TunnelSection — 首页 M11 隧道穿越（Featured 与 Goal 之间的过渡段）
 *
 * 落点：Home.vue 里 DeferredHomeSections 之后、AstronautFall 之前。
 * 深色段：本站浅色首页向深色 Goal（宇航员）过渡，隧道自带深色背景，
 * 不改 .home 的 tint 逻辑（M3 的 useHomeScrollSections.ts 不动）。
 * 手法只学技术、不搬资产：滚动驱动相机穿行自建圆环 + 纵向发光线，
 * 滚回即后退；fixed 舞台 + 淡入淡出，与宇航员同一模式。反馈 FBO 不做
 * （本站简化版程序化隧道）。运行时会话见 @/utils/tunnelScene 的
 * createTunnelSession；文案自拟，不抄 Lusion 原文。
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
/** P4-I1：文案不透明度（与舞台解耦，见 tunnelScene.tunnelCopyOpacityForRect）。 */
const copyOpacity = ref(1)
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
      onCopyOpacity: (value) => {
        copyOpacity.value = value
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
      class="pointer-events-none fixed inset-x-0 top-0 h-screen overflow-hidden bg-[radial-gradient(ellipse_at_center,#0b2a3a_0%,#0b1120_60%,#020617_100%)]"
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

      <div
        class="pointer-events-none absolute inset-x-0 top-0 h-[46%] bg-[linear-gradient(to_bottom,rgba(2,6,23,0.8),rgba(2,6,23,0.45)_60%,transparent)]"
        aria-hidden="true"
      ></div>

      <!-- 底衬：亮环扫过底部时提示文字仍可读（实拍发现 slate-400 会被亮环洗掉，见 batch2 LOG §5.1） -->
      <div
        class="tunnel__bottom-scrim pointer-events-none absolute inset-x-0 bottom-0 h-[30%] bg-[linear-gradient(to_top,rgba(2,6,23,0.85),transparent)]"
        aria-hidden="true"
      ></div>

      <div
        data-testid="tunnel-copy"
        class="pointer-events-none absolute inset-0 flex flex-col justify-between px-6 pb-12 pt-20 sm:p-10"
        :style="{ opacity: copyOpacity }"
      >
        <div class="max-w-2xl">
          <p class="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-300">继续向下</p>
          <h2 class="mt-4 text-4xl font-bold tracking-tight text-white sm:text-5xl">
            穿过隧道，再看最后一程
          </h2>
          <p class="mt-5 max-w-xl text-lg leading-8 text-slate-300">
            前面没有别的岔路了，只有一位宇航员，和这趟旅程的收尾。
          </p>
          <p v-if="reducedMotion" class="mt-4 text-sm text-slate-400">已按减少动态偏好静止显示。</p>
          <p v-if="webglUnavailable" class="mt-4 text-sm text-slate-400">
            当前环境不支持 WebGL，隧道效果未显示。
          </p>
        </div>

        <div class="flex items-end gap-4">
          <p class="text-sm font-medium text-slate-200">向下滚动，穿过隧道 · 滚回即后退</p>
          <!-- P4-I2：进度读数原在右下，被常驻联系气泡全程盖住；移到左下提示行旁，
               同一个 progressRef span，session 代码不动。 -->
          <p class="font-mono text-sm text-cyan-300" aria-hidden="true">
            <span ref="progressRef">0</span>%
          </p>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 静态回退：深色底 + 同心圆环（纯 CSS 的隧道感，无 WebGL 时用，0 报错） */
.tunnel__fallback {
  background:
    repeating-radial-gradient(
      circle at 50% 50%,
      transparent 0 34px,
      rgba(148, 255, 251, 0.28) 34px 36px,
      transparent 36px 68px
    ),
    radial-gradient(ellipse at center, #0b2a3a 0%, #0b1120 60%, #020617 100%);
}
</style>
