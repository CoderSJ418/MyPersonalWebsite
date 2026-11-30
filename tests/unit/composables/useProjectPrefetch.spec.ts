import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  touch: false,
  loadProjectDetailView: vi.fn(() => Promise.resolve({ default: {} }))
}))

vi.mock('@/utils/deviceDetection', () => ({
  isTouch: () => mocks.touch
}))

vi.mock('@/router', () => ({
  loadProjectDetailView: mocks.loadProjectDetailView
}))

import { useProjectPrefetch } from '@/composables/useProjectPrefetch'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('useProjectPrefetch', () => {
  it('prefetches once per project and ignores repeats', async () => {
    const { prefetchProjectDetail } = useProjectPrefetch()
    mocks.loadProjectDetailView.mockClear()
    prefetchProjectDetail('prefetch-a')
    prefetchProjectDetail('prefetch-a')
    prefetchProjectDetail('prefetch-b')
    prefetchProjectDetail('')
    await flush()
    expect(mocks.loadProjectDetailView).toHaveBeenCalledTimes(2)
  })

  it('skips prefetch on touch devices', async () => {
    mocks.touch = true
    const { prefetchProjectDetail } = useProjectPrefetch()
    mocks.loadProjectDetailView.mockClear()
    prefetchProjectDetail('prefetch-touch')
    await flush()
    expect(mocks.loadProjectDetailView).not.toHaveBeenCalled()
    mocks.touch = false
  })

  it('swallows prefetch failures silently', async () => {
    mocks.loadProjectDetailView.mockRejectedValueOnce(new Error('chunk failed'))
    const { prefetchProjectDetail } = useProjectPrefetch()
    expect(() => prefetchProjectDetail('prefetch-fail')).not.toThrow()
    await flush()
    expect(mocks.loadProjectDetailView).toHaveBeenCalledTimes(1)
  })
})
