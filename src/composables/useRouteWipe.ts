import { onUnmounted, ref, type Ref } from 'vue'
import type { RouteLocationNormalized, Router } from 'vue-router'

export type RouteWipePhase = 'idle' | 'cover' | 'reveal'

export interface UseRouteWipeOptions {
  /** Total wipe duration in ms (cover + reveal). Default 1000. */
  durationMs?: number
}

export interface UseRouteWipeReturn {
  phase: Ref<RouteWipePhase>
  durationMs: Ref<number>
}

const DEFAULT_DURATION_MS = 1000
const REVEAL_DELAY_BUFFER_MS = 60
const IDLE_DELAY_BUFFER_MS = 120
const FAILSAFE_BUFFER_MS = 1500

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Card-to-detail transitions (M5) may ask for a longer wipe via
 * `meta.wipeDuration` on the target route. Anything else falls back
 * to the default duration.
 */
function resolveDurationMs(to: RouteLocationNormalized): number {
  const metaDuration = to.meta.wipeDuration
  return typeof metaDuration === 'number' && metaDuration > 0
    ? metaDuration
    : DEFAULT_DURATION_MS
}

/**
 * Drives the diagonal route-wipe overlay (Lusion M6, DOM version).
 *
 * Flow: router.beforeEach sets phase to `cover` (the overlay sweeps in
 * and hides the page swap), router.afterEach schedules `reveal` once the
 * cover animation has finished, then back to `idle`. Navigation itself is
 * never delayed — the page swaps underneath the opaque overlay.
 *
 * Reduced-motion users, the initial page load, same-URL navigations and
 * navigations fired mid-wipe all skip the wipe and keep the existing
 * route-fade transition.
 */
export function useRouteWipe(
  router: Router,
  options: UseRouteWipeOptions = {}
): UseRouteWipeReturn {
  const phase = ref<RouteWipePhase>('idle')
  const durationMs = ref(options.durationMs ?? DEFAULT_DURATION_MS)

  let token = 0
  const timers: ReturnType<typeof setTimeout>[] = []

  const later = (fn: () => void, delayMs: number, currentToken: number): void => {
    const id = setTimeout(() => {
      if (currentToken !== token) return
      fn()
    }, delayMs)
    timers.push(id)
  }

  const resetToIdle = (currentToken: number): void => {
    if (currentToken !== token) return
    phase.value = 'idle'
  }

  const shouldWipe = (to: RouteLocationNormalized, from: RouteLocationNormalized): boolean => {
    if (prefersReducedMotion()) return false
    if (!from.name) return false
    if (to.fullPath === from.fullPath) return false
    if (phase.value !== 'idle') return false
    return true
  }

  const removeBeforeGuard = router.beforeEach((to, from) => {
    if (!shouldWipe(to, from)) return
    token += 1
    const currentToken = token
    durationMs.value = resolveDurationMs(to)
    phase.value = 'cover'
    // Failsafe: if the navigation never confirms (redirect / abort),
    // never leave the screen covered.
    later(
      () => resetToIdle(currentToken),
      durationMs.value + FAILSAFE_BUFFER_MS,
      currentToken
    )
  })

  const removeAfterHook = router.afterEach(() => {
    if (phase.value !== 'cover') return
    const currentToken = token
    const half = durationMs.value / 2
    later(() => {
      phase.value = 'reveal'
    }, half + REVEAL_DELAY_BUFFER_MS, currentToken)
    later(() => resetToIdle(currentToken), durationMs.value + IDLE_DELAY_BUFFER_MS, currentToken)
  })

  onUnmounted(() => {
    removeBeforeGuard()
    removeAfterHook()
    timers.forEach((id) => clearTimeout(id))
  })

  return { phase, durationMs }
}
