<template>
  <div id="app">
    <Preloader
      v-if="showPreloader"
      :progress="preloaderProgress"
      :progress-float="preloaderProgressFloat"
      :phase="preloaderPhase"
      @done="onPreloaderDone"
    />
    <Header />
    <main id="main-content" class="min-h-screen min-h-dvh pb-16 md:pb-0">
      <RouterView v-slot="{ Component, route }">
        <Suspense :timeout="300">
          <Transition name="route-fade" mode="out-in">
            <ErrorBoundary>
              <component :is="Component" :key="route.path" />
            </ErrorBoundary>
          </Transition>
          <template #fallback>
            <RouteSkeleton />
          </template>
        </Suspense>
      </RouterView>
    </main>
    <EndOfPageTurn :wipe-active="wipePhase !== 'idle'" :preloader-visible="showPreloader" />
    <Footer />
    <ContactCTA />
    <ScrollProgress v-if="showScrollProgress" />
    <PrivacyPreferences />
    <RouteWipe :phase="wipePhase" :duration-ms="wipeDurationMs" />
    <CardZoomOverlay />
    <!-- 8.8 滚到底哨兵的专用空容器：必须在 #app 最后一个子节点。
      不要把哨兵直接 Teleport 到 #app——实测 Vue 会把它插到 #app 第一个
      子节点（落在页顶，永不武装，见 page-turn LOG §8）。专用容器内只有
      哨兵一个子节点，插前插后都在页底。 -->
    <div id="page-turn-sentinel-target" aria-hidden="true"></div>
  </div>
</template>

<script setup lang="ts">
import { defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue'
import { RouterView, useRouter } from 'vue-router'
import Header from '@/components/common/Header.vue'
import Footer from '@/components/common/Footer.vue'
import ContactCTA from '@/components/common/ContactCTA.vue'
import ErrorBoundary from '@/components/common/ErrorBoundary.vue'
import RouteSkeleton from '@/components/common/RouteSkeleton.vue'
import PrivacyPreferences from '@/components/common/PrivacyPreferences.vue'
import Preloader from '@/components/ui/Preloader.vue'
import RouteWipe from '@/components/ui/RouteWipe.vue'
import CardZoomOverlay from '@/components/ui/CardZoomOverlay.vue'
import EndOfPageTurn from '@/components/ui/EndOfPageTurn.vue'
import { usePreloader } from '@/composables/usePreloader'
import { useRouteWipe } from '@/composables/useRouteWipe'
import { installCardZoom } from '@/composables/useCardZoom'
import { usePageBackground } from '@/composables/usePageBackground'

const router = useRouter()
const { phase: wipePhase, durationMs: wipeDurationMs } = useRouteWipe(router)
installCardZoom(router)
// 全站底色类（is-white/black/blue-bg）随滚动/路由同步，翻页眉与指示条。
usePageBackground()
const {
  shouldShow: showPreloader,
  progress: preloaderProgress,
  progressValue: preloaderProgressFloat,
  phase: preloaderPhase,
  complete: onPreloaderDone
} = usePreloader(router)

const ScrollProgress = defineAsyncComponent(
  () => import('@/components/common/ScrollProgress.vue')
)
const showScrollProgress = ref(false)
let scrollProgressTimer: ReturnType<typeof setTimeout> | undefined

onMounted(() => {
  scrollProgressTimer = setTimeout(() => {
    showScrollProgress.value = true
  }, 2500)
})

onUnmounted(() => clearTimeout(scrollProgressTimer))
</script>

<style scoped>
#app {
  position: relative;
  min-height: 100vh;
  min-height: 100dvh;
  background: var(--color-off-white);
  color: var(--color-black);
}

.route-fade-enter-active,
.route-fade-leave-active {
  transition: opacity 180ms ease;
}

.route-fade-enter-from,
.route-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .route-fade-enter-active,
  .route-fade-leave-active {
    transition: none;
  }
}
</style>
