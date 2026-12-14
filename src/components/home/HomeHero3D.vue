<script setup lang="ts">
/**
 * HomeHero3D — 首页 Hero 3D 主视觉（封面重做 2026-12-01：主环嵌合切面核心）
 * 原创工程雕塑：一只深钴蓝主环（雕塑本体，不是轨道）+ 一颗偏心嵌合的
 * 切面核心（二十面体，flatShading）+ 一根穿过环与核心的连续脊柱
 * （TubeGeometry 沿 CatmullRom 曲线）+ 脊柱上端一颗暖色端珠（全件唯一
 * 暖色）+ 两只脊柱套环；无粒子、无轨道环。材质全部 MeshStandardMaterial
 * + 方向主光 + 青蓝轮廓光（背面）+ 半球柔和补光（同色自发光托底保饱和，
 * 见 homeHero3D.ts 文件头）；offWhite 平涂底（--color-off-white #f0f1fa）。
 * 成形时序：文字在预加载器退出后即刻可读（t=0），雕塑 0.8s 才开始成形、
 * 2.0s 成形完毕（sculptFormProgress，只改组缩放，不动相机/入场计时）。
 * 入场在预加载器 overlay 从 DOM 移除后开始（MutationObserver 监听
 * PRELOADER_OVERLAY_SELECTOR + 7s 兜底；overlay 没有 id，不要用
 * #preloader）；startLoop 在最近的 section 上写 data-hero-intro-start
 *（performance.now()，入场 t=0 的计时零点，供验证脚本读数）；
 * 离屏门控（dot 实测问题 ② 的 Hero 版，ShaderRibbonDemo 同款 IO 模式）：
 * IntersectionObserver 监测画布容器，离屏取消待处理帧、入视口恢复调度；
 * IO 初始回调即上报当前可见性，首访离屏不排首帧；根顶边内收 1px
 *（rootMargin '-1px 0px 0px 0px'），否则 Chrome 把底边恰好贴到视口顶边
 *（bottom=0，滚到下一段顶部时的标准落点）仍算相交、根本不回调；
 * 目标与相机/模型姿态保持，恢复后从当前姿态继续（dt 钳制 0.05s，无跳变）；
 * 门控只管“在视口内才画”，不管入场何时开始——入场仍由预加载器门控触发，
 * data-hero-intro-start 标记逻辑不动；每次渲染后 window.__heroDrawCount
 * 加 1，供验证脚本统计绘制次数；reduced-motion 渲染最终姿态单帧（无循环，
 * 不受门控影响）；无 WebGL 显示静态回退，不抛错。
 * 参数见 homeHero3D.ts。
 */
import { onMounted, onUnmounted, ref } from 'vue'
import * as THREE from 'three'

import { useRenderQuality } from '@/composables/useRenderQuality'
import { isTouch } from '@/utils/deviceDetection'
import { isWebGLAvailable } from '@/utils/webglSupport'
import { ScreenPaintPass } from '@/utils/screenPaint'
import {
  HERO_CAMERA_Z_MAX,
  HERO_CAMERA_Z_MIN,
  HERO_FOV,
  IDLE_ROTATION_SPEED,
  POINTER_MAX_ANGLE,
  PRELOADER_FALLBACK_MS,
  PRELOADER_OVERLAY_SELECTOR,
  SecondOrderDynamics,
  buildHeroScene,
  clampNumber,
  decideHeroMode,
  disposeHeroScene,
  dollyCompensation,
  finalCameraDistance,
  introCameraZ,
  introFovOffset,
  layoutHeroGroup,
  narrowDistanceFactor,
  sculptFormProgress, type HeroMode, type HeroSceneParts
} from '@/utils/homeHero3D'

const rootRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const mode = ref<HeroMode>('webgl')

const { pixelRatioFor, isSmallScreen } = useRenderQuality()

let renderer: THREE.WebGLRenderer | null = null
/** 全站鼠标 ScreenPaint 扭曲（返工第 4 步）：本段 context 内一份 paint RT。 */
let screenPaint: ScreenPaintPass | null = null
let parts: HeroSceneParts | null = null
let rafId = 0, introStart = 0, lastTime = 0
let idleAngle = 0.4
/** layoutHeroGroup 定下的基准缩放（桌面按环径 46vw 反推约 1.6–1.8 / 窄屏 0.7）；成形进度乘在其上。 */
let baseScale = 1
let pointerTargetX = 0, pointerTargetY = 0
let cancelled = false
let loopStarted = false
/** 是否在视口内：离屏时不排帧（dot 实测问题 ② 的 Hero 版）。初始 false，待 IO 首报。 */
let inView = false
let observer: MutationObserver | null = null
let fallbackTimer: ReturnType<typeof setTimeout> | null = null
let resizeObserver: ResizeObserver | null = null
let viewObserver: IntersectionObserver | null = null
const springX = new SecondOrderDynamics()
const springY = new SecondOrderDynamics()

const reportMode = (next: HeroMode): void => {
  mode.value = next; rootRef.value?.closest('section')?.setAttribute('data-hero3d', next)
}

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const size = (): { width: number; height: number } => ({
  width: rootRef.value?.clientWidth ?? 0, height: rootRef.value?.clientHeight ?? 0
})

const resize = (): void => {
  if (!renderer || !parts || !rootRef.value) return
  const { width, height } = size()
  if (width <= 0 || height <= 0) return
  const pixelRatio = pixelRatioFor(width, height)
  renderer.setPixelRatio(pixelRatio)
  renderer.setSize(width, height, false)
  screenPaint?.resize(width * pixelRatio, height * pixelRatio)
  parts.camera.aspect = width / height
  parts.camera.updateProjectionMatrix()
  layoutHeroGroup(parts.group, width, height, isSmallScreen())
  baseScale = parts.group.scale.x
  if (mode.value === 'reduced') renderer.render(parts.scene, parts.camera)
}

const tick = (now: number): void => {
  // 当前帧已触发：先清待处理标记，尾部再按需排下一帧（ShaderRibbon 模式）。
  rafId = 0
  if (cancelled || !renderer || !parts) return
  const dt = lastTime === 0 ? 0.016 : Math.min((now - lastTime) / 1000, 0.05)
  lastTime = now
  const elapsed = (now - introStart) / 1000
  const baseZ = introCameraZ(elapsed)
  const fovOffset = introFovOffset(elapsed)
  const { width, height } = size()
  const factor = narrowDistanceFactor(width, height)
  // dolly-zoom：旧 fov = 基准 HERO_FOV，新 fov = 加偏移后的当前 fov；
  // fov 变宽时补偿为负、相机靠近（入场起点 z ≈ 3.3）。顺序勿反。
  const z = (baseZ + dollyCompensation(baseZ, HERO_FOV, HERO_FOV + fovOffset)) * factor
  // 下限 2 而非 8：修正后的入场起点 z ≈ 3.3，下限 8 会把它顶回、
  // 扭曲入场前 1 秒的取景；near=0.1，上限 80 不动。
  parts.camera.position.z = clampNumber(z, HERO_CAMERA_Z_MIN, HERO_CAMERA_Z_MAX)
  parts.camera.fov = HERO_FOV + fovOffset
  parts.camera.updateProjectionMatrix()
  parts.group.rotation.y = idleAngle + springY.update(dt, pointerTargetY)
  parts.group.rotation.x = springX.update(dt, pointerTargetX)
  idleAngle += IDLE_ROTATION_SPEED * dt
  // 雕塑成形：0.8s 前未现形、2.0s 成形完毕（只改缩放，不动相机/计时）；
  // 文字在 t=0 即刻可读，雕塑晚于文字成形——先读内容，再见主体。
  parts.group.scale.setScalar(baseScale * sculptFormProgress(elapsed))
  // 成形进度探针（与 __heroDrawCount 同款）：验证脚本读
  // window.__heroFormProgress，测“成形晚于文字可读”的真实时刻。
  const formProbe = window as unknown as { __heroFormProgress?: number }
  formProbe.__heroFormProgress = sculptFormProgress(elapsed)
  // ScreenPaint 扭曲后期：RT 以 offWhite 不透明清屏（与画布下平涂底
  // 同色），避免拖影采样透明黑出暗边；DOM 文字在画布之上永不扭曲。
  if (screenPaint && rootRef.value) {
    const rect = rootRef.value.getBoundingClientRect()
    screenPaint.renderScene(renderer, parts.scene, parts.camera, {
      dt,
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      clearColor: '#f0f1fa',
      clearAlpha: 1
    })
  } else {
    renderer.render(parts.scene, parts.camera)
  }
  // 绘制计数探针：验证脚本读 window.__heroDrawCount 统计窗口内绘制次数。
  // 累计值，不重置；离屏暂停时不增，恢复后继续增。
  const probe = window as unknown as { __heroDrawCount?: number }
  probe.__heroDrawCount = (probe.__heroDrawCount ?? 0) + 1
  // 尾部续排：只在仍在视口内时排下一帧；离屏时 IO 回调已取消待处理帧，
  // 此处不再续排，循环自然停住（姿态/弹簧/计时变量原地冻结）。
  if (inView) scheduleFrame()
}

/** 只在循环已启动、有渲染器、无待处理帧且在视口内时排一帧；重复调用是空操作。 */
const scheduleFrame = (): void => {
  if (rafId !== 0 || !renderer || !parts || !loopStarted || !inView) return
  rafId = requestAnimationFrame(tick)
}

/** 取消待处理帧（离屏暂停 / 卸载时用），并清标记。 */
const cancelFrame = (): void => {
  if (rafId !== 0) {
    cancelAnimationFrame(rafId)
    rafId = 0
  }
}

/**
 * 滚动快路径：scroll 事件是视口变化的最快信号，比 IO 投递早（重载页
 * SwiftShader 下 IO 投递可达约 200–400ms，期间在途帧还会画 1 次）。
 * 画布整段出视口时立即取消待处理帧并把 inView 置 false；只取消、不调度——
 * 恢复调度的权威仍是 IO 回调（滚回视口时它报 true 再排帧）。
 * 判定与 IO 的 rootMargin 对齐：底边 ≤ 0 即出（1px 可见仍算在视口内，
 * 由 IO 那侧判定；此处只处理整段出视口，不抢 IO 的活）。
 */
const onScroll = (): void => {
  if (!rootRef.value) return
  const rect = rootRef.value.getBoundingClientRect()
  if (rect.bottom <= 0 || rect.top >= window.innerHeight) {
    inView = false
    cancelFrame()
  }
}

const onPointerMove = (event: PointerEvent): void => {
  pointerTargetY = (event.clientX / window.innerWidth - 0.5) * 2 * POINTER_MAX_ANGLE
  pointerTargetX = -(event.clientY / window.innerHeight - 0.5) * 2 * POINTER_MAX_ANGLE
}

const onPointerLeave = (): void => { pointerTargetX = 0; pointerTargetY = 0 }

const startLoop = (): void => {
  if (cancelled || loopStarted) return
  loopStarted = true
  introStart = performance.now()
  // 计时零点标记：入场 t=0 = 预加载器退出后 startLoop 被调用的时刻，
  // 验证脚本读 data-hero-intro-start 与 overlay 卸载时刻做差，
  // 确认入场没有被预加载器吞掉（M2 v1 曾翻车）。
  rootRef.value?.closest('section')?.setAttribute('data-hero-intro-start', String(introStart))
  lastTime = 0
  // 只排一帧的前提是 IO 已报在视口内；首访离屏时 inView 仍为 false，
  // 此处不排首帧，等 IO 回调报进入视口时再由它调度。入场计时零点
  // （introStart / data-hero-intro-start）不受门控影响，照常写。
  scheduleFrame()
}

const waitForPreloader = (): void => {
  // 预加载器 overlay 没有 id（全仓无 id="preloader"），按 class 里唯一的
  // --z-preloader 定位它；挂载时不存在则直接开始（覆盖减少动态用户
  // 根本没有预加载器的情况），存在则观察直到它从 DOM 移除才开始。
  if (!document.querySelector(PRELOADER_OVERLAY_SELECTOR)) {
    startLoop()
    return
  }
  observer = new MutationObserver(() => {
    if (!document.querySelector(PRELOADER_OVERLAY_SELECTOR)) {
      observer?.disconnect()
      observer = null
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer)
      startLoop()
    }
  })
  observer.observe(document.body, { childList: true, subtree: true })
  fallbackTimer = window.setTimeout(() => {
    observer?.disconnect()
    observer = null
    startLoop()
  }, PRELOADER_FALLBACK_MS)
}

onMounted(() => {
  const canvas = canvasRef.value
  if (!canvas) { reportMode('static'); return }
  // dot 实测问题 ③（2026-12-01 最小修复）：先探测后创建。直接
  // new THREE.WebGLRenderer 时，THREE 在抛错前已把 context 创建错误
  // 写进 console，try/catch 拦不住日志；探测失败直接走静态回退。
  const webglSupported = isWebGLAvailable()
  if (!webglSupported) { reportMode('static'); return }
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  } catch {
    reportMode('static')
    return
  }
  screenPaint = new ScreenPaintPass()
  parts = buildHeroScene()
  reportMode(decideHeroMode({ webglSupported, prefersReducedMotion: prefersReducedMotion() }))
  resizeObserver = new ResizeObserver(resize)
  if (rootRef.value) resizeObserver.observe(rootRef.value)
  resize()
  if (mode.value === 'reduced') {
    const { width, height } = size()
    parts.camera.position.z = finalCameraDistance(width, height)
    parts.camera.fov = HERO_FOV
    parts.camera.updateProjectionMatrix()
    parts.group.rotation.set(0, 0.4, 0)
    renderer.render(parts.scene, parts.camera)
    return
  }
  if (!isTouch()) {
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onPointerLeave)
  }
  // dot 实测问题 ② 的 Hero 版（ShaderRibbonDemo 同款 IO 门控）：
  // 离屏取消待处理帧、入视口恢复调度；IO 初始回调即上报当前可见性，
  // 首访离屏时 startLoop 不排首帧。reduced / static 模式已在上面 return，
  // 不会走到这里，所以单帧回退不受门控影响。
  // rootMargin 把根（视口）顶边内收 1px：实测 Chrome 把画布底边恰好贴到
  // 视口顶边（bottom=0，scrollIntoView 到下一段顶部时的标准落点）仍算相交，
  // 默认配置下根本不触发回调、循环停不下来（对照实验见
  // hero-pause/verify/hero-pause-rootmargin.json：A 默认无回调、B 内收 1px
  // 在边界上报 false、C 加阈值仍报 intersecting=true/ratio=0）；内收 1px 后
  // 0px 可见即为真正不相交，边界上准时报 false。1px 可见仍算在视口内。
  viewObserver = new IntersectionObserver((entries) => {
    const entry = entries[0]
    if (!entry) return
    inView = entry.isIntersecting
    if (inView) {
      scheduleFrame()
    } else {
      cancelFrame()
    }
  }, { rootMargin: '-1px 0px 0px 0px' })
  if (rootRef.value) viewObserver.observe(rootRef.value)
  // 滚动快路径（见 onScroll）：IO 投递有延迟，滚动先到先取消。
  window.addEventListener('scroll', onScroll, { passive: true })
  waitForPreloader()
})

onUnmounted(() => {
  cancelled = true
  cancelFrame()
  observer?.disconnect()
  viewObserver?.disconnect()
  window.removeEventListener('scroll', onScroll)
  if (fallbackTimer !== null) window.clearTimeout(fallbackTimer)
  resizeObserver?.disconnect()
  window.removeEventListener('pointermove', onPointerMove)
  document.documentElement.removeEventListener('pointerleave', onPointerLeave)
  if (parts) disposeHeroScene(parts.scene)
  screenPaint?.dispose()
  screenPaint = null
  renderer?.dispose()
  renderer = null
  parts = null
})
</script>

<template>
  <div ref="rootRef" class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    <div class="absolute inset-0" style="background: var(--color-off-white)"></div>
    <canvas v-show="mode !== 'static'" ref="canvasRef" class="absolute inset-0 block h-full w-full"></canvas>
    <div
      v-if="mode === 'static'"
      class="absolute inset-0 flex items-end justify-center pb-10 sm:items-center sm:justify-end sm:pb-0 sm:pr-[12%]"
    >
      <svg width="260" height="260" viewBox="0 0 260 260" fill="none" role="img" aria-label="主环嵌合切面核心轮廓">
        <defs>
          <linearGradient id="hero-core" x1="95" y1="80" x2="165" y2="180" gradientUnits="userSpaceOnUse">
            <stop stop-color="#3B82F6" /><stop offset="0.55" stop-color="#2563EB" /><stop offset="1" stop-color="#1D4ED8" />
          </linearGradient>
        </defs>
        <circle cx="130" cy="130" r="96" stroke="#1E40AF" stroke-width="17" />
        <circle cx="130" cy="130" r="96" stroke="#60A5FA" stroke-width="2" opacity="0.7" />
        <line x1="42" y1="218" x2="218" y2="42" stroke="#3B82F6" stroke-width="11" stroke-linecap="round" />
        <polygon points="130,78 172,108 158,162 102,162 88,108" fill="url(#hero-core)" stroke="#1E40AF" stroke-width="2" />
        <polyline points="130,78 130,130 172,108" fill="none" stroke="#93C5FD" stroke-width="2" />
        <polyline points="88,108 130,130 102,162" fill="none" stroke="#1E3A8A" stroke-width="2" />
        <circle cx="130" cy="130" r="7" fill="#DBEAFE" />
        <circle cx="218" cy="42" r="11" fill="#E8915A" />
        <circle cx="42" cy="218" r="7" fill="#1E3A8A" />
      </svg>
    </div>
  </div>
</template>
