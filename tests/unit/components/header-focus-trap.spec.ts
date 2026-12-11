import { defineComponent, h, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import Header from '@/components/common/Header.vue'
import { isMenuPanelOpen, setMenuPanelOpen } from '@/services/menuPanelState'

// RouterLink stub that renders a real <a>: the component instance's $el is an
// anchor element, which is exactly the situation the focus-trap fix handles —
// a template :ref on RouterLink resolves to the component instance, not the DOM node.
const RouterLinkStub = defineComponent({
  name: 'RouterLink',
  props: { to: { type: [String, Object], default: '/' } },
  setup(props, { slots }) {
    return () => h('a', { href: typeof props.to === 'string' ? props.to : '/' }, slots.default?.())
  }
})

vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/' }),
  useRouter: () => ({ push: vi.fn() })
}))

const mountHeader = () => {
  setActivePinia(createPinia())
  return mount(Header, {
    attachTo: document.body,
    global: {
      stubs: {
        RouterLink: RouterLinkStub,
        SideMenuPanel: true
      }
    }
  })
}

describe('Header mobile menu focus trap', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('moves focus to the first nav link (a real DOM anchor) when the menu opens', async () => {
    const wrapper = mountHeader()

    await wrapper.find('button[aria-label="打开菜单"]').trigger('click')
    await nextTick()

    const firstLink = wrapper.find('.mobile-menu__link').element
    expect(document.activeElement).toBe(firstLink)
    expect(document.activeElement).toBeInstanceOf(HTMLAnchorElement)

    wrapper.unmount()
  })

  it('wraps Tab from the last focusable element back to the first link', async () => {
    const wrapper = mountHeader()

    await wrapper.find('button[aria-label="打开菜单"]').trigger('click')
    await nextTick()

    const searchBtn = wrapper.find('.mobile-menu__btn')
    ;(searchBtn.element as HTMLElement).focus()
    await searchBtn.trigger('keydown', { key: 'Tab' })

    expect(document.activeElement).toBe(wrapper.find('.mobile-menu__link').element)

    wrapper.unmount()
  })

  it('wraps Shift+Tab from the first link to the last focusable element', async () => {
    const wrapper = mountHeader()

    await wrapper.find('button[aria-label="打开菜单"]').trigger('click')
    await nextTick()

    const firstLink = wrapper.find('.mobile-menu__link')
    await firstLink.trigger('keydown', { key: 'Tab', shiftKey: true })

    expect(document.activeElement).toBe(wrapper.find('.mobile-menu__btn').element)

    wrapper.unmount()
  })
})

describe('Header menu panel state sync (F-2)', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
    setMenuPanelOpen(false)
  })

  // 面板桩：open 时渲染一个关闭按钮（触发 @close），其余行为与真实面板无关。
  const SideMenuPanelStub = defineComponent({
    name: 'SideMenuPanel',
    props: {
      open: { type: Boolean, default: false },
      items: { type: Array, default: () => [] }
    },
    emits: ['close'],
    setup(props, { emit }) {
      return () =>
        props.open
          ? h('button', { 'aria-label': 'stub-close-panel', onClick: () => emit('close') }, 'close')
          : null
    }
  })

  const mountHeaderWithPanelStub = () => {
    // openPanel 有 min-width: 769px 门控；happy-dom 的 matchMedia 默认不匹配，
    // 此处按桌面端桩实现。
    vi.stubGlobal(
      'matchMedia',
      (query: string) => ({
        matches: query.includes('769px'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn()
      })
    )
    setActivePinia(createPinia())
    return mount(Header, {
      attachTo: document.body,
      global: {
        stubs: {
          RouterLink: RouterLinkStub,
          SideMenuPanel: SideMenuPanelStub
        }
      }
    })
  }

  it('打开面板时同步共享状态为 true，关闭时同步回 false', async () => {
    const wrapper = mountHeaderWithPanelStub()
    expect(isMenuPanelOpen.value).toBe(false)

    await wrapper.find('button[aria-label="打开菜单面板"]').trigger('click')
    await nextTick()
    expect(isMenuPanelOpen.value).toBe(true)
    expect(wrapper.find('button[aria-label="stub-close-panel"]').exists()).toBe(true)

    await wrapper.find('button[aria-label="stub-close-panel"]').trigger('click')
    await nextTick()
    expect(isMenuPanelOpen.value).toBe(false)
    expect(wrapper.find('button[aria-label="stub-close-panel"]').exists()).toBe(false)

    wrapper.unmount()
  })

  it('卸载 Header 时复位共享状态，不给横幅留残留 true', async () => {
    const wrapper = mountHeaderWithPanelStub()
    await wrapper.find('button[aria-label="打开菜单面板"]').trigger('click')
    await nextTick()
    expect(isMenuPanelOpen.value).toBe(true)

    wrapper.unmount()
    expect(isMenuPanelOpen.value).toBe(false)
  })
})
