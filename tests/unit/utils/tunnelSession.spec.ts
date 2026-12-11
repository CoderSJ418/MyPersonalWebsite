import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createTunnelSession } from '@/utils/tunnelScene'
import type { TunnelMode } from '@/utils/tunnelScene'

/**
 * F-1 回归：createTunnelSession 卸载清理只调 renderer.dispose()，
 * 不调 renderer.forceContextLoss()。
 *
 * forceContextLoss() 是 three 的测试用 API（"Simulates a loss of the
 * WebGL context"），不是清理必需步骤；AboutParticles 那处在 SwiftShader
 * 下同步阻塞主线程 5–18 秒（F-1 探针），隧道这处目前虽快（约 10ms），
 * 同一 API 同一风险，一并删除。Hero / 宇航员只调 dispose()，卸载毫秒级。
 *
 * 本文件用局部 mock 的 WebGLRenderer（其余 three 类保持真实）+ 强制
 * isWebGLAvailable() 为真，走通真正的 WebGL 会话挂载，再在 unmount 时
 * 断言清理行为——不是空断言：若清理仍调 forceContextLoss，
 * forceContextLoss 断言会失败；若挂载根本没走到 WebGL 路径，
 * fakeRenderers 为空、onMode 不会收到 'webgl'，长度与模式断言会失败。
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

vi.mock('@/utils/webglSupport', () => ({
  isWebGLAvailable: () => true
}))

function stubObservers(): void {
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

function makeSession() {
  const section = document.createElement('section')
  const canvas = document.createElement('canvas')
  const progressEl = document.createElement('span')
  section.appendChild(canvas)
  section.appendChild(progressEl)
  document.body.appendChild(section)
  const modes: TunnelMode[] = []
  const session = createTunnelSession({
    section,
    canvas,
    progressEl,
    pixelRatioFor: () => 1,
    particleScale: 1,
    callbacks: {
      onStageOpacity: () => {},
      onMode: (mode) => {
        modes.push(mode)
      },
      onWebglUnavailable: () => {},
      onReducedMotion: () => {}
    }
  })
  return { section, session, modes }
}

beforeEach(() => {
  fakeRenderers.length = 0
  stubObservers()
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('createTunnelSession 卸载清理（F-1 回归）', () => {
  it('走 WebGL 路径挂载后卸载：调 dispose()，不调 forceContextLoss()', () => {
    const { session, modes } = makeSession()
    session.mount()

    // 非空断言：确实走了 WebGL 路径（建了 renderer、模式为 webgl），
    // 而不是静态回退（回退时 renderer 根本不存在，断言无意义）。
    expect(fakeRenderers).toHaveLength(1)
    expect(modes).toContain('webgl')

    session.unmount()

    const renderer = fakeRenderers[0]
    expect(renderer).toBeDefined()
    expect(renderer.dispose).toHaveBeenCalledTimes(1)
    expect(renderer.forceContextLoss).not.toHaveBeenCalled()
  })

  it('卸载后可重建新会话：第二次挂载新建 renderer，同样只 dispose 不 forceContextLoss', () => {
    const first = makeSession()
    first.session.mount()
    first.session.unmount()
    expect(fakeRenderers).toHaveLength(1)

    const second = makeSession()
    second.session.mount()
    expect(fakeRenderers).toHaveLength(2)
    expect(second.modes).toContain('webgl')
    second.session.unmount()

    for (const renderer of fakeRenderers) {
      expect(renderer.dispose).toHaveBeenCalledTimes(1)
      expect(renderer.forceContextLoss).not.toHaveBeenCalled()
    }
  })
})

describe('createTunnelSession 读数同步（P4-I3）', () => {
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

  function scrollTo(section: HTMLElement, progressEl: HTMLSpanElement, top: number): string {
    Object.defineProperty(section, 'offsetHeight', { configurable: true, value: 1980 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
    vi.spyOn(section, 'getBoundingClientRect').mockReturnValue({
      top,
      bottom: top + 1980,
      left: 0,
      right: 1440,
      width: 1440,
      height: 1980,
      x: 0,
      y: top,
      toJSON: () => ({})
    } as DOMRect)
    window.dispatchEvent(new Event('scroll'))
    return progressEl.textContent ?? ''
  }

  it('减少动态：滚动后读数按公式同步（无循环也不恒 0%）', () => {
    mockMatchMedia(true)
    const section = document.createElement('section')
    const canvas = document.createElement('canvas')
    const progressEl = document.createElement('span')
    section.appendChild(canvas)
    section.appendChild(progressEl)
    document.body.appendChild(section)
    const modes: TunnelMode[] = []
    const session = createTunnelSession({
      section,
      canvas,
      progressEl,
      pixelRatioFor: () => 1,
      particleScale: 1,
      callbacks: {
        onStageOpacity: () => {},
        onMode: (mode) => {
          modes.push(mode)
        },
        onWebglUnavailable: () => {},
        onReducedMotion: () => {}
      }
    })
    session.mount()
    expect(modes).toContain('reduced')

    // 公式 progress = (vh − top) / (vh + height)：top −540 → 0.5；top 36 → 0.3。
    expect(scrollTo(section, progressEl, -540)).toBe('50')
    expect(scrollTo(section, progressEl, 36)).toBe('30')
    session.unmount()
  })
})
