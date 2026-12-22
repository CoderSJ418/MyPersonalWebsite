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

// 2026-12-11 用户要求删除宇航员段与隧道段的全部自编叙事文案、不放替代
// 文案。P4-I1 原意是两段文案在边界不重叠；文案删除后改为断言两段均无
// 叙事文案、舞台与 % 读数不受影响。v5 起入场 context 用站内已有
// 文案（Hero 副题/bio/描述）承接原版左框+右侧构图，非自编叙事。
describe('AstronautFall 无叙事文案（2026-12-11 删除）', () => {
  it('标题/描述/提示文本与文案容器、隧道标题、手机底衬均不在 DOM；署名行与中性 aria-label 保留', async () => {
    stubBrowserApis()
    const wrapper = mount(AstronautFall, { attachTo: document.body })
    await nextTick()
    await nextTick()
    const text = wrapper.text()
    expect(text).not.toContain('往下滚，他就一直往下掉。')
    expect(text).not.toContain('这段没有剧情')
    expect(text).not.toContain('滚回顶部，他就回到起点。')
    expect(text).not.toContain('Keep scrolling')
    expect(text).not.toContain('继续向下滚动')
    expect(text).not.toContain('穿过隧道，再看最后一程')
    expect(wrapper.find('[data-testid="astronaut-copy"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="astronaut-tunnel-title"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="astronaut-copy-scrim"]').exists()).toBe(false)
    expect(wrapper.find('h2').exists()).toBe(false)
    // 署名行保留；aria-label 为中性描述，不是叙事文案。
    expect(text).toContain('宇航员模型：复刻自 Lusion 效果的宇航员资产')
    expect(wrapper.find('section').attributes('aria-label')).toBe('宇航员滚动效果')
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

describe('AstronautFall 无 WebGL 接线与 % 读数（P4-I1 改版 / P4-F1 / P4-I2）', () => {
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

  it('无 WebGL 时滚动后舞台淡入、降级提示可见、% 读数仍在（P4-F1 组件级）', async () => {
    stubBrowserApis()
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
    const wrapper = mount(AstronautFall, { attachTo: document.body })
    await nextTick()
    await nextTick()

    scrollSectionTo(wrapper, { top: -500, bottom: 1840 })
    await nextTick()
    expect(wrapper.find('.fixed').attributes('style') ?? '').toContain('opacity: 1')
    expect(wrapper.text()).toContain('当前环境不支持 WebGL，宇航员效果未显示。')
    expect(wrapper.find('[data-testid="astronaut-progress"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('P4-I1 改版：边界点（段顶 700）无叙事文案、舞台按原公式淡入、% 不受影响', async () => {
    stubBrowserApis()
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
    const wrapper = mount(AstronautFall, { attachTo: document.body })
    await nextTick()
    await nextTick()

    // 隧道底 = 宇航员顶的边界等价 rect：原先断言文案 opacity 为 0 防与
    // 隧道文案重叠；文案已删，改为断言无文案且 stageOpacity 仍为
    // stageOpacityForRect(700, 3040, 900) ≈ 0.444、% 读数仍在。
    scrollSectionTo(wrapper, { top: 700, bottom: 3040 })
    await nextTick()
    expect(wrapper.text()).not.toContain('往下滚，他就一直往下掉。')
    expect(wrapper.find('[data-testid="astronaut-copy"]').exists()).toBe(false)
    expect(wrapper.find('.fixed').attributes('style') ?? '').toContain('opacity: 0.4444')
    expect(wrapper.find('[data-testid="astronaut-progress"]').text()).toContain('%')

    scrollSectionTo(wrapper, { top: -500, bottom: 1840 })
    await nextTick()
    expect(wrapper.find('.fixed').attributes('style') ?? '').toContain('opacity: 1')
    expect(wrapper.find('[data-testid="astronaut-progress"]').text()).toContain('%')
    wrapper.unmount()
  })

  it('进度读数在左下（宇航员段 %，P4-I2 同类）：全段只有一个 %，无提示文字同行', async () => {
    stubBrowserApis()
    const wrapper = mount(AstronautFall, { attachTo: document.body })
    await nextTick()
    await nextTick()

    const percents = wrapper.findAll('p').filter((p) => p.text().includes('%'))
    expect(percents).toHaveLength(1)
    expect(percents[0]?.attributes('data-testid')).toBe('astronaut-progress')
    // 左下：读数行贴底、左对齐（不是 justify-between / justify-end 推到右下，
    // 否则会被常驻联系气泡盖住）；行内不再有提示文字。
    const row = percents[0]?.element.parentElement
    expect(row?.className).toContain('bottom-0')
    expect(row?.className).not.toContain('justify-between')
    expect(row?.className).not.toContain('justify-end')
    expect(row?.textContent).not.toContain('继续向下滚动')
    wrapper.unmount()
  })
})

describe('AstronautFall 三缺陷修复（页眉翻色数据 / 提示避页眉 / % 不被白条裁）', () => {
  it('% 读数在舞台容器外独立 fixed 层（stageClip 只裁舞台，% 常显到 100%）', async () => {
    stubBrowserApis()
    const wrapper = mount(AstronautFall, { attachTo: document.body })
    await nextTick()
    await nextTick()
    const stage = wrapper.find('[data-testid="astronaut-stage"]')
    const progress = wrapper.find('[data-testid="astronaut-progress"]')
    expect(stage.exists()).toBe(true)
    expect(progress.exists()).toBe(true)
    // 不在被 clip-path 裁切的舞台内；其父层是独立 fixed 层且随舞台不透明度进/出。
    expect(stage.element.contains(progress.element)).toBe(false)
    const layer = progress.element.parentElement
    expect(layer?.className).toContain('fixed')
    expect(layer?.className).toContain('bottom-0')
    expect((layer as HTMLElement).style.opacity).toBe('0')
    // 舞台发布黑色覆盖率给 usePageBackground（入框窗口段判页眉黑字）。
    expect(stage.attributes('data-stage-black-ratio')).toBeDefined()
    wrapper.unmount()
  })

  it('无 WebGL 提示行 pt-24 避开页眉带（不再 sm:p-10 压 Logo）', async () => {
    stubBrowserApis()
    const wrapper = mount(AstronautFall, { attachTo: document.body })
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
