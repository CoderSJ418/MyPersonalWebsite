<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import SafeImage from '@/components/common/SafeImage.vue'
import type { ProjectGalleryItem as ProjectGalleryItemType } from '@/types/project'

export type GalleryDisplayItem =
  | { kind: 'media'; item: ProjectGalleryItemType; index: number; key: string }
  | { kind: 'placeholder'; index: number; key: string }

interface Props {
  entry: GalleryDisplayItem
  projectTitle: string
  projectCategory: string
  total: number
}

const props = defineProps<Props>()

const placeholderGradients = [
  'from-blue-600 via-blue-500 to-sky-400',
  'from-indigo-600 via-blue-600 to-cyan-500',
  'from-slate-700 via-blue-700 to-sky-500'
]

const videoRef = ref<HTMLVideoElement | null>(null)
const videoLoaded = ref(false)
let observer: IntersectionObserver | null = null

/** 视频懒加载：只在进入视口附近 400px 时才挂 src（Lusion 画廊视频同款思路）。 */
onMounted(() => {
  if (props.entry.kind !== 'media' || props.entry.item.type !== 'video') return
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
    class="relative aspect-[16/10] w-full shrink-0 snap-start overflow-hidden rounded-2xl bg-slate-100 md:w-[72%] lg:w-[64%]"
  >
    <div
      v-if="entry.kind === 'placeholder'"
      :class="[
        'flex h-full w-full flex-col justify-between bg-gradient-to-br p-6 text-white md:p-8',
        placeholderGradients[entry.index % placeholderGradients.length]
      ]"
    >
      <span class="text-sm font-medium tracking-widest opacity-80">
        {{ String(entry.index + 1).padStart(2, '0') }} /
        {{ String(total).padStart(2, '0') }}
      </span>
      <div>
        <p class="text-xs tracking-widest opacity-80">项目截图待补充</p>
        <h3 class="mt-2 text-2xl font-bold leading-snug md:text-3xl">{{ projectTitle }}</h3>
        <p class="mt-1 text-sm opacity-80">{{ projectCategory }}</p>
      </div>
    </div>
    <!-- 文字版画廊项：同一 16/10 帧内的干净文字编辑排版（标题 + 要点 + 指标）。 -->
    <div
      v-else-if="entry.kind === 'media' && entry.item.type === 'text'"
      class="flex h-full w-full flex-col justify-center gap-3 overflow-hidden bg-white p-6 md:gap-4 md:p-8"
    >
      <span
        v-if="entry.item.label"
        class="inline-flex w-fit items-center rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-200"
      >
        {{ entry.item.label }}
      </span>
      <h3 class="text-xl font-bold leading-snug text-slate-900 md:text-2xl">
        {{ entry.item.title }}
      </h3>
      <ul class="space-y-1.5 text-sm leading-relaxed text-slate-600 md:text-[0.9375rem]">
        <li v-for="(line, lineIndex) in entry.item.body" :key="lineIndex" class="flex gap-2">
          <span aria-hidden="true" class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
          <span>{{ line }}</span>
        </li>
      </ul>
      <div v-if="entry.item.metrics && entry.item.metrics.length > 0" class="flex flex-wrap gap-2">
        <span
          v-for="metric in entry.item.metrics"
          :key="metric.label"
          class="inline-flex items-baseline gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs text-slate-600"
        >
          <strong class="text-sm font-semibold text-slate-900">{{ metric.value }}</strong>
          {{ metric.label }}
        </span>
      </div>
    </div>
    <template v-else-if="entry.kind === 'media' && entry.item.type === 'image'">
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
      v-else-if="entry.kind === 'media' && entry.item.type === 'video'"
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
      v-if="entry.kind === 'media' && entry.item.type !== 'text' && entry.item.label"
      class="absolute right-3 top-3 z-10 rounded-full bg-slate-900/75 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm"
    >
      {{ entry.item.label }}
    </span>
  </article>
</template>
