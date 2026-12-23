<template>
  <div class="home">
    <SEOHead
      title="佘杰 - 前端开发工程师"
      description="佘杰的个人站：做了 7 年前端，在长沙。这里放做过的项目、写下的文章，还有能上手玩的交互实验。"
      keywords="佘杰,前端开发,Vue,uni-app,长沙"
      type="profile"
      :structured-data="personStructuredData()" />

    <!-- 纸片层：宇航员段之前的全部内容为 offWhite 实底，层叠在
         宇航员 fixed 舞台之上，舞台不从段间缝隙透出。
         data-bg-class：整张纸片压住页眉探针时恒判白底黑字。 -->
    <!-- 段间距单一来源：各段自己的上下 padding，Home 不再放 gap 空 div。 -->
    <div class="home__sheet" data-bg-class="is-white-bg">
      <HeroSection />

      <HomeMotionShowcase />

      <FeaturedProjects />

      <DeferredHomeSections />
    </div>

    <!-- 联系段（Deferred 内）滚走后直接进入宇航员左框入场。 -->
    <AstronautFall />
  </div>
</template>

<script setup lang="ts">
/**
 * Home — v6 首页编排。
 *
 * 顺序：Hero（雕塑首屏）→ 第二屏交互演示 → 精选项目 2×2 →
 * Deferred（文章索引 / 流体带 / 关于我 / 技术栈跑马灯 / 联系段）→
 * 宇航员收尾。底色恒 offWhite #f0f1fa 平涂，无渐变/tint/vignette。
 */
import { defineAsyncComponent } from 'vue'
import AstronautFall from '@/components/home/AstronautFall.vue'
import FeaturedProjects from '@/components/home/FeaturedProjects.vue'
import HeroSection from '@/components/home/HeroSection.vue'
import HomeMotionShowcase from '@/components/home/HomeMotionShowcase.vue'
import SEOHead from '@/components/common/SEOHead.vue'
import { personStructuredData } from '@/utils/structuredData'
import { useHomeScrollSections } from '@/composables/useHomeScrollSections'

// 首页滚动编排接线：标题区入场；底色类由 usePageBackground 同步。
useHomeScrollSections()

// 精选项目是首页核心路径，必须先参与布局；其余段落懒加载，
// 占位与触发距离在 DeferredHomeSections 内管理。
const DeferredHomeSections = defineAsyncComponent(() => import('@/components/home/DeferredHomeSections.vue'))
</script>

<style scoped>
/* offWhite 纯色平涂基底（#f0f1fa）；深色段只有宇航员 fixed 舞台，
   段间硬切，无渐变/tint/vignette。 */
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

.home__sheet {
  position: relative;
  z-index: 3;
  background: var(--color-off-white);
}
</style>
