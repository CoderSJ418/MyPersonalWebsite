import { defineComponent, h, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import Header from '@/components/common/Header.vue'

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
