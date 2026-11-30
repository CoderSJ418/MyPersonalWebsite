<template>
  <article
    class="group relative flex min-h-[28rem] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:border-blue-300 hover:shadow-2xl"
    :data-card-zoom-id="`scene-${scene.id}`"
  >
    <div class="relative min-h-[19rem] flex-1 overflow-hidden bg-slate-950 sm:min-h-[20rem]">
      <MotionScenePreview :scene="scene" class="absolute inset-0" />
      <div class="pointer-events-none absolute left-4 top-4 flex gap-2">
        <span class="rounded-full border border-white/30 bg-black/35 px-2.5 py-1 text-[9px] font-bold tracking-[0.14em] text-white backdrop-blur">{{ presentation.styleGroup }}</span>
        <span class="rounded-full border border-white/30 bg-black/35 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.14em] text-white backdrop-blur">{{ scene.renderer }}</span>
      </div>
      <div class="pointer-events-none absolute inset-x-4 bottom-4 flex items-center justify-between gap-3">
        <span class="rounded-full border border-white/20 bg-black/45 px-3 py-1.5 text-[10px] font-semibold text-white backdrop-blur">{{ presentation.interactionHint }}</span>
        <span class="rounded-full bg-white px-3 py-1.5 text-[10px] font-bold text-slate-900 shadow">{{ scene.recipeIds.length }} 个 Prompt</span>
      </div>
    </div>

    <div class="relative z-10 border-t border-slate-100 bg-white p-5">
      <p class="text-[10px] font-bold tracking-[0.18em] text-blue-600">MotionSites · {{ scene.referenceName }}</p>
      <h3 class="mt-2 text-xl font-semibold tracking-tight text-slate-950">{{ scene.title }}</h3>
      <p class="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">{{ scene.subtitle }}</p>
      <p class="mt-3 text-sm font-semibold text-blue-600">打开效果工作台 →</p>
    </div>

    <!-- 整卡可点：普通 <a> 而不用 RouterLink（M5）。RouterLink 的 navigate
         先于父级 @click 执行，拦不住；这里由 zoomFromClick 统一处理修饰键
         （新标签页放行）与 preventDefault，再由 composable 导航。 -->
    <a
      :href="`/lab/scenes/${scene.id}`"
      class="absolute inset-0 z-20 rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
      :aria-label="`打开 ${scene.title} 效果工作台`"
      @click="handleOpen($event)"
    >
      <span class="sr-only">打开效果工作台</span>
    </a>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import MotionScenePreview from '@/components/lab/MotionScenePreview.vue'
import { getScenePresentation } from '@/config/motionSceneExperience'
import { useCardZoom } from '@/composables/useCardZoom'
import type { MotionSceneRuntime } from '@/types/motionScene'

const props = defineProps<{ scene: MotionSceneRuntime }>()
const presentation = computed(() => getScenePresentation(props.scene.id))
const { zoomFromClick } = useCardZoom()

/** 点卡片：整张卡片 FLIP 放大进场景工作台（M5），返回时反向收回。 */
const handleOpen = (event: MouseEvent) => {
  zoomFromClick(
    { name: 'MotionScene', params: { id: props.scene.id } },
    event,
    `scene-${props.scene.id}`
  )
}
</script>
