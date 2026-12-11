import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'

import { useAstronautFall } from '@/composables/useAstronautFall'

// P4-F1 回归：happy-dom 无真 WebGL，探测为 false 时 onMounted 曾提前
// return，scroll 监听与 IntersectionObserver 从未注册，stageOpacity 恒 0，
// 260vh 段落全白、降级文案不可见。修后：无 WebGL 分支仍注册滚动接线
// （只注册接线，不建渲染器、不加载模型），滚动能更新 stageOpacity。
// 本文件不 mock three：Scene / PerspectiveCamera 的真实构造不需要 WebGL，
// WebGLRenderer 在此路径下根本不会被构造；模型加载也不会走到。
vi.mock('@/utils/webglSupport', () => ({ isWebGLAvailable: () => false }))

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

const Harness = defineComponent({
  setup() {
    const sectionRef = ref<HTMLElement | null>(null)
    const canvasRef = ref<HTMLCanvasElement | null>(null)
    const progressRef = ref<HTMLSpanElement | null>(null)
    const { stageOpacity, copyOpacity, webglUnavailable } = useAstronautFall({
      sectionRef,
      canvasRef,
      progressRef,
      modelSrc: '/models/astronaut/Astronaut.glb'
    })
    return { sectionRef, canvasRef, progressRef, stageOpacity, copyOpacity, webglUnavailable }
  },
  template: `
    <section ref="sectionRef" data-testid="harness-section" style="height: 2340px">
      <canvas ref="canvasRef"></canvas>
      <span ref="progressRef" data-testid="harness-progress">0</span>
      <span data-testid="harness-opacity">{{ stageOpacity }}</span>
      <span data-testid="harness-copy-opacity">{{ copyOpacity }}</span>
      <span data-testid="harness-webgl-unavailable">{{ webglUnavailable }}</span>
    </section>`
})

beforeEach(() => {
  stubBrowserApis()
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function scrollWithRect(rect: { top: number; bottom: number }) {
  const wrapper = mount(Harness, { attachTo: document.body })
  await nextTick()
  await nextTick()
  const section = wrapper.find('[data-testid="harness-section"]').element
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
  await nextTick()
  const result = {
    stage: wrapper.find('[data-testid="harness-opacity"]').text(),
    copy: wrapper.find('[data-testid="harness-copy-opacity"]').text(),
    unavailable: wrapper.find('[data-testid="harness-webgl-unavailable"]').text()
  }
  wrapper.unmount()
  return result
}

describe('useAstronautFall — 无 WebGL 时滚动接线回归（P4-F1）', () => {
  it('挂载即标 webglUnavailable，但 scroll 监听已注册：段中滚动后 stageOpacity 更新', async () => {
    const { stage, copy, unavailable } = await scrollWithRect({ top: -1000, bottom: 1340 })
    expect(unavailable).toBe('true')
    expect(stage).toBeCloseTo(0.978, 3)
    expect(copy).toBe('1')
  })

  it('三处滚动点（P4-F1 验收点）：p≈0.13 处文案可见、段中为 1、段尾归零', async () => {
    // 段顶 700（进入窗口）：stage 0.444、文案仍为 0（淡入窗口未到）。
    const entry = await scrollWithRect({ top: 700, bottom: 3040 })
    expect(entry.stage).toBeCloseTo(0.444, 3)
    expect(entry.copy).toBe('0')
    // 段中：stage 与文案均为 1，降级文案可见。
    const mid = await scrollWithRect({ top: -500, bottom: 1840 })
    expect(mid.stage).toBe('1')
    expect(mid.copy).toBe('1')
    // 段尾（段底 512px，页脚约 388px）：stage 归零，与 WebGL 路径同式。
    const bottom = await scrollWithRect({ top: -1828, bottom: 512 })
    expect(bottom.stage).toBe('0')
  })
})
