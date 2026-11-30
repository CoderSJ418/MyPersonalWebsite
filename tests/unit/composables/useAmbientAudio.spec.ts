import { defineComponent, h, nextTick } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AMBIENT_AUDIO_FADE_SECONDS,
  AMBIENT_AUDIO_STORAGE_KEY,
  AMBIENT_PRESETS,
  createNoiseBuffer,
  isAmbientAudioSupported,
  readStoredAmbientPreference,
  resolveAmbientScene,
  rampAudioParamTo,
  useAmbientAudio,
  writeStoredAmbientPreference,
  type UseAmbientAudioReturn
} from '@/composables/useAmbientAudio'

/* ── mock WebAudio：happy-dom 没有 AudioContext，全部节点用 mock ── */

function createMockAudioParam(initialValue = 0) {
  const param = {
    value: initialValue,
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn((value: number) => {
      param.value = value
    }),
    linearRampToValueAtTime: vi.fn((value: number) => {
      param.value = value
    })
  }
  return param
}

type MockAudioParam = ReturnType<typeof createMockAudioParam>

function createMockAudioNode() {
  return { connect: vi.fn(), disconnect: vi.fn() }
}

interface MockGainNode {
  gain: MockAudioParam
  connect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
}

interface MockOscillatorNode {
  type: string
  frequency: MockAudioParam
  detune: MockAudioParam
  connect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
}

interface MockFilterNode {
  type: string
  frequency: MockAudioParam
  Q: MockAudioParam
  connect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
}

interface MockBufferSourceNode {
  buffer: AudioBuffer | null
  loop: boolean
  connect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
}

const createdContexts: Array<MockAudioContext> = []

class MockAudioContext {
  currentTime = 0
  state: 'suspended' | 'running' | 'closed' = 'suspended'
  sampleRate = 44100
  destination = createMockAudioNode()
  createdGains: Array<MockGainNode> = []
  createdOscillators: Array<MockOscillatorNode> = []
  createdFilters: Array<MockFilterNode> = []
  createdSources: Array<MockBufferSourceNode> = []
  resume = vi.fn(async () => {
    this.state = 'running'
  })
  suspend = vi.fn(async () => {
    this.state = 'suspended'
  })
  close = vi.fn(async () => {
    this.state = 'closed'
  })

  constructor() {
    createdContexts.push(this)
  }

  createGain(): MockGainNode {
    const node: MockGainNode = { ...createMockAudioNode(), gain: createMockAudioParam(0) }
    this.createdGains.push(node)
    return node
  }

  createOscillator(): MockOscillatorNode {
    const node: MockOscillatorNode = {
      ...createMockAudioNode(),
      type: 'sine',
      frequency: createMockAudioParam(0),
      detune: createMockAudioParam(0),
      start: vi.fn(),
      stop: vi.fn()
    }
    this.createdOscillators.push(node)
    return node
  }

  createBiquadFilter(): MockFilterNode {
    const node: MockFilterNode = {
      ...createMockAudioNode(),
      type: 'lowpass',
      frequency: createMockAudioParam(0),
      Q: createMockAudioParam(0)
    }
    this.createdFilters.push(node)
    return node
  }

  createBufferSource(): MockBufferSourceNode {
    const node: MockBufferSourceNode = {
      ...createMockAudioNode(),
      buffer: null,
      loop: false,
      start: vi.fn(),
      stop: vi.fn()
    }
    this.createdSources.push(node)
    return node
  }

  createBuffer(_channels: number, length: number, sampleRate: number): AudioBuffer {
    const data = new Float32Array(length)
    return {
      getChannelData: () => data,
      length,
      numberOfChannels: 1,
      sampleRate,
      duration: length / sampleRate
    } as unknown as AudioBuffer
  }
}

/* ── mock IntersectionObserver：happy-dom 没有，回调由测试手动触发 ── */

const observerInstances: Array<MockIntersectionObserver> = []

class MockIntersectionObserver {
  callback: IntersectionObserverCallback
  observe = vi.fn()
  unobserve = vi.fn()
  disconnect = vi.fn()

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback
    observerInstances.push(this)
  }

  trigger(entries: Array<{ target: Element; isIntersecting: boolean }>): void {
    const full = entries.map(
      (entry) =>
        ({
          ...entry,
          boundingClientRect: {} as DOMRectReadOnly,
          intersectionRatio: entry.isIntersecting ? 1 : 0,
          intersectionRect: {} as DOMRectReadOnly,
          isIntersecting: entry.isIntersecting,
          rootBounds: null,
          target: entry.target,
          time: 0
        }) as IntersectionObserverEntry
    )
    this.callback(full, this as unknown as IntersectionObserver)
  }
}

function installAudioContextMock(): void {
  ;(window as unknown as { AudioContext: unknown }).AudioContext = MockAudioContext
  ;(window as unknown as { IntersectionObserver: unknown }).IntersectionObserver =
    MockIntersectionObserver
}

function removeAudioContextMock(): void {
  delete (window as unknown as { AudioContext?: unknown }).AudioContext
  delete (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver
}

function mountComposable(): { wrapper: VueWrapper; audio: UseAmbientAudioReturn } {
  let exposed: UseAmbientAudioReturn | undefined
  const TestComponent = defineComponent({
    setup() {
      exposed = useAmbientAudio()
      return () => h('div')
    }
  })
  const wrapper = mount(TestComponent)
  if (exposed === undefined) throw new Error('useAmbientAudio 未挂载')
  return { wrapper, audio: exposed }
}

beforeEach(() => {
  createdContexts.length = 0
  observerInstances.length = 0
  window.localStorage.removeItem(AMBIENT_AUDIO_STORAGE_KEY)
})

afterEach(() => {
  removeAudioContextMock()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('resolveAmbientScene — 可见性 → 场景', () => {
  it('两段都不见时回 idle', () => {
    expect(resolveAmbientScene({ tunnel: false, astronaut: false })).toBe('idle')
  })

  it('只在隧道段时为 tunnel', () => {
    expect(resolveAmbientScene({ tunnel: true, astronaut: false })).toBe('tunnel')
  })

  it('只在宇航员段时为 astronaut', () => {
    expect(resolveAmbientScene({ tunnel: false, astronaut: true })).toBe('astronaut')
  })

  it('两段同时可见时隧道优先，不在交界处来回跳', () => {
    expect(resolveAmbientScene({ tunnel: true, astronaut: true })).toBe('tunnel')
  })
})

describe('AMBIENT_PRESETS — 三段预设（自定，替代）', () => {
  it('idle 用 55Hz / 82.5Hz 纯五度 drone', () => {
    expect(AMBIENT_PRESETS.idle.droneFreqAHz).toBe(55)
    expect(AMBIENT_PRESETS.idle.droneFreqBHz).toBe(82.5)
  })

  it('隧道段比 idle 亮：风声带通 900Hz > 400Hz，风声增益更大', () => {
    expect(AMBIENT_PRESETS.tunnel.windBandHz).toBe(900)
    expect(AMBIENT_PRESETS.tunnel.windBandHz).toBeGreaterThan(AMBIENT_PRESETS.idle.windBandHz)
    expect(AMBIENT_PRESETS.tunnel.windGain).toBeGreaterThan(AMBIENT_PRESETS.idle.windGain)
  })

  it('宇航员段比 idle 深沉：drone 更低、低通 280Hz < 400Hz、风声更轻', () => {
    expect(AMBIENT_PRESETS.astronaut.droneFreqAHz).toBe(49)
    expect(AMBIENT_PRESETS.astronaut.droneFreqBHz).toBe(73.42)
    expect(AMBIENT_PRESETS.astronaut.lowpassHz).toBe(280)
    expect(AMBIENT_PRESETS.astronaut.lowpassHz).toBeLessThan(AMBIENT_PRESETS.idle.lowpassHz)
    expect(AMBIENT_PRESETS.astronaut.windGain).toBeLessThan(AMBIENT_PRESETS.idle.windGain)
  })

  it('音量克制：全部增益 ≤ 0.04', () => {
    for (const preset of Object.values(AMBIENT_PRESETS)) {
      expect(preset.droneGain).toBeLessThanOrEqual(0.04)
      expect(preset.windGain).toBeLessThanOrEqual(0.04)
    }
  })

  it('淡入约 1s', () => {
    expect(AMBIENT_AUDIO_FADE_SECONDS).toBe(1)
  })
})

describe('持久化偏好 — localStorage 键处理', () => {
  it('只有存了 "1" 才算开', () => {
    const storage = { getItem: vi.fn().mockReturnValue('1') }
    expect(readStoredAmbientPreference(storage)).toBe(true)
    expect(storage.getItem).toHaveBeenCalledWith(AMBIENT_AUDIO_STORAGE_KEY)
  })

  it('无键 / "0" / 其它值一律关', () => {
    expect(readStoredAmbientPreference({ getItem: () => null })).toBe(false)
    expect(readStoredAmbientPreference({ getItem: () => '0' })).toBe(false)
    expect(readStoredAmbientPreference({ getItem: () => 'true' })).toBe(false)
    expect(readStoredAmbientPreference(null)).toBe(false)
    expect(readStoredAmbientPreference(undefined)).toBe(false)
  })

  it('读写抛错时不抛、默认关（隐私模式 localStorage 可能抛错）', () => {
    const throwingGet = {
      getItem: () => {
        throw new Error('denied')
      }
    }
    expect(readStoredAmbientPreference(throwingGet)).toBe(false)
    const throwingSet = {
      setItem: () => {
        throw new Error('denied')
      }
    }
    expect(() => writeStoredAmbientPreference(throwingSet, true)).not.toThrow()
  })

  it('写偏好：开存 "1"，关存 "0"', () => {
    const storage = { setItem: vi.fn() }
    writeStoredAmbientPreference(storage, true)
    expect(storage.setItem).toHaveBeenCalledWith(AMBIENT_AUDIO_STORAGE_KEY, '1')
    writeStoredAmbientPreference(storage, false)
    expect(storage.setItem).toHaveBeenCalledWith(AMBIENT_AUDIO_STORAGE_KEY, '0')
  })
})

describe('rampAudioParamTo — 增益淡入淡出计算', () => {
  it('淡入：取消旧排程、定住当前值、线性 ramp 到目标', () => {
    const param = createMockAudioParam(0.2)
    rampAudioParamTo(param as unknown as AudioParam, 1, 1, 10)
    expect(param.cancelScheduledValues).toHaveBeenCalledWith(10)
    expect(param.setValueAtTime).toHaveBeenCalledWith(0.2, 10)
    expect(param.linearRampToValueAtTime).toHaveBeenCalledWith(1, 11)
  })

  it('目标为 0 也能 ramp（指数 ramp 不接受 0，所以用线性）', () => {
    const param = createMockAudioParam(1)
    rampAudioParamTo(param as unknown as AudioParam, 0, 1, 5)
    expect(param.linearRampToValueAtTime).toHaveBeenCalledWith(0, 6)
  })

  it('duration <= 0 时直接定值，不排 ramp', () => {
    const param = createMockAudioParam(0.5)
    rampAudioParamTo(param as unknown as AudioParam, 0.8, 0, 3)
    expect(param.setValueAtTime).toHaveBeenCalledWith(0.8, 3)
    expect(param.linearRampToValueAtTime).not.toHaveBeenCalled()
  })
})

describe('createNoiseBuffer — 风声声源', () => {
  it('长度 = 采样率 × 秒数，值域在 [-1, 1]', () => {
    const context = new MockAudioContext() as unknown as AudioContext
    const buffer = createNoiseBuffer(context, 2)
    expect(buffer.length).toBe(44100 * 2)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) {
      expect(data[i]).toBeGreaterThanOrEqual(-1)
      expect(data[i]).toBeLessThanOrEqual(1)
    }
  })
})

describe('isAmbientAudioSupported — 环境 guard', () => {
  it('没有 AudioContext 时为 false（happy-dom 默认）', () => {
    expect(isAmbientAudioSupported()).toBe(false)
  })

  it('有 AudioContext 时为 true', () => {
    installAudioContextMock()
    expect(isAmbientAudioSupported()).toBe(true)
  })
})

describe('useAmbientAudio — 开关逻辑（mock AudioContext）', () => {
  it('默认关闭：无存储时 enabled 为 false，挂载不创建 AudioContext', async () => {
    installAudioContextMock()
    const { wrapper } = mountComposable()
    await nextTick()
    expect(createdContexts).toHaveLength(0)
    wrapper.unmount()
  })

  it('存了“开”也不在挂载时创建：等第一次 pointerdown 手势才启动', async () => {
    installAudioContextMock()
    window.localStorage.setItem(AMBIENT_AUDIO_STORAGE_KEY, '1')
    const { wrapper, audio } = mountComposable()
    await nextTick()
    expect(audio.enabled.value).toBe(true)
    expect(createdContexts).toHaveLength(0)
    window.dispatchEvent(new Event('pointerdown'))
    await nextTick()
    expect(createdContexts).toHaveLength(1)
    expect(createdContexts[0]?.resume).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('点开开关：创建 1 个 context，建图、起振、主增益淡入到 1', async () => {
    installAudioContextMock()
    const { wrapper, audio } = mountComposable()
    await nextTick()
    audio.toggle()
    await nextTick()
    expect(audio.enabled.value).toBe(true)
    expect(createdContexts).toHaveLength(1)
    const context = createdContexts[0]
    expect(context).toBeDefined()
    if (context === undefined) throw new Error('mock context 未创建')
    // 主增益（第一个 gain 节点）淡入到 1
    expect(context.createdGains[0]?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(1, 1)
    // 两路 drone 振荡器 + 噪声源都已启动
    expect(context.createdOscillators).toHaveLength(2)
    for (const osc of context.createdOscillators) {
      expect(osc.start).toHaveBeenCalled()
    }
    expect(context.createdSources).toHaveLength(1)
    expect(context.createdSources[0]?.start).toHaveBeenCalled()
    expect(context.createdSources[0]?.loop).toBe(true)
    // 失谐 ±4 音分
    expect(context.createdOscillators[0]?.detune.value).toBe(-4)
    expect(context.createdOscillators[1]?.detune.value).toBe(4)
    wrapper.unmount()
  })

  it('再点关：主增益淡出到 0，1s 后 suspend', async () => {
    vi.useFakeTimers()
    installAudioContextMock()
    const { wrapper, audio } = mountComposable()
    await nextTick()
    audio.toggle()
    await nextTick()
    const context = createdContexts[0]
    expect(context).toBeDefined()
    if (context === undefined) throw new Error('mock context 未创建')
    audio.toggle()
    await nextTick()
    expect(audio.enabled.value).toBe(false)
    expect(context.createdGains[0]?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 1)
    expect(context.suspend).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(context.suspend).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('无 AudioContext 时点开关不抛错、不创建，状态仍翻转并持久化', async () => {
    const { wrapper, audio } = mountComposable()
    await nextTick()
    expect(audio.audioSupported).toBe(false)
    expect(() => audio.toggle()).not.toThrow()
    expect(audio.enabled.value).toBe(true)
    expect(window.localStorage.getItem(AMBIENT_AUDIO_STORAGE_KEY)).toBe('1')
    expect(createdContexts).toHaveLength(0)
    wrapper.unmount()
  })

  it('卸载时关闭 context', async () => {
    installAudioContextMock()
    const { wrapper, audio } = mountComposable()
    await nextTick()
    audio.toggle()
    await nextTick()
    const context = createdContexts[0]
    wrapper.unmount()
    expect(context?.close).toHaveBeenCalled()
  })

  it('页面隐藏时 suspend、回到可见时 resume（只在开启后）', async () => {
    installAudioContextMock()
    const { wrapper, audio } = mountComposable()
    await nextTick()
    audio.toggle()
    await nextTick()
    const context = createdContexts[0]
    expect(context).toBeDefined()
    if (context === undefined) throw new Error('mock context 未创建')
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(context.suspend).toHaveBeenCalledTimes(1)
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    // resume 在启动时调过 1 次，可见恢复再调 1 次
    expect(context.resume).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('场景切换：进入隧道段切 tunnel 预设，离开回 idle', async () => {
    installAudioContextMock()
    const tunnelSection = document.createElement('section')
    tunnelSection.setAttribute('data-testid', 'tunnel-section')
    document.body.appendChild(tunnelSection)
    const astronautSection = document.createElement('section')
    astronautSection.setAttribute('data-testid', 'astronaut-section')
    document.body.appendChild(astronautSection)
    try {
      const { wrapper, audio } = mountComposable()
      await nextTick()
      audio.toggle()
      await nextTick()
      const context = createdContexts[0]
      expect(context).toBeDefined()
      if (context === undefined) throw new Error('mock context 未创建')
      expect(observerInstances).toHaveLength(1)
      const observer = observerInstances[0]
      expect(observer).toBeDefined()
      if (observer === undefined) throw new Error('mock observer 未创建')

      observer.trigger([{ target: tunnelSection, isIntersecting: true }])
      await nextTick()
      expect(audio.scene.value).toBe('tunnel')
      // 风声带通 ramp 到隧道预设 900Hz（第二块 filter 是风声带通）
      const windBand = context.createdFilters[1]
      expect(windBand?.frequency.linearRampToValueAtTime).toHaveBeenCalledWith(900, 1)

      observer.trigger([
        { target: tunnelSection, isIntersecting: false },
        { target: astronautSection, isIntersecting: true }
      ])
      await nextTick()
      expect(audio.scene.value).toBe('astronaut')

      observer.trigger([{ target: astronautSection, isIntersecting: false }])
      await nextTick()
      expect(audio.scene.value).toBe('idle')
      wrapper.unmount()
    } finally {
      tunnelSection.remove()
      astronautSection.remove()
    }
  })
})
