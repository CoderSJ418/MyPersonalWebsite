<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  CARD_ZOOM_DURATION_MS,
  CARD_ZOOM_REVERSE_DURATION_MS,
  cardZoomSnapshot,
  completeCardZoom,
  type CardZoomSnapshot
} from '@/composables/useCardZoom'

const EASING = 'cubic-bezier(0.22, 1, 0.36, 1)'
const FADE_OUT_MS = 250

/** Plain-object WAAPI keyframes (avoids the global Keyframe type in lint). */
type ZoomKeyframes = Array<Record<string, string>>

const rootRef = ref<HTMLElement | null>(null)
const frameRef = ref<HTMLElement | null>(null)
const innerRef = ref<HTMLElement | null>(null)

let startedToken = 0
let animations: Animation[] = []

/**
 * Pre-animation geometry, so the first painted frame already matches the
 * animation's first keyframe (no one-frame flash of the other end state).
 */
const initialFrameStyle = computed<Record<string, string>>(() => {
  const snapshot = cardZoomSnapshot.value
  if (!snapshot) return {}
  if (snapshot.direction === 'out') {
    return {
      left: '0px',
      top: '0px',
      width: '100vw',
      height: '100vh',
      borderRadius: '0px',
      background: snapshot.rect.background
    }
  }
  const r = snapshot.rect
  return {
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
    borderRadius: r.radius,
    background: r.background
  }
})

const initialInnerStyle = computed<Record<string, string>>(() => {
  const snapshot = cardZoomSnapshot.value
  if (!snapshot) return {}
  const transform =
    snapshot.direction === 'out'
      ? `translate(-50%, -50%) scale(${coverScale(snapshot)})`
      : 'translate(-50%, -50%) scale(1)'
  return {
    width: `${snapshot.rect.width}px`,
    height: `${snapshot.rect.height}px`,
    transform
  }
})

const stopAnimations = (): void => {
  animations.forEach((animation) => animation.cancel())
  animations = []
}

/** Cover scale: the cloned card grows until it fills the viewport. */
const coverScale = (snapshot: CardZoomSnapshot): number =>
  Math.max(
    window.innerWidth / snapshot.rect.width,
    window.innerHeight / snapshot.rect.height
  )

const frameKeyframes = (snapshot: CardZoomSnapshot): ZoomKeyframes => {
  const r = snapshot.rect
  const from = {
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
    borderRadius: r.radius
  }
  const to = {
    left: '0px',
    top: '0px',
    width: `${window.innerWidth}px`,
    height: `${window.innerHeight}px`,
    borderRadius: '0px'
  }
  return snapshot.direction === 'in' ? [from, to] : [to, from]
}

const innerKeyframes = (snapshot: CardZoomSnapshot): ZoomKeyframes => {
  const scale = coverScale(snapshot)
  const from = { transform: 'translate(-50%, -50%) scale(1)' }
  const to = { transform: `translate(-50%, -50%) scale(${scale})` }
  return snapshot.direction === 'in' ? [from, to] : [to, from]
}

const runAnimation = async (snapshot: CardZoomSnapshot): Promise<void> => {
  if (startedToken === snapshot.token) return
  startedToken = snapshot.token
  await nextTick()
  const root = rootRef.value
  const frame = frameRef.value
  const inner = innerRef.value
  if (!root || !frame || !inner) {
    completeCardZoom(snapshot.token)
    return
  }
  inner.appendChild(snapshot.clone)
  stopAnimations()
  const durationMs =
    snapshot.direction === 'in' ? CARD_ZOOM_DURATION_MS : CARD_ZOOM_REVERSE_DURATION_MS
  const frameAnimation = frame.animate(frameKeyframes(snapshot), {
    duration: durationMs,
    easing: EASING,
    fill: 'forwards'
  })
  const innerAnimation = inner.animate(innerKeyframes(snapshot), {
    duration: durationMs,
    easing: EASING,
    fill: 'forwards'
  })
  animations = [frameAnimation, innerAnimation]
  try {
    await Promise.all([frameAnimation.finished, innerAnimation.finished])
  } catch {
    completeCardZoom(snapshot.token)
    return
  }
  if (startedToken !== snapshot.token) return
  const fade = root.animate([{ opacity: '1' }, { opacity: '0' }], {
    duration: FADE_OUT_MS,
    easing: 'ease-out',
    fill: 'forwards'
  })
  animations = [fade]
  try {
    await fade.finished
  } catch {
    /* Overlay removed mid-fade: nothing left to clean up. */
  }
  completeCardZoom(snapshot.token)
}

watch(cardZoomSnapshot, (snapshot) => {
  if (snapshot) void runAnimation(snapshot)
})

onMounted(() => {
  const snapshot = cardZoomSnapshot.value
  if (snapshot) void runAnimation(snapshot)
})

onUnmounted(() => {
  stopAnimations()
  const snapshot = cardZoomSnapshot.value
  if (snapshot) completeCardZoom(snapshot.token)
})
</script>

<template>
  <div
    v-if="cardZoomSnapshot"
    ref="rootRef"
    class="pointer-events-auto fixed inset-0 z-[300] overflow-hidden"
    aria-hidden="true"
  >
    <div
      ref="frameRef"
      class="absolute overflow-hidden"
      :style="initialFrameStyle"
    >
      <div
        ref="innerRef"
        class="pointer-events-none absolute left-1/2 top-1/2"
        :style="initialInnerStyle"
      />
    </div>
  </div>
</template>
