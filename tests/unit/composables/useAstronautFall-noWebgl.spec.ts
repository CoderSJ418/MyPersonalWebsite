import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'

import { useAstronautFall } from '@/composables/useAstronautFall'

// P4-F1 回归：happy-dom 无真 WebGL，探测为 false 时 onMounted 曾提前
// return，scroll 监听与 IntersectionObserver 从未注册，stageOpacity 恒 0，
// 4200vh 段落全白、降级提示不可见。修后：无 WebGL 分支仍注册滚动接线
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
    const { stageOpacity, stageClip, webglUnavailable } = useAstronautFall({
      sectionRef,
      canvasRef,
      progressRef
    })
    return { sectionRef, canvasRef, progressRef, stageOpacity, stageClip, webglUnavailable }
  },
  template: `
    <section ref="sectionRef" data-testid="harness-section" style="height: 2340px">
      <canvas ref="canvasRef"></canvas>
      <span ref="progressRef" data-testid="harness-progress">0</span>
      <span data-testid="harness-opacity">{{ stageOpacity }}</span>
      <span data-testid="harness-clip">{{ stageClip }}</span>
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
    clip: wrapper.find('[data-testid="harness-clip"]').text(),
    progress: wrapper.find('[data-testid="harness-progress"]').text(),
    unavailable: wrapper.find('[data-testid="harness-webgl-unavailable"]').text()
  }
  wrapper.unmount()
  return result
}

describe('useAstronautFall — 无 WebGL 时滚动接线回归（P4-F1）', () => {
  it('挂载即标 webglUnavailable，但 scroll 监听已注册：段中滚动后 stageOpacity 更新', async () => {
    const { stage, progress, unavailable } = await scrollWithRect({ top: -1000, bottom: 1340 })
    expect(unavailable).toBe('true')
    // v5：drop/wait 区禁止退出淡出（洗灰修复），此处恒 1。
    expect(stage).toBe('1')
    // 无 WebGL 时读数恒 0（文案已于 2026-12-11 删除，不再有文案不透明度）。
    expect(progress).toBe('0')
  })

  it('三处滚动点（P4-F1 验收点）：进入窗口 stage 淡入、段中为 1、段尾白条压缩', async () => {
    // 段顶 700（进入窗口）：stage 0.444。
    const entry = await scrollWithRect({ top: 700, bottom: 3040 })
    expect(entry.stage).toBeCloseTo(0.444, 3)
    expect(entry.progress).toBe('0')
    // 段中：stage 为 1，降级提示可见（组件级断言见 astronaut-fall.spec.ts）。
    const mid = await scrollWithRect({ top: -500, bottom: 1840 })
    expect(mid.stage).toBe('1')
    expect(mid.progress).toBe('0')
    // 段尾深入 wait（v4 白条延迟到 waitRatio 0.3 后才压缩；harness
    // 微缩几何下用更深滚动点等价真实 wait ratio）：白条压缩进行中，
    // 舞台不整面淡出，与 WebGL 路径同式。
    const bottom = await scrollWithRect({ top: -6000, bottom: -3660 })
    expect(bottom.stage).toBe('1')
    expect(Number(bottom.clip)).toBeGreaterThan(0)
    expect(Number(bottom.clip)).toBeLessThan(50)
  })
})
