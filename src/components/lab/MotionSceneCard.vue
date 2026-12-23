<template>
  <article class="group relative flex min-h-[24rem] flex-col" :data-card-zoom-id="`scene-${scene.id}`">
    <div class="relative min-h-[17rem] flex-1 overflow-hidden rounded-[20px] bg-black">
      <MotionScenePreview :scene="scene" class="absolute inset-0" />
      <span
        class="pointer-events-none absolute bottom-4 left-4 rounded-full bg-black/45 px-3 py-1.5 text-xs font-medium text-white backdrop-blur"
      >
        {{ presentation.interactionHint }}
      </span>
    </div>

    <div class="pt-4">
      <p class="text-xs text-white/50">
        {{ scene.referenceCategory }} · 参考 MotionSites 的 {{ scene.referenceName }}
      </p>
      <div class="mt-1.5 flex items-baseline justify-between gap-4">
        <h3 class="text-xl font-medium tracking-tight text-white">{{ scene.title }}</h3>
        <span class="shrink-0 text-sm font-medium text-white">
          打开
          <span class="inline-block transition-transform group-hover:translate-x-1">→</span>
        </span>
      </div>
      <p class="mt-1.5 line-clamp-2 text-sm leading-6 text-white/60">{{ scene.subtitle }}</p>
    </div>

    <!-- 整卡可点：普通 <a> 而不用 RouterLink（M5）。RouterLink 的 navigate
         先于父级 @click 执行，拦不住；这里由 zoomFromClick 统一处理修饰键
         （新标签页放行）与 preventDefault，再由 composable 导航。 -->
    <a
      :href="`/lab/scenes/${scene.id}`"
      class="absolute inset-0 z-20 rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb] focus-visible:ring-offset-2 focus-visible:ring-offset-black"
      :aria-label="`打开 ${scene.title}`"
      @click="handleOpen($event)"
    >
      <span class="sr-only">打开</span>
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

/** 点卡片：整张卡片 FLIP 放大进场景页（M5），返回时反向收回。 */
const handleOpen = (event: MouseEvent) => {
  zoomFromClick(
    { name: 'MotionScene', params: { id: props.scene.id } },
    event,
    `scene-${props.scene.id}`
  )
}
</script>
