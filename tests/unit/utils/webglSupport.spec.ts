import { describe, expect, it, vi, afterEach } from 'vitest'

import { isWebGLAvailable } from '@/utils/webglSupport'

afterEach(() => {
  vi.restoreAllMocks()
})

function stubGetContext(webgl2: unknown, webgl: unknown): void {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    ((type: string) => (type === 'webgl2' ? webgl2 : webgl)) as unknown as typeof HTMLCanvasElement.prototype.getContext
  )
}

describe('isWebGLAvailable — 先探后建（dot 实测问题 ③）', () => {
  it('无 WebGL 时返回 false（happy-dom 默认：两种 context 均为 null）', () => {
    expect(isWebGLAvailable()).toBe(false)
  })

  it('webgl2 可用时返回 true', () => {
    stubGetContext({}, null)
    expect(isWebGLAvailable()).toBe(true)
  })

  it('仅 webgl 可用时返回 true', () => {
    stubGetContext(null, {})
    expect(isWebGLAvailable()).toBe(true)
  })

  it('两种都不可用时返回 false', () => {
    stubGetContext(null, null)
    expect(isWebGLAvailable()).toBe(false)
  })
})
