import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import AboutParticles from '@/components/home/AboutParticles.vue'

describe('about particles (no-WebGL fallback)', () => {
  it('falls back to the static offWhite flat background when WebGL is unavailable, without throwing', async () => {
    // happy-dom has no WebGL: the probe canvas returns null for webgl2/webgl.
    // ResizeObserver is stubbed: it is not part of the happy-dom surface used here.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      }
    )
    const wrapper = mount(AboutParticles, { attachTo: document.body })
    await nextTick()
    await nextTick()
    // 静态回退可见（offWhite 平涂，无渐变/图案底），canvas 隐藏，不抛错
    const fallback = wrapper.find('div[style*="--color-off-white"]')
    expect(fallback.exists()).toBe(true)
    expect(wrapper.find('canvas').isVisible()).toBe(false)
    wrapper.unmount()
    vi.unstubAllGlobals()
  })
})
