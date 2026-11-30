import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'

import TunnelSection from '@/components/home/TunnelSection.vue'

function mockMatchMedia(matches: boolean): void {
  const query = {
    matches,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn()
  } as unknown as MediaQueryList
  vi.spyOn(window, 'matchMedia').mockReturnValue(query)
}

function stubObservers(): void {
  // happy-dom 没有 IntersectionObserver；ResizeObserver 也按 about-particles.spec 的做法 stub。
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  )
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('TunnelSection 组件（无 WebGL 回退）', () => {
  it('无 WebGL 时走静态回退：同心圆环可见、canvas 隐藏、文案自拟且不抛错', async () => {
    mockMatchMedia(false)
    stubObservers()
    const wrapper = mount(TunnelSection, { attachTo: document.body })
    await nextTick()
    await nextTick()

    expect(wrapper.find('section').attributes('data-testid')).toBe('tunnel-section')
    expect(wrapper.find('.tunnel__fallback').exists()).toBe(true)
    expect(wrapper.find('canvas').isVisible()).toBe(false)
    expect(wrapper.text()).toContain('穿过隧道，再看最后一程')
    expect(wrapper.text()).toContain('前面没有别的岔路了')
    expect(wrapper.text()).toContain('当前环境不支持 WebGL，隧道效果未显示。')
    expect(wrapper.text()).not.toContain('Where Creative Ideas')
    wrapper.unmount()
  })

  it('减少动态时显示静止提示（无 WebGL 下仍为静态回退，不启动动画）', async () => {
    mockMatchMedia(true)
    stubObservers()
    const wrapper = mount(TunnelSection, { attachTo: document.body })
    await nextTick()
    await nextTick()

    expect(wrapper.text()).toContain('已按减少动态偏好静止显示。')
    expect(wrapper.find('.tunnel__fallback').exists()).toBe(true)
    wrapper.unmount()
  })

  it('段进入视口时舞台淡入：滚动后 stage 不透明度为 1', async () => {
    mockMatchMedia(false)
    stubObservers()
    const wrapper = mount(TunnelSection, { attachTo: document.body })
    await nextTick()
    await nextTick()

    const section = wrapper.find('section').element as HTMLElement
    vi.spyOn(section, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 1680,
      left: 0,
      right: 390,
      width: 390,
      height: 1680,
      x: 0,
      y: 0,
      toJSON: () => ({})
    } as DOMRect)
    window.dispatchEvent(new Event('scroll'))
    await nextTick()

    const stage = wrapper.find('section > div')
    expect(stage.attributes('style') ?? '').toContain('opacity: 1')
    wrapper.unmount()
  })

  it('底部提示区有底衬：亮环扫过时提示文字仍可读（§5.1 回归）', async () => {
    mockMatchMedia(false)
    stubObservers()
    const wrapper = mount(TunnelSection, { attachTo: document.body })
    await nextTick()
    await nextTick()

    // 底衬在文案层之下、canvas 之上，挡住扫过的亮环
    expect(wrapper.find('.tunnel__bottom-scrim').exists()).toBe(true)
    const hint = wrapper.findAll('p').find((p) => p.text().includes('向下滚动，穿过隧道'))
    expect(hint?.classes()).toContain('text-slate-200')
    wrapper.unmount()
  })
})
