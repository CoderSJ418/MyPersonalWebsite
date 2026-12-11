<template>
  <!-- 追加②（2026-12-01）：与封面同一视觉体系的深钴蓝段。
       外层全幅深钴蓝渐变（与雕塑主环 #1E40AF / 核心 #2563EB 同色系，
       上缘 72px 由浅入深承接封面白底、下缘向浅色淡出交接 Featured），
       内层与封面同一 max-w-7xl + px-4 sm:px-6 基线；文案与真实内容
       （农机 App 二期、AI 工程工作流、实时作业监控）只改呈现、不动，
       三张卡片仍为白底仪表盘（内容组件未动），在深底上成亮面面板，
       边框与阴影按深底加深。滚动叙事 tint 在 .home 背景层，本段背景
       不透明，交接时不叠加、不发灰（实拍验证见 LOG §9）。 -->
  <section class="showcase" aria-labelledby="motion-showcase-title">
    <div class="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
      <div class="max-w-3xl">
        <p class="inline-flex items-center gap-2.5 text-sm font-semibold uppercase tracking-[0.18em] text-sky-300">
          <span class="h-2.5 w-2.5 rounded-full bg-[#E8915A]" aria-hidden="true"></span>
          Systems in Motion
        </p>
        <h2
          id="motion-showcase-title"
          class="mt-4 text-4xl font-bold tracking-tight text-white sm:text-5xl"
        >
          不用抽象图标代替能力，直接让系统运行。
        </h2>
        <p class="mt-5 max-w-2xl text-lg leading-8 text-blue-100/80">
          真实业务语义、AI 工程链路与 WebGL Shader 都在页面里运行；动画只负责解释状态、流程与空间关系。
        </p>
      </div>

      <div class="mt-12 grid gap-6 lg:grid-cols-12">
        <article
          class="overflow-hidden rounded-3xl border border-blue-100/60 bg-white shadow-[0_24px_70px_rgba(2,6,23,0.45)] lg:col-span-6 lg:row-span-2"
        >
          <div class="border-b border-slate-200 px-6 py-5">
            <div class="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p class="text-xs font-semibold uppercase tracking-widest text-blue-600">
                  Enterprise GIS / Product
                </p>
                <h3 class="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
                  农业机械 App · 二期
                </h3>
                <p class="mt-2 text-sm leading-6 text-slate-600">
                  地块、设备、作业轨迹、实时监控与 BottomSheet 的脱敏产品级重构。
                </p>
              </div>
              <RouterLink
                to="/projects/6"
                class="rounded-full border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-600 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                查看案例 →
              </RouterLink>
            </div>
          </div>
          <AgricultureProjectVisual />
        </article>

        <article
          class="overflow-hidden rounded-3xl border border-blue-100/60 bg-white shadow-[0_24px_70px_rgba(2,6,23,0.45)] lg:col-span-6"
        >
          <div class="flex items-start justify-between gap-4 px-6 pb-2 pt-5">
            <div>
              <p class="text-xs font-semibold uppercase tracking-widest text-blue-600">
                AI Native Engineering
              </p>
              <h3 class="mt-2 text-xl font-semibold text-slate-950">AI 工程工作流</h3>
              <p class="mt-2 text-sm leading-6 text-slate-600">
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
          class="overflow-hidden rounded-3xl border border-blue-100/60 bg-white shadow-[0_24px_70px_rgba(2,6,23,0.45)] lg:col-span-6"
        >
          <div class="flex items-start justify-between gap-4 px-6 pb-2 pt-5">
            <div>
              <p class="text-xs font-semibold uppercase tracking-widest text-blue-600">
                Interaction Systems
              </p>
              <h3 class="mt-2 text-xl font-semibold text-slate-950">
                Motion / Shader / Responsive Interaction
              </h3>
              <p class="mt-2 text-sm leading-6 text-slate-600">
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
/* 追加②：段背景——深钴蓝全幅渐变，与雕塑主环 #1E40AF / 核心 #2563EB
   同色系。上缘 72px 由封面底色 #FAFAFA 渐入深钴蓝（标题顶在 80px 处，
   已落在全深底上）；下缘最后 120px 向 #F5F5F7 淡出，再接 48px 的
   .home__gap--tight 交接 Featured。背景不透明，盖住 .home 的滚动 tint
   层，本段内 tint 交接不叠加、不发灰。 */
.showcase {
  background: linear-gradient(
    180deg,
    #fafafa 0,
    #0b1b4d 4.5rem,
    #0d2158 45%,
    #12307e calc(100% - 7.5rem),
    #f5f5f7 100%
  );
}
</style>
