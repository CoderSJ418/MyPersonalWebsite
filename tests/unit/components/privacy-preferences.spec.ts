import { nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import type { AnalyticsConsent } from '@/services/privacyAnalytics'

describe('privacy preferences', () => {
  it('renders consent states and controls the focused dialog', async () => {
    vi.resetModules()
    const consent = ref<AnalyticsConsent>('unknown')
    const preferencesOpen = ref(false)
    const close = vi.fn(() => { preferencesOpen.value = false })
    const deny = vi.fn(() => {
      consent.value = 'denied'
      preferencesOpen.value = false
    })
    const grant = vi.fn(() => {
      consent.value = 'granted'
      preferencesOpen.value = false
    })
    const open = vi.fn(() => { preferencesOpen.value = true })
    vi.doMock('@/services/privacyAnalytics', () => ({
      analyticsConsent: consent,
      analyticsPreferencesOpen: preferencesOpen,
      closeAnalyticsPreferences: close,
      denyAnalyticsConsent: deny,
      grantAnalyticsConsent: grant,
      openAnalyticsPreferences: open
    }))
    const component = (await import('@/components/common/PrivacyPreferences.vue')).default
    const wrapper = mount(component, { attachTo: document.body })

    expect(wrapper.find('aside').exists()).toBe(true)
    await wrapper.findAll('aside button')[2]?.trigger('click')
    await nextTick()
    const dialog = wrapper.get<HTMLElement>('[role="dialog"]')
    expect(document.activeElement).toBe(dialog.element)
    expect(wrapper.text()).toContain('尚未选择')

    consent.value = 'dnt'
    await nextTick()
    expect(wrapper.findAll('[role="dialog"] .primary-action')).toHaveLength(0)

    consent.value = 'denied'
    await nextTick()
    expect(wrapper.text()).toContain('已拒绝')
    await wrapper.get('[role="dialog"] .primary-action').trigger('click')
    expect(grant).toHaveBeenCalledOnce()
    expect(preferencesOpen.value).toBe(false)

    open()
    consent.value = 'granted'
    await nextTick()
    expect(wrapper.text()).toContain('已允许')
    await wrapper.get('[role="dialog"] .mt-6 .secondary-action').trigger('click')
    expect(deny).toHaveBeenCalledOnce()
    open()
    await nextTick()
    await wrapper.get('[aria-label="关闭统计偏好"]').trigger('click')
    expect(close).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('slim 横条：横幅无说明文字、三颗按钮都在、同条件 spacer 随同意状态消失（Phase 2 补修回归）', async () => {
    vi.resetModules()
    const consent = ref<AnalyticsConsent>('unknown')
    const preferencesOpen = ref(false)
    const grant = vi.fn(() => {
      consent.value = 'granted'
    })
    const deny = vi.fn(() => {
      consent.value = 'denied'
    })
    const open = vi.fn(() => {
      preferencesOpen.value = true
    })
    vi.doMock('@/services/privacyAnalytics', () => ({
      analyticsConsent: consent,
      analyticsPreferencesOpen: preferencesOpen,
      closeAnalyticsPreferences: vi.fn(),
      denyAnalyticsConsent: deny,
      grantAnalyticsConsent: grant,
      openAnalyticsPreferences: open
    }))
    const component = (await import('@/components/common/PrivacyPreferences.vue')).default
    const wrapper = mount(component, { attachTo: document.body })

    const aside = wrapper.find('aside')
    expect(aside.exists()).toBe(true)
    // 177px 旧横幅曾盖住 CTA 与画廊按钮；新横幅为贴底单行 slim 条，
    // 说明文字只在“了解详情”对话框里，横幅上不再出现 <p>。
    expect(aside.find('p').exists()).toBe(false)
    const buttons = aside.findAll('button')
    expect(buttons.map((b) => b.text())).toEqual(['允许统计', '拒绝', '了解详情'])
    // 同条件 spacer：在文档流末尾留出横幅高度，页尾元素可滚到横幅上方。
    const spacer = wrapper.find('[aria-hidden="true"]')
    expect(spacer.exists()).toBe(true)
    expect(spacer.classes()).toContain('h-[116px]')
    expect(spacer.classes()).toContain('sm:h-[76px]')

    // 横幅上的三个动作逐个可点：允许、拒绝、了解详情。
    await buttons[2]?.trigger('click')
    expect(open).toHaveBeenCalledOnce()
    await buttons[1]?.trigger('click')
    expect(deny).toHaveBeenCalledOnce()
    await nextTick()
    expect(wrapper.find('aside').exists()).toBe(false)
    expect(wrapper.find('[aria-hidden="true"]').exists()).toBe(false)

    consent.value = 'unknown'
    await nextTick()
    expect(wrapper.find('aside').exists()).toBe(true)
    expect(wrapper.find('[aria-hidden="true"]').exists()).toBe(true)
    await wrapper.findAll('aside button')[0]?.trigger('click')
    expect(grant).toHaveBeenCalledOnce()
    await nextTick()
    expect(wrapper.find('aside').exists()).toBe(false)
    expect(wrapper.find('[aria-hidden="true"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('同步横幅状态到 <html> 的 data-consent-banner（scroll-padding-bottom 开关）', async () => {
    vi.resetModules()
    const consent = ref<AnalyticsConsent>('unknown')
    const preferencesOpen = ref(false)
    vi.doMock('@/services/privacyAnalytics', () => ({
      analyticsConsent: consent,
      analyticsPreferencesOpen: preferencesOpen,
      closeAnalyticsPreferences: vi.fn(),
      denyAnalyticsConsent: vi.fn(() => {
        consent.value = 'denied'
      }),
      grantAnalyticsConsent: vi.fn(() => {
        consent.value = 'granted'
      }),
      openAnalyticsPreferences: vi.fn()
    }))
    const component = (await import('@/components/common/PrivacyPreferences.vue')).default
    const wrapper = mount(component, { attachTo: document.body })

    // 未决定 → 横幅显示 → 属性挂上，scroll-padding-bottom: 65px 生效。
    expect(document.documentElement.dataset.consentBanner).toBe('shown')
    consent.value = 'denied'
    await nextTick()
    expect(document.documentElement.dataset.consentBanner).toBeUndefined()
    consent.value = 'unknown'
    await nextTick()
    expect(document.documentElement.dataset.consentBanner).toBe('shown')
    wrapper.unmount()
    delete document.documentElement.dataset.consentBanner
  })

  it('F-2：菜单面板打开时横幅暂隐、spacer 保留；关闭后横幅恢复，同意动作不受影响', async () => {
    vi.resetModules()
    const consent = ref<AnalyticsConsent>('unknown')
    const preferencesOpen = ref(false)
    const panelOpen = ref(false)
    const grant = vi.fn(() => {
      consent.value = 'granted'
    })
    const deny = vi.fn(() => {
      consent.value = 'denied'
    })
    const open = vi.fn(() => {
      preferencesOpen.value = true
    })
    vi.doMock('@/services/privacyAnalytics', () => ({
      analyticsConsent: consent,
      analyticsPreferencesOpen: preferencesOpen,
      closeAnalyticsPreferences: vi.fn(),
      denyAnalyticsConsent: deny,
      grantAnalyticsConsent: grant,
      openAnalyticsPreferences: open
    }))
    vi.doMock('@/services/menuPanelState', () => ({
      isMenuPanelOpen: panelOpen,
      setMenuPanelOpen: vi.fn((value: boolean) => {
        panelOpen.value = value
      })
    }))
    const component = (await import('@/components/common/PrivacyPreferences.vue')).default
    const wrapper = mount(component, { attachTo: document.body })

    // 面板关闭时横幅正常显示。
    expect(wrapper.find('aside').exists()).toBe(true)
    expect(wrapper.find('[aria-hidden="true"]').exists()).toBe(true)

    // 面板打开：横幅从 DOM 消失（遮罩点不到它），spacer 刻意保留，
    // 否则文档高度伸缩、关闭菜单横幅恢复时 scrollY 会跳动。
    panelOpen.value = true
    await nextTick()
    expect(wrapper.find('aside').exists()).toBe(false)
    const spacer = wrapper.find('[aria-hidden="true"]')
    expect(spacer.exists()).toBe(true)
    expect(spacer.classes()).toContain('h-[116px]')
    expect(spacer.classes()).toContain('sm:h-[76px]')

    // 面板关闭：横幅恢复，三按钮仍可点；同意后横幅与 spacer 一起消失。
    panelOpen.value = false
    await nextTick()
    const buttons = wrapper.findAll('aside button')
    expect(buttons.map((b) => b.text())).toEqual(['允许统计', '拒绝', '了解详情'])
    await buttons[0]?.trigger('click')
    expect(grant).toHaveBeenCalledOnce()
    await nextTick()
    expect(wrapper.find('aside').exists()).toBe(false)
    expect(wrapper.find('[aria-hidden="true"]').exists()).toBe(false)
    wrapper.unmount()
  })
})
