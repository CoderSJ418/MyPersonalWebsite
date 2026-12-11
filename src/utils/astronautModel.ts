/**
 * astronautModel — 复刻版宇航员 rig（Lusion 原资产，2026-12-11 佘杰已知情确认使用）
 *
 * 加载层（复刻版 GoalTunnelAstronauts.preInit 的站内重实现）：
 * - 7 件 .buf：4 几何（helmet / helmet_glass / glove_shoes / wearpack，
 *   合计 9,515 顶点）+ 3 动画（in/out 各 100 帧根动画 + 288 帧 × 53 骨骼循环）。
 *   解包见 @/utils/replicaBuf（BufItem._onLoad 公式）。
 * - 贴图：每部件（除 helmet_glass / card）arm/base/nor 三张 webp；
 *   arm 通道 = R:ao / G:粗糙度 / B:金属度（复刻版 armb 合并后即此布局，
 *   本站直接用同一张 arm 贴图喂 aoMap/roughnessMap/metalnessMap 的对应
 *   通道——MeshMatcapMaterial 只取 aoMap 的 R 通道，粗糙/金属由 matcap
 *   近似，见下）；base 为 albedo；nor 为法线。face.png 为胸前卡片
 *   （NearestFilter）；white_matcap.jpg 为共用 matcap。
 * - 材质：复刻版是自定义 ShaderMaterial（matcap + env + armb/nor +
 *   太阳向量 (−20,0,22)）。本站用 MeshMatcapMaterial 近似同一路数
 *   （matcap + map + normalMap + aoMap，无场景灯光参与），不逐行复刻
 *   fragWhite/fragBlack（含黑隧道反馈 FBO 环境、网格 SDF 发光、bloom）。
 *   earth.webp 已拷入 public/textures/tunnels/，当前材质路数不用它，
 *   留作以后 shader 工作备用（见 IMPL-LOG）。
 * - 骨骼：BONE_COUNT = 53。循环动画纹理的每骨骼变换是 bind→动画的
 *   相对变换（实测：蒙皮后包围盒 y ∈ [−0.93, +0.93]，与复刻版 shader
 *   数学一致），故 SkinnedMesh 用单位 bind 逆矩阵，骨骼矩阵直接取
 *   动画数据；根变换（in/out 动画）挂在实例 Group 上。
 * - 克隆：1 主 + 4 克隆（复刻版 CLONES_COUNT = 4），克隆材质为加色
 *   混合、透明度跟 clonesShowRatio。
 * - 卡片：内联 PlaneGeometry(0.2, 0.15) 位于 (0, 1.68, 0.1)，只绑
 *   0 号骨骼；face.png 以 5×23 网格做 LED 逐格点亮（map.offset/repeat）。
 *
 * 加载失败时用程序化几何兜底（旧 buildProceduralAstronaut），保证
 * 该段不白屏；兜底与否由调用方按需记录。
 */
import * as THREE from 'three'

import { decodeAnimationBuf, decodeBuf, fetchBuf } from '@/utils/replicaBuf'
import type { RootAnimationData } from '@/utils/astronautFall'

export const BONE_COUNT = 53
export const REPLICA_PART_IDS = ['helmet', 'helmet_glass', 'glove_shoes', 'wearpack', 'card'] as const
export type ReplicaPartId = (typeof REPLICA_PART_IDS)[number]
const TEXTURED_PART_IDS: ReplicaPartId[] = ['helmet', 'glove_shoes', 'wearpack']

const MODEL_BASE = '/models/astronaut/replica/'
const TEXTURE_BASE = '/textures/tunnels/astronaut/'
const SHARED_TEXTURE_BASE = '/textures/tunnels/'

const GEOMETRY_FILES: Record<Exclude<ReplicaPartId, 'card'>, string> = {
  helmet: 'astronaut_helmet.buf',
  helmet_glass: 'astronaut_helmet_glass.buf',
  glove_shoes: 'astronaut_glove_shoes.buf',
  wearpack: 'astronaut_wearpack.buf'
}

export interface ReplicaInstance {
  group: THREE.Group
  bones: THREE.Bone[]
  skeleton: THREE.Skeleton
  meshes: THREE.SkinnedMesh[]
  /** 本实例全部材质（主实例调 showRatio，克隆调 clonesShowRatio）。 */
  materials: THREE.Material[]
  cardMesh: THREE.SkinnedMesh
  cardMaterial: THREE.MeshBasicMaterial
  isClone: boolean
}

export interface ReplicaRig {
  group: THREE.Group
  instances: ReplicaInstance[]
  inAnimation: RootAnimationData
  outAnimation: RootAnimationData
  loopPositions: Float32Array
  loopOrients: Float32Array
  loopFrameCount: number
  faceTexture: THREE.Texture
}

/** 程序化风格化宇航员：仅复刻资产加载失败时的兜底，不作主模型。 */
export const buildProceduralAstronaut = (): THREE.Group => {
  const suit = (color: string): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.08 })
  const suitMat = suit('#e8edf2')
  const accent = suit('#2563eb')
  const visor = new THREE.MeshStandardMaterial({ color: '#d9a441', roughness: 0.15, metalness: 0.9 })
  const group = new THREE.Group()
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.26, 32, 32), suitMat)
  helmet.position.y = 0.68
  group.add(helmet)
  const visorMesh = new THREE.Mesh(new THREE.SphereGeometry(0.21, 32, 32), visor)
  visorMesh.position.set(0, 0.68, 0.1)
  visorMesh.scale.set(1, 0.85, 0.6)
  group.add(visorMesh)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.42, 8, 24), suitMat)
  torso.position.y = 0.05
  group.add(torso)
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.06), accent)
  chest.position.set(0, 0.22, 0.3)
  group.add(chest)
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.52, 0.18), suitMat)
  pack.position.set(0, 0.12, -0.36)
  group.add(pack)
  const limb = (x: number, y: number, zRotation: number, isArm: boolean): void => {
    const mesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(isArm ? 0.09 : 0.11, isArm ? 0.34 : 0.4, 8, 16),
      suitMat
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

const padSkinAttributes = (
  geometry: THREE.BufferGeometry,
  boneIndices: ArrayLike<number>,
  boneWeights: ArrayLike<number>,
  vertexCount: number
): void => {
  const skinIndex = new Uint16Array(vertexCount * 4)
  const skinWeight = new Float32Array(vertexCount * 4)
  for (let v = 0; v < vertexCount; v += 1) {
    skinIndex[v * 4] = boneIndices[v * 2] ?? 0
    skinIndex[v * 4 + 1] = boneIndices[v * 2 + 1] ?? 0
    skinWeight[v * 4] = boneWeights[v * 2] ?? 0
    skinWeight[v * 4 + 1] = boneWeights[v * 2 + 1] ?? 0
  }
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4))
}

const geometryFromBuf = (decoded: ReturnType<typeof decodeBuf>): THREE.BufferGeometry => {
  const geometry = new THREE.BufferGeometry()
  const attrs = decoded.attributes
  const vertexCount = decoded.vertexCount
  const position = attrs.position as Float32Array
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  if (attrs.normal) geometry.setAttribute('normal', new THREE.BufferAttribute(attrs.normal as Float32Array, 3))
  if (attrs.uv) geometry.setAttribute('uv', new THREE.BufferAttribute(attrs.uv as Float32Array, 2))
  if (attrs.tangent) geometry.setAttribute('tangent', new THREE.BufferAttribute(attrs.tangent as Float32Array, 4))
  if (attrs.ao) {
    // 复刻版 shader 用逐顶点 ao（v_ao × armb.r）；three 没有逐顶点 ao
    // 属性，近似为逐顶点灰度色（vertexColors），暗部仍暗。
    const ao = attrs.ao as Float32Array
    const color = new Float32Array(vertexCount * 3)
    for (let v = 0; v < vertexCount; v += 1) {
      color[v * 3] = ao[v]
      color[v * 3 + 1] = ao[v]
      color[v * 3 + 2] = ao[v]
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
  }
  const indices = attrs.indices
  if (indices) {
    const indexArray =
      indices instanceof Uint8Array ? Uint16Array.from(indices) : (indices as Uint16Array | Uint32Array)
    geometry.setIndex(new THREE.BufferAttribute(indexArray, 1))
  }
  padSkinAttributes(
    geometry,
    attrs.boneIndices as ArrayLike<number>,
    attrs.boneWeights as Float32Array,
    vertexCount
  )
  return geometry
}

const cardGeometry = (): THREE.BufferGeometry => {
  const geometry = new THREE.PlaneGeometry(0.2, 0.15)
  geometry.translate(0, 1.68, 0.1)
  const vertexCount = geometry.getAttribute('position').count
  const boneIndices = new Uint8Array(vertexCount * 2)
  const boneWeights = new Float32Array(vertexCount * 2)
  for (let v = 0; v < vertexCount; v += 1) boneWeights[v * 2] = 1
  padSkinAttributes(geometry, boneIndices, boneWeights, vertexCount)
  return geometry
}

interface ReplicaTextures {
  base: Partial<Record<ReplicaPartId, THREE.Texture>>
  arm: Partial<Record<ReplicaPartId, THREE.Texture>>
  nor: Partial<Record<ReplicaPartId, THREE.Texture>>
  face: THREE.Texture
  matcap: THREE.Texture
}

const loadTexture = async (url: string, srgb: boolean, nearest = false): Promise<THREE.Texture> => {
  const texture = await new THREE.TextureLoader().loadAsync(url)
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace
  if (nearest) {
    texture.magFilter = THREE.NearestFilter
    texture.minFilter = THREE.NearestFilter
  }
  return texture
}

const buildInstance = (
  geometries: Partial<Record<ReplicaPartId, THREE.BufferGeometry>>,
  textures: ReplicaTextures,
  isClone: boolean
): ReplicaInstance => {
  const group = new THREE.Group()
  const bones: THREE.Bone[] = []
  for (let i = 0; i < BONE_COUNT; i += 1) {
    const bone = new THREE.Bone()
    bone.name = `astronaut-bone-${i}`
    bones.push(bone)
    group.add(bone)
  }
  const skeleton = new THREE.Skeleton(
    bones,
    bones.map(() => new THREE.Matrix4())
  )
  const meshes: THREE.SkinnedMesh[] = []
  const materials: THREE.Material[] = []
  let cardMesh: THREE.SkinnedMesh | null = null
  let cardMaterial: THREE.MeshBasicMaterial | null = null
  for (const partId of REPLICA_PART_IDS) {
    const geometry = geometries[partId]
    if (!geometry) continue
    let material: THREE.Material
    if (partId === 'card') {
      const face = textures.face.clone()
      face.needsUpdate = true
      // LED 网格 5×23：只采样其中一格，offset 每帧更新。
      face.repeat.set(1 / 5, 1 / 23)
      material = new THREE.MeshBasicMaterial({
        map: face,
        color: new THREE.Color('#ddddff'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        side: THREE.DoubleSide
      })
      cardMaterial = material
    } else if (partId === 'helmet_glass') {
      material = new THREE.MeshMatcapMaterial({
        matcap: textures.matcap,
        color: new THREE.Color('#5b6b7c'),
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide
      })
    } else {
      material = new THREE.MeshMatcapMaterial({
        matcap: textures.matcap,
        map: textures.base[partId] ?? null,
        normalMap: textures.nor[partId] ?? null,
        aoMap: textures.arm[partId] ?? null,
        vertexColors: true,
        transparent: true,
        side: THREE.DoubleSide
      })
    }
    if (isClone) {
      material.transparent = true
      material.blending = THREE.AdditiveBlending
      material.depthWrite = false
      material.depthTest = false
      material.opacity = 0
    }
    const mesh = new THREE.SkinnedMesh(geometry, material)
    mesh.frustumCulled = false
    mesh.bind(skeleton, new THREE.Matrix4())
    if (partId === 'card') {
      mesh.renderOrder = 100
      cardMesh = mesh
    }
    meshes.push(mesh)
    materials.push(material)
    group.add(mesh)
  }
  if (!cardMesh || !cardMaterial) throw new Error('astronautModel: 卡片部件缺失')
  return { group, bones, skeleton, meshes, materials, cardMesh, cardMaterial, isClone }
}

/**
 * 加载复刻版宇航员 rig。成功返回 rig（1 主 + 4 克隆）；任一文件失败
 * 返回程序化兜底（procedural=true，rig=null），不抛到组件外。
 */
export const loadReplicaAstronaut = async (): Promise<{
  rig: ReplicaRig | null
  group: THREE.Group
  procedural: boolean
  error: string | null
}> => {
  try {
    const [helmet, helmetGlass, gloveShoes, wearpack, inAnim, outAnim, loopAnim] = await Promise.all([
      fetchBuf(`${MODEL_BASE}${GEOMETRY_FILES.helmet}`),
      fetchBuf(`${MODEL_BASE}${GEOMETRY_FILES.helmet_glass}`),
      fetchBuf(`${MODEL_BASE}${GEOMETRY_FILES.glove_shoes}`),
      fetchBuf(`${MODEL_BASE}${GEOMETRY_FILES.wearpack}`),
      fetchBuf(`${MODEL_BASE}astronaut_in_animation.buf`),
      fetchBuf(`${MODEL_BASE}astronaut_out_animation.buf`),
      fetchBuf(`${MODEL_BASE}astronaut_animations.buf`)
    ])
    const geometries: Partial<Record<ReplicaPartId, THREE.BufferGeometry>> = {
      helmet: geometryFromBuf(helmet),
      helmet_glass: geometryFromBuf(helmetGlass),
      glove_shoes: geometryFromBuf(gloveShoes),
      wearpack: geometryFromBuf(wearpack),
      card: cardGeometry()
    }
    const textures: ReplicaTextures = { base: {}, arm: {}, nor: {}, face: null as unknown as THREE.Texture, matcap: null as unknown as THREE.Texture }
    for (const partId of TEXTURED_PART_IDS) {
      const [arm, base, nor] = await Promise.all([
        loadTexture(`${TEXTURE_BASE}astronaut_${partId}_arm.webp`, false),
        loadTexture(`${TEXTURE_BASE}astronaut_${partId}_base.webp`, true),
        loadTexture(`${TEXTURE_BASE}astronaut_${partId}_nor.webp`, false)
      ])
      textures.arm[partId] = arm
      textures.base[partId] = base
      textures.nor[partId] = nor
    }
    textures.face = await loadTexture(`${TEXTURE_BASE}face.png`, true, true)
    textures.matcap = await loadTexture(`${SHARED_TEXTURE_BASE}white_matcap.jpg`, true)
    const inAnimation = decodeAnimationBuf(inAnim, 1)
    const outAnimation = decodeAnimationBuf(outAnim, 1)
    const loop = decodeAnimationBuf(loopAnim, BONE_COUNT)
    const rigGroup = new THREE.Group()
    const instances: ReplicaInstance[] = []
    for (let i = 0; i < 5; i += 1) {
      const instance = buildInstance(geometries, textures, i > 0)
      instances.push(instance)
      rigGroup.add(instance.group)
    }
    const rig: ReplicaRig = {
      group: rigGroup,
      instances,
      inAnimation: { positions: inAnimation.positions, orients: inAnimation.orients, frameCount: inAnimation.frameCount },
      outAnimation: { positions: outAnimation.positions, orients: outAnimation.orients, frameCount: outAnimation.frameCount },
      loopPositions: loop.positions,
      loopOrients: loop.orients,
      loopFrameCount: loop.frameCount,
      faceTexture: textures.face
    }
    return { rig, group: rigGroup, procedural: false, error: null }
  } catch (error) {
    return {
      rig: null,
      group: buildProceduralAstronaut(),
      procedural: true,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    }
  }
}
