import { describe, expect, it, vi, afterEach, type Mock } from 'vitest'
import { nextTick } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'

import HomeHero3D from '@/components/home/HomeHero3D.vue'

// happy-dom 里没有真 WebGL：探测按开关返回、渲染器换成空壳，
// 只为让 onMounted 走到 IO 门控与循环那一步（真实接线不断在探测后 return）。
const webglState = vi.hoisted(() => ({ available: false }))
vi.mock('@/utils/webglSupport', () => ({ isWebGLAvailable: () => webglState.available }))

const renderSpy = vi.hoisted(() => vi.fn())
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>()
  class StubRenderer {
    setPixelRatio(): void {}
    setSize(): void {}
    render = renderSpy
    dispose(): void {}
    // ScreenPaint pass（返工第 4 步）用到的渲染器接口
    setRenderTarget(): void {}
    getClearColor(target: unknown): unknown { return target }
    getClearAlpha(): number { return 1 }
    setClearColor(): void {}
    clear(): void {}
  }
  return { ...actual, WebGLRenderer: StubRenderer }
})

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
  webglState.available = false
  renderSpy.mockClear()
  delete (window as unknown as Record<string, unknown>).__heroDrawCount
  document.querySelectorAll('section[data-hero3d]').forEach((el) => el.remove())
})

/* ---- IO 门控回归：WebGL 路径（mock 渲染器 + mock IO + mock rAF） ---- */

let ioCallback: IntersectionObserverCallback | null = null
let ioInstance: { disconnect: Mock } | null = null
let ioOptions: IntersectionObserverInit | null = null

function triggerIntersecting(value: boolean): void {
  expect(ioCallback).not.toBeNull()
  ioCallback?.(
    [{ isIntersecting: value } as IntersectionObserverEntry],
    ioInstance as unknown as IntersectionObserver
  )
}

async function mountWebglHero(options: { reducedMotion?: boolean } = {}) {
  ioCallback = null
  ioInstance = null
  ioOptions = null
  webglState.available = true
  renderSpy.mockClear()
  const query = {
    matches: options.reducedMotion ?? false,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn()
  } as unknown as MediaQueryList
  vi.spyOn(window, 'matchMedia').mockReturnValue(query)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  )
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      disconnect = vi.fn()
      constructor(callback: IntersectionObserverCallback, init?: IntersectionObserverInit) {
        ioCallback = callback
        ioInstance = this as unknown as { disconnect: Mock }
        ioOptions = init ?? null
      }
      observe(): void {}
      unobserve(): void {}
    }
  )

  const pendingFrames = new Map<number, FrameRequestCallback>()
  let nextFrameId = 0
  let clock = 0
  const rafSpy = vi
    .spyOn(window, 'requestAnimationFrame')
    .mockImplementation((cb: FrameRequestCallback) => {
      nextFrameId += 1
      pendingFrames.set(nextFrameId, cb)
      return nextFrameId
    })
  const cancelSpy = vi
    .spyOn(window, 'cancelAnimationFrame')
    .mockImplementation((id: number) => {
      pendingFrames.delete(id)
    })
  const runOneFrame = (): boolean => {
    const entry = pendingFrames.entries().next().value as
      | [number, FrameRequestCallback]
      | undefined
    if (!entry) return false
    const [id, cb] = entry
    pendingFrames.delete(id)
    clock += 16
    cb(clock)
    return true
  }

  // 挂在一个 <section> 里：startLoop 写 data-hero-intro-start 靠
  // closest('section')，与真实首页结构一致。
  const section = document.createElement('section')
  document.body.appendChild(section)
  const wrapper: VueWrapper = mount(HomeHero3D, { attachTo: section })
  await nextTick()
  await nextTick()
  return { wrapper, section, rafSpy, cancelSpy, pendingFrames, runOneFrame }
}

/** 最近一次 render 收到的 scene 里雕塑组的 rotation.y（真实 three 对象）。 */
const groupRotationY = (): number => {
  // ScreenPaint 后期每帧多次 render（paint/fsScene/扭曲），
  // 找最近一次带雕塑 Group 的场景渲染。
  for (let i = renderSpy.mock.calls.length - 1; i >= 0; i -= 1) {
    const scene = renderSpy.mock.calls[i]?.[0] as
      | { children: Array<{ type: string; rotation: { y: number } }> }
      | undefined
    const group = scene?.children.find((child) => child.type === 'Group')
    if (group) return group.rotation.y
  }
  return NaN
}

const heroDrawCount = (): number | undefined =>
  (window as unknown as { __heroDrawCount?: number }).__heroDrawCount

describe('HomeHero3D 离屏门控（dot 实测问题 ② Hero 版回归）', () => {
  it('初始离屏不调度首帧：入场标记照常写，但 rAF 与渲染均为 0', async () => {
    const { wrapper, section, rafSpy } = await mountWebglHero()
    // 边界根因锁：根顶边内收 1px，否则 Chrome 把底边恰好贴到视口顶边
    //（bottom=0）仍算相交、根本不回调（对照实验 hero-pause-rootmargin.json）。
    expect(ioOptions?.rootMargin).toBe('-1px 0px 0px 0px')
    // 预加载器不存在 → startLoop 已同步跑过（标记已写），但 IO 首报未到，
    // inView 仍为 false，不排首帧。
    expect(section.getAttribute('data-hero-intro-start')).not.toBeNull()
    expect(section.getAttribute('data-hero3d')).toBe('webgl')
    expect(rafSpy).not.toHaveBeenCalled()
    expect(renderSpy).not.toHaveBeenCalled()
    expect(heroDrawCount()).toBeUndefined()
    // IO 首报离屏：仍不调度。
    triggerIntersecting(false)
    await nextTick()
    expect(rafSpy).not.toHaveBeenCalled()
    expect(renderSpy).not.toHaveBeenCalled()
    wrapper.unmount()
    section.remove()
  })

  // 返工第 4 步：ScreenPaint 后期使每帧 renderer.render 6 次
  // （paint+拷贝+模糊×2+场景+扭曲），帧数仍以 heroDrawCount 为准。
  it('进入视口后恢复绘制：一帧渲染一次，尾部续排下一帧', async () => {
    const { wrapper, section, rafSpy, pendingFrames, runOneFrame } = await mountWebglHero()
    triggerIntersecting(true)
    expect(rafSpy).toHaveBeenCalledTimes(1)
    expect(runOneFrame()).toBe(true)
    expect(renderSpy).toHaveBeenCalledTimes(6)
    expect(heroDrawCount()).toBe(1)
    // 循环续排：下一帧已在待处理队列。
    expect(rafSpy).toHaveBeenCalledTimes(2)
    expect(pendingFrames.size).toBe(1)
    wrapper.unmount()
    section.remove()
  })

  it('再次离屏时暂停：待处理帧被取消，之后不再绘制', async () => {
    const { wrapper, section, cancelSpy, pendingFrames, runOneFrame } = await mountWebglHero()
    triggerIntersecting(true)
    expect(runOneFrame()).toBe(true)
    expect(renderSpy).toHaveBeenCalledTimes(6)
    expect(pendingFrames.size).toBe(1)
    triggerIntersecting(false)
    expect(cancelSpy).toHaveBeenCalled()
    expect(pendingFrames.size).toBe(0)
    expect(runOneFrame()).toBe(false)
    expect(renderSpy).toHaveBeenCalledTimes(6)
    expect(heroDrawCount()).toBe(1)
    wrapper.unmount()
    section.remove()
  })

  it('恢复后姿态不跳变：从暂停时的姿态继续，不重置到初姿', async () => {
    const { wrapper, section, runOneFrame } = await mountWebglHero()
    triggerIntersecting(true)
    for (let i = 0; i < 60; i++) expect(runOneFrame()).toBe(true)
    expect(renderSpy).toHaveBeenCalledTimes(360)
    const pausedRotationY = groupRotationY()
    // 60 帧闲置自转已把初姿 0.4 推到约 0.448。
    expect(pausedRotationY).toBeGreaterThan(0.44)
    triggerIntersecting(false)
    expect(runOneFrame()).toBe(false)
    triggerIntersecting(true)
    expect(runOneFrame()).toBe(true)
    expect(renderSpy).toHaveBeenCalledTimes(366)
    expect(heroDrawCount()).toBe(61)
    const resumedRotationY = groupRotationY()
    // 继续向前、只进一帧的量（0.05 rad/s × 0.016s ≈ 0.0008），不是重置回 0.4。
    expect(resumedRotationY).toBeGreaterThan(pausedRotationY)
    expect(resumedRotationY - pausedRotationY).toBeLessThan(0.01)
    wrapper.unmount()
    section.remove()
  })

  it('减少动态仍为单帧：IO 门控不介入，不排循环帧', async () => {
    const { wrapper, section, rafSpy } = await mountWebglHero({ reducedMotion: true })
    expect(section.getAttribute('data-hero3d')).toBe('reduced')
    // 单帧终姿渲染一次（onMounted 内直接 render），循环从未启动。
    expect(renderSpy).toHaveBeenCalledTimes(1)
    expect(rafSpy).not.toHaveBeenCalled()
    // reduced 模式在 IO 观察器创建前 return，观察器根本不存在。
    expect(ioCallback).toBeNull()
    expect(heroDrawCount()).toBeUndefined()
    wrapper.unmount()
    section.remove()
  })

  it('滚动快路径：滚出视口时立即取消待处理帧，不等 IO 投递；恢复仍由 IO 说了算', async () => {
    const { wrapper, section, cancelSpy, pendingFrames, runOneFrame } = await mountWebglHero()
    triggerIntersecting(true)
    expect(runOneFrame()).toBe(true)
    expect(renderSpy).toHaveBeenCalledTimes(6)
    expect(pendingFrames.size).toBe(1)
    // happy-dom 无布局，getBoundingClientRect 全 0，bottom=0 恒满足“出视口”
    // 条件，正好覆盖“滚出时取消”分支；真实浏览器里按实际矩形判定。
    window.dispatchEvent(new Event('scroll'))
    expect(cancelSpy).toHaveBeenCalled()
    expect(pendingFrames.size).toBe(0)
    expect(runOneFrame()).toBe(false)
    expect(renderSpy).toHaveBeenCalledTimes(6)
    // 恢复调度的权威仍是 IO：再报进入视口，循环续上。
    triggerIntersecting(true)
    expect(runOneFrame()).toBe(true)
    expect(renderSpy).toHaveBeenCalledTimes(12)
    wrapper.unmount()
    section.remove()
  })

  it('卸载时断开 IO 观察器并取消待处理帧', async () => {
    const { wrapper, section, pendingFrames } = await mountWebglHero()
    triggerIntersecting(true)
    expect(pendingFrames.size).toBe(1)
    wrapper.unmount()
    expect(ioInstance?.disconnect).toHaveBeenCalled()
    expect(pendingFrames.size).toBe(0)
    section.remove()
  })
})

describe('HomeHero3D 无 WebGL 回退（dot 实测问题 ③ 回归）', () => {
  it('探测失败时走静态回退：水晶 SVG 可见、canvas 隐藏，且不输出 THREE context 错误', async () => {
    stubBrowserApis()
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const wrapper = mount(HomeHero3D, { attachTo: document.body })
    await nextTick()
    await nextTick()
    // 静态回退可见（CSS/SVG 雕塑轮廓），canvas 被 v-show 隐藏。
    expect(wrapper.find('svg[aria-label="主环嵌合切面核心轮廓"]').exists()).toBe(true)
    // 封面重做静态 SVG 同步新雕塑：主环 + 切面核心多边形 + 暖色端珠。
    expect(wrapper.find('svg linearGradient').exists()).toBe(true)
    expect(wrapper.find('svg circle[stroke="#1E40AF"]').exists()).toBe(true)
    expect(wrapper.find('svg polygon').exists()).toBe(true)
    expect(wrapper.find('svg circle[fill="#E8915A"]').exists()).toBe(true)
    expect(wrapper.find('canvas').isVisible()).toBe(false)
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
