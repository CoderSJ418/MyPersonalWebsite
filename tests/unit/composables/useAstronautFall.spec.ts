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
    setRenderTarget(): void {}
    getRenderTarget(): null { return null }
    clearDepth(): void {}
    autoClear = true
    dispose(): void {}
    render(): void {}
  }
  return { ...actual, WebGLRenderer: StubRenderer }
})

// 不拉真 .buf 加载层（会去 fetch 复刻版资产）：rig 给 null，模型给空壳。
vi.mock('@/utils/astronautModel', () => ({
  BONE_COUNT: 53,
  REPLICA_PART_IDS: ['helmet', 'helmet_glass', 'glove_shoes', 'wearpack', 'card'],
  loadReplicaAstronaut: async () => ({
    rig: null,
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

let ioCallback: ((entries: unknown[]) => void) | null = null
// 手动建 context 的调用记录（过曝修复回归断言：alpha 必须为 false）
let contextCalls: unknown[][] = []

function stubBrowserApis(reducedMotion = false): void {
  const query = {
    matches: reducedMotion,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn()
  } as unknown as MediaQueryList
  vi.spyOn(window, 'matchMedia').mockReturnValue(query)
  // happy-dom 无真 WebGL context：桩成空对象，让 onMounted 走渲染器路径
  // （WebGLRenderer 已换空壳，不真用 context）。
  contextCalls = []
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    ((...args: unknown[]) => {
      contextCalls.push(args)
      return {}
    }) as typeof HTMLCanvasElement.prototype.getContext
  )
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: unknown[]) => void) {
        ioCallback = callback
      }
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
  const clip = wrapper.find('[data-testid="harness-clip"]').text()
  wrapper.unmount()
  return { opacity: text, clip }
}

describe('useAstronautFall — 页底淡影接线回归（第三批 ③）', () => {
  it('v4 白条延迟：wait 初段 clip 仍为 0（挥手停留），深入 wait 后才压缩且舞台不整面淡出', async () => {
    // v4 图六/七：astronautDrop +1.5vh 挥手停留、白条压缩延迟到
    // waitRatio 0.3 后 smoothstep 展开。harness 为微缩几何（段高
    // 2340px），+1.5vh 在微缩下占比失真、wait 起点被推过旧段尾点，
    // 故用更深滚动点等价真实 wait ratio（真实 4200vh 跑道下段底
    // waitRatio=1、clip=50，见 verify 截图 % 读数）。
    const early = await scrollWithRect({ top: -3000, bottom: -660 })
    expect(early.opacity).toBe('1')
    expect(Number(early.clip)).toBe(0)
    const deep = await scrollWithRect({ top: -6000, bottom: -3660 })
    expect(deep.opacity).toBe('1')
    expect(Number(deep.clip)).toBeGreaterThan(0)
    expect(Number(deep.clip)).toBeLessThan(50)
  })

  it('段中完全可见时 stageOpacity 为 1', async () => {
    expect((await scrollWithRect({ top: -1000, bottom: 1340 })).opacity).toBe('1')
  })

  it('v5 洗灰修复：drop/wait 区舞台不退出淡出，淡出中点仍为 1（退出靠白条 clip）', async () => {
    expect((await scrollWithRect({ top: -1215, bottom: 1125 })).opacity).toBe('1')
  })
})

describe('useAstronautFall — 画布 context alpha:false（过曝修复回归）', () => {
  it('手动以 alpha:false 建 webgl2 context（three 的 alpha 参数不决定 context alpha）', async () => {
    const wrapper = mount(Harness, { attachTo: document.body })
    await nextTick()
    await nextTick()
    // fragWhite 的 alpha 掩码 0.01 若遇 alpha:true 画布，会把 overlay
    // 宇航员按 1% 合成到舞台白底成纯白剪影（96% 过曝根因）。
    expect(contextCalls).toContainEqual([
      'webgl2',
      { alpha: false, antialias: true, premultipliedAlpha: false }
    ])
    wrapper.unmount()
  })

  it('getContext 返回 null 时走无 WebGL 降级（提示 + 读数恒 0），不抛错', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      (() => null) as typeof HTMLCanvasElement.prototype.getContext
    )
    const wrapper = mount(Harness, { attachTo: document.body })
    await nextTick()
    await nextTick()
    expect(wrapper.find('[data-testid="harness-webgl-unavailable"]').text()).toBe('true')
    expect(wrapper.find('[data-testid="harness-progress"]').text()).toBe('0')
    wrapper.unmount()
  })
})

describe('useAstronautFall — 减少动态读数恒 50', () => {
  it('减少动态时进入视口后读数恒 50，滚动不改变', async () => {
    stubBrowserApis(true)
    // rAF 同步执行：RM 分支只渲染一帧、不再续排，同步回调即可断言。
    vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => {
      callback(0)
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const wrapper = mount(Harness, { attachTo: document.body })
    await nextTick()
    await nextTick()
    const rect = {
      top: -500,
      bottom: 1840,
      left: 0,
      right: 1440,
      width: 1440,
      height: 2340,
      x: 0,
      y: -500,
      toJSON: () => ({})
    } as DOMRect
    ioCallback?.([{ isIntersecting: true, boundingClientRect: rect }])
    await nextTick()
    expect(wrapper.find('[data-testid="harness-progress"]').text()).toBe('50')
    window.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(wrapper.find('[data-testid="harness-progress"]').text()).toBe('50')
    wrapper.unmount()
  })
})
