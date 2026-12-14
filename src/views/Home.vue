<template>
  <div class="home">
    <SEOHead
      title="佘杰 - 前端开发工程师" description="7年前端开发经验，Vue 专家" keywords="佘杰,前端开发,Vue.js" type="profile"
      :structured-data="personStructuredData()" />

    <!-- v4 纸片层：隧道之前的全部内容为 offWhite 实底纸片，层叠在
         隧道 fixed 舞台之上，舞台不从段间透明缝隙透出（图四灰底青环）。 -->
    <!-- data-bg-class：整张纸片压住页眉探针时恒判白底黑字（段优先于
         隧道舞台；否则联系段顶还在探针下方时隧道已淡入，页眉误翻
         黑玻璃白字压 offWhite，图四灰带）。 -->
    <div class="home__sheet" data-bg-class="is-white-bg">
    <HeroSection />

    <HomeMotionShowcase />

    <div class="home__gap home__gap--tight"></div>

    <FeaturedProjects />

    <div class="home__gap">
    </div>

    <DeferredHomeSections />
    </div>

    <!-- M11 隧道过渡：深色段，Featured 与 Goal（宇航员）之间；只做接线，逻辑在 TunnelSection 内。 -->
    <TunnelSection />

    <AstronautFall />

  </div>
</template>

<script setup lang="ts">
/**
 * Home — Content-Focused v9.0
 *
 * 极简布局：内容优先，无视差/光场/注意力图
 * - 无：5-layer parallax, 4 glow blobs, light-field, mesh, noise
 * - 无：useGlobalLight, useScrollParallax, useAttentionGraph
 * - 背景：offWhite #f0f1fa 纯色平涂（复刻版默认底），无渐变/tint/vignette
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
// 标题区入场；底色恒 offWhite 平涂，底色类由 usePageBackground 同步。
// 不改已有结构与文案；不碰宇航员、M2 3D 主视觉与 10 个已落地模块。
useHomeScrollSections()

// Projects 是首页核心转化路径，必须先参与布局，避免下方观察点在异步占位前误触发。
const DeferredHomeSections = defineAsyncComponent(() => import('@/components/home/DeferredHomeSections.vue'))
</script>

<style scoped>
/* Home — offWhite 纯色平涂基底（复刻版默认底 #f0f1fa）。
   深色段只有隧道（纯黑）与宇航员（黑→白→黑）两个 fixed 舞台，
   蓝段为纯蓝 #1a2ffb 平涂；段间硬切，无渐变/tint/vignette。 */

.home {
  position: relative;
  min-height: 100vh;
  /* fallback for older browsers */
  min-height: 100dvh;
  /* dynamic viewport height for mobile */
  background: var(--color-off-white);
  color: var(--color-black);
  padding-top: var(--us-header-height);
  overflow-x: hidden;
}

/* ── Section Spacing ── */
.home__sheet {
  position: relative;
  z-index: 3;
  background: var(--color-off-white);
}

.home__gap {
  position: relative;
  height: var(--us-space-24);
}

.home__gap--tight {
  height: var(--us-space-12);
}
</style>
