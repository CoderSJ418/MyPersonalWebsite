/**
 * useAmbientAudio — M12 音频系统（程序化环境音，默认关闭）
 *
 * 原版（交接单 §4.7 / §8.6）：18 个 .ogg（ui 类 hover×3 / click×2 /
 * focus×3 / glass_broken / page×2；music 类 generic / cinematic_0 /
 * cinematic_2 / cinematic_3 / generic_end，无 cinematic_1），
 * `USE_AUDIO = isSupportOgg && !isMobile`，`SKIP_AUDIO` 全局开关。
 * 精确到元素的绑定点未核实（交接单 §10 未核实清单第一条），所以本站
 * 不声称复刻原版绑定，绑定是自设计的最小集（替代，见 LOG §3）：
 * 隧道段 + 宇航员段配环境音，全站一个静音开关；UI 音效（悬停/点击/
 * 聚焦/翻页）本批不做。
 *
 * 音源必须是自制的：零音频文件，WebAudio 程序化合成——低 drone（两路
 * 失谐正弦/三角波）+ 滤波噪声“风声”（噪声 buffer 过带通）。Lusion 的
 * 18 个 ogg 一件不用，也不从网上下载任何音效。
 *
 * 默认关闭（交接单 §8.6 明确不建议默认开；浏览器自动播放策略也要求
 * 用户手势）：AudioContext 只在用户第一次点开开关的手势里创建；即使
 * localStorage 里存了“开”，挂载时也不创建，等第一次 pointerdown /
 * keydown 手势到了才启动。页面隐藏时 suspend，卸载时 close。
 * 减少动态与移动端同样不自动播放——只认用户手动开启（不另设移动端
 * 强制关闭：原版 `!isMobile` 是确证值，但本站开关是显式手势，移动端
 * 用户点了开关即是有意开启；见 LOG §3）。
 *
 * 场景感知由本 composable 内部做：IntersectionObserver 观察
 * `[data-testid="tunnel-section"]`（M11 隧道根选择器）与
 * `[data-testid="astronaut-section"]`（宇航员段已有），按所在段切换
 * 环境音预设；不在任何段时回 idle 低音量。两个段都是后挂载的
 * （DeferredHomeSections 懒加载），所以另用 MutationObserver 补扫
 * 新出现的节点；不改 AstronautFall.vue 与任何隧道文件。
 *
 * 结构沿用 useEndOfPageTurn 的分层：纯函数（场景映射、增益淡入淡出
 * 计算、持久化键处理）可单测；useAmbientAudio 只做薄包装。
 */

import { onMounted, onUnmounted, ref, type Ref } from 'vue'

/** 场景：idle（不在隧道/宇航员段）/ tunnel（隧道段）/ astronaut（宇航员段） */
export type AmbientScene = 'idle' | 'tunnel' | 'astronaut'

/** 单个场景的环境音预设（全部自定，替代：交接单只给了开关与文件清单，未给音色参数）。 */
export interface AmbientPreset {
  /** drone 第一路频率（Hz） */
  droneFreqAHz: number
  /** drone 第二路频率（Hz） */
  droneFreqBHz: number
  /** drone 总增益（线性，克制音量） */
  droneGain: number
  /** 风声增益（线性，克制音量） */
  windGain: number
  /** 风声带通中心频率（Hz）：越高越“亮” */
  windBandHz: number
  /** drone 低通截止频率（Hz）：越低越“深沉” */
  lowpassHz: number
}

/**
 * 三段预设。音色设计（替代）：
 * - idle：55Hz / 82.5Hz（A1 / E2，纯五度）+ 低通 400Hz，风声很轻；
 * - tunnel：同组 drone，风声带通提到 900Hz、增益加大——“稍亮”，配隧道穿越感；
 * - astronaut：drone 降到 49Hz / 73.42Hz（G1 / D2），低通压到 280Hz，
 *   风声几乎收掉——“更深沉”，配太空段。
 */
export const AMBIENT_PRESETS: Readonly<Record<AmbientScene, AmbientPreset>> = {
  idle: {
    droneFreqAHz: 55,
    droneFreqBHz: 82.5,
    droneGain: 0.02,
    windGain: 0.006,
    windBandHz: 400,
    lowpassHz: 400
  },
  tunnel: {
    droneFreqAHz: 55,
    droneFreqBHz: 82.5,
    droneGain: 0.035,
    windGain: 0.018,
    windBandHz: 900,
    lowpassHz: 900
  },
  astronaut: {
    droneFreqAHz: 49,
    droneFreqBHz: 73.42,
    droneGain: 0.04,
    windGain: 0.004,
    windBandHz: 240,
    lowpassHz: 280
  }
}

/** 偏好持久化键：只存 '1' / '0'，默认关闭（无键 = 关）。 */
export const AMBIENT_AUDIO_STORAGE_KEY = 'muse-ambient-audio-enabled'
/** 淡入淡出时长。替代：交接单未给淡入值；1s 取本站 wipe（1.0s）同量级，克制不突兀。 */
export const AMBIENT_AUDIO_FADE_SECONDS = 1
/** 隧道根选择器：M11 工人的隧道根 data-testid，本文件只读、不拥有。 */
export const AMBIENT_AUDIO_TUNNEL_SELECTOR = '[data-testid="tunnel-section"]'
/** 宇航员段根选择器：AstronautFall.vue 已有，本文件只读、不拥有。 */
export const AMBIENT_AUDIO_ASTRONAUT_SELECTOR = '[data-testid="astronaut-section"]'
/** 风声噪声 buffer 长度（秒），循环播放。替代：自定，2s 足够掩盖循环点。 */
export const AMBIENT_AUDIO_NOISE_SECONDS = 2
/** 两路 drone 失谐量（音分）：±4 音分，制造缓慢拍频，不刺耳。替代：自定。 */
export const AMBIENT_AUDIO_DETUNE_CENTS = 4

/** 场景可见性输入：隧道段 / 宇航员段是否正在视口内。 */
export interface AmbientVisibility {
  tunnel: boolean
  astronaut: boolean
}

/**
 * 可见性 → 场景。隧道优先：两段同时可见（段交界处）时取隧道，
 * 避免在交界处来回跳预设；都不见时回 idle。
 */
export function resolveAmbientScene(visible: AmbientVisibility): AmbientScene {
  if (visible.tunnel) return 'tunnel'
  if (visible.astronaut) return 'astronaut'
  return 'idle'
}

/** 读持久化偏好：只有存了 '1' 才算开；无键 / 其它值 / 读写异常一律关。 */
export function readStoredAmbientPreference(
  storage: Pick<Storage, 'getItem'> | null | undefined
): boolean {
  if (storage === null || storage === undefined) return false
  try {
    return storage.getItem(AMBIENT_AUDIO_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

/** 写持久化偏好：读写异常时静默忽略（隐私模式 localStorage 可能抛错）。 */
export function writeStoredAmbientPreference(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  enabled: boolean
): void {
  if (storage === null || storage === undefined) return
  try {
    storage.setItem(AMBIENT_AUDIO_STORAGE_KEY, enabled ? '1' : '0')
  } catch {
    // 忽略：偏好丢了只影响下次默认，当前开关状态仍在 ref 里。
  }
}

/**
 * 增益/频率淡入淡出：先取消已排程、定住当前值，再线性 ramp 到目标。
 * 线性 ramp（不用指数 ramp：目标可能为 0，指数 ramp 不接受 0）。
 * duration <= 0 时直接定值（卸载等同步路径用）。
 */
export function rampAudioParamTo(
  param: AudioParam,
  target: number,
  durationSeconds: number,
  nowSeconds: number
): void {
  param.cancelScheduledValues(nowSeconds)
  if (durationSeconds <= 0) {
    param.setValueAtTime(target, nowSeconds)
    return
  }
  param.setValueAtTime(param.value, nowSeconds)
  param.linearRampToValueAtTime(target, nowSeconds + durationSeconds)
}

/** happy-dom 里没有 AudioContext：调用方须先 guard，未开启前绝不创建。 */
export function isAmbientAudioSupported(): boolean {
  if (typeof window === 'undefined') return false
  const candidate = window as unknown as {
    AudioContext?: typeof AudioContext
    webkitAudioContext?: typeof AudioContext
  }
  return candidate.AudioContext !== undefined || candidate.webkitAudioContext !== undefined
}

function resolveAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null
  const candidate = window as unknown as {
    AudioContext?: typeof AudioContext
    webkitAudioContext?: typeof AudioContext
  }
  return candidate.AudioContext ?? candidate.webkitAudioContext ?? null
}

function readLocalStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** 生成一段白噪声 buffer（风声的声源），循环播放。 */
export function createNoiseBuffer(context: AudioContext, seconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(context.sampleRate * seconds))
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.random() * 2 - 1
  }
  return buffer
}

export interface UseAmbientAudioReturn {
  /** 开关状态（ref；初始值来自 localStorage，默认关）。 */
  enabled: Ref<boolean>
  /** 当前场景（ref；由 IntersectionObserver 驱动）。 */
  scene: Ref<AmbientScene>
  /** 当前环境是否支持 WebAudio（无 AudioContext 时开关应禁用，见 AudioToggle）。 */
  audioSupported: boolean
  toggle: () => void
  setEnabled: (next: boolean) => void
}

/**
 * 薄包装：开关状态 → ref、持久化、场景观察、页面可见性、卸载清理。
 * AudioContext 与全部节点只在用户手势里创建（setEnabled(true) 或
 * 存了“开”后的第一次 pointerdown / keydown）；挂载时只读偏好、绝不建 context。
 */
export function useAmbientAudio(): UseAmbientAudioReturn {
  const storage = readLocalStorage()
  const enabled = ref(readStoredAmbientPreference(storage))
  const scene = ref<AmbientScene>('idle')
  const audioSupported = isAmbientAudioSupported()

  let audioContext: AudioContext | null = null
  let masterGain: GainNode | null = null
  let droneGainNode: GainNode | null = null
  let windGainNode: GainNode | null = null
  let lowpassNode: BiquadFilterNode | null = null
  let windBandNode: BiquadFilterNode | null = null
  let oscillatorA: OscillatorNode | null = null
  let oscillatorB: OscillatorNode | null = null
  let stopTimer: ReturnType<typeof setTimeout> | undefined
  let intersectionObserver: IntersectionObserver | null = null
  let mutationObserver: MutationObserver | null = null
  let visibilityListener: (() => void) | null = null
  let firstGestureListener: (() => void) | null = null
  const observedElements = new Set<Element>()
  const visible: AmbientVisibility = { tunnel: false, astronaut: false }

  /** 把当前场景预设 ramp 到各节点（drone 频率也 ramp，保证切段不断音）。 */
  const applyPreset = (preset: AmbientPreset, fadeSeconds: number): void => {
    if (audioContext === null) return
    const now = audioContext.currentTime
    if (droneGainNode !== null) rampAudioParamTo(droneGainNode.gain, preset.droneGain, fadeSeconds, now)
    if (windGainNode !== null) rampAudioParamTo(windGainNode.gain, preset.windGain, fadeSeconds, now)
    if (lowpassNode !== null) rampAudioParamTo(lowpassNode.frequency, preset.lowpassHz, fadeSeconds, now)
    if (windBandNode !== null) rampAudioParamTo(windBandNode.frequency, preset.windBandHz, fadeSeconds, now)
    if (oscillatorA !== null) rampAudioParamTo(oscillatorA.frequency, preset.droneFreqAHz, fadeSeconds, now)
    if (oscillatorB !== null) rampAudioParamTo(oscillatorB.frequency, preset.droneFreqBHz, fadeSeconds, now)
  }

  /** 建图：主增益（开关淡入淡出）→ 目标；drone 与风声两路并进主增益。 */
  const buildEngine = (): boolean => {
    const Constructor = resolveAudioContextConstructor()
    if (Constructor === null) return false
    const context = new Constructor()
    const preset = AMBIENT_PRESETS[scene.value]

    const master = context.createGain()
    master.gain.value = 0
    master.connect(context.destination)

    const lowpass = context.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = preset.lowpassHz
    const droneGain = context.createGain()
    droneGain.gain.value = preset.droneGain
    droneGain.connect(lowpass)
    lowpass.connect(master)

    const oscA = context.createOscillator()
    oscA.type = 'sine'
    oscA.frequency.value = preset.droneFreqAHz
    oscA.detune.value = -AMBIENT_AUDIO_DETUNE_CENTS
    oscA.connect(droneGain)
    const oscB = context.createOscillator()
    oscB.type = 'triangle'
    oscB.frequency.value = preset.droneFreqBHz
    oscB.detune.value = AMBIENT_AUDIO_DETUNE_CENTS
    oscB.connect(droneGain)

    const windBand = context.createBiquadFilter()
    windBand.type = 'bandpass'
    windBand.frequency.value = preset.windBandHz
    windBand.Q.value = 0.8
    const windGain = context.createGain()
    windGain.gain.value = preset.windGain
    const noise = context.createBufferSource()
    noise.buffer = createNoiseBuffer(context, AMBIENT_AUDIO_NOISE_SECONDS)
    noise.loop = true
    noise.connect(windBand)
    windBand.connect(windGain)
    windGain.connect(master)

    audioContext = context
    masterGain = master
    droneGainNode = droneGain
    windGainNode = windGain
    lowpassNode = lowpass
    windBandNode = windBand
    oscillatorA = oscA
    oscillatorB = oscB

    oscA.start()
    oscB.start()
    noise.start()
    return true
  }

  const clearTimers = (): void => {
    if (stopTimer !== undefined) {
      clearTimeout(stopTimer)
      stopTimer = undefined
    }
  }

  /** 启动引擎（只在手势里调）：无 context 则建，有则 resume；主增益 1s 淡入。 */
  const startEngine = (): void => {
    if (!audioSupported) return
    clearTimers()
    if (audioContext === null && !buildEngine()) return
    if (audioContext === null || masterGain === null) return
    // 建 context 的那一下浏览器可能仍是 suspended：resume 是手势内的调用，可获批。
    void audioContext.resume().catch(() => undefined)
    rampAudioParamTo(masterGain.gain, 1, AMBIENT_AUDIO_FADE_SECONDS, audioContext.currentTime)
  }

  /** 停引擎：主增益 1s 淡出，淡出完 suspend（不断节点，重开无重建成本）。 */
  const stopEngine = (): void => {
    if (audioContext === null || masterGain === null) return
    clearTimers()
    const context = audioContext
    rampAudioParamTo(masterGain.gain, 0, AMBIENT_AUDIO_FADE_SECONDS, context.currentTime)
    stopTimer = setTimeout(() => {
      if (!enabled.value) {
        void context.suspend().catch(() => undefined)
      }
    }, AMBIENT_AUDIO_FADE_SECONDS * 1000)
  }

  const setEnabled = (next: boolean): void => {
    enabled.value = next
    writeStoredAmbientPreference(storage, next)
    if (next) {
      startEngine()
    } else {
      stopEngine()
    }
  }

  const toggle = (): void => {
    setEnabled(!enabled.value)
  }

  /** 两段根节点都可能晚于 Footer 挂载：补扫 + MutationObserver 兜底。 */
  const observeSections = (): void => {
    if (intersectionObserver === null || typeof document === 'undefined') return
    const selectors = [AMBIENT_AUDIO_TUNNEL_SELECTOR, AMBIENT_AUDIO_ASTRONAUT_SELECTOR]
    for (const selector of selectors) {
      const elements = document.querySelectorAll(selector)
      elements.forEach((element) => {
        if (observedElements.has(element)) return
        observedElements.add(element)
        intersectionObserver?.observe(element)
      })
    }
  }

  const handleIntersections = (entries: IntersectionObserverEntry[]): void => {
    for (const entry of entries) {
      const target = entry.target as HTMLElement
      if (target.matches(AMBIENT_AUDIO_TUNNEL_SELECTOR)) visible.tunnel = entry.isIntersecting
      if (target.matches(AMBIENT_AUDIO_ASTRONAUT_SELECTOR)) visible.astronaut = entry.isIntersecting
    }
    const next = resolveAmbientScene(visible)
    if (next === scene.value) return
    scene.value = next
    if (enabled.value && audioContext !== null) {
      applyPreset(AMBIENT_PRESETS[next], AMBIENT_AUDIO_FADE_SECONDS)
    }
  }

  const handleVisibilityChange = (): void => {
    if (typeof document === 'undefined' || audioContext === null) return
    if (document.visibilityState === 'hidden') {
      // 页面隐藏时 suspend：省电、也不在后台出声。
      void audioContext.suspend().catch(() => undefined)
    } else if (enabled.value) {
      void audioContext.resume().catch(() => undefined)
    }
  }

  onMounted(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return

    // 构造器从 window 上取（不用裸全局）：happy-dom 没有 IntersectionObserver，
    // 测试里 stub 在 window 上；读不到时直接跳过观察，场景恒为 idle。
    const windowWithObservers = window as unknown as {
      IntersectionObserver?: typeof IntersectionObserver
      MutationObserver?: typeof MutationObserver
    }
    if (windowWithObservers.IntersectionObserver !== undefined) {
      intersectionObserver = new windowWithObservers.IntersectionObserver(handleIntersections, {
        threshold: 0.1
      })
      observeSections()
      if (windowWithObservers.MutationObserver !== undefined) {
        mutationObserver = new windowWithObservers.MutationObserver(() => observeSections())
        mutationObserver.observe(document.documentElement, { childList: true, subtree: true })
      }
    }

    visibilityListener = handleVisibilityChange
    document.addEventListener('visibilitychange', visibilityListener)

    // 存了“开”也不在挂载时建 context：等第一次手势（自动播放策略）。
    if (enabled.value && audioSupported && audioContext === null) {
      firstGestureListener = () => {
        if (enabled.value) startEngine()
      }
      window.addEventListener('pointerdown', firstGestureListener, { once: true })
      window.addEventListener('keydown', firstGestureListener, { once: true })
    }
  })

  onUnmounted(() => {
    clearTimers()
    if (visibilityListener !== null && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', visibilityListener)
      visibilityListener = null
    }
    if (firstGestureListener !== null && typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', firstGestureListener)
      window.removeEventListener('keydown', firstGestureListener)
      firstGestureListener = null
    }
    intersectionObserver?.disconnect()
    intersectionObserver = null
    mutationObserver?.disconnect()
    mutationObserver = null
    observedElements.clear()
    if (audioContext !== null) {
      const context = audioContext
      audioContext = null
      masterGain = null
      droneGainNode = null
      windGainNode = null
      lowpassNode = null
      windBandNode = null
      oscillatorA = null
      oscillatorB = null
      void context.close().catch(() => undefined)
    }
  })

  return { enabled, scene, audioSupported, toggle, setEnabled }
}
