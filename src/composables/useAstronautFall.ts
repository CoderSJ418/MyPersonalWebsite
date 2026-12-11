/**
 * useAstronautFall — 复刻版宇航员掉落的三维场景管理
 *
 * 行为（复刻版 GoalTunnelAstronauts / GoalTunnels / CameraControls 的站内重实现）：
 * - 9 段 ranges 时间轴（4200vh 跑道）驱动全部运动：in-animation（黑标题段，
 *   cubicIn）→ out-animation（白隧道两段线性）→ 掉落段 y dip −0.4；
 *   288 帧骨骼循环双通道混合；Z 向接近/远离 + baked 四元数翻转；
 *   二阶弹簧 + 布朗抖动；4 克隆；胸前 LED 卡片。
 * - 镜头：远相机 (0,0,25) 注视 (0,0,24)，动态 FOV 重算 + dollyZoom +
 *   视口偏移（含出场推出）+ 鼠标视差。
 * - 显隐：无舞台 opacity 驱动宇航员本身——showRatio 混入材质透明度、
 *   克隆/卡片按 ratio 可见、背景黑→白→黑切换；fixed 舞台的淡入淡出只
 *   负责页边让位（见 astronautFall.ts 文件头），页底恒归零。
 * - 原生滚动 + getBoundingClientRect，不做滚动劫持（M3 明确不搬）。
 * - 减少动态（G15 有意偏差）：姿态冻结在 blackFrameIn 中点，只渲染一帧，
 *   读数恒 50；无 WebGL（P4-F1）：仍注册滚动接线，文案可见、读数恒 0。
 * - 性能：复用 M15 renderQuality（DPR 上限 1.5 + 像素预算）；离开视口
 *   时 IntersectionObserver 暂停渲染循环。卸载时清理全部监听、循环与 GPU 资源。
 */
import { onMounted, onUnmounted, ref } from 'vue'
import type { Ref } from 'vue'
import * as THREE from 'three'

import { useRenderQuality } from '@/composables/useRenderQuality'
import {
  astronautClonesShowRatio,
  astronautCopyOpacityForRect,
  astronautShowRatio,
  BrownianMotion,
  cardActiveAmount,
  computeGoalRanges,
  computeGoalRatios,
  ease,
  fit,
  goalBackgroundColor,
  goalCameraFov,
  goalCameraLookStrength,
  goalCopyTransform,
  goalCopyVisible,
  goalDollyZoomOffset,
  goalExitPushPx,
  goalReadout,
  GOAL_FRAME_HEIGHT_VH,
  loopChannel1,
  loopChannel2Frame,
  loopLinearBlend,
  NARROW_ASTRONAUT_SCALE,
  NARROW_SCREEN_ASPECT,
  rootFrameForRatios,
  sampleRootAnimation,
  SecondOrderDynamicsVec3,
  Simple1DNoise,
  stageOpacityForRect,
  tunnelTitleTransform,
  type GoalRanges,
  type GoalRatios
} from '@/utils/astronautFall'
import { BONE_COUNT, loadReplicaAstronaut } from '@/utils/astronautModel'
import type { ReplicaRig } from '@/utils/astronautModel'
import { isWebGLAvailable } from '@/utils/webglSupport'

export interface AstronautFallRefs {
  sectionRef: Ref<HTMLElement | null>
  canvasRef: Ref<HTMLCanvasElement | null>
  progressRef: Ref<HTMLSpanElement | null>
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
  /** 无 WebGL 的环境（单元测试 happy-dom、极旧浏览器）下建渲染器会抛错，置位后本段只留文字。 */
  const webglUnavailable = ref(false)
  /** 舞台不透明度（0..1）：只负责 fixed 舞台在页边的进/出让位，见 astronautFall.ts。 */
  const stageOpacity = ref(0)
  /** 文案不透明度：淡入窗口 × 复刻版可见性（blackFrameIn 完成即隐藏）。 */
  const copyOpacity = ref(0)
  /** 文案帧内缩放/旋转/平移锚点（复刻版 GoalSection.update；减少动态与无 WebGL 时恒等）。 */
  const copyScale = ref(1)
  const copyRotate = ref(0)
  /** 平移单位为文案容器百分比，随 blackFrameIn 把文案锚点送到视口中心。 */
  const copyTranslateX = ref(0)
  const copyTranslateY = ref(0)
  /** 隧道标题（复刻版 blackTitle 段 scale 1→12 + 淡出；本站自写文案）。 */
  const titleVisible = ref(false)
  const titleScale = ref(1)
  const titleOpacity = ref(0)
  const titleSpread = ref(0)
  /** 舞台背景色（黑→白→黑；无 WebGL 时恒黑，保证降级文案可读）。 */
  const stageBackground = ref('#000000')
  const { pixelRatioFor, prefersReducedMotion } = useRenderQuality()

  let renderer: THREE.WebGLRenderer | null = null
  let scene: THREE.Scene | null = null
  let camera: THREE.PerspectiveCamera | null = null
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

  const computeRanges = (rect: DOMRect): GoalRanges => {
    const section = sectionRef.value
    const vh = window.innerHeight
    const sectionHeight = section ? section.offsetHeight : 0
    const sectionTop = section ? rect.top + window.scrollY : 0
    const belowHeight =
      document.documentElement.scrollHeight - (sectionTop + sectionHeight)
    ranges = computeGoalRanges(sectionHeight, vh, belowHeight)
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
   * 滚动驱动的 UI（文案/标题/背景/读数）与 ranges：onScroll 与 IO 回调都走这里。
   * 无 WebGL 时文案不按复刻版隐藏——否则降级用户会在 4200vh 跑道里看到
   * 一段空白黑段（P4-F1：降级文案必须全程可见）。
   */
  const updateScrollUi = (rect: DOMRect): void => {
    const currentRanges = computeRanges(rect)
    const offsetY = window.innerHeight - rect.top
    targetOffsetY = offsetY
    const ratios = computeGoalRatios(currentRanges, effectiveOffsetY())
    stageOpacity.value = stageOpacityForRect(rect.top, rect.bottom, window.innerHeight)
    const fadeIn = astronautCopyOpacityForRect(rect.top, window.innerHeight)
    const copyShown = webglUnavailable.value ? true : goalCopyVisible(ratios)
    copyOpacity.value = copyShown ? fadeIn : 0
    if (webglUnavailable.value || prefersReducedMotion.value) {
      copyScale.value = 1
      copyRotate.value = 0
      copyTranslateX.value = 0
      copyTranslateY.value = 0
    } else {
      const transform = goalCopyTransform(ratios.blackFrameInRatio)
      copyScale.value = transform.scale
      copyRotate.value = transform.rotate
      copyTranslateX.value = transform.translateX
      copyTranslateY.value = transform.translateY
    }
    const title = tunnelTitleTransform(ratios.blackTitleRatio)
    titleVisible.value = !webglUnavailable.value && title.visible
    titleScale.value = title.scale
    titleOpacity.value = title.opacity
    titleSpread.value = title.spread
    stageBackground.value = webglUnavailable.value
      ? '#000000'
      : goalBackgroundColor(ratios)
    if (webglUnavailable.value && progressRef.value) progressRef.value.textContent = '0'
  }

  const onScroll = (): void => {
    const section = sectionRef.value
    if (!section) return
    updateScrollUi(section.getBoundingClientRect())
    startLoop()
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
      renderer.setPixelRatio(pixelRatioFor(width, height))
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
    computeRanges(section.getBoundingClientRect())
    if (rig && visible) renderCurrentFrame(1 / 60)
  }

  // -- 相机（复刻版 CameraControls.update + GoalTunnels.updateRatios） ----

  const updateCamera = (ratios: GoalRatios, viewportWidth: number, viewportHeight: number): void => {
    if (!camera || !ranges) return
    const frameHeightPx = GOAL_FRAME_HEIGHT_VH * viewportHeight
    camera.position.set(0, 0, 25)
    camera.lookAt(0, 0, 24)
    camera.near = 1
    camera.far = 200
    const baseFov = goalCameraFov(ratios, viewportHeight, frameHeightPx)
    const dollyOffset = goalDollyZoomOffset(ratios, tunnelTime)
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
    const extraX = 0
    const extraY = -goalExitPushPx(ranges, effectiveOffsetY())
    camera.setViewOffset(viewportWidth, viewportHeight, extraX, extraY, viewportWidth, viewportHeight)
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
        speed = fit(dropRatio, 0.9, 1, 0, 1)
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

      // 材质透明度 / 可见性。
      if (g === 0) {
        for (const material of instance.materials) {
          if (material === instance.cardMaterial) continue
          material.opacity = showRatio
        }
        instance.group.visible = true
      } else {
        const cloneVisible = !ratios.isWhiteTunnelActive && clonesShowRatio > 0
        instance.group.visible = cloneVisible
        for (const material of instance.materials) {
          if (material === instance.cardMaterial) continue
          material.opacity = clonesShowRatio
        }
      }
    }

    // 胸前卡片：dropRatio ≥ 0.95 可见；LED 网格逐格点亮。
    const main = rig.instances[0]
    const cardActive = cardActiveAmount(dropRatio)
    cardTime = cardActive > 0 ? cardTime + dt : 0
    const cells = 5 * (23 + 1)
    const n = Math.floor((10 * cardTime) % cells)
    const k = Math.min(
      2,
      Math.max(0, 0.5 + Math.max(0, cardNoise.getFbm(time * 8, 3) + 0.5) * 4)
    )
    main.cardMesh.visible = dropRatio >= 0.95
    main.cardMaterial.opacity = dropRatio < 0.5 ? 0 : k * cardActive
    const cardMap = main.cardMaterial.map
    if (cardMap) cardMap.offset.set((n % 5) / 5, (23 - Math.floor(n / 5)) / 23)
    for (let g = 1; g < rig.instances.length; g += 1) {
      const clone = rig.instances[g]
      clone.cardMesh.visible = clone.group.visible
      clone.cardMaterial.opacity = clonesShowRatio
    }

    rig.group.updateMatrixWorld(true)
    for (const instance of rig.instances) instance.skeleton.update()
  }

  const renderCurrentFrame = (dt: number): void => {
    if (!renderer || !scene || !camera || !ranges) return
    const offsetY = effectiveOffsetY()
    const ratios = computeGoalRatios(ranges, offsetY)
    tunnelTime += dt
    time += dt
    updateCamera(ratios, window.innerWidth, window.innerHeight)
    if (rig) {
      updateAstronaut(ratios, dt)
      renderer.setClearColor(new THREE.Color(goalBackgroundColor(ratios)), 1)
    } else if (proceduralGroup) {
      proceduralGroup.position.set(0, 0, 18)
      renderer.setClearColor(new THREE.Color('#000000'), 1)
    }
    updateReadout(ranges, offsetY)
    renderer.render(scene, camera)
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
   * 只驱动 stageOpacity / copyOpacity 与进度目标——无 WebGL 提前返回
   * 分支与渲染器构造失败分支也必须调它，否则 stageOpacity 恒为 0，
   * 降级文案随舞台一并透明，4200vh 段落全白。含首次 onScroll() 调用，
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
    onScroll()
  }

  onMounted(() => {
    const canvas = canvasRef.value
    const section = sectionRef.value
    if (!canvas || !section) return
    reducedMotion.value = prefersReducedMotion.value

    scene = new THREE.Scene()
    camera = new THREE.PerspectiveCamera(45, 1, 1, 200)
    camera.position.set(0, 0, 25)
    // 程序化兜底（MeshStandardMaterial）与面罩玻璃需要场景灯光；
    // matcap 主材质不受灯光影响。太阳方向按复刻版 (−20, 0, 22)。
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
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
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
    const disposeMaterial = (material: THREE.Material): void => {
      const withTextures = material as THREE.Material & {
        map?: THREE.Texture | null
        aoMap?: THREE.Texture | null
        normalMap?: THREE.Texture | null
        matcap?: THREE.Texture | null
      }
      withTextures.map?.dispose()
      withTextures.aoMap?.dispose()
      withTextures.normalMap?.dispose()
      withTextures.matcap?.dispose()
      material.dispose()
    }
    const disposeObject = (object: THREE.Object3D): void => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
        object.geometry.dispose()
        if (Array.isArray(object.material)) object.material.forEach(disposeMaterial)
        else if (object.material) disposeMaterial(object.material)
      }
    }
    rig?.group.traverse(disposeObject)
    proceduralGroup?.traverse(disposeObject)
    renderer?.dispose()
    renderer = null
    scene = null
    camera = null
    rig = null
    proceduralGroup = null
  })

  return {
    reducedMotion,
    usedProcedural,
    loadError,
    stageOpacity,
    copyOpacity,
    copyScale,
    copyRotate,
    copyTranslateX,
    copyTranslateY,
    titleVisible,
    titleScale,
    titleOpacity,
    titleSpread,
    stageBackground,
    webglUnavailable
  }
}
