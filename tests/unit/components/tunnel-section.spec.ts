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

// 2026-12-11 用户要求删除宇航员段与隧道段的全部自编叙事文案、不放替代
// 文案。P4-I1 原意是两段文案在边界不重叠；文案删除后改为断言两段均无
// 叙事文案、舞台与 % 读数不受影响（宇航员侧见 astronaut-fall.spec.ts）。
describe('TunnelSection 组件（无 WebGL 回退、无叙事文案）', () => {
  it('无 WebGL 时走静态回退：同心圆环可见、canvas 隐藏、无叙事文案且不抛错', async () => {
    mockMatchMedia(false)
    stubObservers()
    const wrapper = mount(TunnelSection, { attachTo: document.body })
    await nextTick()
    await nextTick()

    expect(wrapper.find('section').attributes('data-testid')).toBe('tunnel-section')
    expect(wrapper.find('.tunnel__fallback').exists()).toBe(true)
    expect(wrapper.find('canvas').isVisible()).toBe(false)
    const text = wrapper.text()
    expect(text).not.toContain('穿过隧道，再看最后一程')
    expect(text).not.toContain('前面没有别的岔路了')
    expect(text).not.toContain('继续向下')
    expect(text).not.toContain('向下滚动，穿过隧道')
    expect(wrapper.find('[data-testid="tunnel-copy"]').exists()).toBe(false)
    expect(wrapper.find('h2').exists()).toBe(false)
    expect(text).toContain('当前环境不支持 WebGL，隧道效果未显示。')
    expect(text).not.toContain('Where Creative Ideas')
    wrapper.unmount()
  })

  it('减少动态时显示静止提示（无 WebGL 下仍为静态回退，不启动动画）', async () => {
    mockMatchMedia(true)
    stubObservers()
    const wrapper = mount(TunnelSection, { attachTo: document.body })
    await nextTick()
    await nextTick()

    expect(wrapper.text()).toContain('已按减少动态偏好静止显示。')
    expect(wrapper.text()).not.toContain('穿过隧道，再看最后一程')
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

  it('文案底衬已随文案删除：无顶部/底部 scrim，% 读数仍在', async () => {
    mockMatchMedia(false)
    stubObservers()
    const wrapper = mount(TunnelSection, { attachTo: document.body })
    await nextTick()
    await nextTick()

    expect(wrapper.find('.tunnel__bottom-scrim').exists()).toBe(false)
    expect(wrapper.html()).not.toContain('h-[46%]')
    expect(wrapper.html()).not.toContain('h-[30%]')
    expect(wrapper.find('[data-testid="tunnel-progress"]').exists()).toBe(true)
    wrapper.unmount()
  })
})

describe('TunnelSection 舞台淡入淡出与进度读数位置（P4-I1 改版 / P4-I2）', () => {
  function mountWithViewport(): ReturnType<typeof mount> {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
    mockMatchMedia(false)
    stubObservers()
    const wrapper = mount(TunnelSection, { attachTo: document.body })
    return wrapper
  }

  function scrollSectionTo(wrapper: ReturnType<typeof mount>, rect: { top: number; bottom: number }): void {
    const section = wrapper.find('section').element as HTMLElement
    vi.spyOn(section, 'getBoundingClientRect').mockReturnValue({
      ...rect,
      left: 0,
      right: 1440,
      width: 1440,
      height: 1980,
      x: 0,
      y: rect.top,
      toJSON: () => ({})
    } as DOMRect)
    window.dispatchEvent(new Event('scroll'))
  }

  it('P4-I1 改版：边界点（rectBottom 700）无叙事文案、舞台按原公式淡出、% 不受影响', async () => {
    const wrapper = mountWithViewport()
    await nextTick()
    await nextTick()

    scrollSectionTo(wrapper, { top: 0, bottom: 1680 })
    await nextTick()
    expect(wrapper.find('section > div').attributes('style') ?? '').toContain('opacity: 1')

    // 隧道底 = 宇航员顶的边界等价 rect：原先断言文案 opacity 约 0.111 防与
    // 宇航员文案重叠；文案已删，改为断言无文案且 stageOpacity 仍为
    // stageOpacityForRect(-1280, 700, 900) ≈ 0.556、% 读数仍在。
    scrollSectionTo(wrapper, { top: -1280, bottom: 700 })
    await nextTick()
    expect(wrapper.text()).not.toContain('穿过隧道，再看最后一程')
    expect(wrapper.find('[data-testid="tunnel-copy"]').exists()).toBe(false)
    expect(wrapper.find('section > div').attributes('style') ?? '').toContain('opacity: 0.5555')
    expect(wrapper.find('[data-testid="tunnel-progress"]').text()).toContain('%')
    wrapper.unmount()
  })

  it('进度读数在左下（P4-I2）：全段只有一个 %，无提示文字同行', async () => {
    const wrapper = mountWithViewport()
    await nextTick()
    await nextTick()

    const percents = wrapper.findAll('p').filter((p) => p.text().includes('%'))
    expect(percents).toHaveLength(1)
    expect(percents[0]?.attributes('data-testid')).toBe('tunnel-progress')
    // 左下：读数行贴底、左对齐（不是 justify-between / justify-end 推到右下）。
    const row = percents[0]?.element.parentElement
    expect(row?.className).toContain('bottom-0')
    expect(row?.className).not.toContain('justify-between')
    expect(row?.className).not.toContain('justify-end')
    expect(row?.textContent).not.toContain('向下滚动，穿过隧道')
    wrapper.unmount()
  })

  it('进度读数仍走同一个 progressRef：静态回退下滚动后按公式更新', async () => {
    const wrapper = mountWithViewport()
    await nextTick()
    await nextTick()

    const section = wrapper.find('section').element as HTMLElement
    Object.defineProperty(section, 'offsetHeight', { configurable: true, value: 1980 })
    scrollSectionTo(wrapper, { top: -540, bottom: 1440 })
    await nextTick()
    expect(wrapper.find('span').text()).toBe('50')
    wrapper.unmount()
  })
})

describe('TunnelSection 功能提示避页眉（与宇航员段一致）', () => {
  it('无 WebGL 提示行 pt-24 避开页眉带（不再 sm:p-10 压 Logo）', async () => {
    mockMatchMedia(false)
    stubObservers()
    const wrapper = mount(TunnelSection, { attachTo: document.body })
    await nextTick()
    await nextTick()
    const hint = wrapper
      .findAll('p')
      .find((el) => el.text().includes('当前环境不支持 WebGL'))
    expect(hint).toBeDefined()
    const containerClass = hint?.element.parentElement?.className ?? ''
    expect(containerClass).toContain('pt-24')
    expect(containerClass).not.toContain('sm:p-10')
    wrapper.unmount()
  })
})
