import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AudioToggle from '@/components/common/AudioToggle.vue'
import { AMBIENT_AUDIO_STORAGE_KEY } from '@/composables/useAmbientAudio'

/* 与 composable 单测同款思路的最小 mock：只够开关建图用。 */
const createdContexts: Array<{ resume: ReturnType<typeof vi.fn> }> = []

class MockAudioContext {
  currentTime = 0
  state = 'suspended'
  sampleRate = 44100
  destination = { connect: vi.fn(), disconnect: vi.fn() }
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

  createGain() {
    return {
      gain: { value: 0, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn()
    }
  }

  createOscillator() {
    return {
      type: 'sine',
      frequency: { value: 0, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      detune: { value: 0, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn()
    }
  }

  createBiquadFilter() {
    return {
      type: 'lowpass',
      frequency: { value: 0, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      Q: { value: 0, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn()
    }
  }

  createBufferSource() {
    return {
      buffer: null,
      loop: false,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn()
    }
  }

  createBuffer(_channels: number, length: number, sampleRate: number) {
    return {
      getChannelData: () => new Float32Array(length),
      length,
      numberOfChannels: 1,
      sampleRate,
      duration: length / sampleRate
    }
  }
}

function installAudioContextMock(): void {
  ;(window as unknown as { AudioContext: unknown }).AudioContext = MockAudioContext
}

beforeEach(() => {
  createdContexts.length = 0
  window.localStorage.removeItem(AMBIENT_AUDIO_STORAGE_KEY)
})

afterEach(() => {
  delete (window as unknown as { AudioContext?: unknown }).AudioContext
  vi.restoreAllMocks()
})

describe('AudioToggle — 页脚音效开关', () => {
  it('默认渲染“音效 关”，aria-pressed 为 false', async () => {
    installAudioContextMock()
    const wrapper = mount(AudioToggle)
    await nextTick()
    const button = wrapper.find('[data-testid="audio-toggle"]')
    expect(button.exists()).toBe(true)
    expect(button.text()).toBe('音效 关')
    expect(button.attributes('aria-pressed')).toBe('false')
    expect(button.attributes('aria-label')).toBe('开启环境音效')
    wrapper.unmount()
  })

  it('点击前不创建 AudioContext：挂载与渲染本身零音频副作用', async () => {
    installAudioContextMock()
    const wrapper = mount(AudioToggle)
    await nextTick()
    expect(createdContexts).toHaveLength(0)
    wrapper.unmount()
  })

  it('点击后翻转为“音效 开”/ aria-pressed=true，并创建 1 个 AudioContext', async () => {
    installAudioContextMock()
    const wrapper = mount(AudioToggle)
    await nextTick()
    const button = wrapper.find('[data-testid="audio-toggle"]')
    await button.trigger('click')
    await nextTick()
    expect(button.text()).toBe('音效 开')
    expect(button.attributes('aria-pressed')).toBe('true')
    expect(button.attributes('aria-label')).toBe('关闭环境音效')
    expect(createdContexts).toHaveLength(1)
    wrapper.unmount()
  })

  it('再点一次翻回“音效 关”，偏好持久化为关', async () => {
    installAudioContextMock()
    const wrapper = mount(AudioToggle)
    await nextTick()
    const button = wrapper.find('[data-testid="audio-toggle"]')
    await button.trigger('click')
    await nextTick()
    expect(window.localStorage.getItem(AMBIENT_AUDIO_STORAGE_KEY)).toBe('1')
    await button.trigger('click')
    await nextTick()
    expect(button.text()).toBe('音效 关')
    expect(button.attributes('aria-pressed')).toBe('false')
    expect(window.localStorage.getItem(AMBIENT_AUDIO_STORAGE_KEY)).toBe('0')
    wrapper.unmount()
  })

  it('无 WebAudio 环境时按钮禁用（happy-dom 默认无 AudioContext）', async () => {
    const wrapper = mount(AudioToggle)
    await nextTick()
    const button = wrapper.find('[data-testid="audio-toggle"]')
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.text()).toBe('音效 关')
    // 禁用态点击不建 context、不翻转
    await button.trigger('click')
    await nextTick()
    expect(button.text()).toBe('音效 关')
    expect(createdContexts).toHaveLength(0)
    wrapper.unmount()
  })

  it('按钮是原生 button，键盘可达（可聚焦、无需额外按键处理）', async () => {
    installAudioContextMock()
    const wrapper = mount(AudioToggle)
    await nextTick()
    const button = wrapper.find('[data-testid="audio-toggle"]')
    expect(button.element.tagName).toBe('BUTTON')
    expect(button.attributes('type')).toBe('button')
    wrapper.unmount()
  })
})
