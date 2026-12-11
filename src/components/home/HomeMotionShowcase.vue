<template>
  <!-- 纯蓝段：复刻版唯一整段蓝（About capability #1a2ffb 平涂）对位到
       首页中段；段内白卡黑字（对位能力卡白面黑字于蓝底），段标题白字，
       进出硬切，无渐变。data-bg-class 供页眉探针翻白字。 -->
  <section class="showcase" data-bg-class="is-blue-bg" aria-labelledby="motion-showcase-title">
    <div class="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
      <div class="max-w-3xl">
        <p class="inline-flex items-center gap-2.5 text-sm font-semibold uppercase tracking-[0.18em] text-white">
          <span class="h-2.5 w-2.5 rounded-full bg-white" aria-hidden="true"></span>
          Systems in Motion
        </p>
        <h2
          id="motion-showcase-title"
          class="mt-4 text-4xl font-bold tracking-tight text-white sm:text-5xl"
        >
          不用抽象图标代替能力，直接让系统运行。
        </h2>
        <p class="mt-5 max-w-2xl text-lg leading-8 text-white/85">
          真实业务语义、AI 工程链路与 WebGL Shader 都在页面里运行；动画只负责解释状态、流程与空间关系。
        </p>
      </div>

      <div class="mt-12 grid gap-6 lg:grid-cols-12">
        <article
          class="overflow-hidden rounded-3xl border border-black/10 bg-white shadow-[0_24px_70px_rgba(0,0,0,0.25)] lg:col-span-6 lg:row-span-2"
        >
          <div class="border-b border-black/10 px-6 py-5">
            <div class="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p class="text-xs font-semibold uppercase tracking-widest text-blue-600">
                  Enterprise GIS / Product
                </p>
                <h3 class="mt-2 text-2xl font-semibold tracking-tight text-black">
                  农业机械 App · 二期
                </h3>
                <p class="mt-2 text-sm leading-6 text-black/70">
                  地块、设备、作业轨迹、实时监控与 BottomSheet 的脱敏产品级重构。
                </p>
              </div>
              <RouterLink
                to="/projects/6"
                class="rounded-full border border-black/20 px-3 py-2 text-xs font-semibold text-black/70 hover:border-blue-600 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                查看案例 →
              </RouterLink>
            </div>
          </div>
          <AgricultureProjectVisual />
        </article>

        <article
          class="overflow-hidden rounded-3xl border border-black/10 bg-white shadow-[0_24px_70px_rgba(0,0,0,0.25)] lg:col-span-6"
        >
          <div class="flex items-start justify-between gap-4 px-6 pb-2 pt-5">
            <div>
              <p class="text-xs font-semibold uppercase tracking-widest text-blue-600">
                AI Native Engineering
              </p>
              <h3 class="mt-2 text-xl font-semibold text-black">AI 工程工作流</h3>
              <p class="mt-2 text-sm leading-6 text-black/70">
                Requirement → Inspect → Implement → Browser → Verified，不再用终端文字冒充流程。
              </p>
            </div>
            <RouterLink
              to="/lab/agent-flow"
              class="shrink-0 text-xs font-semibold text-blue-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Open Lab ↗
            </RouterLink>
          </div>
          <div class="p-4 pt-2">
            <AgentFlowDemo />
          </div>
        </article>

        <article
          class="overflow-hidden rounded-3xl border border-black/10 bg-white shadow-[0_24px_70px_rgba(0,0,0,0.25)] lg:col-span-6"
        >
          <div class="flex items-start justify-between gap-4 px-6 pb-2 pt-5">
            <div>
              <p class="text-xs font-semibold uppercase tracking-widest text-blue-600">
                Interaction Systems
              </p>
              <h3 class="mt-2 text-xl font-semibold text-black">
                Motion / Shader / Responsive Interaction
              </h3>
              <p class="mt-2 text-sm leading-6 text-black/70">
                真实 WebGL fragment shader，鼠标改变局部曲率；移动与减少动态环境自动降级。
              </p>
            </div>
            <RouterLink
              to="/lab/shader-ribbon"
              class="shrink-0 text-xs font-semibold text-blue-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Open Lab ↗
            </RouterLink>
          </div>
          <div class="p-4 pt-2">
            <ShaderRibbonDemo />
          </div>
        </article>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'

import AgricultureProjectVisual from '@/components/home/AgricultureProjectVisual.vue'
import AgentFlowDemo from '@/views/Lab/demos/AgentFlowDemo.vue'
import ShaderRibbonDemo from '@/views/Lab/demos/ShaderRibbonDemo.vue'
</script>

<style scoped>
/* 纯蓝 #1a2ffb 平涂整段（复刻版 About capability 蓝段对位），
   与上下 offWhite 段硬切；白卡黑字、段标题白字。 */
.showcase {
  background: var(--color-blue);
  color: var(--color-white);
}
</style>
