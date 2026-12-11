<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { ArrowRight } from 'lucide-vue-next'
import DetailSection from '@/components/common/DetailSection.vue'
import ProjectGalleryItem from './ProjectGalleryItem.vue'
import type { GalleryDisplayItem } from './ProjectGalleryItem.vue'
import type { Project, ProjectDetail } from '@/types/project'
import { useMobilePerformance } from '@/composables/useMobilePerformance'
import { isTouch } from '@/utils/deviceDetection'

interface Props {
  project: ProjectDetail
  nextProject: Project | null
}

const props = defineProps<Props>()

const emit = defineEmits<{
  navigateNext: [projectId: string]
}>()

/** 无真实媒体时的占位数量：只展示画廊形态，不伪造截图。 */
const PLACEHOLDER_COUNT = 3
/** 桌面端滚到底后停留多久自动进下一篇（减少动态 / 触摸设备不自动进）。 */
const AUTO_ADVANCE_DELAY_MS = 1500

const { prefersReducedMotion } = useMobilePerformance()

const trackRef = ref<HTMLElement | null>(null)
const currentIndex = ref(0)
const autoAdvancing = ref(false)

let autoAdvanceTimer: ReturnType<typeof setTimeout> | null = null

/** 有 gallery 用真实媒体；没有则用渐变 + 项目名占位（3 张）。 */
const displayItems = computed<GalleryDisplayItem[]>(() => {
  const gallery = props.project.gallery ?? []
  if (gallery.length > 0) {
    return gallery.map((item, index) => ({ kind: 'media', item, index, key: `media-${index}` }))
  }
  return Array.from({ length: PLACEHOLDER_COUNT }, (_, index) => ({
    kind: 'placeholder',
    index,
    key: `placeholder-${index}`
  }))
})

const goNext = () => {
  if (props.nextProject) emit('navigateNext', props.nextProject.id)
}

const cancelAutoAdvance = () => {
  if (autoAdvanceTimer) clearTimeout(autoAdvanceTimer)
  autoAdvanceTimer = null
  autoAdvancing.value = false
}

const onScroll = () => {
  const track = trackRef.value
  if (!track) return
  const first = track.querySelector<HTMLElement>('[data-gallery-item]')
  const step = (first?.clientWidth ?? 0) + 16
  currentIndex.value =
    step > 0 ? Math.min(displayItems.value.length - 1, Math.round(track.scrollLeft / step)) : 0
  const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 8
  if (!atEnd) {
    cancelAutoAdvance()
    return
  }
  if (!props.nextProject || prefersReducedMotion.value || isTouch() || autoAdvancing.value) return
  autoAdvancing.value = true
  autoAdvanceTimer = setTimeout(goNext, AUTO_ADVANCE_DELAY_MS)
}

onUnmounted(cancelAutoAdvance)
</script>

<template>
  <DetailSection title="项目画廊" :divided="false" title-gap="tight">
    <div
      ref="trackRef"
      tabindex="0"
      class="flex flex-col gap-4 focus-visible:outline-2 focus-visible:outline-blue-600 md:flex-row md:overflow-x-auto md:snap-x md:snap-mandatory md:pb-2"
      role="region"
      aria-label="项目画廊"
      @scroll="onScroll"
    >
      <ProjectGalleryItem
        v-for="entry in displayItems"
        :key="entry.key"
        :entry="entry"
        :project-title="project.title"
        :project-category="project.category"
        :total="displayItems.length"
      />

      <button
        v-if="nextProject"
        type="button"
        data-gallery-item
        class="flex aspect-[16/10] w-full shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-blue-700 via-blue-600 to-sky-500 p-6 text-left text-white md:w-[72%] lg:w-[64%] md:p-8"
        :aria-label="`下一篇：${nextProject.title}`"
        @click="goNext"
      >
        <span class="text-sm font-medium tracking-widest opacity-80">下一篇</span>
        <span>
          <span class="block text-2xl font-bold leading-snug md:text-3xl">
            {{ nextProject.title }}
          </span>
          <span class="mt-2 inline-flex items-center gap-2 text-sm opacity-90">
            {{ autoAdvancing ? '即将进入下一篇…' : '点击进入' }}
            <ArrowRight :size="16" />
          </span>
        </span>
      </button>
    </div>

    <!-- 桌面端行距为 0：与上方紧凑标题共省 28px，让 1920 初载的「下一篇」pill
         底边越过 65px 横幅带（轨道自身的 md:pb-2 仍保留 8px 视觉间隔）；
         移动端保留 mt-4 不动。 -->
    <div class="mt-4 flex flex-wrap items-center justify-between gap-3 md:mt-0">
      <p class="hidden text-sm text-slate-500 md:block" aria-live="polite">
        {{ currentIndex + 1 }} / {{ displayItems.length }}
      </p>
      <button
        v-if="nextProject"
        type="button"
        class="inline-flex h-10 max-w-full items-center gap-2 rounded-full bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600"
        @click="goNext"
      >
        <span class="truncate">下一篇：{{ nextProject.title }}</span>
        <ArrowRight :size="16" class="shrink-0" />
      </button>
    </div>
  </DetailSection>
</template>
