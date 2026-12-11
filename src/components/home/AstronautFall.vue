<script setup lang="ts">
/**
 * AstronautFall — 首页末尾滚动掉落宇航员（复刻版 Goal 段移植）
 *
 * 落点：首页最底部、页脚之前（Home.vue 里 DeferredHomeSections 之后）。
 * 不新建 /about 路由：About 内容本就住在首页 AboutSnapshot 里，首页
 * 底部即等价于 Lusion About 页底部；零路由改动、零 SEO 补件。
 *
 * 手法（复刻版 GoalTunnelAstronauts / GoalTunnels 的行为重实现，模型为
 * 复刻版宇航员资产——2026-12-11 佘杰已知情确认使用，仅针对该资产）：
 * 4200vh 跑道上的 9 段 ranges 时间轴驱动 in/out 根动画 + 288 帧骨骼
 * 循环 + Z 向接近/远离 + baked 四元数翻转 + 二阶弹簧 + 布朗抖动 +
 * 4 克隆 + 胸前 LED 卡片；远相机 + 动态 FOV + dollyZoom + 视口偏移
 * + 鼠标视差。原生滚动，不做滚动劫持（M3 明确不搬）。
 * 文案为本站自写（src/assets/data/astronaut.json），不搬 Lusion 原文；
 * goal 文案在 blackFrameIn 完成时隐藏，隧道标题在 blackTitle 段内
 * 放大 12 倍 + 淡出（复刻版行为）。三维场景逻辑在 useAstronautFall。
 */
import { computed } from 'vue'
import { ref } from 'vue'

import astronautData from '@/assets/data/astronaut.json'
import { useAstronautFall } from '@/composables/useAstronautFall'
import { GOAL_COPY_TRANSFORM_ORIGIN, GOAL_RUNWAY_VH } from '@/utils/astronautFall'

const sectionRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const progressRef = ref<HTMLSpanElement | null>(null)
const {
  reducedMotion,
  usedProcedural,
  loadError,
  stageOpacity,
  copyOpacity,
  copyScale,
  copyRotate,
  copyTranslateX,
  copyTranslateY,
  titleVisible,
  titleScale,
  titleOpacity,
  titleSpread,
  stageBackground,
  webglUnavailable
} = useAstronautFall({ sectionRef, canvasRef, progressRef })

const tunnelTitleChars = computed(() => astronautData.tunnelTitle.split(''))
</script>

<template>
  <section
    ref="sectionRef"
    data-testid="astronaut-section"
    class="relative"
    :style="{ height: `${GOAL_RUNWAY_VH}vh` }"
    :aria-label="astronautData.title"
  >
    <div
      class="pointer-events-none fixed inset-x-0 top-0 h-screen overflow-hidden"
      :style="{ opacity: stageOpacity, backgroundColor: stageBackground }"
    >
      <canvas ref="canvasRef" class="absolute inset-0 block h-full w-full" aria-hidden="true"></canvas>

      <!-- 手机窄屏文字底衬：宇航员在起段穿越文字区时（约 p=0.05–0.25）从衬底后经过，
           白字不直接压在白色宇航服上；sm 以上隐藏，桌面不受影响。
           DEFECT-2 回归（2026-12-01 最小修复）：原渐变 0.8→0.45@60%→透明，
           在副标题末行（约 y=280–312px）只剩 0.22–0.31，13% 进度时白衣吞掉
           “滚回顶部，他就回到起点。”约一半字。改为 0.88→0.82@55%→0.7@80%→
           0.55@92%→透明，副标题带全程 ≥0.7，388px 后快速收尾，模型一过文案
           即恢复明亮；高度仍为 h-[46%]，不改布局、不改文案、不改运动路径。 -->
      <div
        data-testid="astronaut-copy-scrim"
        class="pointer-events-none absolute inset-x-0 top-0 h-[46%] bg-[linear-gradient(to_bottom,rgba(2,6,23,0.88),rgba(2,6,23,0.82)_55%,rgba(2,6,23,0.7)_80%,rgba(2,6,23,0.55)_92%,transparent)] sm:hidden"
        aria-hidden="true"
      ></div>

      <!-- 隧道标题（复刻版 blackTitle 段行为：scale 1→12 + 淡出 + 逐词散开；
           文案为本站自写，不搬 Lusion 原文）。 -->
      <div
        data-testid="astronaut-tunnel-title"
        class="pointer-events-none absolute inset-0 flex items-center justify-center px-6"
        :style="{
          opacity: titleOpacity,
          transform: `scale(${titleScale})`,
          visibility: titleVisible ? 'visible' : 'hidden'
        }"
        aria-hidden="true"
      >
        <p class="text-center text-4xl font-bold tracking-tight text-white sm:text-6xl">
          <span
            v-for="(char, index) in tunnelTitleChars"
            :key="`${index}-${char}`"
            class="inline-block"
            :style="{
              transform: `translateX(${(index - (tunnelTitleChars.length - 1) / 2) * titleSpread * 32}px)`
            }"
            >{{ char }}</span
          >
        </p>
      </div>

      <!-- goal 文案：绕文案块中心锚点（GOAL_COPY_TRANSFORM_ORIGIN）缩放/旋转，
           平移随 blackFrameIn 把锚点送到视口中心（复刻版帧中心锚定），
           全程留在画内，blackFrameIn 完成时由 copyOpacity 隐藏。 -->
      <div
        data-testid="astronaut-copy"
        class="pointer-events-none absolute inset-0 px-6 pt-20 sm:p-10"
        :style="{
          opacity: copyOpacity,
          transform: `translate(${copyTranslateX}%, ${copyTranslateY}%) scale(${copyScale}) rotate(${copyRotate}rad)`,
          transformOrigin: GOAL_COPY_TRANSFORM_ORIGIN
        }"
      >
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
      </div>

      <!-- 底部行：提示文字与 % 读数同行左下（P4-I2 同类：不被联系气泡盖住）。
           提示文字随 goal 文案隐藏（复刻版行为）；% 读数必须在 copy 容器之外——
           复刻版在 blackFrameIn 完成时隐藏 goal 文案，% 若留在容器内会被一并
           隐藏（2026-12-11 渲染验证发现的回归，G14 有意偏差要求 % 全程可见）。 -->
      <div
        class="pointer-events-none absolute inset-x-0 bottom-0 flex items-end gap-4 px-6 pb-12 sm:p-10"
      >
        <p
          class="text-sm font-medium text-slate-400"
          :style="{ opacity: copyOpacity }"
        >
          {{ astronautData.hint }}
        </p>
        <p
          data-testid="astronaut-progress"
          class="font-mono text-sm text-sky-300"
          aria-hidden="true"
        >
          <span ref="progressRef">0</span>%
        </p>
      </div>

      <p class="pointer-events-auto absolute bottom-1 left-1/2 w-full -translate-x-1/2 px-6 text-center text-[11px] leading-4 text-slate-500">
        {{ astronautData.source.credit }}
        <a
          v-if="astronautData.source.url"
          class="underline underline-offset-2 hover:text-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          :href="astronautData.source.url"
          target="_blank"
          rel="noopener noreferrer"
          >{{ astronautData.source.name }}</a
        >
      </p>
    </div>
  </section>
</template>
