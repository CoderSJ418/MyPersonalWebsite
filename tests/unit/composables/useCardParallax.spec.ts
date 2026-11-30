import { describe, expect, it } from 'vitest'

import {
  BLUR_SAMPLES,
  CARD_PARALLAX_MAX_PX,
  COVER_PARALLAX_MAX_PX,
  LUSION_EASE,
  PARALLAX_SAMPLES,
  REVEAL_MAX_DELAY_MS,
  REVEAL_STAGGER_MS,
  cardShadowAlpha,
  isRealCoverImage,
  pointerToOffset,
  scrollRevealDelay,
  secondOrderStep,
  shouldEnableParallax,
  type SecondOrderState
} from '@/composables/useCardParallax'

const RECT = { left: 100, top: 50, width: 200, height: 100 }

describe('pointerToOffset', () => {
  it('returns zero at the card center', () => {
    expect(pointerToOffset(200, 100, RECT)).toEqual({ x: 0, y: 0 })
  })

  it('returns -max at the top-left corner and +max at the bottom-right', () => {
    expect(pointerToOffset(100, 50, RECT)).toEqual({
      x: -COVER_PARALLAX_MAX_PX,
      y: -COVER_PARALLAX_MAX_PX
    })
    expect(pointerToOffset(300, 150, RECT)).toEqual({
      x: COVER_PARALLAX_MAX_PX,
      y: COVER_PARALLAX_MAX_PX
    })
  })

  it('moves toward the pointer (positive direction, half offset at 3/4)', () => {
    // 3/4 across: normalized 0.5 -> +5px with default max 10
    expect(pointerToOffset(250, 100, RECT)).toEqual({ x: 5, y: 0 })
    // 1/4 across: normalized -0.5 -> -5px
    expect(pointerToOffset(150, 100, RECT)).toEqual({ x: -5, y: 0 })
  })

  it('clamps pointers outside the rect to +-maxOffset', () => {
    expect(pointerToOffset(-500, 9999, RECT)).toEqual({
      x: -COVER_PARALLAX_MAX_PX,
      y: COVER_PARALLAX_MAX_PX
    })
  })

  it('respects a custom maxOffset (whole-card wrapper uses 6px)', () => {
    expect(pointerToOffset(300, 150, RECT, CARD_PARALLAX_MAX_PX)).toEqual({ x: 6, y: 6 })
    expect(pointerToOffset(300, 150, RECT, 0)).toEqual({ x: 0, y: 0 })
  })

  it('returns zero for a zero-size rect', () => {
    expect(pointerToOffset(200, 100, { left: 0, top: 0, width: 0, height: 0 })).toEqual({
      x: 0,
      y: 0
    })
  })
})

describe('secondOrderStep', () => {
  const settle = (target: number, steps = 240, dt = 1 / 60): SecondOrderState => {
    let state: SecondOrderState = { x: 0, xd: 0 }
    for (let i = 0; i < steps; i += 1) {
      state = secondOrderStep(state, target, 0, dt)
    }
    return state
  }

  it('moves toward the target on the first step', () => {
    const next = secondOrderStep({ x: 0, xd: 0 }, 10, 0, 1 / 60)
    expect(next.x).toBeGreaterThan(0)
    expect(next.xd).toBeGreaterThan(0)
  })

  it('converges to the target (Lusion defaults f=1.5, zeta=0.8, r=2)', () => {
    const settled = settle(10)
    expect(settled.x).toBeCloseTo(10, 1)
    expect(Math.abs(settled.xd)).toBeLessThan(0.1)
  })

  it('converges for a negative target too', () => {
    expect(settle(-6).x).toBeCloseTo(-6, 1)
  })

  it('stays bounded (no explosion) for a large target', () => {
    let state: SecondOrderState = { x: 0, xd: 0 }
    let maxAbs = 0
    for (let i = 0; i < 600; i += 1) {
      state = secondOrderStep(state, 100, 0, 1 / 60)
      maxAbs = Math.max(maxAbs, Math.abs(state.x))
    }
    expect(maxAbs).toBeLessThan(200)
    expect(state.x).toBeCloseTo(100, 0)
  })

  it('returns the state unchanged when dt is 0', () => {
    expect(secondOrderStep({ x: 3, xd: 2 }, 10, 0, 0)).toEqual({ x: 3, xd: 2 })
  })

  it('clamps huge dt instead of diverging', () => {
    let state: SecondOrderState = { x: 0, xd: 0 }
    for (let i = 0; i < 120; i += 1) {
      state = secondOrderStep(state, 10, 0, 5)
    }
    expect(Number.isFinite(state.x)).toBe(true)
    expect(state.x).toBeCloseTo(10, 0)
  })

  it('converges with custom spring parameters', () => {
    let state: SecondOrderState = { x: 0, xd: 0 }
    for (let i = 0; i < 240; i += 1) {
      state = secondOrderStep(state, 4, 0, 1 / 60, 2.5, 1, 1)
    }
    expect(state.x).toBeCloseTo(4, 1)
  })
})

describe('scrollRevealDelay', () => {
  it('is 0 for the first card and 100ms per step', () => {
    expect(scrollRevealDelay(0)).toBe(0)
    expect(scrollRevealDelay(1)).toBe(REVEAL_STAGGER_MS)
    expect(scrollRevealDelay(3)).toBe(3 * REVEAL_STAGGER_MS)
  })

  it('caps at the max delay', () => {
    expect(scrollRevealDelay(99)).toBe(REVEAL_MAX_DELAY_MS)
    expect(scrollRevealDelay(5)).toBe(REVEAL_MAX_DELAY_MS)
  })

  it('treats negative indexes as 0', () => {
    expect(scrollRevealDelay(-2)).toBe(0)
  })
})

describe('shouldEnableParallax guards', () => {
  it('enables on a non-touch device without reduced motion', () => {
    expect(
      shouldEnableParallax({ isTouch: false, prefersReducedMotion: false })
    ).toBe(true)
  })

  it('disables on touch devices', () => {
    expect(
      shouldEnableParallax({ isTouch: true, prefersReducedMotion: false })
    ).toBe(false)
  })

  it('disables when the user prefers reduced motion', () => {
    expect(
      shouldEnableParallax({ isTouch: false, prefersReducedMotion: true })
    ).toBe(false)
  })

  it('disables when both guards apply', () => {
    expect(
      shouldEnableParallax({ isTouch: true, prefersReducedMotion: true })
    ).toBe(false)
  })
})

describe('isRealCoverImage', () => {
  it('accepts raster covers (webp/png/jpg)', () => {
    expect(isRealCoverImage('/images/projects/agricultural-machinery.webp')).toBe(true)
    expect(isRealCoverImage('/images/x.png')).toBe(true)
    expect(isRealCoverImage('/images/x.JPG')).toBe(true)
  })

  it('rejects placeholder SVGs and empty values', () => {
    expect(isRealCoverImage('/images/projects/auskang.svg')).toBe(false)
    expect(isRealCoverImage('')).toBe(false)
    expect(isRealCoverImage(undefined)).toBe(false)
  })
})

describe('cardShadowAlpha', () => {
  it('maps Lusion shadow strength 0.9 to alpha 0.198', () => {
    expect(cardShadowAlpha(0.9)).toBeCloseTo(0.198, 3)
  })

  it('returns 0 for shadow 0 and clamps out-of-range values', () => {
    expect(cardShadowAlpha(0)).toBe(0)
    expect(cardShadowAlpha(2)).toBeCloseTo(0.22, 3)
    expect(cardShadowAlpha(-1)).toBe(0)
  })
})

describe('Lusion reference constants', () => {
  it('uses ease.lusion cubic-bezier(0.35, 0, 0, 1)', () => {
    expect(LUSION_EASE).toBe('cubic-bezier(0.35, 0, 0, 1)')
  })

  it('records the UfxMesh sample counts (DOM version does not sample)', () => {
    expect(PARALLAX_SAMPLES).toBe(12)
    expect(BLUR_SAMPLES).toBe(6)
  })
})
