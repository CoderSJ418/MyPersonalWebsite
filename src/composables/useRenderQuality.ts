import { computed } from 'vue'

import { useMobilePerformance } from '@/composables/useMobilePerformance'
import {
  MOBILE_WIDTH,
  resolveCanvasPixelRatio,
  resolveParticleScale
} from '@/utils/renderQuality'
import type { RenderQualityOptions } from '@/utils/renderQuality'

/**
 * useRenderQuality — Lusion M15 策略的 Vue 接入层
 *
 * 检测复用 `useMobilePerformance`（isLowEndDevice / isTouch 信号），不另起一套；
 * 数值策略复用 `@/utils/renderQuality`（DPR 上限 1.5 + 2560×1440 像素预算）。
 *
 * 注意：`useMobilePerformance` 的检测在 onMounted 里完成，所以 `pixelRatioFor`
 * 必须在挂载后调用（渲染器的 resize 回调里调用即满足）；`isSmallScreen` 是
 * 调用时实时读取的视口宽度，不缓存。
 */
export function useRenderQuality() {
  const { isMobile, isLowEndDevice, prefersReducedMotion } = useMobilePerformance()

  const pixelRatioFor = (
    width: number,
    height: number,
    options: RenderQualityOptions = {}
  ): number =>
    resolveCanvasPixelRatio(width, height, {
      ...options,
      isLowEnd: options.isLowEnd ?? isLowEndDevice.value
    })

  const particleScale = computed(() =>
    resolveParticleScale({ isLowEnd: isLowEndDevice.value })
  )

  /** Lusion 小屏分界（MOBILE_WIDTH = 812）：移动端变体资产的档位信号。 */
  const isSmallScreen = (): boolean =>
    typeof window !== 'undefined' && window.innerWidth <= MOBILE_WIDTH

  return {
    isMobile,
    isLowEndDevice,
    prefersReducedMotion,
    isSmallScreen,
    pixelRatioFor,
    particleScale
  }
}
