import { ref, shallowRef, type Ref, type ShallowRef } from 'vue'
import { useRouter, type RouteLocationRaw, type Router } from 'vue-router'

/** Forward zoom duration (ms). Matches Lusion hideDuration 1.5 and the wipe's 1.5s. */
export const CARD_ZOOM_DURATION_MS = 1500
/** Reverse (back-to-list) zoom duration (ms). Shorter: the page is already there. */
export const CARD_ZOOM_REVERSE_DURATION_MS = 700

const FAILSAFE_BUFFER_MS = 1500
const REVERSE_POLL_INTERVAL_MS = 100
const REVERSE_POLL_TIMEOUT_MS = 1200

export type CardZoomDirection = 'in' | 'out'

export interface CardZoomRect {
  left: number
  top: number
  width: number
  height: number
  radius: string
  background: string
}

export interface CardZoomSnapshot {
  clone: HTMLElement
  rect: CardZoomRect
  direction: CardZoomDirection
  token: number
}

interface CardZoomOrigin {
  cardId: string
  fromPath: string
  toPath: string
}

/** Shared overlay state: App.vue renders CardZoomOverlay from this. */
export const cardZoomSnapshot: ShallowRef<CardZoomSnapshot | null> = shallowRef(null)
export const cardZoomActive: Ref<boolean> = ref(false)

let token = 0
let lastZoom: CardZoomOrigin | null = null
let pendingReverse: CardZoomOrigin | null = null
let failsafeTimer: ReturnType<typeof setTimeout> | undefined
let guardsInstalled = false

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function clearFailsafe(): void {
  if (failsafeTimer !== undefined) {
    clearTimeout(failsafeTimer)
    failsafeTimer = undefined
  }
}

/** Remove the overlay and unblock the next zoom. Token-guarded against stale calls. */
export function completeCardZoom(currentToken: number): void {
  if (currentToken !== token) return
  clearFailsafe()
  cardZoomSnapshot.value = null
  cardZoomActive.value = false
}

function cancelCardZoom(currentToken: number): void {
  completeCardZoom(currentToken)
}

function armFailsafe(currentToken: number, durationMs: number): void {
  clearFailsafe()
  failsafeTimer = setTimeout(
    () => cancelCardZoom(currentToken),
    durationMs + FAILSAFE_BUFFER_MS
  )
}

function measureRect(sourceEl: HTMLElement): CardZoomRect {
  const rect = sourceEl.getBoundingClientRect()
  const style = window.getComputedStyle(sourceEl)
  // The frame is only a backstop behind the clone; a nearly-transparent
  // card background (e.g. ContentCard's 0.03-alpha tint) would show the
  // wipe straight through, so fall back to solid white.
  const background = style.backgroundColor || '#ffffff'
  const alphaMatch = background.match(/rgba?\([^)]*,\s*([0-9.]+)\s*\)/)
  const backgroundOrWhite =
    alphaMatch && Number(alphaMatch[1]) < 0.5 ? '#ffffff' : background
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    radius: style.borderRadius || '0px',
    background: backgroundOrWhite
  }
}

/**
 * Deep-clone a card for the zoom overlay. The clone is frozen (no ids,
 * no animations, no pointer input) so it can never double-fire or leak
 * live state while the route underneath swaps.
 *
 * Visibility is forced on the clone root and every descendant: a card
 * clicked mid-reveal (scroll-reveal opacity / blur still animating)
 * would otherwise clone at opacity ~0 and paint nothing.
 */
function sanitizeClone(sourceEl: HTMLElement, rect: CardZoomRect): HTMLElement {
  const clone = sourceEl.cloneNode(true) as HTMLElement
  clone.removeAttribute('id')
  clone.setAttribute('aria-hidden', 'true')
  clone.style.pointerEvents = 'none'
  clone.style.width = `${rect.width}px`
  clone.style.height = `${rect.height}px`
  clone.style.margin = '0'
  clone.style.transform = 'none'
  clone.style.opacity = '1'
  clone.style.visibility = 'visible'
  clone.style.filter = 'none'
  clone.style.transition = 'none'
  clone.style.animation = 'none'
  clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
  clone.querySelectorAll('*').forEach((el) => {
    const htmlEl = el as HTMLElement
    htmlEl.style.animation = 'none'
    htmlEl.style.transition = 'none'
    htmlEl.style.opacity = '1'
    htmlEl.style.visibility = 'visible'
    htmlEl.style.filter = 'none'
  })
  return clone
}

function isModifiedClick(event: MouseEvent): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0
}

function isUsableRect(rect: CardZoomRect): boolean {
  return rect.width >= 4 && rect.height >= 4
}

function isRectInViewport(rect: CardZoomRect): boolean {
  return rect.left < window.innerWidth && rect.left + rect.width > 0 &&
    rect.top < window.innerHeight && rect.top + rect.height > 0
}

function startZoom(
  sourceEl: HTMLElement,
  direction: CardZoomDirection,
  durationMs: number
): boolean {
  const rect = measureRect(sourceEl)
  if (!isUsableRect(rect)) return false
  if (direction === 'out' && !isRectInViewport(rect)) return false
  token += 1
  const currentToken = token
  cardZoomSnapshot.value = {
    clone: sanitizeClone(sourceEl, rect),
    rect,
    direction,
    token: currentToken
  }
  cardZoomActive.value = true
  armFailsafe(currentToken, durationMs)
  return true
}

/**
 * Card-to-detail FLIP zoom (Lusion M5, DOM version).
 *
 * Reduced-motion, mid-zoom and degenerate-rect clicks fall back to a
 * plain router.push. The overlay is always removed, even when the
 * navigation is redirected or aborted, via the push promise + failsafe.
 */
export function useCardZoom(): {
  zoomTo: (to: RouteLocationRaw, sourceEl: HTMLElement | null, cardId: string) => void
  zoomFromClick: (to: RouteLocationRaw, event: MouseEvent, cardId: string) => boolean
} {
  const router = useRouter()

  const zoomTo = (to: RouteLocationRaw, sourceEl: HTMLElement | null, cardId: string): void => {
    const fromPath = router.currentRoute.value.fullPath
    const toPath = router.resolve(to).fullPath
    if (
      sourceEl &&
      !prefersReducedMotion() &&
      !cardZoomActive.value &&
      startZoom(sourceEl, 'in', CARD_ZOOM_DURATION_MS)
    ) {
      lastZoom = { cardId, fromPath, toPath }
      router.push(to).catch(() => cancelCardZoom(token))
      return
    }
    router.push(to).catch(() => undefined)
  }

  /**
   * Click-gated variant: modified clicks (new tab / new window) are left
   * alone, otherwise the card nearest the click target zooms. Returns
   * true when the click was consumed (caller must not navigate itself).
   */
  const zoomFromClick = (to: RouteLocationRaw, event: MouseEvent, cardId: string): boolean => {
    if (isModifiedClick(event)) return false
    event.preventDefault()
    const target = event.currentTarget as HTMLElement | null
    const cardEl = target?.closest<HTMLElement>('[data-card-zoom-id]') ?? null
    zoomTo(to, cardEl, cardId)
    return true
  }

  return { zoomTo, zoomFromClick }
}

/** Reverse-zoom bookkeeping. Called once from App.vue, alongside useRouteWipe. */
export function installCardZoom(router: Router): void {
  if (guardsInstalled) return
  guardsInstalled = true

  router.beforeEach((to) => {
    if (!lastZoom) return
    if (to.fullPath === lastZoom.fromPath) {
      pendingReverse = lastZoom
      lastZoom = null
    } else if (to.fullPath !== lastZoom.toPath) {
      lastZoom = null
    }
  })

  router.afterEach(() => {
    const origin = pendingReverse
    pendingReverse = null
    if (!origin || prefersReducedMotion() || typeof document === 'undefined') return
    const startedAt = Date.now()
    const poll = (): void => {
      if (cardZoomActive.value) cancelCardZoom(token)
      const cardEl = document.querySelector<HTMLElement>(
        `[data-card-zoom-id="${origin.cardId}"]`
      )
      if (cardEl) {
        startZoom(cardEl, 'out', CARD_ZOOM_REVERSE_DURATION_MS)
        return
      }
      if (Date.now() - startedAt < REVERSE_POLL_TIMEOUT_MS) {
        setTimeout(poll, REVERSE_POLL_INTERVAL_MS)
      }
    }
    setTimeout(poll, 0)
  })
}
