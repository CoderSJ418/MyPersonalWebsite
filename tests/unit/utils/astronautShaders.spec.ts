import { describe, expect, it } from 'vitest'
import * as THREE from 'three'

import {
  ASTRONAUT_FRAG_BLACK,
  ASTRONAUT_FRAG_CARD,
  ASTRONAUT_FRAG_WHITE,
  ASTRONAUT_VERTEX_SHADER,
  composeArmbPixels,
  createAstronautMaterials,
  createAstronautUniforms,
  updateAstronautUniforms,
  type AstronautShaderTextures
} from '@/utils/astronautShaders'

const stubTextures = (): AstronautShaderTextures => {
  const tex = (): THREE.Texture => new THREE.Texture()
  return {
    armb: { helmet: tex(), glove_shoes: tex(), wearpack: tex() },
    nor: { helmet: tex(), glove_shoes: tex(), wearpack: tex() },
    matcap: tex(),
    env: tex(),
    face: tex(),
    led: tex(),
    blackTunnel: tex()
  }
}

describe('composeArmbPixels（mixChannels arm RGB + base.r→A）', () => {
  it('RGB 取 arm、A 取 base.r，并翻行对齐 flipY 的 nor', () => {
    // 2×2：arm 每像素可辨认，base.r 每像素不同。
    const arm = new Uint8ClampedArray([
      10, 11, 12, 255, 20, 21, 22, 255, // 顶行
      30, 31, 32, 255, 40, 41, 42, 255 // 底行
    ])
    const base = new Uint8ClampedArray([
      100, 0, 0, 255, 110, 0, 0, 255,
      120, 0, 0, 255, 130, 0, 0, 255
    ])
    const out = composeArmbPixels(arm, base, 2, 2)
    // 输出首行 = 图像底行（DataTexture v=0），A = 对应 base.r。
    expect(Array.from(out)).toEqual([
      30, 31, 32, 120, 40, 41, 42, 130,
      10, 11, 12, 100, 20, 21, 22, 110
    ])
  })
})

describe('shader 原文关键公式', () => {
  it('fragWhite：matcap 反相、盒反射、LED 点光、alpha 掩码 0.01', () => {
    expect(ASTRONAUT_FRAG_WHITE).toContain('0.5 + 0.5 * (1.0 - texture2D(u_matcapTexture, uv).r)')
    expect(ASTRONAUT_FRAG_WHITE).toContain('boxIntersection')
    expect(ASTRONAUT_FRAG_WHITE).toContain('u_faceLedLight')
    expect(ASTRONAUT_FRAG_WHITE).toContain('mix(u_bgColor, color, vec3(u_showRatio * 0.8 + 0.2))')
    expect(ASTRONAUT_FRAG_WHITE).toContain('gl_FragColor.a = 0.01')
    expect(ASTRONAUT_FRAG_WHITE).toContain('#ifndef IS_HELMET_GLASS')
  })

  it('fragBlack：IS_CLONE 分支、sdBoxFrame SDF 辉光、环境采样、alpha 公式', () => {
    expect(ASTRONAUT_FRAG_BLACK).toContain('#ifdef IS_CLONE')
    expect(ASTRONAUT_FRAG_BLACK).toContain('blackTunnelEnvDiff * 3.5 * blackTunnelEnvDiff')
    expect(ASTRONAUT_FRAG_BLACK).toContain('float sdBoxFrame')
    expect(ASTRONAUT_FRAG_BLACK).toContain('exp(-sdf * 0.25) * blackTunnelEnvDiff * 2.')
    expect(ASTRONAUT_FRAG_BLACK).toContain('texture2D(u_blackTunnelTexture, 0.25 * uvDiff)')
    expect(ASTRONAUT_FRAG_BLACK).toContain('mix(u_bgColor, gl_FragColor.rgb, vec3(u_showRatio))')
    expect(ASTRONAUT_FRAG_BLACK).toContain('gl_FragColor.a *= (0.5 + fresnel * 0.9)')
  })

  it('fragCard：LED 纹理 pow 2.2、2.5 增益、alpha=texel.r*0.35', () => {
    expect(ASTRONAUT_FRAG_CARD).toContain('fract(v_uv * vec2(20., 15.))')
    expect(ASTRONAUT_FRAG_CARD).toContain('ledMask * 2.5')
    expect(ASTRONAUT_FRAG_CARD).toContain('gl_FragColor.a = texel.r * 0.35')
  })

  it('顶点：three skinning 双骨骼 + ao/tangent attribute + 原版 varying', () => {
    expect(ASTRONAUT_VERTEX_SHADER).toContain('#include <skinning_pars_vertex>')
    expect(ASTRONAUT_VERTEX_SHADER).toContain('skinWeight.x * getBoneMatrix(skinIndex.x)')
    expect(ASTRONAUT_VERTEX_SHADER).toContain('attribute float ao')
    expect(ASTRONAUT_VERTEX_SHADER).toContain('v_worldTangent')
  })
})

describe('createAstronautMaterials 混合状态（原版 L23866–23909）', () => {
  it('主白/黑 NoBlending（alpha=bloom 掩码直写 RT，第 2 步切换）；克隆 One/One + IS_CLONE + depthTest 关；卡片 One/One', () => {
    const textures = stubTextures()
    const uniforms = createAstronautUniforms(textures)
    const materials = createAstronautMaterials(uniforms, textures)

    const helmetWhite = materials.main.helmet.white
    // 原版混合：主材质 NoBlending，gl_FragColor.a 即 bloom 掩码。
    expect(helmetWhite.blending).toBe(THREE.NoBlending)
    expect(helmetWhite.defines.IS_WHITE).toBe('1')
    expect(helmetWhite.defines.IS_CLONE).toBeUndefined()
    expect(helmetWhite.side).toBe(THREE.DoubleSide)
    expect(helmetWhite.transparent).toBe(true)

    const helmetBlack = materials.main.helmet.black
    expect(helmetBlack.blending).toBe(THREE.NoBlending)
    expect(helmetBlack.defines.IS_BLACK).toBe('1')
    // 非克隆绝不能带 IS_CLONE 键（three 里 false 值仍生成 #define）。
    expect(helmetBlack.defines.IS_CLONE).toBeUndefined()

    const clone = materials.clone.helmet
    expect(clone.defines.IS_CLONE).toBe('1')
    expect(clone.blending).toBe(THREE.CustomBlending)
    expect(clone.blendSrc).toBe(THREE.OneFactor)
    expect(clone.blendDst).toBe(THREE.OneFactor)
    expect(clone.blendSrcAlpha).toBe(THREE.OneFactor)
    expect(clone.blendDstAlpha).toBe(THREE.OneFactor)
    expect(clone.depthTest).toBe(false)

    expect(materials.main.helmet_glass.white.defines.IS_HELMET_GLASS).toBe('1')
    // helmet_glass / card 借 helmet 的 armb/nor。
    expect(materials.main.helmet_glass.black.uniforms.u_armbTexture.value).toBe(textures.armb.helmet)
    expect(materials.clone.card.uniforms.u_norTexture.value).toBe(textures.nor.helmet)

    const card = materials.main.card.white
    expect(card.fragmentShader).toBe(ASTRONAUT_FRAG_CARD)
    expect(card.blending).toBe(THREE.CustomBlending)
    expect(card.depthTest).toBe(false)
    expect(card.depthWrite).toBe(false)
    expect(card.uniforms.u_cardTextureSize.value).toEqual(new THREE.Vector2(5, 23))
  })

  it('uniform 默认值：sunPosition/ambient/faceLedColor 与原版一致，共享引用', () => {
    const textures = stubTextures()
    const uniforms = createAstronautUniforms(textures)
    const materials = createAstronautMaterials(uniforms, textures)
    expect(uniforms.white.u_sunPosition.value).toEqual(new THREE.Vector3(-20, 0, 22))
    expect(uniforms.black.u_sunPosition.value).toEqual(new THREE.Vector3(-20, 0, 22))
    expect((uniforms.shared.u_ambientColor.value as THREE.Color).getHexString()).toBe('566d80')
    expect((uniforms.white.u_faceLedColor.value as THREE.Color).getHexString()).toBe('aaaafb')
    expect(uniforms.black.u_sunFactor.value).toBe(1)
    expect(uniforms.black.u_offsetZ.value).toBe(0)
    // 同一 uniform 对象被多材质共享（写一次全生效）。
    expect(materials.main.helmet.white.uniforms.u_showRatio).toBe(uniforms.shared.u_showRatio)
    expect(materials.clone.wearpack.uniforms.u_alpha).toBe(uniforms.clone.u_alpha)
    expect(materials.main.glove_shoes.black.uniforms.u_blackTunnelTexture).toBe(
      uniforms.black.u_blackTunnelTexture
    )
  })
})

describe('updateAstronautUniforms（原版 update L24043–24045）', () => {
  const baseParams = {
    time: 3,
    bgColor: '#000000',
    showRatio: 1,
    clonesShowRatio: 0.5,
    blackFrameInRatio: 0.25,
    isBlackTunnelActive: true,
    blackTunnelRatio: 0.2,
    whiteFrameBreakRatio: 0,
    whiteTunnelRatio: 0,
    astronautDropRatio: 0,
    cardBasePosition: new THREE.Vector3(1, 2, 13),
    faceLedLight: 0,
    cardUvOffset: new THREE.Vector2(0.2, 0.5),
    cardOpacity: 0
  }

  it('黑隧道段：sunFactor/blackTunnelRatio/endRatio 按 smoothstep 驱动', () => {
    const uniforms = createAstronautUniforms(stubTextures())
    updateAstronautUniforms(uniforms, baseParams)
    expect(uniforms.shared.u_time.value).toBe(3)
    expect(uniforms.shared.u_showRatio.value).toBe(1)
    expect(uniforms.black.u_frameIn.value).toBe(0.25)
    // smoothstep(.1,.2,.2)=1 → sunFactor 0；smoothstep(.1,.3,.2)=0.5
    expect(uniforms.black.u_sunFactor.value).toBeCloseTo(0)
    expect(uniforms.black.u_blackTunnelRatio.value).toBeCloseTo(0.5)
    expect(uniforms.black.u_endRatio.value).toBe(0)
    expect(uniforms.clone.u_alpha.value).toBe(0.5)
    // tint：whiteFrameBreakRatio=0 → 0
    expect((uniforms.white.u_tintColor.value as THREE.Color).getHex()).toBe(0)
    expect(uniforms.white.u_cardPosition.value).toEqual(new THREE.Vector3(1, 2.9, 13))
    expect(uniforms.card.u_cardUvOffset.value).toEqual(new THREE.Vector2(0.2, 0.5))
  })

  it('非黑隧道：sunFactor 回 1、blackTunnelRatio/endRatio 归 0；tint 按 drop 衰减', () => {
    const uniforms = createAstronautUniforms(stubTextures())
    updateAstronautUniforms(uniforms, {
      ...baseParams,
      isBlackTunnelActive: false,
      whiteFrameBreakRatio: 0.5,
      astronautDropRatio: 0,
      bgColor: '#ffffff',
      showRatio: 0.4
    })
    expect(uniforms.black.u_sunFactor.value).toBe(1)
    expect(uniforms.black.u_blackTunnelRatio.value).toBe(0)
    expect(uniforms.black.u_endRatio.value).toBe(0)
    expect(uniforms.shared.u_showRatio.value).toBe(0.4)
    expect((uniforms.shared.u_bgColor.value as THREE.Color).getHexString()).toBe('ffffff')
    // fit(0,1,0,.2,1)=1 → tint = #2533c2 全量（ColorManagement 线性化后往返一致）
    const tint = uniforms.white.u_tintColor.value as THREE.Color
    expect(tint.getHexString()).toBe('2533c2')
  })
})
