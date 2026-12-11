import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createTunnelSession } from '@/utils/tunnelScene'
import type { TunnelMode } from '@/utils/tunnelScene'

/**
 * P4-I3 回归（无 WebGL 档）：静态回退无 rAF 循环写读数，onScroll 曾只在
 * reduced 分支前 return，targetProgress 永不更新，读数恒 0%。
 * 修后：静态模式下 onScroll 直接把读数同步到公式值。
 *
 * 本文件不 mock three：静态路径根本不构造渲染器、不建场景。
 */
vi.mock('@/utils/webglSupport', () => ({
  isWebGLAvailable: () => false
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

beforeEach(() => {
  stubObservers()
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('createTunnelSession 静态回退读数（P4-I3，无 WebGL）', () => {
  it('挂载走 static 模式；滚动后读数按公式同步，不恒 0%', () => {
    const section = document.createElement('section')
    const canvas = document.createElement('canvas')
    const progressEl = document.createElement('span')
    section.appendChild(canvas)
    section.appendChild(progressEl)
    document.body.appendChild(section)
    const modes: TunnelMode[] = []
    let webglUnavailableCalls = 0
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
        onWebglUnavailable: () => {
          webglUnavailableCalls += 1
        },
        onReducedMotion: () => {}
      }
    })
    session.mount()
    expect(modes).toContain('static')
    expect(webglUnavailableCalls).toBe(1)

    Object.defineProperty(section, 'offsetHeight', { configurable: true, value: 1980 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
    const scrollTo = (top: number): string => {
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

    // 公式 progress = (vh − top) / (vh + height)：top −540 → 0.5；top −1116 → 0.7。
    expect(scrollTo(-540)).toBe('50')
    expect(scrollTo(-1116)).toBe('70')
    session.unmount()
  })
})
