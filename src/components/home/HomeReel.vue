<script setup lang="ts">
/**
 * HomeReel — 首页 Reel 视频区（M10，Lusion 手法移植）
 *
 * Lusion 首页第二段：大视频缩略图 + 点开全屏浮层播片。
 * 本站版：缩略图 SafeImage 懒加载 + 原生 <video> 浮层，不嵌任何外部播放器。
 *
 * 换片口子：只改 src/assets/data/reel.json 里的 videoSrc / posterSrc /
 * source，再把新文件放进 public/videos/；不要改本组件。
 * 片源与授权另见 public/videos/README.md。
 *
 * 性能：浮层 <video> 用 preload="none"，且只在用户点击后才挂载，
 * 首屏不请求视频文件。减少动态：本模块没有任何自动播放，
 * 播放只由用户点击触发。
 */
import { nextTick, onUnmounted, ref } from 'vue'
import { Play, X } from 'lucide-vue-next'
import SafeImage from '@/components/common/SafeImage.vue'
import reelData from '@/assets/data/reel.json'

const isOpen = ref(false)
const videoRef = ref<HTMLVideoElement | null>(null)
const playButtonRef = ref<HTMLButtonElement | null>(null)
const closeButtonRef = ref<HTMLButtonElement | null>(null)

let savedBodyOverflow = ''

const onKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
}

function open(): void {
  if (isOpen.value) return
  isOpen.value = true
  savedBodyOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  window.addEventListener('keydown', onKeydown)
  void nextTick(() => {
    closeButtonRef.value?.focus()
    // 用户点击触发的播放，不是自动播放；被浏览器拦截时留给原生 controls 手动播。
    void videoRef.value?.play().catch(() => undefined)
  })
}

function close(): void {
  if (!isOpen.value) return
  videoRef.value?.pause()
  isOpen.value = false
  document.body.style.overflow = savedBodyOverflow
  window.removeEventListener('keydown', onKeydown)
  playButtonRef.value?.focus()
}

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  document.body.style.overflow = savedBodyOverflow
})
</script>

<template>
  <section
    data-testid="reel-section"
    class="mx-auto max-w-7xl px-6 py-20 lg:px-8"
    aria-labelledby="reel-title"
  >
    <div class="max-w-3xl">
      <p class="text-sm font-semibold uppercase tracking-[0.18em] text-blue-600">
        {{ reelData.eyebrow }}
      </p>
      <h2
        id="reel-title"
        class="mt-4 text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl"
      >
        {{ reelData.title }}
      </h2>
      <p class="mt-5 max-w-2xl text-lg leading-8 text-slate-600">
        {{ reelData.description }}
      </p>
    </div>

    <button
      ref="playButtonRef"
      data-testid="reel-play"
      type="button"
      class="group relative mt-12 block w-full overflow-hidden rounded-3xl border border-slate-200 shadow-[0_24px_70px_rgba(15,23,42,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
      :aria-label="reelData.playLabel"
      @click="open"
    >
      <SafeImage
        :src="reelData.posterSrc"
        alt="作品短片封面：未来设备动画"
        native-loading="lazy"
        :intrinsic-width="1280"
        :intrinsic-height="720"
        image-class="aspect-video w-full transition-transform duration-300 group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
      />
      <span
        class="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/25 transition-colors duration-200 group-hover:bg-slate-950/35 motion-reduce:transition-none"
      >
        <span
          class="flex h-16 w-16 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg transition-transform duration-200 group-hover:scale-110 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        >
          <Play class="ml-1 h-7 w-7 fill-current" aria-hidden="true" />
        </span>
        <span class="rounded-full bg-white/90 px-4 py-2 text-sm font-semibold text-slate-900">
          {{ reelData.playLabel }}
        </span>
      </span>
    </button>

    <p class="mt-4 text-xs leading-5 text-slate-400">
      {{ reelData.placeholderNote }}片源：
      <a
        class="underline underline-offset-2 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        :href="reelData.source.url"
        target="_blank"
        rel="noopener noreferrer"
        >{{ reelData.source.name }} · {{ reelData.source.title }}</a
      >
      （{{ reelData.source.license }}）
    </p>

    <Teleport to="body">
      <Transition
        enter-active-class="transition-opacity duration-200 motion-reduce:transition-none"
        enter-from-class="opacity-0"
        enter-to-class="opacity-100"
        leave-active-class="transition-opacity duration-200 motion-reduce:transition-none"
        leave-from-class="opacity-100"
        leave-to-class="opacity-0"
      >
        <div
          v-if="isOpen"
          data-testid="reel-overlay"
          class="fixed inset-0 z-[300] flex items-center justify-center bg-slate-950/90 p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
          :aria-label="reelData.playerLabel"
          @click.self="close"
        >
          <button
            ref="closeButtonRef"
            data-testid="reel-close"
            type="button"
            class="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            :aria-label="reelData.closeLabel"
            @click="close"
          >
            <X class="h-6 w-6" aria-hidden="true" />
          </button>
          <video
            ref="videoRef"
            data-testid="reel-video"
            class="max-h-[85vh] w-full max-w-5xl rounded-2xl bg-black shadow-2xl"
            :src="reelData.videoSrc"
            :poster="reelData.posterSrc"
            preload="none"
            controls
            loop
            playsinline
            :aria-label="reelData.playerLabel"
          />
        </div>
      </Transition>
    </Teleport>
  </section>
</template>
