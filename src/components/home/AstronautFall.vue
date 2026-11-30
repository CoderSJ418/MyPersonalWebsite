<script setup lang="ts">
/**
 * AstronautFall — 首页末尾滚动掉落宇航员（Lusion 移植最后一块）
 *
 * 落点：首页最底部、页脚之前（Home.vue 里 DeferredHomeSections 之后）。
 * 不新建 /about 路由：About 内容本就住在首页 AboutSnapshot 里，首页
 * 底部即等价于 Lusion About 页底部；零路由改动、零 SEO 补件。
 *
 * 手法（只学技术，不搬资产）：滚动进度驱动位置与姿态——下落 + 翻两圈
 * + 左右漂移；滚回顶部即升回起点，可循环。原生滚动 + 一阶平滑，
 * 不做滚动劫持（M3 明确不搬）。
 * 模型：Mint "White Astronaut Space Suit"（CC0 1.0），见
 * public/models/astronaut/README.md；加载失败时程序化几何兜底。
 * 三维场景逻辑在 useAstronautFall；文案在 src/assets/data/astronaut.json。
 */
import { ref } from 'vue'

import astronautData from '@/assets/data/astronaut.json'
import { useAstronautFall } from '@/composables/useAstronautFall'

const sectionRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const progressRef = ref<HTMLSpanElement | null>(null)
const { reducedMotion, usedProcedural, loadError, stageOpacity, webglUnavailable } = useAstronautFall({
  sectionRef,
  canvasRef,
  progressRef,
  modelSrc: astronautData.modelSrc
})
</script>

<template>
  <section
    ref="sectionRef"
    data-testid="astronaut-section"
    class="relative h-[260vh]"
    :aria-label="astronautData.title"
  >
    <div
      class="pointer-events-none fixed inset-x-0 top-0 h-screen overflow-hidden bg-[radial-gradient(ellipse_at_center,#1e3a5f_0%,#0b1120_60%,#020617_100%)]"
      :style="{ opacity: stageOpacity }"
    >
      <canvas ref="canvasRef" class="absolute inset-0 block h-full w-full" aria-hidden="true"></canvas>

      <!-- 手机窄屏文字底衬：宇航员在起段穿越文字区时（约 p=0.05–0.25）从衬底后经过，
           白字不直接压在白色宇航服上；sm 以上隐藏，桌面不受影响。 -->
      <div
        class="pointer-events-none absolute inset-x-0 top-0 h-[46%] bg-[linear-gradient(to_bottom,rgba(2,6,23,0.8),rgba(2,6,23,0.45)_60%,transparent)] sm:hidden"
        aria-hidden="true"
      ></div>

      <div class="pointer-events-none absolute inset-0 flex flex-col justify-between px-6 pb-12 pt-20 sm:p-10">
        <div class="max-w-2xl">
          <p class="text-sm font-semibold uppercase tracking-[0.18em] text-sky-300">
            {{ astronautData.eyebrow }}
          </p>
          <h2 class="mt-4 text-4xl font-bold tracking-tight text-white sm:text-5xl">
            {{ astronautData.title }}
          </h2>
          <p class="mt-5 max-w-xl text-lg leading-8 text-slate-300">
            {{ astronautData.description }}
          </p>
          <p v-if="reducedMotion" class="mt-4 text-sm text-slate-400">
            已按减少动态偏好静止显示。
          </p>
          <p v-if="webglUnavailable" class="mt-4 text-sm text-slate-400">
            当前环境不支持 WebGL，宇航员效果未显示。
          </p>
          <p v-if="usedProcedural" class="mt-4 text-sm text-slate-400">
            当前为程序化替身宇航员（宇航员模型未能加载{{ loadError ? `：${loadError}` : '' }}）。
          </p>
        </div>

        <div class="flex items-end justify-between gap-4">
          <p class="text-sm font-medium text-slate-400">{{ astronautData.hint }}</p>
          <p class="font-mono text-sm text-sky-300" aria-hidden="true">
            <span ref="progressRef">0</span>%
          </p>
        </div>
      </div>

      <p class="pointer-events-auto absolute bottom-1 left-1/2 w-full -translate-x-1/2 px-6 text-center text-[11px] leading-4 text-slate-500">
        {{ astronautData.source.credit }}
        <a
          class="underline underline-offset-2 hover:text-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          :href="astronautData.source.url"
          target="_blank"
          rel="noopener noreferrer"
          >{{ astronautData.source.name }}</a
        >
        <span class="hidden sm:inline">（{{ astronautData.source.license }}）</span>
      </p>
    </div>
  </section>
</template>
