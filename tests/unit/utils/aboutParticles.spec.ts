import { describe, expect, it } from 'vitest'

import {
  HEIGHT_MAX,
  HEIGHT_MIN,
  PARTICLE_COUNT_DESKTOP,
  PARTICLE_COUNT_LOW_END,
  TERRAIN_SIZE,
  buildTerrainPoints,
  colorForHeight,
  heightAt,
  mapScrollRatio,
  normalizeHeight,
  particleCountFor
} from '@/utils/aboutParticles'

describe('heightAt', () => {
  it('returns 0.5 at the origin (only the third sine term contributes)', () => {
    expect(heightAt(0, 0)).toBeCloseTo(0.5, 10)
  })

  it('stays inside the theoretical bounds [-3, 3] on a dense grid', () => {
    for (let x = -TERRAIN_SIZE / 2; x <= TERRAIN_SIZE / 2; x += 0.5) {
      for (let z = -TERRAIN_SIZE / 2; z <= TERRAIN_SIZE / 2; z += 0.5) {
        const h = heightAt(x, z)
        expect(h).toBeGreaterThanOrEqual(HEIGHT_MIN)
        expect(h).toBeLessThanOrEqual(HEIGHT_MAX)
      }
    }
  })

  it('is deterministic', () => {
    expect(heightAt(2.3, -1.7)).toBe(heightAt(2.3, -1.7))
  })
})

describe('normalizeHeight', () => {
  it('maps the bounds to 0 and 1 and the midpoint to 0.5', () => {
    expect(normalizeHeight(HEIGHT_MIN)).toBe(0)
    expect(normalizeHeight(HEIGHT_MAX)).toBe(1)
    expect(normalizeHeight(0)).toBe(0.5)
  })

  it('clamps out-of-range heights', () => {
    expect(normalizeHeight(-99)).toBe(0)
    expect(normalizeHeight(99)).toBe(1)
  })
})

describe('colorForHeight', () => {
  it('maps the lowest height to brand blue #2563eb', () => {
    expect(colorForHeight(HEIGHT_MIN)).toBe('#2563eb')
  })

  it('maps the highest height to the light end #dbeafe', () => {
    expect(colorForHeight(HEIGHT_MAX)).toBe('#dbeafe')
  })

  it('interpolates linearly at the midpoint', () => {
    expect(colorForHeight(0)).toBe('#80a6f4')
  })

  it('clamps out-of-range heights to the end colours', () => {
    expect(colorForHeight(-99)).toBe('#2563eb')
    expect(colorForHeight(99)).toBe('#dbeafe')
  })
})

describe('particleCountFor', () => {
  it('uses about 2000 points on desktop', () => {
    expect(particleCountFor(false)).toBe(PARTICLE_COUNT_DESKTOP)
    expect(particleCountFor(false)).toBe(2000)
  })

  it('halves the count on low-end devices', () => {
    expect(particleCountFor(true)).toBe(PARTICLE_COUNT_LOW_END)
    expect(particleCountFor(true)).toBe(1000)
  })
})

describe('buildTerrainPoints', () => {
  it('returns exactly count points with matching position and colour arrays', () => {
    const { positions, colors } = buildTerrainPoints(2000)
    expect(positions.length).toBe(2000 * 3)
    expect(colors.length).toBe(2000 * 3)
  })

  it('places points on the height field inside the terrain bounds', () => {
    const { positions } = buildTerrainPoints(2000)
    for (let i = 0; i < 2000; i++) {
      const x = positions[i * 3] as number
      const y = positions[i * 3 + 1] as number
      const z = positions[i * 3 + 2] as number
      expect(x).toBeGreaterThanOrEqual(-TERRAIN_SIZE / 2)
      expect(x).toBeLessThanOrEqual(TERRAIN_SIZE / 2)
      expect(z).toBeGreaterThanOrEqual(-TERRAIN_SIZE / 2)
      expect(z).toBeLessThanOrEqual(TERRAIN_SIZE / 2)
      expect(y).toBeCloseTo(heightAt(x, z), 5)
    }
  })

  it('colours the first point consistently with colorForHeight', () => {
    const { positions, colors } = buildTerrainPoints(10)
    const h = positions[1] as number
    const expected = colorForHeight(h)
    const r = Math.round((colors[0] as number) * 255)
      .toString(16)
      .padStart(2, '0')
    const g = Math.round((colors[1] as number) * 255)
      .toString(16)
      .padStart(2, '0')
    const b = Math.round((colors[2] as number) * 255)
      .toString(16)
      .padStart(2, '0')
    expect(`#${r}${g}${b}`).toBe(expected)
  })

  it('returns empty arrays for zero or negative counts', () => {
    expect(buildTerrainPoints(0).positions.length).toBe(0)
    expect(buildTerrainPoints(-5).positions.length).toBe(0)
  })
})

describe('mapScrollRatio', () => {
  it('maps the Lusion fit interval [-0.75, 0.75] to [0, 1]', () => {
    expect(mapScrollRatio(-0.75)).toBe(0)
    expect(mapScrollRatio(0.75)).toBe(1)
    expect(mapScrollRatio(0)).toBe(0.5)
  })

  it('clamps outside the interval', () => {
    expect(mapScrollRatio(-2)).toBe(0)
    expect(mapScrollRatio(2)).toBe(1)
  })
})
