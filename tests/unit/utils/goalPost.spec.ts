import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  GOAL_CONVOLUTION_BUFFER,
  GOAL_FFT_RT_TYPE,
  GOAL_SCENE_RT_TYPE,
  goalConvolutionGain,
  goalConvolutionSize
} from '@/utils/goalPost'

describe('goalPost FFT 卷积 bloom（v6 67% 过曝修复）', () => {
  it('卷积尺寸为 powerTwoCeiling(size / 2) >> 1', () => {
    expect(goalConvolutionSize(1920, 1080)).toEqual({ width: 512, height: 512 })
    expect(goalConvolutionSize(1440, 900)).toEqual({ width: 512, height: 256 })
    expect(goalConvolutionSize(2880, 1620)).toEqual({ width: 1024, height: 512 })
  })

  it('输出增益为 amount×1024 / ceil(log2(w×h))⁴ × 0.85', () => {
    // 1920×1080 → FFT 512×512，base=18，黑隧道末段 amount=6。
    expect(goalConvolutionGain(6, 512, 512)).toBeCloseTo((6 * 1024) / 18 ** 4 * 0.85, 12)
    // 1440×900 → FFT 512×256，base=17。
    expect(goalConvolutionGain(6, 512, 256)).toBeCloseTo((6 * 1024) / 17 ** 4 * 0.85, 12)
    expect(goalConvolutionGain(0, 512, 512)).toBe(0)
  })

  it('场景链 RT 为 UnsignedByte（反馈环路有界），FFT 内部为 HalfFloat', () => {
    expect(GOAL_SCENE_RT_TYPE).toBe(THREE.UnsignedByteType)
    expect(GOAL_FFT_RT_TYPE).toBe(THREE.HalfFloatType)
    expect(GOAL_CONVOLUTION_BUFFER).toBe(0.1)
  })
})
