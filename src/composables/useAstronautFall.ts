/**
 * useAstronautFall — 复刻版宇航员掉落的三维场景管理
 *
 * 行为（复刻版 GoalTunnelAstronauts / GoalTunnels / CameraControls 的站内重实现）：
 * - 9 段 ranges 时间轴（4200vh 跑道）驱动全部运动：in-animation（黑标题段，
 *   cubicIn）→ out-animation（白隧道两段线性）→ 掉落段 y dip −0.4；
 *   288 帧骨骼循环双通道混合；Z 向接近/远离 + baked 四元数翻转；
 *   二阶弹簧 + 布朗抖动；4 克隆；胸前 LED 卡片。
 * - 镜头：远相机 (0,0,25) 注视 (0,0,24)，动态 FOV 重算（真实帧高）+
 *   dollyZoom + 帧居中视口偏移（g/v×(1−E)）+ 鼠标视差；掉落段
 *   宇航员搬到 PreUfx 层（遮罩之上破框），extra 偏移单独作用于
 *   其偷换投影（第 2 步）。
 * - 隧道/窗口/后期（第 2 步，goalTunnelScene + goalPost）：黑隧道
 *   网格+反馈 FBO、白隧道块、地球背景、钻石/贴纸、碎玻璃、frameBg
 *   窗口遮罩；管线 场景RT→运动模糊→Bloom(alpha 掩码+halo)→
 *   PreUfx(遮罩/掉落宇航员/玻璃)→画布。
 * - 显隐/材质：真 shader（fragWhite/fragBlack+IS_CLONE/fragCard，
 *   见 astronautShaders）——主材质每帧按 isWhiteTunnelActive 切换，
 *   showRatio/clonesShowRatio 进 shader uniform（向背景色混合/克隆
 *   u_alpha，不再冒充 opacity）；克隆/卡片按 ratio 可见、背景黑→白→黑
 *   切换；fixed 舞台的淡入淡出只
 *   负责页边让位（见 astronautFall.ts 文件头），页底恒归零。
 * - 原生滚动 + getBoundingClientRect，不做滚动劫持（M3 明确不搬）。
 * - 减少动态（G15 有意偏差）：姿态冻结在 blackFrameIn 中点，只渲染一帧，
 *   读数恒 50；无 WebGL（P4-F1）：仍注册滚动接线，降级提示可见、读数恒 0。
 * - 性能：复用 M15 renderQuality（DPR 上限 1.5 + 像素预算）；离开视口
 *   时 IntersectionObserver 暂停渲染循环。卸载时清理全部监听、循环与 GPU 资源。
 */
import { onMounted, onUnmounted, ref } from 'vue'
import type { Ref } from 'vue'
import * as THREE from 'three'

import { useRenderQuality } from '@/composables/useRenderQuality'
import {
  astronautClonesShowRatio,
  astronautShowRatio,
  BrownianMotion,
  cardActiveAmount,
  computeGoalFrameGeometry,
  computeGoalRanges,
  computeGoalRatios,
  ease,
  fit,
  goalBackgroundColor,
  goalCameraFov,
  goalCameraLookStrength,
  goalDollyZoomOffset,
  goalReadout,
  goalStageBlackRatio,
  linearStep,
  loopChannel1,
  loopChannel2Frame,
  loopLinearBlend,
  NARROW_ASTRONAUT_SCALE,
  NARROW_SCREEN_ASPECT,
  rootFrameForRatios,
  sampleRootAnimation,
  SecondOrderDynamicsVec3,
  Simple1DNoise,
  smoothstep,
  stageOpacityForRect,
  type GoalFrameGeometry,
  type GoalRanges,
  type GoalRatios
} from '@/utils/astronautFall'
import { computeGoalFrameState, goalPostParams, type GoalFrameState } from '@/utils/goalTunnel'
import { GoalPostPipeline } from '@/utils/goalPost'
import { GoalTunnelScene } from '@/utils/goalTunnelScene'
import { BONE_COUNT, loadReplicaAstronaut, REPLICA_PART_IDS } from '@/utils/astronautModel'
import { updateAstronautUniforms } from '@/utils/astronautShaders'
import type { ReplicaRig } from '@/utils/astronautModel'
import { isWebGLAvailable } from '@/utils/webglSupport'

export interface AstronautFallRefs {
  sectionRef: Ref<HTMLElement | null>
  canvasRef: Ref<HTMLCanvasElement | null>
  progressRef: Ref<HTMLSpanElement | null>
  /** DOM 帧占位（窗口量测矩形）；缺省时用 computeGoalFrameGeometry 同公式几何。 */
  frameInRef?: Ref<HTMLElement | null>
  frameInInnerRef?: Ref<HTMLElement | null>
  frameOutRef?: Ref<HTMLElement | null>
  frameOutInnerRef?: Ref<HTMLElement | null>
  /** 入场 context DOM（大标题+右侧文案）：框放大时同步 scale/rotate。 */
  contextRef?: Ref<HTMLElement | null>
}

interface InstanceRuntime {
  motion: BrownianMotion
  positionDynamic: SecondOrderDynamicsVec3
  rotationDynamic: SecondOrderDynamicsVec3
  animationTime: number
  pauseLoopTime: number
  timeShift: number
  cloneTimeShift: number
  deltaTimeMultiplier: number
}

const CLONES_COUNT = 4

export function useAstronautFall(args: AstronautFallRefs) {
  const { sectionRef, canvasRef, progressRef } = args
  const reducedMotion = ref(false)
  const usedProcedural = ref(false)
  const loadError = ref<string | null>(null)
  /** 无 WebGL 的环境（单元测试 happy-dom、极旧浏览器）下建渲染器会抛错，置位后本段只留提示与读数。 */
  const webglUnavailable = ref(false)
  /** 舞台不透明度（0..1）：只负责 fixed 舞台在页边的进/出让位，见 astronautFall.ts。 */
  const stageOpacity = ref(0)
  /**
   * 退出白条压缩（2026-12-11 线上对照校准）：wait 段上下白色
   * 横条扩张、把黑色画布压成细缝，宇航员被白条切掉消失，页脚
   * 白底到底。源码侧对应 clearAlpha→0 + 白页脚滑入覆盖固定
   * 画布；本站舞台为 fixed 全屏 + 均匀淡出无法复现该现象，
   * 故以 clip-path inset 上下对称裁切舞台实现同一视觉：裁切
   * 外露出浅色页面底（上）与白页脚（下）。值为单侧裁切百分比
   * 0..50，由 whiteTunnelWaitRatio 驱动。
   */
  const stageClip = ref(0)
  /** 舞台背景色（黑→白→黑；无 WebGL 时恒黑，保证降级提示可读）。 */
  const stageBackground = ref('#000000')
  /**
   * 舞台黑色覆盖率 0..1（goalStageBlackRatio）：入框窗口段框外是
   * offWhite 遮罩、画面以浅底为主，覆盖率随钻框进度涨；经
   * data-stage-black-ratio 发布给 usePageBackground 判页眉翻色，
   * 组件内也用它给 % 读数选深/浅色。无 WebGL 时舞台是纯黑平涂，
   * 覆盖率恒 1（页眉白字、提示可读）。
   */
  const stageBlackRatio = ref(0)
  const { pixelRatioFor, prefersReducedMotion } = useRenderQuality()

  let renderer: THREE.WebGLRenderer | null = null
  let scene: THREE.Scene | null = null
  let overlayScene: THREE.Scene | null = null
  let camera: THREE.PerspectiveCamera | null = null
  let overlayCamera: THREE.PerspectiveCamera | null = null
  let pipeline: GoalPostPipeline | null = null
  let tunnel: GoalTunnelScene | null = null
  let rig: ReplicaRig | null = null
  let proceduralGroup: THREE.Group | null = null
  let frame = 0
  let visible = false
  let running = false
  let resizeObserver: ResizeObserver | null = null
  let viewObserver: IntersectionObserver | null = null
  let ranges: GoalRanges | null = null
  let targetOffsetY = 0
  let frozenOffsetY = 0
  let narrowScreen = false
  let lastTime = 0
  let time = 0
  let tunnelTime = 0
  let freezeRatio = 0
  let mouseDown = false
  let lastScrollY = 0
  let scrollDirection = 1
  let cardTime = 0
  const cardNoise = new Simple1DNoise()
  const mouse = { x: 0, y: 0 }
  const look = { x: 0, y: 0 }
  const instanceStates: InstanceRuntime[] = []

  const makeInstanceState = (isClone: boolean): InstanceRuntime => ({
    motion: new BrownianMotion({
      positionFrequency: 0.2,
      rotationFrequency: 0.6,
      positionAmplitude: 14,
      rotationAmplitude: 8.3
    }),
    positionDynamic: new SecondOrderDynamicsVec3([0, 0, 0], 1, 0.65, 1.3),
    rotationDynamic: new SecondOrderDynamicsVec3([0, 0, 0], 1, 0.85, 1.1),
    animationTime: 0,
    pauseLoopTime: 0,
    timeShift: isClone ? 2 * Math.random() : 0,
    cloneTimeShift: Math.random(),
    deltaTimeMultiplier: 1
  })

  /**
   * DOM 帧几何量测：占位 div 的 rect 相对段左上角；量测不可用
   * （无 ref / 零尺寸，单测环境）时用同公式几何兜底。
   */
  const measureFrameGeometry = (sectionRect: DOMRect): GoalFrameGeometry => {
    const fallback = computeGoalFrameGeometry(window.innerWidth)
    const measure = (
      element: HTMLElement | null | undefined,
      fallbackRect: GoalFrameGeometry['inScreen']
    ): GoalFrameGeometry['inScreen'] => {
      if (!element) return fallbackRect
      const rect = element.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return fallbackRect
      return {
        left: rect.left - sectionRect.left,
        top: rect.top - sectionRect.top,
        width: rect.width,
        height: rect.height
      }
    }
    return {
      inScreen: measure(args.frameInRef?.value, fallback.inScreen),
      inInner: measure(args.frameInInnerRef?.value, fallback.inInner),
      outScreen: measure(args.frameOutRef?.value, fallback.outScreen),
      outInner: measure(args.frameOutInnerRef?.value, fallback.outInner)
    }
  }

  const computeRanges = (rect: DOMRect): GoalRanges => {
    const section = sectionRef.value
    const vh = window.innerHeight
    const sectionHeight = section ? section.offsetHeight : 0
    const sectionTop = section ? rect.top + window.scrollY : 0
    const belowHeight =
      document.documentElement.scrollHeight - (sectionTop + sectionHeight)
    const geometry = measureFrameGeometry(rect)
    ranges = computeGoalRanges(sectionHeight, vh, belowHeight, {
      inHeight: geometry.inScreen.height,
      outHeight: geometry.outScreen.height,
      inTopOffset: geometry.inScreen.top
    })
    frozenOffsetY =
      ranges.items.blackFrameShow.count + ranges.items.blackFrameIn.count * 0.5
    return ranges
  }

  const effectiveOffsetY = (): number =>
    prefersReducedMotion.value && frozenOffsetY > 0 ? frozenOffsetY : targetOffsetY

  const updateReadout = (currentRanges: GoalRanges, offsetY: number): void => {
    if (!progressRef.value) return
    if (prefersReducedMotion.value) {
      progressRef.value.textContent = '50'
      return
    }
    progressRef.value.textContent = `${goalReadout(currentRanges, offsetY)}`
  }

  /**
   * 滚动驱动的 UI（舞台/背景/读数）与 ranges：onScroll 与 IO 回调都走这里。
   * 无 WebGL 时仍走这里（P4-F1：舞台淡入与降级提示必须全程可见，
   * 否则降级用户会在 4200vh 跑道里看到一段空白黑段）。
   */
  const updateScrollUi = (rect: DOMRect): void => {
    const currentRanges = computeRanges(rect)
    const geometry = measureFrameGeometry(rect)
    // offsetY = scrollY − baseY，baseY = imgIn.top − vh。
    const offsetY = window.innerHeight - rect.top - geometry.inScreen.top
    targetOffsetY = offsetY
    const ratios = computeGoalRatios(currentRanges, effectiveOffsetY())
    // 舞台显隐用未平滑的目标 offset 判定：跳滚/锚点回跳时平滑值
    // 滞后会让 waitRatio 残留 >0，舞台黑幕盖住段前内容（CTA）。
    const targetRatios = computeGoalRatios(currentRanges, offsetY)
    const waitRatio = prefersReducedMotion.value
      ? 0
      : targetRatios.whiteTunnelWaitRatio
    // v4（图七白条遮住挥手）：压缩延迟到 waitRatio 0.3 后再展开，
    // 页脚刚入场时宇航员仍全幅挥手，之后白条才上下合拢。
    stageClip.value = smoothstep(0.3, 1, Math.min(1, Math.max(0, waitRatio))) * 50
    // wait 段舞台保持不透明，由白条裁切完成退出（均匀淡出会
    // 把黑画布整面洗白，与对照帧的白条压缩不符）。
    // v5（2026-12-22 洗灰修复）：掉落段开始后禁止舞台退出淡出。
    // stageOpacityForRect 的 exit 窗在段底进入视口后半屏内把不透明度
    // 降到 0，恰落在 drop 末尾（读数约 97–98%），黑画布透出浅色
    // 页面底整幅洗灰，wait 段开始又被强制回 1。退出由白条 clip
    // 完成，舞台在此区间保持不透明；入场淡入仍走 stageOpacityForRect
    // （drop 未开始时 exit 窗不可能触发，段底还在下方数十屏）。
    stageOpacity.value =
      waitRatio > 0 ||
      (targetRatios.astronautDropRatio > 0 && rect.bottom > window.innerHeight * 0.5)
        ? rect.top < window.innerHeight
          ? 1
          : 0
        : stageOpacityForRect(rect.top, rect.bottom, window.innerHeight)
    stageBackground.value = webglUnavailable.value
      ? '#000000'
      : goalBackgroundColor(ratios)
    stageBlackRatio.value = webglUnavailable.value ? 1 : goalStageBlackRatio(ratios)
    applyContextTransform(
      ratios,
      effectiveOffsetY(),
      geometry,
      computeGoalFrameState({
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        offsetY: effectiveOffsetY(),
        ranges: currentRanges,
        ratios,
        geometry,
        sectionLeft: rect.left,
        sectionTop: rect.top
      })
    )
    if (webglUnavailable.value && progressRef.value) progressRef.value.textContent = '0'
  }

  /**
   * 入场 context 编排（原版 GoalSection.update）：左框放大（E=
   * blackFrameIn ratio）时，整组文字以框中心为原点同步 scale(p)+
   * rotate(0.4E) 并随框偏移 gE/vE 退场，E>=1 后隐藏；le 为框入段
   * 已滚距离，补偿 context 的自然上滚使文字与框粘连。只在入框段
   * 显示（出框段原版亦变换 context，但已放大到屏外，本站直接隐藏
   * 避免掉落段文字残影）。reduced-motion 不变换、静态显示。
   */
  const applyContextTransform = (
    ratios: GoalRatios,
    offsetY: number,
    geometry: GoalFrameGeometry,
    frameState: GoalFrameState
  ): void => {
    const el = args.contextRef?.value
    if (!el || !ranges) return
    if (prefersReducedMotion.value) {
      el.style.visibility = 'visible'
      el.style.transform = 'none'
      return
    }
    // 1920 入场停点 frameState.visible 为 false 时 context 曾整组
    // 消失只剩黑舞台；context 可见性只看入框进度（原版 frameBg
    // 可见 = E<1 且 drop<1），不依赖框的 visible 判定。
    const show = ratios.blackFrameInRatio < 1 && ratios.astronautDropRatio === 0
    el.style.visibility = show ? 'visible' : 'hidden'
    if (!show) return
    const cx = geometry.inScreen.left + geometry.inScreen.width / 2
    const cy = geometry.inScreen.top + geometry.inScreen.height / 2
    const le = Math.max(0, offsetY - ranges.items.blackFrameIn.from)
    el.style.transformOrigin = `${cx}px ${cy}px`
    el.style.transform =
      `translate3d(${frameState.g * frameState.e}px, ${frameState.v * frameState.e + le}px, 0) ` +
      `scale(${frameState.scale}) rotate(${frameState.rotate}rad)`
  }

  const onScroll = (): void => {
    const section = sectionRef.value
    if (!section) return
    scrollDirection = window.scrollY >= lastScrollY ? 1 : -1
    lastScrollY = window.scrollY
    updateScrollUi(section.getBoundingClientRect())
    startLoop()
  }

  const onMouseDown = (): void => {
    mouseDown = true
  }

  const onMouseUp = (): void => {
    mouseDown = false
  }

  const onMouseMove = (event: MouseEvent): void => {
    mouse.x = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1
    mouse.y = (event.clientY / Math.max(1, window.innerHeight)) * 2 - 1
  }

  const onResize = (): void => {
    const section = sectionRef.value
    if (!section) return
    const width = Math.max(1, section.clientWidth)
    const height = Math.max(1, window.innerHeight)
    narrowScreen = width / height < NARROW_SCREEN_ASPECT
    if (renderer && camera) {
      const pixelRatio = pixelRatioFor(width, height)
      renderer.setPixelRatio(pixelRatio)
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      pipeline?.resize(width * pixelRatio, height * pixelRatio)
      tunnel?.resize(width * pixelRatio, height * pixelRatio)
    }
    computeRanges(section.getBoundingClientRect())
    if (rig && visible) renderCurrentFrame(1 / 60)
  }

  // -- 相机（复刻版 CameraControls.update + GoalTunnels.updateRatios） ----

  const updateCamera = (
    ratios: GoalRatios,
    viewportWidth: number,
    viewportHeight: number,
    frameState: GoalFrameState
  ): void => {
    if (!camera || !ranges) return
    const frameHeightPx = frameState.frameHeight
    camera.position.set(0, 0, 25)
    camera.lookAt(0, 0, 24)
    camera.near = 1
    camera.far = 200
    const baseFov = goalCameraFov(ratios, viewportHeight, frameHeightPx)
    const dollyOffset = goalDollyZoomOffset(ratios, time)
    let cameraDistance = 1
    camera.fov = baseFov + dollyOffset
    // 复刻版 dolly 补偿（原式照搬）：translateZ 后再经 setViewOffset
    // 更新投影矩阵，随后把 fov 恢复为 baseFov 而不重算投影——生效的
    // 投影 FOV 是 baseFov + dollyOffset，相机已按补偿量前移。
    const push =
      (cameraDistance * Math.tan(((baseFov / 360) * Math.PI) / 2)) /
        Math.tan(((camera.fov / 360) * Math.PI) / 2) -
      cameraDistance
    camera.translateZ(push)
    // 帧居中视口偏移 g/v×(1−E)（GoalSection.update）；掉落 extra
    // 偏移只作用于 PreUfx 宇航员的 overlay 相机，不进主相机。
    camera.setViewOffset(
      viewportWidth,
      viewportHeight,
      frameState.cameraOffsetX,
      frameState.cameraOffsetY,
      viewportWidth,
      viewportHeight
    )
    camera.fov = baseFov
    cameraDistance += push
    // 鼠标视差：绕注视点旋转（先退后 cameraDistance、转、再前进）。
    const strength = goalCameraLookStrength(ratios)
    look.x += (mouse.y * strength - look.x) * 0.1
    look.y += (-mouse.x * strength - look.y) * 0.1
    camera.translateZ(-cameraDistance)
    camera.quaternion.multiply(
      new THREE.Quaternion().setFromEuler(new THREE.Euler(look.x, look.y, 0))
    )
    camera.translateZ(cameraDistance)
    camera.updateMatrixWorld()
  }

  // -- 宇航员运动（复刻版 GoalTunnelAstronauts.updateTransforms 等） ----

  const tmpMatrix = new THREE.Matrix4()
  /** 主宇航员根位置（不含布朗/弹簧）：u_cardPosition 的基底（原版 transformObjectList[0].position）。 */
  const cardBasePosition = new THREE.Vector3()
  const cardUvOffset = new THREE.Vector2()
  const tmpMatrix2 = new THREE.Matrix4()
  /**
   * compose 用的尺度向量：必须是恒为 (1,1,1) 的常量，绝不能复用
   * decompose 的输出。教训（2026-12-11 黑屏定位）：曾把同一个 tmpScale
   * 既当 compose 输入又当 decompose 输出——每轮 compose→multiply→
   * decompose 把尺度误差平方（s→s²），5 个实例每帧平方 5 次，约 6 帧
   * 内尺度炸到 1e161→Infinity/NaN，主组矩阵报废、宇航员永久消失。
   * 复刻版每次 compose 前都 `_v1$4.set(1,1,1)` 用全新单位向量。
   */
  const UNIT_SCALE = new THREE.Vector3(1, 1, 1)
  /** decompose 的输出槽：只写不读，绝不喂回任何一次 compose。 */
  const tmpScale = new THREE.Vector3(1, 1, 1)
  // 双通道骨骼混合的 12 个复用临时量（每骨骼每帧复用，零分配）。
  const c1PosA = new THREE.Vector3()
  const c1QuatA = new THREE.Quaternion()
  const c1PosB = new THREE.Vector3()
  const c1QuatB = new THREE.Quaternion()
  const c2PosA = new THREE.Vector3()
  const c2QuatA = new THREE.Quaternion()
  const c2PosB = new THREE.Vector3()
  const c2QuatB = new THREE.Quaternion()
  const c1Pos = new THREE.Vector3()
  const c1Quat = new THREE.Quaternion()
  const c2Pos = new THREE.Vector3()
  const c2Quat = new THREE.Quaternion()

  /** 循环动画中某骨骼在某一整数帧的位置 + 四元数（直接拷贝，无插值）。 */
  const sampleBoneFrame = (
    frame: number,
    bone: number,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion
  ): void => {
    if (!rig) return
    const clamped = Math.max(0, Math.min(Math.floor(frame), rig.loopFrameCount - 1))
    const idx = clamped * BONE_COUNT + bone
    outPos.set(
      rig.loopPositions[idx * 3],
      rig.loopPositions[idx * 3 + 1],
      rig.loopPositions[idx * 3 + 2]
    )
    outQuat.set(
      rig.loopOrients[idx * 4],
      rig.loopOrients[idx * 4 + 1],
      rig.loopOrients[idx * 4 + 2],
      rig.loopOrients[idx * 4 + 3]
    )
  }

  const updateAstronaut = (ratios: GoalRatios, dt: number): void => {
    if (!rig || !scene) return
    const showRatio = astronautShowRatio(ratios)
    const clonesShowRatio = astronautClonesShowRatio(ratios)
    const dropRatio = ratios.astronautDropRatio
    const blend = loopLinearBlend(dropRatio)
    const channel2Frame = loopChannel2Frame(ratios)
    const channel2From = Math.floor(channel2Frame)
    const channel2To = Math.ceil(channel2Frame)
    const channel2Blend = channel2Frame - channel2From
    let allowLoopWrap = true

    for (let g = 0; g < rig.instances.length; g += 1) {
      const instance = rig.instances[g]
      const state = instanceStates[g]
      if (!state) continue
      if (g === 0) {
        // 主宇航员：in/out 根动画 + y dip + 布朗抖动 + 二阶弹簧。
        const { useOut, frame } = rootFrameForRatios(ratios)
        const base = sampleRootAnimation(useOut ? rig.outAnimation : rig.inAnimation, frame)
        const dip = narrowScreen ? 0 : 0.4 * ease.backInOut(dropRatio)
        cardBasePosition.set(base.position[0], base.position[1] - dip, base.position[2])
        const motion = state.motion
        motion.positionFrequency = 0.2
        motion.rotationFrequency = 0.15
        motion.positionAmplitude = 0
        motion.rotationAmplitude = 0
        if (ratios.isBlackTunnelActive) {
          const t = ratios.blackTunnelRatio
          motion.positionFrequency = 0.2 + 0.5 * t
          motion.positionAmplitude = 5 * t
          motion.rotationAmplitude = 60 * t
        }
        if (ratios.isWhiteTunnelActive) {
          const r = ratios.whiteFrameRatio
          motion.positionFrequency = fit(r, 0, 0.45, 0.5, 0.2)
          motion.rotationFrequency = fit(r, 0, 0.45, 0.4, 0.15)
          motion.positionAmplitude = fit(r, 0, 0.75, 5, 0)
          motion.rotationAmplitude = fit(r, 0, 0.75, 15, 0)
        }
        motion.update(dt)
        state.positionDynamic.update(dt, motion.position)
        state.rotationDynamic.update(dt, motion.euler)
        const posVel = state.positionDynamic.valueVel
        const rotVel = state.rotationDynamic.valueVel
        state.deltaTimeMultiplier =
          1 +
          Math.min(
            3.5,
            Math.hypot(posVel[0], posVel[1], posVel[2]) * 0.2 +
              Math.hypot(rotVel[0], rotVel[1], rotVel[2]) * 0.2
          )
        tmpMatrix.compose(
          new THREE.Vector3(base.position[0], base.position[1] - dip, base.position[2]),
          new THREE.Quaternion(
            base.quaternion[0],
            base.quaternion[1],
            base.quaternion[2],
            base.quaternion[3]
          ),
          UNIT_SCALE
        )
        tmpMatrix2.compose(
          new THREE.Vector3(
            state.positionDynamic.value[0],
            state.positionDynamic.value[1],
            state.positionDynamic.value[2]
          ),
          new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
              state.rotationDynamic.value[0],
              state.rotationDynamic.value[1],
              state.rotationDynamic.value[2]
            )
          ),
          UNIT_SCALE
        )
        tmpMatrix.multiply(tmpMatrix2)
        tmpMatrix.decompose(instance.group.position, instance.group.quaternion, tmpScale)
        instance.group.scale.setScalar(narrowScreen ? NARROW_ASTRONAUT_SCALE : 1)
      } else if (ratios.isBlackTitleActive || ratios.isWhiteTunnelActive) {
        instance.group.scale.setScalar(0)
        instance.group.updateMatrix()
      } else {
        // 克隆：复制主根姿态，叠加各自布朗抖动，再按 clonesShowRatio 向主位置插值。
        const main = rig.instances[0]
        instance.group.position.copy(main.group.position)
        instance.group.quaternion.copy(main.group.quaternion)
        instance.group.scale.setScalar(narrowScreen ? NARROW_ASTRONAUT_SCALE : 1)
        const motion = state.motion
        motion.positionFrequency = 0.2
        motion.rotationFrequency = 0.6
        motion.positionAmplitude = 12
        motion.rotationAmplitude = 10
        motion.update(dt)
        tmpMatrix.compose(instance.group.position, instance.group.quaternion, UNIT_SCALE)
        tmpMatrix2.compose(
          new THREE.Vector3(motion.position[0], motion.position[1], motion.position[2]),
          new THREE.Quaternion().setFromEuler(
            new THREE.Euler(motion.euler[0], motion.euler[1], motion.euler[2])
          ),
          UNIT_SCALE
        )
        tmpMatrix.multiply(tmpMatrix2)
        tmpMatrix.decompose(instance.group.position, instance.group.quaternion, tmpScale)
        const spread = g / (CLONES_COUNT - 1)
        const lerpT = fit(clonesShowRatio, spread * 0.3, 0.7 + spread * 0.3, 1, 0, ease.sineInOut)
        instance.group.position.lerp(main.group.position, lerpT)
      }

      // 循环骨骼动画（双通道混合）。
      const channel1 = loopChannel1(ratios)
      let speed = channel1.speed
      if (dropRatio < 0.5) {
        state.pauseLoopTime = 0
      } else {
        // v5：与 loopChannel1 一致，混合完成（0.97）后才加速挥手。
        speed = fit(dropRatio, 0.97, 1, 0, 1)
        if (dropRatio < 1) {
          state.pauseLoopTime = Math.max(0, state.pauseLoopTime)
          allowLoopWrap = false
        } else {
          state.pauseLoopTime = 0
        }
      }
      if (state.pauseLoopTime === 0) {
        state.animationTime += dt * speed * state.deltaTimeMultiplier
      }
      if (blend === 1) state.animationTime = 0
      let shift = state.timeShift
      if (g === 0) {
        state.cloneTimeShift = -1
      } else {
        state.cloneTimeShift += 0.2 * dt
        state.cloneTimeShift %= 1
        shift = fit(clonesShowRatio, 0, 1, 0, state.timeShift)
      }
      const range = channel1.to - channel1.from + 1
      const e = ((shift + state.animationTime) * 60) % range
      let i = Math.floor(e)
      let f = (i + 1) % range + channel1.from
      i += channel1.from
      if (f < i && !allowLoopWrap) {
        f = channel1.from
        i = channel1.from
        state.animationTime = -shift
        state.pauseLoopTime = Number.POSITIVE_INFINITY
      }
      const frameBlend = e % 1
      for (let b = 0; b < BONE_COUNT; b += 1) {
        sampleBoneFrame(i, b, c1PosA, c1QuatA)
        sampleBoneFrame(f, b, c1PosB, c1QuatB)
        c1Pos.lerpVectors(c1PosA, c1PosB, frameBlend)
        c1Quat.slerpQuaternions(c1QuatA, c1QuatB, frameBlend)
        sampleBoneFrame(channel2From, b, c2PosA, c2QuatA)
        sampleBoneFrame(channel2To, b, c2PosB, c2QuatB)
        c2Pos.lerpVectors(c2PosA, c2PosB, channel2Blend)
        c2Quat.slerpQuaternions(c2QuatA, c2QuatB, channel2Blend)
        const bone = instance.bones[b]
        if (!bone) continue
        bone.position.lerpVectors(c1Pos, c2Pos, blend)
        bone.quaternion.slerpQuaternions(c1Quat, c2Quat, blend)
      }

      // 可见性（材质切换/uniform 在循环后统一做，见下）。
      if (g === 0) {
        instance.group.visible = true
      } else {
        instance.group.visible = !ratios.isWhiteTunnelActive && clonesShowRatio > 0
      }
    }

    // 胸前卡片（原版 updateCard/updateAnimation）：dropRatio ≥ 0.95 可见；
    // face 图集逐格点亮，u_faceLedLight 随格序 a=n/120 升降，照亮身体
    // （fragWhite LED 点光）。克隆卡片随克隆组可见性（v_ao=0 实际不发光）。
    const main = rig.instances[0]
    const cardActive = cardActiveAmount(dropRatio)
    cardTime = cardActive > 0 ? cardTime + dt : 0
    const cells = 5 * (23 + 1)
    const n = Math.floor((10 * cardTime) % cells)
    const a = n / cells
    const faceLedLight = linearStep(0, 0.15, a) * linearStep(1, 0.9, a)
    const k = Math.min(
      2,
      Math.max(0, 0.5 + Math.max(0, cardNoise.getFbm(time * 8, 3) + 0.5) * 4)
    )
    main.cardMesh.visible = dropRatio >= 0.95
    cardUvOffset.set((n % 5) / 5, (23 - Math.floor(n / 5)) / 23)

    // 主材质白/黑切换（原版 update：meshes[v].material = materials[v][white?'white':'black']）。
    for (const partId of REPLICA_PART_IDS) {
      main.partMeshes[partId].material =
        rig.materials.main[partId][ratios.isWhiteTunnelActive ? 'white' : 'black']
    }
    // uniform 每帧驱动（ratios/bgColor/showRatio/clones u_alpha/tint/LED）。
    // u_offsetZ/u_blackTunnelTexture 与黑隧道共享同一 uniform 对象，
    // 由 goalTunnelScene 写（反馈 FBO blur 环境）。
    updateAstronautUniforms(rig.uniforms, {
      time,
      bgColor: goalBackgroundColor(ratios),
      showRatio,
      clonesShowRatio,
      blackFrameInRatio: ratios.blackFrameInRatio,
      isBlackTunnelActive: ratios.isBlackTunnelActive,
      blackTunnelRatio: ratios.blackTunnelRatio,
      whiteFrameBreakRatio: ratios.whiteFrameBreakRatio,
      whiteTunnelRatio: ratios.whiteTunnelRatio,
      astronautDropRatio: dropRatio,
      cardBasePosition,
      faceLedLight,
      cardUvOffset,
      cardOpacity: dropRatio < 0.5 ? 0 : k * cardActive
    })

    rig.group.updateMatrixWorld(true)
    // 掉落段主宇航员在 overlay 场景时 rig.group 更新不到它，单独更新。
    if (main.group.parent !== rig.group) main.group.updateMatrixWorld(true)
    for (const instance of rig.instances) instance.skeleton.update()
  }

  /**
   * 宇航员层切换（GoalTunnels.update/resetAstronautLayer）：每帧先
   * 搬回主场景，whiteTunnelRatio==1 && astronautDropRatio<1 时搬到
   * PreUfx overlay（遮罩之上破框）。
   */
  const syncAstronautLayer = (ratios: GoalRatios): boolean => {
    if (!rig || !overlayScene) return false
    const mainGroup = rig.instances[0].group
    const inOverlay = ratios.whiteTunnelRatio >= 1 && ratios.astronautDropRatio < 1
    if (inOverlay && mainGroup.parent !== overlayScene) overlayScene.add(mainGroup)
    if (!inOverlay && mainGroup.parent !== rig.group) rig.group.add(mainGroup)
    return inOverlay
  }

  const renderCurrentFrame = (dt: number): void => {
    if (!renderer || !scene || !camera || !ranges) return
    const section = sectionRef.value
    const sectionRect = section
      ? section.getBoundingClientRect()
      : ({ left: 0, top: 0 } as DOMRect)
    const offsetY = effectiveOffsetY()
    const ratios = computeGoalRatios(ranges, offsetY)
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    const frameState = computeGoalFrameState({
      viewportWidth,
      viewportHeight,
      offsetY,
      ranges,
      ratios,
      geometry: measureFrameGeometry(sectionRect),
      sectionLeft: sectionRect.left,
      sectionTop: sectionRect.top
    })
    // 入框段才逐帧变换 context（避免整段每帧量几何的布局开销）
    if (frameState.isInFrame) {
      applyContextTransform(ratios, offsetY, measureFrameGeometry(sectionRect), frameState)
    }
    time += dt
    // tunnelDeltaTime（syncProperties L25224）：按住鼠标 freeze 流速
    // 1→0.3，blackFrameIn 段由真实 dt 过渡，out 段 .5–.75 回真实 dt。
    // autoScrollSpeed 依赖滚动接管，本站不搬（见 astronautFall 文件头）。
    freezeRatio += ((mouseDown ? 1 : 0) - freezeRatio) * 0.1
    let tunnelDeltaTime = fit(freezeRatio, 0, 1, 1, 0.3) * dt
    tunnelDeltaTime = fit(ratios.blackFrameInRatio, 0, 1, dt, tunnelDeltaTime)
    tunnelDeltaTime = fit(
      ratios.whiteTunnelAstronautOutRatio,
      0.5,
      0.75,
      tunnelDeltaTime,
      dt
    )
    tunnelTime += tunnelDeltaTime
    updateCamera(ratios, viewportWidth, viewportHeight, frameState)
    updateReadout(ranges, offsetY)
    if (!rig || !pipeline || !tunnel || !overlayScene || !overlayCamera) {
      // 程序化兜底/管线未就绪：直出（兜底材质 alpha=1，不走 bloom 掩码）。
      if (proceduralGroup) {
        proceduralGroup.position.set(0, 0, 18)
        renderer.setClearColor(new THREE.Color('#000000'), 1)
      }
      renderer.render(scene, camera)
      return
    }
    const astronautInOverlay = syncAstronautLayer(ratios)
    updateAstronaut(ratios, dt)
    pipeline.resetEfxOffsets()
    pipeline.efxActive = true
    tunnel.update({
      ratios,
      ranges,
      offsetY,
      tunnelTime,
      time,
      tunnelDeltaTime,
      scrollDirection,
      viewportWidth,
      viewportHeight,
      bgColor: goalBackgroundColor(ratios),
      frame: frameState,
      camera
    })
    // overlay 相机：主相机位姿/FOV + view offset 再加 extra 推出量
    // （原版宇航员 onBeforeRender 偷换投影，L23911–23924）。
    overlayCamera.position.copy(camera.position)
    overlayCamera.quaternion.copy(camera.quaternion)
    overlayCamera.fov = camera.fov
    overlayCamera.aspect = camera.aspect
    overlayCamera.near = camera.near
    overlayCamera.far = camera.far
    overlayCamera.setViewOffset(
      viewportWidth,
      viewportHeight,
      frameState.cameraOffsetX + frameState.extraOffsetX,
      frameState.cameraOffsetY + frameState.extraOffsetY,
      viewportWidth,
      viewportHeight
    )
    overlayCamera.updateMatrixWorld()
    const post = goalPostParams(ratios)
    pipeline.render({
      scene,
      camera,
      overlayCamera,
      clearColor: new THREE.Color(goalBackgroundColor(ratios)),
      clearAlpha: post.clearAlpha,
      post,
      overlay: {
        scene: overlayScene,
        mask: tunnel.maskMesh,
        glass: tunnel.glassContainer,
        astronaut: astronautInOverlay ? rig.instances[0].group : null
      },
      onSceneRendered: () => tunnel?.updateAstronautEnv(ratios),
      // ScreenPaint 段覆盖：进窗口框后滚动不刷轨迹（1−E，清单 §1.5）
      screenPaintOffsetRatio: frameState.screenPaintOffsetRatio,
      dt
    })
  }

  const renderFrame = (): void => {
    if (renderer && scene && camera) renderer.render(scene, camera)
  }

  const loop = (): void => {
    if (!renderer || !visible) {
      running = false
      return
    }
    if (prefersReducedMotion.value) {
      // 减少动态：冻结在 blackFrameIn 中点，只渲染一帧，读数恒 50。
      if (ranges) renderCurrentFrame(1 / 60)
      else renderFrame()
      if (progressRef.value) progressRef.value.textContent = '50'
      running = false
      return
    }
    if (!rig && !proceduralGroup) {
      running = false
      return
    }
    const now = performance.now()
    const dt = lastTime === 0 ? 1 / 60 : Math.min(0.1, Math.max(0, (now - lastTime) / 1000))
    lastTime = now
    renderCurrentFrame(dt)
    frame = requestAnimationFrame(loop)
  }

  const startLoop = (): void => {
    if (running || !visible) return
    if (!rig && !proceduralGroup && !prefersReducedMotion.value) return
    running = true
    lastTime = 0
    frame = requestAnimationFrame(loop)
  }

  /**
   * P4-F1：滚动接线（IntersectionObserver + scroll 监听）与 WebGL 无关，
   * 只驱动 stageOpacity 与进度目标——无 WebGL 提前返回
   * 分支与渲染器构造失败分支也必须调它，否则 stageOpacity 恒为 0，
   * 降级提示随舞台一并透明，4200vh 段落全白。含首次 onScroll() 调用，
   * 挂载即按当前滚动位置算一次不透明度。渲染循环本身仍由 startLoop
   * 的 rig / renderer 守卫挡住，不建渲染器、不加载模型。
   */
  const registerScrollWiring = (section: HTMLElement): void => {
    viewObserver = new IntersectionObserver(
      (entries) => {
        visible = entries.some((entry) => entry.isIntersecting)
        const rect = entries[0]?.boundingClientRect
        if (rect) updateScrollUi(rect)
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
    window.addEventListener('mousemove', onMouseMove, { passive: true })
    window.addEventListener('mousedown', onMouseDown, { passive: true })
    window.addEventListener('mouseup', onMouseUp, { passive: true })
    onScroll()
  }

  onMounted(() => {
    const canvas = canvasRef.value
    const section = sectionRef.value
    if (!canvas || !section) return
    reducedMotion.value = prefersReducedMotion.value

    scene = new THREE.Scene()
    overlayScene = new THREE.Scene()
    camera = new THREE.PerspectiveCamera(45, 1, 1, 200)
    camera.position.set(0, 0, 25)
    overlayCamera = new THREE.PerspectiveCamera(45, 1, 1, 200)
    overlayCamera.position.set(0, 0, 25)
    // 场景灯光只为程序化兜底（MeshStandardMaterial）保留；真 shader
    // 材质不受灯光影响（太阳是 shader 内的 u_sunPosition (−20,0,22)）。
    scene.add(new THREE.HemisphereLight('#ffffff', '#1e293b', 2.4))
    const sun = new THREE.DirectionalLight('#ffffff', 3.2)
    sun.position.set(-20, 0, 22)
    scene.add(sun)
    // dot 实测问题 ③（2026-12-01 最小修复）：先探测后创建。直接
    // new THREE.WebGLRenderer 时，THREE 在抛错前已把 context 创建错误
    // 写进 console，try/catch 拦不住日志；探测失败直接标不可用返回，
    // try/catch 仍保留作第二道防线。
    if (!isWebGLAvailable()) {
      webglUnavailable.value = true
      renderer = null
      registerScrollWiring(section)
      return
    }
    try {
      // ⚠️ 必须手动建 alpha:false 的 context 再传给 renderer，不能只写
      // WebGLRenderer({ alpha: false })：three 新版该参数只决定清屏
      // alpha，context 恒为 alpha:true。fragWhite 写入的 alpha 是 bloom
      // 掩码（0.01，goalPost highPass 读它），overlay 段（约 88.3%–98.8%）
      // 宇航员以 NoBlending 覆盖合成图 alpha 后，若画布 alpha:true，
      // 浏览器会把宇航员按 1% 不透明度合成到舞台白底上——纯白剪影、
      // 细节全洗掉（2026-12-14 过曝根因，96% 复现）。原版同此手动
      // getContext('webgl2', { alpha:false }) 再传 context；勿「简化」回去。
      // premultipliedAlpha:false 亦为原版设置。
      const context = canvas.getContext('webgl2', {
        alpha: false,
        antialias: true,
        premultipliedAlpha: false
      })
      if (!context) {
        // context 创建失败走与无 WebGL 相同的降级（提示 + % 恒 0），
        // 不回退 webgl1（three 0.186 本就只支持 WebGL2）。
        webglUnavailable.value = true
        renderer = null
        registerScrollWiring(section)
        return
      }
      renderer = new THREE.WebGLRenderer({
        canvas,
        context,
        antialias: true,
        alpha: false,
        premultipliedAlpha: false
      })
    } catch {
      // 无 WebGL 时 THREE 建渲染器会抛错；必须就地接住，不能冒泡到全站
      // ErrorBoundary（否则一次挂载失败会让后续所有路由都显示错误页）。
      webglUnavailable.value = true
      renderer = null
      registerScrollWiring(section)
      return
    }
    renderer.setPixelRatio(pixelRatioFor(section.clientWidth, window.innerHeight))
    renderer.setClearColor(new THREE.Color('#000000'), 1)
    // 后期管线 + 隧道/窗口场景（资产异步加载，rig 就绪后绑定共享 uniform）。
    pipeline = new GoalPostPipeline(renderer)
    tunnel = new GoalTunnelScene({
      u_offsetZ: { value: 0 },
      u_blackTunnelTransformRatio: { value: 0 }
    })
    tunnel.attachPipeline(pipeline)
    scene.add(tunnel.container)
    overlayScene.add(tunnel.overlayContainer)
    onResize()

    resizeObserver = new ResizeObserver(onResize)
    resizeObserver.observe(section)
    registerScrollWiring(section)

    void loadReplicaAstronaut().then(({ rig: loadedRig, group, procedural, error }) => {
      usedProcedural.value = procedural
      loadError.value = error
      section.dataset.astronautModel = procedural ? 'procedural' : 'replica'
      if (loadedRig) {
        rig = loadedRig
        for (let i = 0; i < loadedRig.instances.length; i += 1) {
          instanceStates[i] = makeInstanceState(i > 0)
        }
        scene?.add(loadedRig.group)
        // 黑隧道共享 uniform + 反馈 blur 环境纹理接入（第 2 步）。
        tunnel?.bindSharedUniforms({
          u_offsetZ: loadedRig.uniforms.black.u_offsetZ,
          u_blackTunnelTransformRatio:
            loadedRig.uniforms.black.u_blackTunnelTransformRatio
        })
        if (tunnel) {
          loadedRig.setBlackTunnelTexture(tunnel.astronautEnvRT.texture)
          // 隧道资产在 rig 成功后加载（兜底路径不走管线，无需隧道）。
          void tunnel
            .load()
            .then(() => {
              section.dataset.goalTunnel = 'ready'
              if (visible && ranges) renderCurrentFrame(1 / 60)
              startLoop()
            })
            .catch((error: unknown) => {
              section.dataset.goalTunnel = 'error'
              if (tunnel?.maskMesh) tunnel.maskMesh.visible = false
              loadError.value =
                error instanceof Error ? `${error.name}: ${error.message}` : String(error)
            })
        }
      } else {
        proceduralGroup = group
        scene?.add(group)
      }
      if (visible) {
        if (ranges) renderCurrentFrame(1 / 60)
        else renderFrame()
        startLoop()
      }
    })
  })

  onUnmounted(() => {
    cancelAnimationFrame(frame)
    resizeObserver?.disconnect()
    viewObserver?.disconnect()
    window.removeEventListener('scroll', onScroll)
    window.removeEventListener('mousemove', onMouseMove)
    window.removeEventListener('mousedown', onMouseDown)
    window.removeEventListener('mouseup', onMouseUp)
    const disposeMaterial = (material: THREE.Material): void => {
      const withTextures = material as THREE.Material & {
        map?: THREE.Texture | null
      }
      withTextures.map?.dispose()
      material.dispose()
    }
    const disposeObject = (object: THREE.Object3D): void => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
        object.geometry.dispose()
        if (Array.isArray(object.material)) object.material.forEach(disposeMaterial)
        else if (object.material) disposeMaterial(object.material)
      }
    }
    rig?.dispose()
    tunnel?.dispose()
    pipeline?.dispose()
    proceduralGroup?.traverse(disposeObject)
    renderer?.dispose()
    renderer = null
    scene = null
    overlayScene = null
    camera = null
    overlayCamera = null
    pipeline = null
    tunnel = null
    rig = null
    proceduralGroup = null
  })

  return {
    reducedMotion,
    usedProcedural,
    loadError,
    stageOpacity,
    stageClip,
    stageBackground,
    stageBlackRatio,
    webglUnavailable
  }
}
