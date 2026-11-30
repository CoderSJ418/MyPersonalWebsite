/**
 * astronautModel — 宇航员 three.js 模型加载与场景小品
 *
 * 模型：Mint "White Astronaut Space Suit"（CC0 1.0，见
 * public/models/astronaut/README.md）。Lusion 的 person.buf 一件没拿。
 * 世界包围盒约 0.905 × 1.912 × 0.628（Y-up）；原点在模型中心
 * （脚底 y ≈ -0.957），加载后按包围盒居中、只缩放、不旋转。
 * 无 Draco、无 transmission、无骨架。
 *
 * GLB 加载失败时（文件缺失/损坏）用程序化几何兜底：头盔球体 + 身体
 * 胶囊 + 背包 + 四肢，保证该段不白屏；兜底与否由调用方按需记录。
 */
import * as THREE from 'three'

import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

/** 立起后的目标身高（世界单位） */
export const ASTRONAUT_HEIGHT = 1.9
/** Mint 模型世界包围盒高度约 1.912 单位（Y-up） */
const MODEL_HEIGHT = 1.912

/**
 * 释放模型加载器资源（组件卸载时调用）。
 * 当前 Mint 模型不需要 Draco 解码器，此为空操作；保留导出是因为
 * useAstronautFall 在卸载时调用它，将来换回 Draco 模型时再恢复。
 */
export const disposeAstronautLoader = (): void => {}

const suitMaterial = (color: string): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.08 })

const visorMaterial = (): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color: '#d9a441', roughness: 0.15, metalness: 0.9 })

/** 程序化风格化宇航员：仅 GLB 加载失败时的兜底，不作主模型。 */
export const buildProceduralAstronaut = (): THREE.Group => {
  const group = new THREE.Group()
  const suit = suitMaterial('#e8edf2')
  const accent = suitMaterial('#2563eb')

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.26, 32, 32), suit)
  helmet.position.y = 0.68
  group.add(helmet)
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.21, 32, 32), visorMaterial())
  visor.position.set(0, 0.68, 0.1)
  visor.scale.set(1, 0.85, 0.6)
  group.add(visor)

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.42, 8, 24), suit)
  torso.position.y = 0.05
  group.add(torso)
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.06), accent)
  chest.position.set(0, 0.22, 0.3)
  group.add(chest)
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.52, 0.18), suit)
  pack.position.set(0, 0.12, -0.36)
  group.add(pack)

  const limb = (x: number, y: number, zRotation: number, isArm: boolean): void => {
    const mesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(isArm ? 0.09 : 0.11, isArm ? 0.34 : 0.4, 8, 16),
      suit
    )
    mesh.position.set(x, y, 0)
    mesh.rotation.z = zRotation
    group.add(mesh)
  }
  limb(-0.42, 0.18, 0.5, true)
  limb(0.42, 0.18, -0.5, true)
  limb(-0.18, -0.62, 0.12, false)
  limb(0.18, -0.62, -0.12, false)
  return group
}

/**
 * 加载 Mint Astronaut.glb，按包围盒居中并缩放到目标身高。
 * 该 GLB 无 Draco 压缩、无 transmission，不配 DRACOLoader、不用
 * 清 transmission；模型原点在中心，须按包围盒中心偏移，否则
 * 掉落位置会整体偏（脚底不在 y=0）。
 * 返回 { group, procedural, error }：procedural 为 true 表示走了程序化兜底，
 * error 为失败原因（成功时为 null），供组件如实展示。
 */
export const loadAstronautModel = async (modelSrc: string): Promise<{
  group: THREE.Group
  procedural: boolean
  error: string | null
}> => {
  const loader = new GLTFLoader()
  try {
    const gltf = await loader.loadAsync(modelSrc)
    const inner = new THREE.Group()
    inner.add(gltf.scene)
    // 不旋转：Mint 模型已是 Y-up 直立。先算包围盒中心，再缩放、再按
    // 中心偏移（偏移量须乘缩放倍数），使模型中心落在 group 原点。
    inner.updateMatrixWorld(true)
    const center = new THREE.Box3().setFromObject(inner).getCenter(new THREE.Vector3())
    const scale = ASTRONAUT_HEIGHT / MODEL_HEIGHT
    inner.scale.setScalar(scale)
    inner.position.set(-center.x * scale, -center.y * scale, -center.z * scale)
    const group = new THREE.Group()
    group.add(inner)
    return { group, procedural: false, error: null }
  } catch (error) {
    return {
      group: buildProceduralAstronaut(),
      procedural: true,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    }
  }
}

/** 程序化星场：低端机由调用方按 particleScale 减半。 */
export const buildStarfield = (count: number): THREE.Points => {
  const positions = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 14
    positions[i * 3 + 1] = (Math.random() - 0.5) * 9
    positions[i * 3 + 2] = -1.5 - Math.random() * 3
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const material = new THREE.PointsMaterial({
    color: '#ffffff',
    size: 0.035,
    transparent: true,
    opacity: 0.85,
    sizeAttenuation: true
  })
  return new THREE.Points(geometry, material)
}
