/**
 * astronautModel — 复刻版宇航员 rig（Lusion 原资产，2026-12-11 佘杰已知情确认使用）
 *
 * 加载层（复刻版 GoalTunnelAstronauts.preInit 的站内重实现）：
 * - 7 件 .buf：4 几何（helmet / helmet_glass / glove_shoes / wearpack，
 *   合计 9,515 顶点）+ 3 动画（in/out 各 100 帧根动画 + 288 帧 × 53 骨骼循环）。
 *   解包见 @/utils/replicaBuf（BufItem._onLoad 公式）。
 * - 贴图：每部件（除 helmet_glass / card）arm/base/nor 三张 webp；
 *   arm+base 按原版 mixChannels 语义 CPU 合成为 armb（RGB=arm，
 *   A=base.r，见 astronautShaders.mergeArmbTexture）；nor 直通；
 *   face.png 为胸前卡片（NearestFilter）；white_matcap.jpg 为 matcap；
 *   earth.webp 为 env，u_blackTunnelTexture 初始占位 earth.webp，
 *   黑隧道就绪后由 useAstronautFall 经 rig.setBlackTunnelTexture
 *   换成反馈 FBO blur 的环境 RT（第 2 步）。
 *   全部贴图 NoColorSpace：原版自定义 shader 不做色彩空间转换。
 * - 材质：真 ShaderMaterial（fragWhite / fragBlack+IS_CLONE / fragCard，
 *   见 @/utils/astronautShaders），不再用 MeshMatcapMaterial 近似。
 *   主宇航员每部件白/黑两套、每帧按 isWhiteTunnelActive 切换；
 *   克隆一套 fragBlack+IS_CLONE One/One 加色，4 克隆共享；
 *   showRatio/clonesShowRatio 进 shader uniform，不再冒充 opacity。
 *   gl_FragColor.a 按原版写 bloom 掩码（后期下一步接入）。
 * - 骨骼：BONE_COUNT = 53。循环动画每骨骼变换是 bind→动画的相对
 *   变换，故 SkinnedMesh 用单位 bind 逆矩阵，骨骼矩阵直接取动画
 *   数据；根变换（in/out 动画）挂在实例 Group 上（= 原版 instancePos/
 *   instanceOrient）。双通道/双帧混合在 CPU 侧完成（偏差说明见
 *   astronautShaders 文件头）。
 * - 卡片：内联 PlaneGeometry(0.2, 0.15) 位于 (0, 1.68, 0.1)，只绑
 *   0 号骨骼；fragCard 用 face.png 5×23 图集 + 程序化 11×11 LED 纹理。
 *
 * 加载失败时用程序化几何兜底（旧 buildProceduralAstronaut），保证
 * 该段不白屏；兜底仍是 MeshStandardMaterial，需要场景灯光
 * （useAstronautFall 保留灯光仅为兜底，真 shader 不受灯光影响）。
 */
import * as THREE from 'three'

import { decodeAnimationBuf, decodeBuf, fetchBuf } from '@/utils/replicaBuf'
import {
  ASTRONAUT_PART_IDS,
  ASTRONAUT_TEXTURED_PART_IDS,
  createAstronautMaterials,
  createAstronautUniforms,
  createLedTexture,
  mergeArmbTexture,
  type AstronautMaterialSet,
  type AstronautPartId,
  type AstronautShaderTextures,
  type AstronautUniforms
} from '@/utils/astronautShaders'
import type { RootAnimationData } from '@/utils/astronautFall'

export const BONE_COUNT = 53
export const REPLICA_PART_IDS = ASTRONAUT_PART_IDS
export type ReplicaPartId = AstronautPartId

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
  /** 按部件索引的 mesh（主实例每帧切换白/黑材质用）。 */
  partMeshes: Record<ReplicaPartId, THREE.SkinnedMesh>
  cardMesh: THREE.SkinnedMesh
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
  /** 共享 uniform 袋：每帧由 useAstronautFall 经 updateAstronautUniforms 写；
   *  黑隧道模块写 uniforms.black.u_offsetZ（与黑隧道共享同一对象）。 */
  uniforms: AstronautUniforms
  materials: AstronautMaterialSet
  /**
   * 接入黑隧道环境纹理（反馈 FBO blur 结果）。默认占位 earth.webp。
   * 传入 null 恢复占位。
   */
  setBlackTunnelTexture: (texture: THREE.Texture | null) => void
  /** 释放全部几何/材质/贴图（共享资源只释放一次）。 */
  dispose: () => void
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
  // 逐顶点 ao 直通为 shader attribute（原版 v_ao，frag 内 ao=v_ao×armb.r）。
  const ao = (attrs.ao as Float32Array | undefined) ?? new Float32Array(vertexCount).fill(1)
  geometry.setAttribute('ao', new THREE.BufferAttribute(ao, 1))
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
  // 原版 card 几何 tangent=(0,0,0,1)、无 ao 属性（WebGL 默认 0，
  // 故克隆卡片 fragBlack 的 v_ao=0、实际不可见）；本站显式填 0 等价。
  const tangent = new Float32Array(vertexCount * 4)
  for (let v = 0; v < vertexCount; v += 1) tangent[v * 4 + 3] = 1
  geometry.setAttribute('tangent', new THREE.BufferAttribute(tangent, 4))
  geometry.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(vertexCount), 1))
  return geometry
}

/**
 * 贴图加载：原版自定义 shader 不做色彩空间转换，全部 NoColorSpace；
 * matcap/env 原版 LinearFilter（L23827–23833），face NearestFilter。
 */
const loadTexture = async (
  url: string,
  options: { nearest?: boolean; linear?: boolean } = {}
): Promise<THREE.Texture> => {
  const texture = await new THREE.TextureLoader().loadAsync(url)
  texture.colorSpace = THREE.NoColorSpace
  if (options.nearest) {
    texture.magFilter = THREE.NearestFilter
    texture.minFilter = THREE.NearestFilter
  }
  if (options.linear) {
    texture.minFilter = THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.generateMipmaps = false
  }
  return texture
}

const buildInstance = (
  geometries: Record<ReplicaPartId, THREE.BufferGeometry>,
  materials: AstronautMaterialSet,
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
  const partMeshes = {} as Record<ReplicaPartId, THREE.SkinnedMesh>
  for (const partId of REPLICA_PART_IDS) {
    const geometry = geometries[partId]
    // 主实例初始黑材质（原版 meshes 初始即 black，每帧 update 再切换）；
    // 克隆固定 IS_CLONE 材质。renderOrder：主 0、card 100、克隆 1000
    // （清单 §2.4/§3.3；原版代码 L23906 有一处 renderOrder 覆写 quirk，
    // 实际克隆为 0，本站按清单意图值 1000，见交付日志）。
    const material = isClone ? materials.clone[partId] : materials.main[partId].black
    const mesh = new THREE.SkinnedMesh(geometry, material)
    mesh.frustumCulled = false
    mesh.bind(skeleton, new THREE.Matrix4())
    mesh.renderOrder = isClone ? 1000 : partId === 'card' ? 100 : 0
    meshes.push(mesh)
    partMeshes[partId] = mesh
    group.add(mesh)
  }
  return { group, bones, skeleton, meshes, partMeshes, cardMesh: partMeshes.card, isClone }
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
    const geometries: Record<ReplicaPartId, THREE.BufferGeometry> = {
      helmet: geometryFromBuf(helmet),
      helmet_glass: geometryFromBuf(helmetGlass),
      glove_shoes: geometryFromBuf(gloveShoes),
      wearpack: geometryFromBuf(wearpack),
      card: cardGeometry()
    }
    const armb: AstronautShaderTextures['armb'] = {}
    const nor: AstronautShaderTextures['nor'] = {}
    const sourceTextures: THREE.Texture[] = []
    for (const partId of ASTRONAUT_TEXTURED_PART_IDS) {
      const [arm, base, norTexture] = await Promise.all([
        loadTexture(`${TEXTURE_BASE}astronaut_${partId}_arm.webp`),
        loadTexture(`${TEXTURE_BASE}astronaut_${partId}_base.webp`),
        loadTexture(`${TEXTURE_BASE}astronaut_${partId}_nor.webp`)
      ])
      // armb 合并后原 arm/base 释放（原版 L23856 dispose 同理）。
      armb[partId] = mergeArmbTexture(arm, base)
      arm.dispose()
      base.dispose()
      nor[partId] = norTexture
      sourceTextures.push(norTexture)
    }
    const [face, matcap, env] = await Promise.all([
      loadTexture(`${TEXTURE_BASE}face.png`, { nearest: true }),
      loadTexture(`${SHARED_TEXTURE_BASE}white_matcap.jpg`, { linear: true }),
      loadTexture(`${SHARED_TEXTURE_BASE}earth.webp`, { linear: true })
    ])
    const led = createLedTexture()
    const textures: AstronautShaderTextures = {
      armb,
      nor,
      matcap,
      env,
      face,
      led,
      // 初始占位 earth.webp；黑隧道环境 RT 就绪后经
      // rig.setBlackTunnelTexture 替换（见文件头）。
      blackTunnel: env
    }
    const uniforms = createAstronautUniforms(textures)
    const materials = createAstronautMaterials(uniforms, textures)
    const inAnimation = decodeAnimationBuf(inAnim, 1)
    const outAnimation = decodeAnimationBuf(outAnim, 1)
    const loop = decodeAnimationBuf(loopAnim, BONE_COUNT)
    const rigGroup = new THREE.Group()
    const instances: ReplicaInstance[] = []
    for (let i = 0; i < 5; i += 1) {
      const instance = buildInstance(geometries, materials, i > 0)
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
      faceTexture: face,
      uniforms,
      materials,
      setBlackTunnelTexture: (texture) => {
        uniforms.black.u_blackTunnelTexture.value = texture ?? env
      },
      dispose: () => {
        for (const geometry of Object.values(geometries)) geometry.dispose()
        for (const material of materials.all) material.dispose()
        for (const texture of Object.values(armb)) texture?.dispose()
        for (const texture of sourceTextures) texture.dispose()
        face.dispose()
        matcap.dispose()
        env.dispose()
        led.dispose()
        for (const instance of instances) instance.skeleton.dispose()
      }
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
