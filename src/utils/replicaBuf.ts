/**
 * replicaBuf — 复刻版自定义 `.buf` 几何/动画格式解码
 *
 * 格式（复刻版 bundle 内 `BufItem._onLoad`，美化版约 L32238–32320）：
 * 前 4 字节为小端 uint32 的 JSON 头长度，随后是 JSON 头
 *（`vertexCount` / `indexCount` / `attributes`），再后是各属性二进制数据，
 * 按头内顺序依次排列。packed 属性解包公式：
 * `value = (raw + ne) * (1 / 2^(8*bytesPerElement)) * delta + from`，
 * 其中有符号整型 `ne = 2^(8*bytesPerElement-1)`，无符号整型 `ne = 0`；
 * 每个分量用该分量自己的 `packedComponents[j]`（`from`/`delta`）。
 *
 * 本文件是纯解码，不依赖 three / Vue，方便单测。解码结果直接喂给
 * three 的 BufferGeometry / 骨骼动画采样。
 */

export interface BufAttributeSpec {
  id: string
  needsPack?: boolean
  componentSize: number
  storageType: string
  packedComponents?: Array<{ from: number; delta: number }>
}

export interface BufHeader {
  vertexCount: number
  indexCount: number
  meshType?: string
  attributes: BufAttributeSpec[]
}

export type BufAttributeArray = Float32Array | Uint16Array | Uint8Array | Int16Array | Uint32Array | Int32Array | Float64Array

export interface DecodedBuf {
  header: BufHeader
  /** 按属性 id 索引；packed 属性解包后为 Float32Array，其余保持原始类型。 */
  attributes: Record<string, BufAttributeArray>
  vertexCount: number
  indexCount: number
}

const TYPED_CONSTRUCTORS: Record<string, new (buffer: ArrayBufferLike, byteOffset: number, length: number) => BufAttributeArray> = {
  Float32Array,
  Float64Array,
  Int8Array,
  Int16Array,
  Int32Array,
  Uint8Array,
  Uint16Array,
  Uint32Array
} as unknown as Record<string, new (buffer: ArrayBufferLike, byteOffset: number, length: number) => BufAttributeArray>

/** 解包单个 packed 属性（复刻版 BufItem._onLoad 的循环，原样搬运）。 */
export const unpackPackedAttribute = (
  raw: BufAttributeArray,
  bytesPerElement: number,
  isSignedInt: boolean,
  packedComponents: Array<{ from: number; delta: number }>
): Float32Array => {
  const count = raw.length
  const out = new Float32Array(count)
  const divisor = 1 << (bytesPerElement * 8)
  const ne = isSignedInt ? divisor * 0.5 : 0
  const re = 1 / divisor
  // 复刻版循环按顶点 × 分量展开：全局下标 z 的分量取 packedComponents[z % k]。
  for (let i = 0; i < count; i += 1) {
    const component = packedComponents[i % packedComponents.length]
    out[i] = (raw[i] + ne) * re * component.delta + component.from
  }
  return out
}

export const decodeBuf = (buffer: ArrayBuffer): DecodedBuf => {
  const headerLength = new DataView(buffer, 0, 4).getUint32(0, true)
  const headerText = new TextDecoder().decode(new Uint8Array(buffer, 4, headerLength))
  const header = JSON.parse(headerText) as BufHeader
  const attributes: Record<string, BufAttributeArray> = {}
  let offset = 4 + headerLength
  for (const spec of header.attributes) {
    const count = spec.id === 'indices' ? header.indexCount : header.vertexCount
    const total = count * spec.componentSize
    const Ctor = TYPED_CONSTRUCTORS[spec.storageType]
    if (!Ctor) throw new Error(`replicaBuf: 不支持的 storageType ${spec.storageType}（属性 ${spec.id}）`)
    const raw = new Ctor(buffer, offset, total) as unknown as BufAttributeArray
    const bytesPerElement = (Ctor as unknown as { BYTES_PER_ELEMENT: number }).BYTES_PER_ELEMENT
    if (spec.needsPack) {
      if (!spec.packedComponents) throw new Error(`replicaBuf: packed 属性 ${spec.id} 缺少 packedComponents`)
      attributes[spec.id] = unpackPackedAttribute(
        raw,
        bytesPerElement,
        spec.storageType.indexOf('Int') === 0,
        spec.packedComponents
      )
    } else {
      attributes[spec.id] = raw
    }
    offset += total * bytesPerElement
  }
  return { header, attributes, vertexCount: header.vertexCount, indexCount: header.indexCount }
}

export const fetchBuf = async (url: string): Promise<DecodedBuf> => {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`replicaBuf: 加载失败 ${url}（HTTP ${response.status}）`)
  return decodeBuf(await response.arrayBuffer())
}

/** 动画 .buf（in/out/loop）：position(3) + orient(4)，按帧 × 骨骼展开。 */
export interface DecodedAnimation {
  positions: Float32Array
  orients: Float32Array
  frameCount: number
  boneCount: number
}

export const decodeAnimationBuf = (decoded: DecodedBuf, boneCount: number): DecodedAnimation => {
  const positions = decoded.attributes.position
  const orients = decoded.attributes.orient
  if (!positions || !orients) throw new Error('replicaBuf: 动画 .buf 缺少 position/orient 属性')
  if (positions.length % 3 !== 0 || orients.length % 4 !== 0) {
    throw new Error('replicaBuf: 动画 .buf 属性长度不是分量数的整数倍')
  }
  const frameCount = positions.length / 3 / boneCount
  if (!Number.isInteger(frameCount)) throw new Error('replicaBuf: 动画帧数不是整数')
  return {
    positions: positions as Float32Array,
    orients: orients as Float32Array,
    frameCount,
    boneCount
  }
}
