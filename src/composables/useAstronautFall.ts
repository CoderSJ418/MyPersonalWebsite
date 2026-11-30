/**
 * useAstronautFall — 宇航员滚动掉落的三维场景管理
 *
 * 滚动进度驱动位置与姿态（下落 + 翻两圈 + 左右漂移），滚回即升回；
 * 原生滚动 + 一阶平滑，不做滚动劫持（M3 明确不搬）。
 * 舞台是 fixed 全屏层：Home.vue 的 .home 有 overflow-x: hidden，
 * 会让 sticky 失效，实测段中/段尾只剩一条窄边，故改 fixed + 显隐。
 * 性能：复用 M15 renderQuality（DPR 上限 1.5 + 像素预算）；离开视口
 * 时 IntersectionObserver 暂停渲染循环。减少动态：静止在画面中央，
 * 只渲染一帧。卸载时清理全部监听、循环与 GPU 资源。
 */
import { onMounted, onUnmounted, ref } from 'vue'
import type { Ref } from 'vue'
import * as THREE from 'three'

import { useRenderQuality } from '@/composables/useRenderQuality'
import {
  astronautPose,
  clamp01,
  dampProgress,
  narrowFallY,
  NARROW_ASTRONAUT_SCALE,
  NARROW_SCREEN_ASPECT,
  sectionScrollProgress
} from '@/utils/astronautFall'
import { buildStarfield, disposeAstronautLoader, loadAstronautModel } from '@/utils/astronautModel'

export interface AstronautFallRefs {
  sectionRef: Ref<HTMLElement | null>
  canvasRef: Ref<HTMLCanvasElement | null>
  progressRef: Ref<HTMLSpanElement | null>
  modelSrc: string
}

export function useAstronautFall(args: AstronautFallRefs) {
  const { sectionRef, canvasRef, progressRef, modelSrc } = args
  const reducedMotion = ref(false)
  const usedProcedural = ref(false)
  const loadError = ref<string | null>(null)
  /** 无 WebGL 的环境（单元测试 happy-dom、极旧浏览器）下建渲染器会抛错，置位后本段只留文字。 */
  const webglUnavailable = ref(false)
  /** 舞台不透明度（0..1，滚动驱动）：段进出视口时淡入淡出，模拟 sticky 的滑出感。 */
  const stageOpacity = ref(0)
  const { particleScale, pixelRatioFor, prefersReducedMotion } = useRenderQuality()

  let renderer: THREE.WebGLRenderer | null = null
  let scene: THREE.Scene | null = null
  let camera: THREE.PerspectiveCamera | null = null
  let astronaut: THREE.Group | null = null
  let stars: THREE.Points | null = null
  let frame = 0
  let visible = false
  let running = false
  let resizeObserver: ResizeObserver | null = null
  let viewObserver: IntersectionObserver | null = null
  let targetProgress = 0
  let currentProgress = 0
  /** 窄屏（竖屏手机）：onResize 按宽高比更新，applyPose 据此改走窄屏映射。 */
  let narrowScreen = false

  const applyPose = (progress: number): void => {
    if (!astronaut) return
    const pose = astronautPose(progress)
    if (narrowScreen) {
      // 窄屏：起段快落 + 缩小 0.75，让出顶部文字区；翻转与漂移不变。
      pose.y = narrowFallY(progress)
      astronaut.scale.setScalar(NARROW_ASTRONAUT_SCALE)
    } else {
      astronaut.scale.setScalar(1)
    }
    astronaut.position.set(pose.x, pose.y, 0)
    astronaut.rotation.set(pose.rotationX, pose.rotationY, pose.rotationZ)
  }

  const renderFrame = (): void => {
    if (renderer && scene && camera) renderer.render(scene, camera)
  }

  const updateReadout = (): void => {
    if (progressRef.value) {
      progressRef.value.textContent = `${Math.round(currentProgress * 100)}`
    }
  }

  const loop = (): void => {
    if (!renderer || !astronaut || !visible) {
      running = false
      return
    }
    if (prefersReducedMotion.value) {
      currentProgress = 0.5
      applyPose(0.5)
      updateReadout()
      renderFrame()
      running = false
      return
    }
    currentProgress = dampProgress(currentProgress, targetProgress)
    applyPose(currentProgress)
    updateReadout()
    renderFrame()
    frame = requestAnimationFrame(loop)
  }

  const startLoop = (): void => {
    if (running || !visible || !astronaut) return
    running = true
    frame = requestAnimationFrame(loop)
  }

  /**
   * 舞台淡入淡出：段顶进入视口后半屏内淡入；段底进入视口后半屏内淡出。
   * fixed 舞台不会像 sticky 那样随段底滑走，不淡出就会在页脚上方
   * 残留一层全屏遮罩（实测页底遮住页脚技术栈一排）；淡出窗口取
   * 段底进视口后的半屏，这样滚到底时舞台已完全消失、页脚干净。
   */
  const updateStageOpacity = (rect: DOMRect): void => {
    const vh = window.innerHeight
    const enter = clamp01((vh - rect.top) / (vh * 0.5))
    const exit = clamp01((rect.bottom - vh * 0.5) / (vh * 0.5))
    const opacity = Math.min(enter, exit)
    // 死区：低于 10% 直接归零，否则滚到底时 3% 的残影会让标题以
    // 淡影留在页脚上方（实测翻车过）；10%→0 的跳变肉眼不可见。
    stageOpacity.value = opacity < 0.1 ? 0 : opacity
  }

  const onScroll = (): void => {
    const section = sectionRef.value
    if (!section) return
    const rect = section.getBoundingClientRect()
    updateStageOpacity(rect)
    if (prefersReducedMotion.value) return
    targetProgress = sectionScrollProgress(rect.top, section.offsetHeight, window.innerHeight)
    startLoop()
  }

  const onResize = (): void => {
    const section = sectionRef.value
    if (!renderer || !camera || !section) return
    const width = Math.max(1, section.clientWidth)
    const height = Math.max(1, window.innerHeight)
    narrowScreen = width / height < NARROW_SCREEN_ASPECT
    renderer.setPixelRatio(pixelRatioFor(width, height))
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    // 窄屏（竖屏手机）把相机拉远，保证可视半宽 ≥ 1.35 单位，宇航员
    // （含张开的手臂约 1.8 宽）不贴满左右边；桌面保持 5.2 不动。
    const halfWidthAtUnitZ = Math.tan(THREE.MathUtils.degToRad(21)) * camera.aspect
    camera.position.z = Math.max(5.2, 1.35 / halfWidthAtUnitZ)
    camera.updateProjectionMatrix()
    // 宽高比变化可能翻转窄屏判定，立即按当前进度重算姿态再渲染，
    // 否则横竖屏切换后要等下一次滚动才换映射。
    applyPose(currentProgress)
    renderFrame()
  }

  onMounted(() => {
    const canvas = canvasRef.value
    const section = sectionRef.value
    if (!canvas || !section) return
    reducedMotion.value = prefersReducedMotion.value

    scene = new THREE.Scene()
    camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
    camera.position.set(0, 0, 5.2)
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
    } catch {
      // 无 WebGL 时 THREE 建渲染器会抛错；必须就地接住，不能冒泡到全站
      // ErrorBoundary（否则一次挂载失败会让后续所有路由都显示错误页）。
      webglUnavailable.value = true
      renderer = null
      return
    }
    renderer.setPixelRatio(pixelRatioFor(section.clientWidth, window.innerHeight))
    renderer.setClearColor(new THREE.Color('#0b1120'), 1)
    scene.add(new THREE.HemisphereLight('#ffffff', '#1e293b', 2.4))
    const light = new THREE.DirectionalLight('#ffffff', 3.2)
    light.position.set(3, 4, 5)
    scene.add(light)
    stars = buildStarfield(Math.round(220 * particleScale.value))
    scene.add(stars)
    onResize()

    resizeObserver = new ResizeObserver(onResize)
    resizeObserver.observe(section)
    viewObserver = new IntersectionObserver(
      (entries) => {
        visible = entries.some((entry) => entry.isIntersecting)
        const rect = entries[0]?.boundingClientRect
        if (rect) updateStageOpacity(rect)
        if (visible) {
          onScroll()
          if (prefersReducedMotion.value) startLoop()
        } else if (running) {
          cancelAnimationFrame(frame)
          running = false
        }
      },
      { threshold: 0.01 }
    )
    viewObserver.observe(section)
    window.addEventListener('scroll', onScroll, { passive: true })

    void loadAstronautModel(modelSrc).then(({ group, procedural, error }) => {
      usedProcedural.value = procedural
      loadError.value = error
      section.dataset.astronautModel = procedural ? 'procedural' : 'glb'
      astronaut = group
      scene?.add(group)
      applyPose(prefersReducedMotion.value ? 0.5 : 0)
      renderFrame()
      if (visible) startLoop()
    })
  })

  onUnmounted(() => {
    cancelAnimationFrame(frame)
    resizeObserver?.disconnect()
    viewObserver?.disconnect()
    window.removeEventListener('scroll', onScroll)
    disposeAstronautLoader()
    const disposeObject = (object: THREE.Object3D): void => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
        object.geometry.dispose()
        const material = object.material
        if (material instanceof THREE.Material) material.dispose()
      }
    }
    astronaut?.traverse(disposeObject)
    stars?.traverse(disposeObject)
    renderer?.dispose()
    renderer = null
    scene = null
    camera = null
    astronaut = null
    stars = null
  })

  return { reducedMotion, usedProcedural, loadError, stageOpacity, webglUnavailable }
}
