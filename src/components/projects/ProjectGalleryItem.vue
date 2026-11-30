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
    class="aspect-[16/10] w-full shrink-0 snap-start overflow-hidden rounded-2xl bg-slate-100 md:w-[72%] lg:w-[64%]"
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
      v-else
      ref="videoRef"
      :src="videoLoaded ? entry.item.src : undefined"
      :poster="entry.item.poster"
      :aria-label="entry.item.alt"
      class="h-full w-full object-cover"
      preload="none"
      playsinline
      controls
    />
  </article>
</template>
