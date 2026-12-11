<script setup lang="ts">
import { computed } from 'vue'
import type { RouteWipePhase } from '@/composables/useRouteWipe'

interface Props {
  phase: RouteWipePhase
  durationMs?: number
}

const props = withDefaults(defineProps<Props>(), {
  durationMs: 1000
})

const phaseClass = computed(() => {
  if (props.phase === 'cover') return 'route-wipe--cover'
  if (props.phase === 'reveal') return 'route-wipe--reveal'
  return ''
})
</script>

<template>
  <div
    class="route-wipe"
    :class="phaseClass"
    :style="{ '--wipe-duration': `${props.durationMs}ms` }"
    aria-hidden="true"
  />
</template>

<style scoped>
.route-wipe {
  position: fixed;
  inset: 0;
  z-index: var(--z-route-wipe);
  background: var(--color-black); /* 复刻版 TransitionOverlay 黑面 */
  pointer-events: none;
  visibility: hidden;
  /* Zero-width diagonal strip at the left edge (hidden state). */
  clip-path: polygon(0 0, 0 0, 0 100%, 0 100%);
}

.route-wipe--cover,
.route-wipe--reveal {
  visibility: visible;
}

/* Cover: slanted leading edge sweeps left -> right. */
.route-wipe--cover {
  animation: route-wipe-cover calc(var(--wipe-duration, 1000ms) / 2)
    cubic-bezier(0.65, 0, 0.35, 1) forwards;
}

/* Reveal: slanted trailing edge sweeps left -> right. */
.route-wipe--reveal {
  animation: route-wipe-reveal calc(var(--wipe-duration, 1000ms) / 2)
    cubic-bezier(0.65, 0, 0.35, 1) forwards;
}

@keyframes route-wipe-cover {
  from {
    clip-path: polygon(0 0, 0 0, 0 100%, 0 100%);
  }
  to {
    clip-path: polygon(0 0, 130% 0, 100% 100%, 0 100%);
  }
}

@keyframes route-wipe-reveal {
  from {
    clip-path: polygon(0 0, 130% 0, 100% 100%, 0 100%);
  }
  to {
    clip-path: polygon(130% 0, 130% 0, 100% 100%, 100% 100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .route-wipe {
    display: none;
  }
}
</style>
