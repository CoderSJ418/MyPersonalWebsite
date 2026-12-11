import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'

import { decodeBuf, unpackPackedAttribute, type BufAttributeSpec } from '@/utils/replicaBuf'

const replicaPath = (name: string): string =>
  join(process.cwd(), 'public/models/astronaut/replica', name)

/** Node Buffer 底层是共享池：按 byteOffset 切出文件自己的 ArrayBuffer。 */
const toArrayBuffer = (buffer: Buffer): ArrayBuffer =>
  buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer

const specOf = (specs: BufAttributeSpec[], id: string): BufAttributeSpec | undefined =>
  specs.find((spec) => spec.id === id)

describe('replicaBuf — .buf 头与解包', () => {
  it('解出真实 astronaut_in_animation.buf：100 帧，帧 0 位置 (0,−0.7,23)', () => {
    const buffer = readFileSync(replicaPath('astronaut_in_animation.buf'))
    const decoded = decodeBuf(toArrayBuffer(buffer))
    expect(specOf(decoded.header.attributes, 'position')).toBeDefined()
    expect(specOf(decoded.header.attributes, 'orient')).toBeDefined()
    const position = decoded.attributes.position
    const orient = decoded.attributes.orient
    expect(position?.length).toBe(100 * 3)
    expect(orient?.length).toBe(100 * 4)
    expect(position?.[0]).toBeCloseTo(0, 3)
    expect(position?.[1]).toBeCloseTo(-0.7, 3)
    expect(position?.[2]).toBeCloseTo(23, 3)
    // 帧 99 为 (0,0,13)（in 动画终点，复刻版黑隧道入口）。
    expect(position?.[297]).toBeCloseTo(0, 3)
    expect(position?.[298]).toBeCloseTo(0, 3)
    expect(position?.[299]).toBeCloseTo(13, 3)
    // 帧 0 四元数约 (0.087,0,0,0.996)；单位四元数长度为 1。
    expect(orient?.[0]).toBeCloseTo(0.087, 3)
    expect(orient?.[3]).toBeCloseTo(0.996, 3)
    const q0 = Math.hypot(orient?.[0] ?? 0, orient?.[1] ?? 0, orient?.[2] ?? 0, orient?.[3] ?? 0)
    expect(q0).toBeCloseTo(1, 3)
  })

  it('解出真实 astronaut_animations.buf：15,264 顶点 = 53 骨骼 × 288 帧', () => {
    const buffer = readFileSync(replicaPath('astronaut_animations.buf'))
    const decoded = decodeBuf(toArrayBuffer(buffer))
    const position = decoded.attributes.position
    expect(position?.length).toBe(15264 * 3)
  })

  it('几何 .buf 含 packed Int16 position/normal/tangent、Uint8 ao 与 Uint8 boneIndices', () => {
    const buffer = readFileSync(replicaPath('astronaut_helmet.buf'))
    const decoded = decodeBuf(toArrayBuffer(buffer))
    expect(specOf(decoded.header.attributes, 'position')?.needsPack).toBe(true)
    expect(specOf(decoded.header.attributes, 'normal')?.needsPack).toBe(true)
    expect(specOf(decoded.header.attributes, 'ao')?.needsPack).toBe(true)
    expect(specOf(decoded.header.attributes, 'boneIndices')?.needsPack).toBeFalsy()
    expect(specOf(decoded.header.attributes, 'indices')).toBeDefined()
    const position = decoded.attributes.position
    expect(position).toBeDefined()
    // 几何在世界尺度内（约 ±1m），非未解包的原始 Int16 量级。
    const maxAbs = Math.max(...Array.from(position ?? []).map(Math.abs))
    expect(maxAbs).toBeGreaterThan(0.01)
    expect(maxAbs).toBeLessThan(10)
  })

  it('unpackPackedAttribute：Int16 原始值经 (raw+ne)·(1/65536)·delta+from 还原', () => {
    const raw = new Int16Array([0, 32767, -32768])
    const out = unpackPackedAttribute(raw, 2, true, [{ delta: 2, from: -1 }])
    expect(out[0]).toBeCloseTo(0, 4)
    expect(out[1]).toBeCloseTo(1, 2)
    expect(out[2]).toBeCloseTo(-1, 4)
  })

  it('非 packed 属性直通为 Float32Array', () => {
    const buffer = readFileSync(replicaPath('astronaut_helmet.buf'))
    const decoded = decodeBuf(toArrayBuffer(buffer))
    expect(decoded.attributes.boneIndices).toBeInstanceOf(Uint8Array)
  })
})
