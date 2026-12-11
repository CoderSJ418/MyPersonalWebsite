import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'

import AboutParticles from '@/components/home/AboutParticles.vue'

/**
 * F-1 回归：AboutParticles 卸载清理只调 renderer.dispose()，
 * 不调 renderer.forceContextLoss()。
 *
 * forceContextLoss() 是 three 的测试用 API（"Simulates a loss of the
 * WebGL context"），不是清理必需步骤；在 SwiftShader 下它同步阻塞主线程
 * 5–18 秒（F-1 探针：三次 profile 占采样自耗时 66.5%/81.3%/79.2%），
 * 首页底部离场时正好撞上它。删掉后卸载只剩 dispose()，与 Hero / 宇航员
 * 的清理路径一致（毫秒级）。
 *
 * 本文件用局部 mock 的 WebGLRenderer（其余 three 类保持真实）走通真正的
 * WebGL 挂载路径，再在 unmount 时断言清理行为——不是空断言：
 * 若清理仍调 forceContextLoss，forceContextLoss 断言会失败；
 * 若挂载根本没走到 WebGL 路径，fakeRenderers 为空、canvas 不可见，
 * 长度断言与可见性断言会失败。
 */
const fakeRenderers = vi.hoisted(
  () =>
    [] as Array<{
      dispose: ReturnType<typeof vi.fn>
      forceContextLoss: ReturnType<typeof vi.fn>
      render: ReturnType<typeof vi.fn>
      getContext: ReturnType<typeof vi.fn>
      setPixelRatio: ReturnType<typeof vi.fn>
      setSize: ReturnType<typeof vi.fn>
    }>
)

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>()
  class FakeWebGLRenderer {
    dispose: ReturnType<typeof vi.fn>
    forceContextLoss: ReturnType<typeof vi.fn>
    render: ReturnType<typeof vi.fn>
    getContext: ReturnType<typeof vi.fn>
    setPixelRatio: ReturnType<typeof vi.fn>
    setSize: ReturnType<typeof vi.fn>

    constructor(_options?: unknown) {
      this.dispose = vi.fn()
      this.forceContextLoss = vi.fn()
      this.render = vi.fn()
      this.getContext = vi.fn(() => ({}))
      this.setPixelRatio = vi.fn()
      this.setSize = vi.fn()
      fakeRenderers.push(this)
    }
    // ScreenPaint pass（返工第 4 步）用到的渲染器接口
    setRenderTarget(): void {}
    getClearColor(target: unknown): unknown { return target }
    getClearAlpha(): number { return 1 }
    setClearColor(): void {}
    clear(): void {}
  }
  return {
    ...actual,
    WebGLRenderer: FakeWebGLRenderer as unknown as typeof actual.WebGLRenderer
  }
})

const origGetContext = HTMLCanvasElement.prototype.getContext

beforeEach(() => {
  fakeRenderers.length = 0
  // 探针 canvas 拿到假 context → webglAvailable() 为真，走 WebGL 挂载路径。
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({})) as never
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  )
})

afterEach(() => {
  HTMLCanvasElement.prototype.getContext = origGetContext
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('about particles 卸载清理（F-1 回归）', () => {
  it('走 WebGL 路径挂载后卸载：调 dispose()，不调 forceContextLoss()', async () => {
    const wrapper = mount(AboutParticles, { attachTo: document.body })
    await nextTick()
    await nextTick()

    // 非空断言：确实走了 WebGL 路径（建了 renderer、canvas 可见），
    // 而不是静态回退（回退时 renderer 根本不存在，断言无意义）。
    expect(fakeRenderers).toHaveLength(1)
    expect(wrapper.find('canvas').isVisible()).toBe(true)

    wrapper.unmount()

    const renderer = fakeRenderers[0]
    expect(renderer).toBeDefined()
    expect(renderer.dispose).toHaveBeenCalledTimes(1)
    expect(renderer.forceContextLoss).not.toHaveBeenCalled()
  })

  it('卸载后可重新挂载：第二次挂载新建 renderer，同样只 dispose 不 forceContextLoss', async () => {
    const first = mount(AboutParticles, { attachTo: document.body })
    await nextTick()
    await nextTick()
    first.unmount()
    expect(fakeRenderers).toHaveLength(1)

    const second = mount(AboutParticles, { attachTo: document.body })
    await nextTick()
    await nextTick()
    expect(fakeRenderers).toHaveLength(2)
    expect(second.find('canvas').isVisible()).toBe(true)
    second.unmount()

    for (const renderer of fakeRenderers) {
      expect(renderer.dispose).toHaveBeenCalledTimes(1)
      expect(renderer.forceContextLoss).not.toHaveBeenCalled()
    }
  })
})
