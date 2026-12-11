import { describe, expect, it, vi, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'

import AstronautFall from '@/components/home/AstronautFall.vue'

function stubBrowserApis(): void {
  const query = {
    matches: false,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn()
  } as unknown as MediaQueryList
  vi.spyOn(window, 'matchMedia').mockReturnValue(query)
  // happy-dom 没有 IntersectionObserver / ResizeObserver。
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

describe('AstronautFall 手机窄屏文案底衬（DEFECT-2 回归）', () => {
  it('底衬存在、覆盖副标题带（强渐变 stops）、仅手机显示', async () => {
    stubBrowserApis()
    const wrapper = mount(AstronautFall, { attachTo: document.body })
    await nextTick()
    await nextTick()
    const scrim = wrapper.find('[data-testid="astronaut-copy-scrim"]')
    expect(scrim.exists()).toBe(true)
    const classes = scrim.attributes('class') ?? ''
    expect(classes).toContain('h-[46%]')
    expect(classes).toContain('sm:hidden')
    // 强渐变：副标题带（约 y=280–312px）不透明度 ≥0.7，而非旧的 0.22–0.31。
    expect(classes).toContain('rgba(2,6,23,0.88)')
    expect(classes).toContain('rgba(2,6,23,0.7)_80%')
    expect(classes).toContain('rgba(2,6,23,0.55)_92%')
    wrapper.unmount()
  })

  it('文案未改：副标题末行“滚回顶部，他就回到起点。”仍在', async () => {
    stubBrowserApis()
    const wrapper = mount(AstronautFall, { attachTo: document.body })
    await nextTick()
    await nextTick()
    expect(wrapper.text()).toContain('滚回顶部，他就回到起点。')
    expect(wrapper.text()).toContain('往下滚，他就一直往下掉。')
    wrapper.unmount()
  })

  it('舞台不透明度绑在 stageOpacity 上、初始为 0（第三批 ③：淡影归零靠它，不靠模板写死）', async () => {
    stubBrowserApis()
    const wrapper = mount(AstronautFall, { attachTo: document.body })
    await nextTick()
    await nextTick()
    const stage = wrapper.find('.fixed')
    expect(stage.exists()).toBe(true)
    expect(stage.attributes('style') ?? '').toContain('opacity: 0')
    wrapper.unmount()
  })

  it('无 WebGL 时不构造渲染器：显示不可用提示，且不输出 THREE context 错误', async () => {
    stubBrowserApis()
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const wrapper = mount(AstronautFall, { attachTo: document.body })
    await nextTick()
    await nextTick()
    expect(wrapper.text()).toContain('当前环境不支持 WebGL，宇航员效果未显示。')
    // 旧实现直接 new THREE.WebGLRenderer，THREE 会先打一条 context
    // 错误再抛；先探后建则根本不构造，0 条 THREE 错误。
    const threeErrors = errorSpy.mock.calls.filter(([first]) =>
      /THREE|WebGL/.test(String(first))
    )
    expect(threeErrors).toHaveLength(0)
    errorSpy.mockRestore()
    wrapper.unmount()
  })
})

describe('AstronautFall 文案淡入淡出与无 WebGL 接线（P4-I1 / P4-F1）', () => {
  function scrollSectionTo(wrapper: ReturnType<typeof mount>, rect: { top: number; bottom: number }): void {
    const section = wrapper.find('section').element as HTMLElement
    vi.spyOn(section, 'getBoundingClientRect').mockReturnValue({
      ...rect,
      left: 0,
      right: 1440,
      width: 1440,
      height: 2340,
      x: 0,
      y: rect.top,
      toJSON: () => ({})
    } as DOMRect)
    window.dispatchEvent(new Event('scroll'))
  }

  it('无 WebGL 时滚动后舞台淡入、降级文案可见（P4-F1 组件级）', async () => {
    stubBrowserApis()
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
    const wrapper = mount(AstronautFall, { attachTo: document.body })
    await nextTick()
    await nextTick()

    scrollSectionTo(wrapper, { top: -500, bottom: 1840 })
    await nextTick()
    expect(wrapper.find('.fixed').attributes('style') ?? '').toContain('opacity: 1')
    expect(wrapper.find('[data-testid="astronaut-copy"]').attributes('style') ?? '').toContain(
      'opacity: 1'
    )
    expect(wrapper.text()).toContain('当前环境不支持 WebGL，宇航员效果未显示。')
    wrapper.unmount()
  })

  it('文案容器绑 copyOpacity：边界点（段顶 700）文案仍为 0，段中为 1', async () => {
    stubBrowserApis()
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
    const wrapper = mount(AstronautFall, { attachTo: document.body })
    await nextTick()
    await nextTick()

    // scrollY 7334 @1440×900 的等价 rect：宇航员段顶 700，文案未淡入（0），
    // 隧道文案此时约 0.111（见 tunnel-section.spec.ts 边界对照），不重叠。
    scrollSectionTo(wrapper, { top: 700, bottom: 3040 })
    await nextTick()
    expect(wrapper.find('[data-testid="astronaut-copy"]').attributes('style') ?? '').toContain(
      'opacity: 0'
    )

    scrollSectionTo(wrapper, { top: -500, bottom: 1840 })
    await nextTick()
    expect(wrapper.find('[data-testid="astronaut-copy"]').attributes('style') ?? '').toContain(
      'opacity: 1'
    )
    wrapper.unmount()
  })

  it('文案变换带平移锚点：transform 含 translate、原点为文案块中心 26% 16%（防缩放甩出画外）', async () => {
    stubBrowserApis()
    const wrapper = mount(AstronautFall, { attachTo: document.body })
    await nextTick()
    await nextTick()
    const style = wrapper.find('[data-testid="astronaut-copy"]').attributes('style') ?? ''
    expect(style).toContain('translate(')
    expect(style).toContain('transform-origin: 26% 16%')
    wrapper.unmount()
  })

  it('进度读数在左下提示行旁（宇航员段 %，P4-I2 同类）：全段只有一个 %，与提示文字同行', async () => {
    stubBrowserApis()
    const wrapper = mount(AstronautFall, { attachTo: document.body })
    await nextTick()
    await nextTick()

    const percents = wrapper.findAll('p').filter((p) => p.text().includes('%'))
    expect(percents).toHaveLength(1)
    // % 必须在 copy 容器之外：复刻版行为在 blackFrameIn 完成时隐藏 goal
    // 文案，% 留在容器内会被一并隐藏（2026-12-11 渲染验证发现的回归）。
    expect(percents[0]?.element.closest('[data-testid="astronaut-copy"]')).toBeNull()
    // % 与提示文字是同一行 flex 组的两个子元素，且行不是 justify-between
    //（旧布局 justify-between 会把 % 推到右下、被常驻联系气泡盖住）。
    const row = percents[0]?.element.parentElement
    expect(row?.textContent).toContain('继续向下滚动')
    expect(row?.className).not.toContain('justify-between')
    wrapper.unmount()
  })
})
