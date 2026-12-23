<script setup lang="ts">
import { computed } from 'vue'
import type { PreloaderPhase } from '@/composables/usePreloader'
import preloaderCopy from '@/assets/data/preloader.json'

interface Props {
  progress: number
  progressFloat: number
  phase: PreloaderPhase
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'done'): void
}>()

/**
 * Odometer columns: each column's offset is a pure function of the
 * eased float progress, so the roll never lags the number — the tens
 * column rolls as the ones column wraps, like a mileage counter.
 * Two columns while counting, three once the count hits 100.
 */
const columns = computed(() => {
  const text = String(Math.floor(props.progressFloat)).padStart(2, '0')
  return text.split('').map((char, index) => {
    const power = text.length - 1 - index
    const value = props.progressFloat / 10 ** power
    const digit = Math.floor(value) % 10
    const frac = value - Math.floor(value)
    return { key: `${index}-${char}`, offset: -(digit + frac) }
  })
})
const statusText = computed(() =>
  props.progress >= 100 ? preloaderCopy.readyText : preloaderCopy.loadingText
)

const onTransitionEnd = (event: TransitionEvent): void => {
  // transitionend bubbles from the digit columns and progress bar;
  // only the overlay's own transform transition reports completion.
  if (event.target !== event.currentTarget) return
  if (event.propertyName !== 'transform') return
  if (props.phase === 'leaving') emit('done')
}
</script>

<template>
  <div
    class="fixed inset-0 z-[var(--z-preloader)] flex flex-col items-center justify-center gap-6 bg-black px-6 text-white transition-transform duration-500 ease-in-out"
    :class="phase === 'leaving' ? '-translate-y-full pointer-events-none' : 'translate-y-0'"
    role="status"
    :aria-label="preloaderCopy.ariaLabel"
    @transitionend="onTransitionEnd"
  >
    <p class="text-sm font-medium uppercase tracking-[0.3em] text-white">
      {{ preloaderCopy.brand }}
    </p>

    <!-- Rolling digits: each column slides 0-9 past a 1em window. -->
    <div class="flex items-start text-white" aria-hidden="true">
      <span
        v-for="column in columns"
        :key="column.key"
        class="inline-block h-[1em] overflow-hidden text-[6rem] font-medium leading-none tabular-nums md:text-[8rem]"
      >
        <span
          class="flex flex-col"
          :style="{ transform: `translateY(${column.offset}em)` }"
        >
          <span v-for="n in 10" :key="n" class="block h-[1em] leading-none">{{ n - 1 }}</span>
        </span>
      </span>
      <span class="mt-[0.15em] text-[2rem] font-medium leading-none md:text-[2.5rem]">%</span>
    </div>

    <div class="w-56 max-w-full md:w-72">
      <div class="h-1 overflow-hidden rounded-full bg-white/25">
        <div
          class="h-full rounded-full bg-white"
          :style="{ width: `${progress}%` }"
        />
      </div>
    </div>

    <p class="text-sm text-white/70">{{ statusText }}</p>
  </div>
</template>
