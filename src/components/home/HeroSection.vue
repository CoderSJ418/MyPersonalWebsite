<template>
  <section
    class="hero-cover relative isolate flex flex-col justify-center overflow-hidden px-4 pb-20 pt-32 sm:px-6 sm:pb-24 sm:pt-40"
    data-effect-consumer="shader-ribbon"
  >
    <HomeHero3D />
    <!-- 封面网格：左文案 / 右主视觉共用同一 12 列基线网格与留白逻辑
         （同一容器、同一下边距、同一垂直居中基线）；右栏是一块预留的
         视觉区（3D 雕塑画布盖在其上），不是悬浮小图。 -->
    <div class="relative z-10 mx-auto max-w-7xl">
      <div class="grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
        <div class="max-w-3xl lg:col-span-6 lg:max-w-xl">
          <p class="mb-6 inline-flex rounded-full border border-black/15 bg-white px-4 py-2 text-sm font-semibold text-blue-600">
            AI Native Developer Portfolio
          </p>

          <h1 class="text-5xl font-bold tracking-tight text-black sm:text-6xl lg:text-7xl">
            佘杰
          </h1>

          <p class="mt-6 text-xl font-semibold text-blue-600 sm:text-2xl">
            Vue Expert · Frontend Architect
          </p>

          <p class="mt-5 max-w-2xl text-lg leading-8 text-black/70">
            专注高性能前端架构，从 0 到 1 构建可规模化工程体系，并以可验证的产品结果展示技术深度。
          </p>

          <div class="mt-10 flex flex-wrap gap-4">
            <CTA
              href="/projects"
              variant="primary"
              size="large"
              label="查看作品集"
              @click="trackHeroCta('projects', $event)"
            >
              查看作品集
            </CTA>
            <CTA
              href="/lab?source=home_cta"
              variant="outline"
              size="large"
              label="探索交互实验室"
              @click="trackHeroCta('lab', $event)"
            >
              探索交互实验室
            </CTA>
          </div>
        </div>

        <!-- 右栏视觉区：与左文案同一网格、同一垂直基线；3D 雕塑的落点。
             窄屏隐藏——窄屏分支保持原样，不为手机返工。 -->
        <div class="hero-cover__visual hidden lg:col-span-6 lg:block lg:min-h-[560px]" aria-hidden="true"></div>
      </div>
    </div>

    <!-- 底部滚动提示：复刻版蓝点 + 平涂线，衔接下一段；
         只在 HeroSection 内实现，不碰滚动叙事。 -->
    <div class="pointer-events-none absolute bottom-6 left-0 right-0 z-10 hidden sm:block" aria-hidden="true">
      <div class="mx-auto flex max-w-7xl items-center gap-3 px-4 sm:px-6">
        <span class="h-2.5 w-2.5 rounded-full border-2 border-blue-600"></span>
        <span class="h-px w-16 bg-blue-600"></span>
        <span class="text-xs font-medium tracking-widest text-black/70">向下滚动</span>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'

import CTA from '@/components/ui/CTA.vue'
import { trackLabAnalytics } from '@/services/privacyAnalytics'
import HomeHero3D from '@/components/home/HomeHero3D.vue'

const router = useRouter()

const trackHeroCta = (target: 'projects' | 'lab', event: Event) => {
  trackLabAnalytics({
    event: target === 'projects' ? 'projects_cta_click' : 'lab_cta_click',
    placement: 'home_hero'
  })

  if (
    !(event instanceof MouseEvent) ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return
  }

  event.preventDefault()
  void router.push(target === 'projects' ? '/projects' : '/lab?source=home_cta')
}
</script>

<style scoped>
/* 追加①（2026-12-01）：Hero 段高按可用视口高度驱动。
   .home 已有 padding-top: var(--us-header-height)（72px 顶栏），段高取
   100dvh − 顶栏即整段恰好满屏：1440×900 保持满屏、1920×1080 不再露出
   第二段。min-height 而非 height：内容自然高（左栏约 377px + 右栏
   560px + 上下留白 256px = 816px，见基线实测）仍是下限，再矮的窗段高
   随内容长，不拦腰截断。flex 纵向居中让文案网格与画布中心（雕塑落点）
   在段变高时仍对齐；只改本段布局，不碰 HomeHero3D 挂载与画布逻辑，
   画布仍是 absolute inset-0、ResizeObserver 跟随段高改 aspect，雕塑
   不压缩变形（纵向 FOV 固定，见 homeHero3D.ts layoutHeroGroup）。 */
.hero-cover {
  /* offWhite 平涂（复刻版 Hero 底）；雕塑深钴蓝环在其上同原版 cross 逻辑 */
  background: var(--color-off-white);
  min-height: calc(100vh - var(--us-header-height, 4.5rem));
  min-height: calc(100dvh - var(--us-header-height, 4.5rem));
}

/* 矮窗（桌面宽、视口高 ≤800px）：收窄上下留白与右栏视觉区最小高，
   让整段封面（含底部「向下滚动」提示）在 1440×700 内完整落入一屏：
   内容高 72 + 48 + max(377, 380) = 500px ≤ 628px（700 − 72）。
   scoped 选择器（class + data-v 属性）特异度高于 Tailwind 工具类，
   覆盖 sm:pt-40 / sm:pb-24 / lg:min-h-[560px]；窄屏分支不在此媒体
   查询内，不为手机返工。 */
@media (min-width: 1024px) and (max-height: 50rem) {
  .hero-cover {
    padding-top: 4.5rem;
    padding-bottom: 3rem;
  }

  .hero-cover__visual {
    min-height: 23.75rem;
  }
}
</style>
