import { nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import type { AnalyticsConsent } from '@/services/privacyAnalytics'

/**
 * 联系气泡随横幅抬升（Phase 2 补修第二轮，任务 3）：
 * 首访横幅显示时气泡底边抬到横幅顶边之上 32px（bottom: 65px + 2rem），
 * 横幅决定后回到原位。只读同意状态，不改同意机制。
 */
describe('contact CTA banner lift', () => {
  it('lifts the bubble while consent is unknown and drops it back once decided', async () => {
    vi.resetModules()
    const consent = ref<AnalyticsConsent>('unknown')
    vi.doMock('@/services/privacyAnalytics', () => ({
      analyticsConsent: consent
    }))
    const component = (await import('@/components/common/ContactCTA.vue')).default
    const wrapper = mount(component, { attachTo: document.body })

    expect(wrapper.find('.contact-cta').classes()).toContain('contact-cta--banner-shown')
    consent.value = 'denied'
    await nextTick()
    expect(wrapper.find('.contact-cta').classes()).not.toContain('contact-cta--banner-shown')
    consent.value = 'unknown'
    await nextTick()
    expect(wrapper.find('.contact-cta').classes()).toContain('contact-cta--banner-shown')
    wrapper.unmount()
  })
})
