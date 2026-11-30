import { onMounted, onUnmounted, ref, type Ref } from 'vue'
import type { Router } from 'vue-router'

export type PreloaderPhase = 'loading' | 'leaving'

export interface UsePreloaderReturn {
  /** False for reduced-motion users: App never renders the overlay. */
  shouldShow: Ref<boolean>
  /** Eased displayed progress, integer 0..100. */
  progress: Ref<number>
  /** Same value as a float — drives the odometer digit columns. */
  progressValue: Ref<number>
  phase: Ref<PreloaderPhase>
  /** Called by the component when its leave transition ends. */
  complete: () => void
}

/**
 * Honest progress milestones — the number only moves when real work
 * finishes, never on a timer pretending to load:
 * - router ready: first route chunk resolved
 * - fonts ready: webfonts settled
 * - window load: all first-view subresources done
 */
const ROUTER_READY_TARGET = 55
const FONTS_READY_TARGET = 78
const LOAD_TARGET = 100
/** Digits stay readable at least this long, even on a warm cache. */
const MIN_DISPLAY_MS = 700
/** A hung subresource must never trap the user behind the overlay. */
const FAILSAFE_MS = 6000
/** Pause on 100 before the overlay slides away. */
const LEAVE_DELAY_MS = 120
/** Must match the leave transition in Preloader.vue. */
const LEAVE_MS = 550

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Drives the first-screen preloader (Lusion M1, DOM version, own colors).
 *
 * Flow: the displayed number eases toward the latest milestone target;
 * once every milestone is done (and the minimum display time has passed)
 * it hits 100, the overlay slides up, and the component reports back
 * via `complete()` so App can unmount it. Reduced-motion users never
 * see the overlay at all.
 */
export function usePreloader(router: Router): UsePreloaderReturn {
  const shouldShow = ref(!prefersReducedMotion())
  const progress = ref(0)
  const progressValue = ref(0)
  const phase = ref<PreloaderPhase>('loading')

  let target = 0
  let displayed = 0
  let startedAt = 0
  let rafId = 0
  let leaving = false
  let finished = false
  const timers: ReturnType<typeof setTimeout>[] = []

  const later = (fn: () => void, delayMs: number): void => {
    const id = setTimeout(fn, delayMs)
    timers.push(id)
  }

  const onLoad = (): void => {
    target = LOAD_TARGET
  }

  const complete = (): void => {
    if (finished) return
    finished = true
    cancelAnimationFrame(rafId)
    timers.forEach((id) => clearTimeout(id))
    shouldShow.value = false
  }

  const tick = (): void => {
    if (finished) return
    displayed += (target - displayed) * 0.12
    if (Math.abs(target - displayed) < 0.5) displayed = target
    progress.value = Math.round(displayed)
    progressValue.value = displayed
    if (target >= LOAD_TARGET && displayed >= LOAD_TARGET && !leaving) {
      if (performance.now() - startedAt >= MIN_DISPLAY_MS) {
        leaving = true
        later(() => {
          phase.value = 'leaving'
        }, LEAVE_DELAY_MS)
        // Failsafe: never wait on transitionend forever.
        later(complete, LEAVE_DELAY_MS + LEAVE_MS + 400)
      }
    }
    if (phase.value === 'loading') {
      rafId = requestAnimationFrame(tick)
    }
  }

  onMounted(() => {
    if (!shouldShow.value) return
    startedAt = performance.now()

    void router.isReady().then(
      () => {
        target = Math.max(target, ROUTER_READY_TARGET)
      },
      () => {
        target = Math.max(target, ROUTER_READY_TARGET)
      }
    )

    const fontsReady: Promise<unknown> =
      typeof document.fonts !== 'undefined' ? document.fonts.ready : Promise.resolve()
    void fontsReady.then(
      () => {
        target = Math.max(target, FONTS_READY_TARGET)
      },
      () => {
        target = Math.max(target, FONTS_READY_TARGET)
      }
    )

    if (document.readyState === 'complete') {
      target = LOAD_TARGET
    } else {
      window.addEventListener('load', onLoad, { once: true })
    }

    later(() => {
      target = LOAD_TARGET
    }, FAILSAFE_MS)

    rafId = requestAnimationFrame(tick)
  })

  onUnmounted(() => {
    finished = true
    cancelAnimationFrame(rafId)
    window.removeEventListener('load', onLoad)
    timers.forEach((id) => clearTimeout(id))
  })

  return { shouldShow, progress, progressValue, phase, complete }
}
