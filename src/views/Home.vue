<template>
  <div class="home">
    <SEOHead
      title="佘杰 - 前端开发工程师" description="7年前端开发经验，Vue 专家" keywords="佘杰,前端开发,Vue.js" type="profile"
      :structured-data="personStructuredData()" />

    <HeroSection />

    <HomeMotionShowcase />

    <div class="home__gap home__gap--tight"></div>

    <FeaturedProjects />

    <div class="home__gap">
      <div class="stripe-divider"></div>
    </div>

    <DeferredHomeSections />

    <!-- M11 隧道过渡：深色段，Featured 与 Goal（宇航员）之间；只做接线，逻辑在 TunnelSection 内。 -->
    <TunnelSection />

    <AstronautFall />

    <!-- Static vignette for depth framing -->
    <div class="home__vignette home__vignette--top" aria-hidden="true"></div>
    <div class="home__vignette home__vignette--bottom" aria-hidden="true"></div>
  </div>
</template>

<script setup lang="ts">
/**
 * Home — Content-Focused v9.0
 *
 * 极简布局：内容优先，无视差/光场/注意力图
 * - 无：5-layer parallax, 4 glow blobs, light-field, mesh, noise
 * - 无：useGlobalLight, useScrollParallax, useAttentionGraph
 * - 静态背景渐变 + 简单vignette
 */
import { defineAsyncComponent } from 'vue'
import AstronautFall from '@/components/home/AstronautFall.vue'
import FeaturedProjects from '@/components/home/FeaturedProjects.vue'
import HeroSection from '@/components/home/HeroSection.vue'
import HomeMotionShowcase from '@/components/home/HomeMotionShowcase.vue'
import SEOHead from '@/components/common/SEOHead.vue'
import TunnelSection from '@/components/home/TunnelSection.vue'
import { personStructuredData } from '@/utils/structuredData'
import { useHomeScrollSections } from '@/composables/useHomeScrollSections'

// Phase 1 首页三段滚动编排：Hero → Featured → Goal（AstronautFall 收尾）。
// Reel 段已随 Phase 1 移除（无自有片源，不造内容凑数）；只做编排接线：
// 标题区入场 + .home 浅色 tint 切换；逻辑全在 composable 里。
// 不改已有结构与文案；不碰宇航员、M2 3D 主视觉与 10 个已落地模块。
useHomeScrollSections()

// Projects 是首页核心转化路径，必须先参与布局，避免下方观察点在异步占位前误触发。
const DeferredHomeSections = defineAsyncComponent(() => import('@/components/home/DeferredHomeSections.vue'))
</script>

<style scoped>
/* ============================================
   Home — Content-Focused v9.0
   ─────────────────────────────────────────
   简单布局：渐变背景 + 内容组件 + 静态vignette
   无parallax/glow/light-field/attention-graph
   ============================================ */

.home {
  position: relative;
  min-height: 100vh;
  /* fallback for older browsers */
  min-height: 100dvh;
  /* dynamic viewport height for mobile */
  background: linear-gradient(180deg, var(--us-bg-start) 0%, var(--us-bg-end) 100%);
  color: var(--us-text-primary);
  padding-top: var(--us-header-height);
  overflow-x: hidden;
  /* Batch3② 联动 tint 强度（0..1），由 useHomeScrollSections 每帧写入 */
  --home-tint-strength: 1;
}

/* ── M3 三段色调 + Batch3② 联动 tint：只在 .home 上叠一层极淡浅色 tint
   （现有 --us-* token，不新造色值；Goal 段无 tint——宇航员深色段是全站唯一
   深色大段，归它自己）。强度由 useHomeScrollSections 每帧写入
   --home-tint-strength（0..1）：交接窗内上一段 tint 先淡出、下一段再淡入，
   中点换 class 时强度连续（0.5）；color-mix 按强度混合 token 色与透明。
   这是背景渐变层的强度，不是元素 opacity，不影响宇航员段。── */
.home.home--tint-hero {
  background-image:
    linear-gradient(180deg, color-mix(in srgb, var(--us-accent-subtle) calc(var(--home-tint-strength, 1) * 100%), transparent), transparent 45%),
    linear-gradient(180deg, var(--us-bg-start) 0%, var(--us-bg-end) 100%);
}

.home.home--tint-featured {
  background-image:
    linear-gradient(180deg, color-mix(in srgb, var(--us-light-cool) calc(var(--home-tint-strength, 1) * 100%), transparent), transparent 45%),
    linear-gradient(180deg, var(--us-bg-start) 0%, var(--us-bg-end) 100%);
}

/* ── Section Spacing ── */
.home__gap {
  position: relative;
  height: var(--us-space-24);
}

/* Tighter gap after Hero — Hero has its own 200px bottom fade */
.home__gap--tight {
  height: var(--us-space-12);
}

/* ── Static Vignette ── */
.home__vignette {
  position: fixed;
  left: 0;
  right: 0;
  pointer-events: none;
  z-index: var(--z-sticky);
}

.home__vignette--top {
  top: 0;
  height: var(--us-space-20);
  background: linear-gradient(to bottom, var(--us-bg-start), transparent);
  opacity: 0.3;
}

.home__vignette--bottom {
  bottom: 0;
  height: var(--us-space-20);
  background: linear-gradient(to top, var(--us-bg-end), transparent);
  opacity: 0.3;
}

/* ── Reduced Motion ── */
@media (prefers-reduced-motion: reduce) {
  .home__vignette {
    position: absolute;
  }
}
</style>
