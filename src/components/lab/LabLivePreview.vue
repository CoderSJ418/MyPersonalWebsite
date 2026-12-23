<template>
  <div
    ref="rootRef"
    class="relative h-52 overflow-hidden bg-off-white"
    :aria-label="`实时预览：${effect.name}`"
  >
    <div
      v-if="shouldRenderLive"
      class="absolute left-0 top-0 h-[21rem] w-[161.3%] origin-top-left scale-[0.62]"
    >
      <component :is="effect.component" v-bind="previewProps" />
    </div>

    <SafeImage
      v-else
      :src="effect.preview.src"
      :alt="effect.preview.alt"
      class="h-full w-full"
      image-class="h-full w-full object-cover"
      width="100%"
      :height="208"
      :intrinsic-width="640"
      :intrinsic-height="360"
      native-loading="lazy"
    />

    <span
      class="absolute right-3 top-3 rounded-full bg-black/45 px-3 py-1.5 text-xs font-medium text-white backdrop-blur"
    >
      {{ shouldRenderLive ? '实时' : '静态图' }}
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

import SafeImage from '@/components/common/SafeImage.vue'
import { useMobilePerformance } from '@/composables/useMobilePerformance'
import type { LabEffect, LabParams } from '@/types/lab'

interface Props {
  effect: LabEffect
  params?: LabParams
}

const props = defineProps<Props>()
const rootRef = ref<HTMLElement | null>(null)
const isVisible = ref(false)
const { isMobile, isLowEndDevice, prefersReducedMotion } = useMobilePerformance()
let observer: IntersectionObserver | null = null

const previewProps = computed<Record<string, string | number | boolean>>(() => {
  const values: Record<string, string | number | boolean> = {}
  if (props.effect.id === 'aurora') {
    Object.assign(values, { embedded: true, decorative: true, speed: 1.4, colorTheme: 'indigo' })
  }
  if (props.effect.id === 'number-ticker') {
    Object.assign(values, {
      targetValue: 96,
      duration: 1100,
      label: '运行分数',
      supportingText: '实测的，不是猜的。'
    })
  }
  if (props.effect.id === 'tilt-card') Object.assign(values, { maxTilt: 8, perspective: 650 })
  if (props.effect.id === 'magic-card') values.borderWidth = 1
  for (const [key, value] of Object.entries(props.params ?? {})) values[key] = value
  return values
})

const shouldRenderLive = computed(
  () =>
    isVisible.value &&
    !isMobile.value &&
    !isLowEndDevice.value &&
    !prefersReducedMotion.value
)

onMounted(() => {
  if (!rootRef.value || !('IntersectionObserver' in window)) {
    isVisible.value = true
    return
  }

  observer = new IntersectionObserver(
    (entries) => {
      isVisible.value = entries.some((entry) => entry.isIntersecting)
    },
    { rootMargin: '120px 0px', threshold: 0.05 }
  )
  observer.observe(rootRef.value)
})

onUnmounted(() => observer?.disconnect())
</script>
