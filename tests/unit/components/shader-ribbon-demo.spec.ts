import { describe, expect, it, vi, afterEach, type Mock } from 'vitest'
import { nextTick } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'

import ShaderRibbonDemo from '@/views/Lab/demos/ShaderRibbonDemo.vue'

let ioCallback: IntersectionObserverCallback | null = null
let ioInstance: { disconnect: Mock } | null = null

function mockMatchMedia(): void {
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
}

function triggerIntersecting(value: boolean): void {
  expect(ioCallback).not.toBeNull()
  ioCallback?.(
    [{ isIntersecting: value } as IntersectionObserverEntry],
    ioInstance as unknown as IntersectionObserver
  )
}

async function mountDemo() {
  ioCallback = null
  ioInstance = null
  mockMatchMedia()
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
      constructor(callback: IntersectionObserverCallback) {
        ioCallback = callback
        ioInstance = this as unknown as { disconnect: Mock }
      }
      observe(): void {}
      unobserve(): void {}
    }
  )

  const drawArraysSpy = vi.fn()
  const fakeGl = {
    VERTEX_SHADER: 35633,
    FRAGMENT_SHADER: 35632,
    COMPILE_STATUS: 35713,
    LINK_STATUS: 35714,
    ARRAY_BUFFER: 34962,
    STATIC_DRAW: 35044,
    FLOAT: 5126,
    TRIANGLE_STRIP: 5,
    createShader: () => ({}),
    shaderSource: () => {},
    compileShader: () => {},
    deleteShader: () => {},
    getShaderParameter: () => true,
    createProgram: () => ({}),
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: () => true,
    useProgram: () => {},
    createBuffer: () => ({}),
    bindBuffer: () => {},
    bufferData: () => {},
    getAttribLocation: () => 0,
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    getUniformLocation: () => ({}),
    uniform1f: () => {},
    uniform2f: () => {},
    viewport: () => {},
    drawArrays: drawArraysSpy
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    (() => fakeGl) as unknown as typeof HTMLCanvasElement.prototype.getContext
  )

  const pendingFrames = new Map<number, FrameRequestCallback>()
  let nextFrameId = 0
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
  const runOneFrame = (time = 16): boolean => {
    const entry = pendingFrames.entries().next().value as
      | [number, FrameRequestCallback]
      | undefined
    if (!entry) return false
    const [id, cb] = entry
    pendingFrames.delete(id)
    cb(time)
    return true
  }

  const wrapper: VueWrapper = mount(ShaderRibbonDemo, { attachTo: document.body })
  await nextTick()
  await nextTick()
  return { wrapper, drawArraysSpy, rafSpy, cancelSpy, pendingFrames, runOneFrame }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('ShaderRibbonDemo 离屏门控（dot 实测问题 ② 回归）', () => {
  it('离屏时不绘制：IO 报未进入视口，rAF 与 drawArrays 均为 0', async () => {
    const { wrapper, drawArraysSpy, rafSpy } = await mountDemo()
    // 模拟首页首屏：这块在 y≈1726、完全离屏。IO 初始回调即报 false。
    triggerIntersecting(false)
    await nextTick()
    expect(rafSpy).not.toHaveBeenCalled()
    expect(drawArraysSpy).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('进入视口后恢复绘制：一帧绘制一次，尾部续排下一帧', async () => {
    const { wrapper, drawArraysSpy, rafSpy, pendingFrames, runOneFrame } = await mountDemo()
    triggerIntersecting(false)
    triggerIntersecting(true)
    expect(rafSpy).toHaveBeenCalledTimes(1)
    expect(runOneFrame()).toBe(true)
    expect(drawArraysSpy).toHaveBeenCalledTimes(1)
    // 循环续排：下一帧已在待处理队列。
    expect(rafSpy).toHaveBeenCalledTimes(2)
    expect(pendingFrames.size).toBe(1)
    wrapper.unmount()
  })

  it('再次离屏时暂停：待处理帧被取消，之后不再绘制', async () => {
    const { wrapper, drawArraysSpy, cancelSpy, pendingFrames, runOneFrame } = await mountDemo()
    triggerIntersecting(true)
    expect(runOneFrame()).toBe(true)
    expect(drawArraysSpy).toHaveBeenCalledTimes(1)
    expect(pendingFrames.size).toBe(1)
    triggerIntersecting(false)
    expect(cancelSpy).toHaveBeenCalled()
    expect(pendingFrames.size).toBe(0)
    expect(runOneFrame()).toBe(false)
    expect(drawArraysSpy).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('卸载时断开观察器并取消待处理帧', async () => {
    const { wrapper, pendingFrames } = await mountDemo()
    triggerIntersecting(true)
    expect(pendingFrames.size).toBe(1)
    wrapper.unmount()
    expect(ioInstance?.disconnect).toHaveBeenCalled()
    expect(pendingFrames.size).toBe(0)
  })
})
