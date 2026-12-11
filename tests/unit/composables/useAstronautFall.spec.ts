import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'

import { useAstronautFall } from '@/composables/useAstronautFall'

// happy-dom 里没有真 WebGL：探测恒 true、渲染器换成空壳，
// 只为让 onMounted 走到挂 scroll 监听那一步（真实接线不断在探测后 return）。
vi.mock('@/utils/webglSupport', () => ({ isWebGLAvailable: () => true }))

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>()
  class StubRenderer {
    setPixelRatio(): void {}
    setSize(): void {}
    setClearColor(): void {}
    dispose(): void {}
    render(): void {}
  }
  return { ...actual, WebGLRenderer: StubRenderer }
})

// 不拉真 GLTFLoader（会去 fetch Mint GLB）：星空与模型都给空壳。
vi.mock('@/utils/astronautModel', () => ({
  buildStarfield: () => ({ traverse(): void {} }),
  disposeAstronautLoader: () => {},
  loadAstronautModel: async () => ({
    group: {
      position: { set(): void {} },
      rotation: { set(): void {} },
      scale: { setScalar(): void {} },
      traverse(): void {}
    },
    procedural: false,
    error: null
  })
}))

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
    const { stageOpacity } = useAstronautFall({
      sectionRef,
      canvasRef,
      progressRef,
      modelSrc: '/models/astronaut/Astronaut.glb'
    })
    return { sectionRef, canvasRef, progressRef, stageOpacity }
  },
  template: `
    <section ref="sectionRef" data-testid="harness-section" style="height: 2340px">
      <canvas ref="canvasRef"></canvas>
      <span ref="progressRef" data-testid="harness-progress">0</span>
      <span data-testid="harness-opacity">{{ stageOpacity }}</span>
    </section>`
})

beforeEach(() => {
  stubBrowserApis()
  // 空壳模型不是真 Object3D，THREE.Scene.add 会打一条警告（测试噪音，与源码无关）。
  vi.spyOn(console, 'error').mockImplementation(() => {})
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function scrollWithRect(rect: { top: number; bottom: number }): Promise<string> {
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
  const text = wrapper.find('[data-testid="harness-opacity"]').text()
  wrapper.unmount()
  return text
}

describe('useAstronautFall — 页底淡影接线回归（第三批 ③）', () => {
  it('滚到底（段底 512px，页脚约 388px）时 stageOpacity 归零', async () => {
    // 旧式此处为 0.138；新式必须为 0。
    expect(await scrollWithRect({ top: -1828, bottom: 512 })).toBe('0')
  })

  it('段中完全可见时 stageOpacity 为 1', async () => {
    expect(await scrollWithRect({ top: -1000, bottom: 1340 })).toBeCloseTo(0.978, 3)
  })

  it('淡出中点 stageOpacity 约 0.5（淡出仍在走，不是开关跳变）', async () => {
    expect(await scrollWithRect({ top: -1215, bottom: 1125 })).toBe('0.5')
  })
})
