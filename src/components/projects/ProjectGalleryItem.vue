<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import SafeImage from '@/components/common/SafeImage.vue'
import type { ProjectGalleryItem as ProjectGalleryItemType } from '@/types/project'

export type GalleryDisplayItem = {
  kind: 'media'
  item: ProjectGalleryItemType
  index: number
  key: string
}

interface Props {
  entry: GalleryDisplayItem
  projectTitle: string
  projectCategory: string
  total: number
}

const props = defineProps<Props>()

const videoRef = ref<HTMLVideoElement | null>(null)
const videoLoaded = ref(false)
let observer: IntersectionObserver | null = null

/** 视频懒加载：只在进入视口附近 400px 时才挂 src（Lusion 画廊视频同款思路）。 */
onMounted(() => {
  if (props.entry.item.type !== 'video') return
  if (typeof IntersectionObserver === 'undefined') {
    videoLoaded.value = true
    return
  }
  observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          videoLoaded.value = true
          observer?.disconnect()
        }
      })
    },
    { rootMargin: '400px' }
  )
  if (videoRef.value) observer.observe(videoRef.value)
})

onUnmounted(() => observer?.disconnect())
</script>

<template>
  <article
    data-gallery-item
    class="relative aspect-[16/10] w-full shrink-0 snap-start overflow-hidden rounded-2xl bg-dark-white md:w-[72%] lg:w-[64%]"
  >
    <!-- 文字版画廊项：同一 16/10 帧内的干净文字编辑排版（标题 + 要点 + 指标）。 -->
    <div
      v-if="entry.item.type === 'text'"
      class="flex h-full w-full flex-col justify-center gap-3 overflow-hidden bg-white p-6 md:gap-4 md:p-8"
    >
      <span
        v-if="entry.item.label"
        class="inline-flex w-fit items-center rounded-full bg-[#f0f1fa] px-3 py-1 text-xs font-medium text-black/60"
      >
        {{ entry.item.label }}
      </span>
      <h3 class="text-xl font-medium leading-snug text-black md:text-3xl">
        {{ entry.item.title }}
      </h3>
      <ul class="space-y-2 text-sm leading-relaxed text-black/70 md:text-base">
        <li v-for="(line, lineIndex) in entry.item.body" :key="lineIndex" class="flex gap-2">
          <span aria-hidden="true" class="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-black" />
          <span>{{ line }}</span>
        </li>
      </ul>
      <div v-if="entry.item.metrics && entry.item.metrics.length > 0" class="flex flex-wrap gap-x-10 gap-y-3">
        <span v-for="metric in entry.item.metrics" :key="metric.label" class="flex flex-col">
          <strong class="text-2xl font-medium leading-none text-black md:text-3xl">{{ metric.value }}</strong>
          <span class="mt-1 text-xs font-medium text-black/50">{{ metric.label }}</span>
        </span>
      </div>
    </div>
    <template v-else-if="entry.item.type === 'image'">
      <div class="h-full w-full [&>.image-wrapper]:h-full">
        <SafeImage
          :src="entry.item.src"
          :alt="entry.item.alt"
          width="100%"
          height="100%"
          image-class="h-full w-full"
          object-fit="cover"
        />
      </div>
    </template>
    <video
      v-else-if="entry.item.type === 'video'"
      ref="videoRef"
      :src="videoLoaded ? entry.item.src : undefined"
      :poster="entry.item.poster"
      :aria-label="entry.item.alt"
      class="h-full w-full object-cover"
      preload="none"
      playsinline
      controls
    />
    <!-- 视觉素材标注徽章：现有素材一律是示意 / 复现，不是真实截图。 -->
    <span
      v-if="entry.item.type !== 'text' && entry.item.label"
      class="absolute right-3 top-3 z-10 rounded-full bg-black/70 px-3 py-1 text-xs font-medium text-white"
    >
      {{ entry.item.label }}
    </span>
  </article>
</template>
