/**
 * goalPost — 宇航员段后期管线（第 2 步）
 *
 * 队列顺序（复刻版 Postprocessing，清单 §4.1）：
 * 场景 → sceneRT（UnsignedByte + depth texture，alpha=bloom 掩码）
 * → GoalTunnelEfx 运动模糊（fragmentShader$4 深度重投影 16 tap，
 *   pretty L22917–22972）→ Bloom（highPass alpha 掩码 + halo 鬼影，
 *   L31721–31748；桌面 FFT 卷积核 convolutionSrcFrag L31766）
 * → PreUfx 层（frameBg 遮罩 / 掉落宇航员 / 碎玻璃，bloom 之后）
 * → ScreenPaintDistortion 全站鼠标扭曲（renderOrder 75，排在
 *   PreUfx 50 之后、PostUfx 100 之前；返工第 4 步，offsetRatio
 *   =1−E 进框后滚动不刷轨迹）→ 画布。DOM 文字永不扭曲。
 *
 * Bloom（v6，2026-12-22 67% 整屏过曝修复）：恢复原版桌面 FFT
 * 卷积路径，不再用移动端 5 级高斯金字塔 + 星芒近似。原版
 * USE_CONVOLUTION = !isMobile || USE_HD，highPassMultiplier=1；
 * 卷积 RT 为 powerTwoCeiling(size/2)>>1，核为多指数衰减 +
 * 十字/对角星芒，输出增益 amount×1024/base⁴×0.85，saturation
 * 直接作用于 bloom 缓存。场景/Efx/合成/final 与反馈、环境 RT
 * 同步恢复原版 UnsignedByteType：此前全链 HalfFloat 让黑隧道
 * 反馈乘数（0.5+feedback.r×2.5）无上界正反馈，连续滚动数秒后
 * 整幅冲到纯白带品红；原版 byte RT 把反馈钳在 0..1，环路有界。
 * 只有 highPass/FFT 内部保留 HalfFloat（原版同）。
 *
 * 其它适配：sceneRT 不开 MSAA（反馈 FBO 需在 HD 网格 onAfterRender
 * 时读当前 RT 颜色，MSAA 未 resolve 前不可读；原版有
 * clearMultisampleRenderTargetState 处理 + SMAA，本站以 DPR 上限
 * 1.5 的 renderQuality 代偿，日志注明）；getBlueNoise 无蓝噪声
 * 贴图资产，用 hash 噪声等价抖动（只影响采样抖动相位）。
 */
import * as THREE from 'three'

import type { GoalPostParams } from '@/utils/goalTunnel'
import { ScreenPaintPass, prefersReducedMotionNow } from '@/utils/screenPaint'

const FS_VERTEX = /* glsl */ `
varying vec2 v_uv;
void main() {
  v_uv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const BLUE_NOISE_GLSL = /* glsl */ `
vec3 getBlueNoise(vec2 coord) {
  vec3 p = fract(vec3(coord.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.xxy + p.yzz) * p.zyx);
}
`

const COPY_FRAG = /* glsl */ `
uniform sampler2D u_texture;
varying vec2 v_uv;
void main() { gl_FragColor = texture2D(u_texture, v_uv); }
`

/** fragmentShader$4（L22917–22920）原文；getBlueNoise 见文件头适配。 */
const EFX_FRAG = /* glsl */ `
uniform sampler2D u_texture;
uniform sampler2D u_depthTexture;
uniform mat4 u_projectionViewInverseMatrix;
uniform mat4 u_prevProjectionViewMatrix;
uniform vec2 u_aspect;
uniform float u_amount;
varying vec2 v_uv;
${BLUE_NOISE_GLSL}
void main() {
  vec3 bnoise = getBlueNoise(gl_FragCoord.xy);
  float depth = texture2D(u_depthTexture, v_uv + bnoise.yz * 0.01 * u_aspect).r;
  vec4 ndc = vec4(v_uv.xy * 2.0 - 1.0, depth, 1.0);
  vec4 worldPos = u_projectionViewInverseMatrix * ndc;
  vec4 prevPos = u_prevProjectionViewMatrix * worldPos;
  prevPos /= prevPos.w;
  prevPos.xy = prevPos.xy * 0.5 + 0.5;
  vec2 velocity = (prevPos.xy - v_uv) / 16.0 * u_amount;
  vec2 uv = v_uv + bnoise.xy * velocity;
  vec4 color = vec4(0.0);
  float weightSum = 0.0;
  float weight = 1.0;
  float weightFalloff = 1.0;
  for (int i = 0; i < 16; i++) {
    color += texture2D(u_texture, uv) * weight;
    uv += velocity;
    weightSum += weight;
    weight *= weightFalloff;
  }
  gl_FragColor = color / weightSum;
}
`

/** highPassFrag（L31721–31748）原文（USE_CONVOLUTION 分支，无 USE_LENS_DIRT）。 */
const HIGH_PASS_FRAG = /* glsl */ `
uniform sampler2D u_texture;
uniform float u_luminosityThreshold;
uniform float u_smoothWidth;
uniform float u_amount;
uniform float u_convolutionBuffer;
#ifdef USE_HALO
uniform vec2 u_texelSize;
uniform vec2 u_aspect;
uniform float u_haloWidth;
uniform float u_haloRGBShift;
uniform float u_haloStrength;
uniform float u_haloMaskInner;
uniform float u_haloMaskOuter;
#endif
varying vec2 v_uv;
void main() {
  vec2 uv = (v_uv - 0.5) * (1.0 + u_convolutionBuffer) + 0.5;
  vec4 texel = texture2D(u_texture, uv);
  vec3 luma = vec3(0.299, 0.587, 0.114);
  float v = dot(texel.xyz, luma);
  float alpha = texel.a * u_amount;
  gl_FragColor = vec4(texel.rgb * alpha, 1.0);
  #ifdef USE_HALO
  vec2 toCenter = (uv - 0.5) * u_aspect;
  vec2 ghostUv = 1.0 - (toCenter + 0.5);
  vec2 ghostVec = (vec2(0.5) - ghostUv);
  vec2 direction = normalize(ghostVec);
  vec2 haloVec = direction * u_haloWidth;
  float weight = length(vec2(0.5) - fract(ghostUv + haloVec));
  weight = pow(1.0 - weight, 3.0);
  vec3 distortion = vec3(-u_texelSize.x, 0.0, u_texelSize.x) * u_haloRGBShift;
  float zoomBlurRatio = fract(atan(toCenter.y, toCenter.x) * 40.0) * 0.05 + 0.95;
  ghostUv *= zoomBlurRatio;
  vec2 haloUv = ghostUv + haloVec;
  vec3 halo = vec3(
    texture2D(u_texture, haloUv + direction * distortion.r).r,
    texture2D(u_texture, haloUv + direction * distortion.g).g,
    texture2D(u_texture, haloUv + direction * distortion.b).b
  ) * u_haloStrength * smoothstep(u_haloMaskInner, u_haloMaskOuter, length(toCenter));
  gl_FragColor.rgb += halo;
  #endif
  gl_FragColor.rgb *= max(abs(uv.x - 0.5), abs(uv.y - 0.5)) > 0.5 ? 0.0 : 1.0;
}
`

/** fftFrag（Stockham 蝶形，HORIZTONAL 为原版拼写，defines 须一致）。 */
const FFT_FRAG = /* glsl */ `
uniform sampler2D u_texture;
uniform vec2 u_texelSize;
uniform float u_subtransformSize;
uniform float u_normalization;
uniform bool u_isForward;
const float TWOPI = 6.283185307179586;
void main() {
  #ifdef HORIZTONAL
  float index = gl_FragCoord.x - 0.5;
  #else
  float index = gl_FragCoord.y - 0.5;
  #endif
  float evenIndex =
    floor(index / u_subtransformSize) * (u_subtransformSize * 0.5) +
    mod(index, u_subtransformSize * 0.5);
  #ifdef HORIZTONAL
  vec2 evenPos = vec2(evenIndex, gl_FragCoord.y) * u_texelSize;
  vec2 oddPos = evenPos + vec2(0.5, 0.0);
  #else
  vec2 evenPos = vec2(gl_FragCoord.x, evenIndex) * u_texelSize;
  vec2 oddPos = evenPos + vec2(0.0, 0.5);
  #endif
  vec4 even = texture2D(u_texture, evenPos);
  vec4 odd = texture2D(u_texture, oddPos);
  float twiddleArgument = (u_isForward ? TWOPI : -TWOPI) * (index / u_subtransformSize);
  vec2 twiddle = vec2(cos(twiddleArgument), sin(twiddleArgument));
  gl_FragColor =
    (even + vec4(twiddle.x * odd.xy - twiddle.y * odd.zw,
                 twiddle.y * odd.xy + twiddle.x * odd.zw)) * u_normalization;
}
`

/** convolutionSrcFrag：多指数衰减 + 十字/对角星芒核（中心经 fract 回绕）。 */
const CONVOLUTION_SRC_FRAG = /* glsl */ `
uniform vec2 u_aspect;
varying vec2 v_uv;
void main() {
  vec2 toCenter = (fract(v_uv + 0.5) - 0.5) * u_aspect;
  vec2 rotToCenter =
    mat2(0.7071067811865476, -0.7071067811865476,
         0.7071067811865476, 0.7071067811865476) * toCenter;
  float res =
    exp(-length(toCenter) * 1.0) * 0.05 +
    exp(-length(toCenter) * 7.5) * 0.5 +
    exp(-length(toCenter) * 25.0) * 1.0 +
    exp(-length(toCenter * vec2(1.0, 10.0)) * 30.0) * 20.0 +
    exp(-length(toCenter * vec2(1.0, 20.0)) * 60.0) * 300.0 +
    exp(-length(toCenter * vec2(10.0, 1.0)) * 30.0) * 20.0 +
    exp(-length(toCenter * vec2(20.0, 1.0)) * 60.0) * 300.0 +
    exp(-length(rotToCenter * vec2(1.0, 8.0)) * 37.5) * 12.0 +
    exp(-length(rotToCenter * vec2(1.0, 20.0)) * 75.0) * 300.0 +
    exp(-length(rotToCenter * vec2(20.0, 1.0)) * 75.0) * 300.0;
  gl_FragColor = vec4(res, res, 0.0, 0.0);
}
`

/** convolutionMixFrag：频域复数乘法。 */
const CONVOLUTION_MIX_FRAG = /* glsl */ `
uniform sampler2D u_texture;
uniform sampler2D u_kernelTexture;
varying vec2 v_uv;
void main() {
  vec4 a = texture2D(u_texture, v_uv);
  vec4 b = texture2D(u_kernelTexture, v_uv);
  gl_FragColor = vec4(a.xy * b.xy - a.zw * b.zw, a.xy * b.zw + a.zw * b.xy);
}
`

/** convolutionCacheFrag：输出增益 + saturation（直接作用于 bloom）。 */
const CONVOLUTION_CACHE_FRAG = /* glsl */ `
uniform sampler2D u_texture;
uniform float u_amount;
uniform float u_saturation;
varying vec2 v_uv;
void main() {
  gl_FragColor = texture2D(u_texture, v_uv) * u_amount;
  gl_FragColor.rgb = mix(
    vec3(dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114))),
    gl_FragColor.rgb,
    u_saturation
  );
}
`

/** convolutionFrag：场景 + 卷积 bloom（bloom UV 按 buffer 收缩）+ dither。 */
const CONVOLUTION_COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D u_texture;
uniform sampler2D u_bloomTexture;
uniform float u_convolutionBuffer;
varying vec2 v_uv;
float rand(vec2 co) {
  return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
}
vec3 dithering(vec3 color) {
  float gridPosition = rand(gl_FragCoord.xy);
  vec3 shift = vec3(0.25 / 255.0, -0.25 / 255.0, 0.25 / 255.0);
  shift = mix(2.0 * shift, -2.0 * shift, gridPosition);
  return color + shift;
}
void main() {
  vec4 c = texture2D(u_texture, v_uv);
  vec2 bloomUv = (v_uv - 0.5) / (1.0 + u_convolutionBuffer) + 0.5;
  gl_FragColor = c + texture2D(u_bloomTexture, bloomUv);
  gl_FragColor.rgb = dithering(gl_FragColor.rgb);
  gl_FragColor.a = 1.0;
}
`

/** blur9FragmentShader（原版 Blur 类）原文权重。 */
const BLUR9_FRAG = /* glsl */ `
uniform sampler2D u_texture;
uniform vec2 u_delta;
varying vec2 v_uv;
void main() {
  vec4 color = texture2D(u_texture, v_uv) * 0.1633;
  vec2 delta = u_delta;
  color += texture2D(u_texture, v_uv - delta) * 0.1531;
  color += texture2D(u_texture, v_uv + delta) * 0.1531;
  delta += u_delta;
  color += texture2D(u_texture, v_uv - delta) * 0.12245;
  color += texture2D(u_texture, v_uv + delta) * 0.12245;
  delta += u_delta;
  color += texture2D(u_texture, v_uv - delta) * 0.0918;
  color += texture2D(u_texture, v_uv + delta) * 0.0918;
  delta += u_delta;
  color += texture2D(u_texture, v_uv - delta) * 0.051;
  color += texture2D(u_texture, v_uv + delta) * 0.051;
  gl_FragColor = color;
}
`

/**
 * 场景链 RT 类型（原版 fboHelper.createRenderTarget 默认
 * UnsignedByteType）：RGB 与 alpha 掩码都被钳在 0..1，黑隧道
 * 反馈环路因此有界。highPass/FFT 内部才用 HalfFloatType。
 */
export const GOAL_SCENE_RT_TYPE = THREE.UnsignedByteType
export const GOAL_FFT_RT_TYPE = THREE.HalfFloatType
/** 原版 Bloom.convolutionBuffer。 */
export const GOAL_CONVOLUTION_BUFFER = 0.1

const makeRenderTarget = (
  type: THREE.TextureDataType = GOAL_SCENE_RT_TYPE,
  nearest = false
): THREE.WebGLRenderTarget =>
  new THREE.WebGLRenderTarget(1, 1, {
    type,
    // 原版 fboHelper.createRenderTarget(w,h,nearest,type)：FFT 内部
    // RT 为 NearestFilter，线性过滤会污染蝶形采样的频域值。
    minFilter: nearest ? THREE.NearestFilter : THREE.LinearFilter,
    magFilter: nearest ? THREE.NearestFilter : THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false
  })

const powerTwoCeiling = (value: number): number => {
  const base = Math.ceil(Math.log2(Math.max(1, value)))
  return 2 ** base
}

/** 原版 setPostprocessing 卷积尺寸：powerTwoCeiling(size / 2) >> 1。 */
export function goalConvolutionSize(
  width: number,
  height: number
): { width: number; height: number } {
  return {
    width: Math.max(1, powerTwoCeiling(width / 2) >> 1),
    height: Math.max(1, powerTwoCeiling(height / 2) >> 1)
  }
}

/** 原版 FFT 输出增益：amount×1024 / ceil(log2(w×h))⁴ × 0.85。 */
export function goalConvolutionGain(
  amount: number,
  fftWidth: number,
  fftHeight: number
): number {
  const base = Math.ceil(Math.log2(Math.max(2, fftWidth * fftHeight)))
  return ((amount * 1024) / base ** 4) * 0.85
}

export interface GoalOverlayPasses {
  /** PreUfx 场景（遮罩 + 玻璃 + 可能的掉落宇航员组）。 */
  scene: THREE.Scene
  mask: THREE.Object3D | null
  glass: THREE.Object3D | null
  /** 掉落段宇航员组（在 overlay 场景内时非 null，用 extra 偏移相机单独画）。 */
  astronaut: THREE.Object3D | null
}

export class GoalPostPipeline {
  /** GoalTunnelEfx 状态（offsetPosition 原版拼写 offsetPostion，语义同）。 */
  efxAmount = 1
  efxActive = false
  efxOffsetPosition = new THREE.Vector3()
  efxOffsetRotation = new THREE.Euler()
  private efxNeedsSync = true
  private hasSizeChanged = true

  private readonly renderer: THREE.WebGLRenderer
  private readonly fsScene = new THREE.Scene()
  private readonly fsCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly fsMesh: THREE.Mesh
  private readonly copyMaterial: THREE.ShaderMaterial
  private readonly efxMaterial: THREE.ShaderMaterial
  private readonly highPassMaterial: THREE.ShaderMaterial
  private readonly fftHorizontalMaterial: THREE.ShaderMaterial
  private readonly fftVerticalMaterial: THREE.ShaderMaterial
  private readonly convolutionSrcMaterial: THREE.ShaderMaterial
  private readonly convolutionMixMaterial: THREE.ShaderMaterial
  private readonly convolutionCacheMaterial: THREE.ShaderMaterial
  private readonly compositeMaterial: THREE.ShaderMaterial
  private readonly blur9Material: THREE.ShaderMaterial

  private sceneRT: THREE.WebGLRenderTarget
  private efxRT = makeRenderTarget()
  private compositeRT = makeRenderTarget()
  /** PreUfx 合成目标（扭曲 pass 的输入）；带 depth 供 overlay 三子 pass。 */
  private finalRT = new THREE.WebGLRenderTarget(1, 1, {
    type: GOAL_SCENE_RT_TYPE,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false
  })
  /** 全站鼠标 ScreenPaint（本段 context 内一份 paint RT）。 */
  private readonly screenPaint = new ScreenPaintPass()
  private highPassRT = makeRenderTarget(GOAL_FFT_RT_TYPE)
  private fftSrcRT = makeRenderTarget(GOAL_FFT_RT_TYPE, true)
  private fftCacheRT1 = makeRenderTarget(GOAL_FFT_RT_TYPE, true)
  private fftCacheRT2 = makeRenderTarget(GOAL_FFT_RT_TYPE, true)
  /** 原版 fftBloomOutCacheRT 为默认 byte RT，bloom 输出先钳 0..1。 */
  private bloomOutRT = makeRenderTarget()
  private width = 1
  private height = 1
  private fftWidth = 1
  private fftHeight = 1

  private readonly projectionViewMatrix = new THREE.Matrix4()
  private readonly prevProjectionViewMatrix = new THREE.Matrix4()
  private readonly projectionViewInverseMatrix = new THREE.Matrix4()
  private readonly finalPrevMatrix = new THREE.Matrix4()
  private readonly extraTransformMatrix = new THREE.Matrix4()
  private readonly tmpQuaternion = new THREE.Quaternion()
  private readonly unitScale = new THREE.Vector3(1, 1, 1)

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer
    const depthTexture = new THREE.DepthTexture(1, 1)
    depthTexture.type = THREE.UnsignedInt248Type
    this.sceneRT = new THREE.WebGLRenderTarget(1, 1, {
      type: GOAL_SCENE_RT_TYPE,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture
    })
    const fsMaterial = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: FS_VERTEX,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending
      })
    this.copyMaterial = fsMaterial(COPY_FRAG, { u_texture: { value: null } })
    this.efxMaterial = fsMaterial(EFX_FRAG, {
      u_texture: { value: null },
      u_depthTexture: { value: null },
      u_projectionViewInverseMatrix: { value: this.projectionViewInverseMatrix },
      u_prevProjectionViewMatrix: { value: this.finalPrevMatrix },
      u_aspect: { value: new THREE.Vector2(1, 1) },
      u_amount: { value: 1 }
    })
    this.highPassMaterial = fsMaterial(HIGH_PASS_FRAG, {
      u_texture: { value: null },
      u_luminosityThreshold: { value: 0 },
      u_smoothWidth: { value: 0 },
      u_amount: { value: 1 },
      u_convolutionBuffer: { value: GOAL_CONVOLUTION_BUFFER },
      u_texelSize: { value: new THREE.Vector2(1, 1) },
      u_aspect: { value: new THREE.Vector2(1, 1) },
      u_haloWidth: { value: 0.6 },
      u_haloRGBShift: { value: 0.015 },
      u_haloStrength: { value: 0 },
      u_haloMaskInner: { value: 0.3 },
      u_haloMaskOuter: { value: 0.5 }
    })
    // FFT 横/纵材质共用同一 uniforms 对象（原版同），只差 define。
    const fftUniforms: Record<string, THREE.IUniform> = {
      u_texture: { value: null },
      u_texelSize: { value: new THREE.Vector2(1, 1) },
      u_subtransformSize: { value: 0 },
      u_normalization: { value: 0 },
      u_isForward: { value: true }
    }
    this.fftHorizontalMaterial = fsMaterial(FFT_FRAG, fftUniforms)
    this.fftHorizontalMaterial.defines.HORIZTONAL = '1'
    this.fftVerticalMaterial = fsMaterial(FFT_FRAG, fftUniforms)
    this.convolutionSrcMaterial = fsMaterial(CONVOLUTION_SRC_FRAG, {
      u_aspect: { value: new THREE.Vector2(1, 1) }
    })
    this.convolutionMixMaterial = fsMaterial(CONVOLUTION_MIX_FRAG, {
      u_texture: { value: null },
      u_kernelTexture: { value: this.fftSrcRT.texture }
    })
    this.convolutionCacheMaterial = fsMaterial(CONVOLUTION_CACHE_FRAG, {
      u_texture: { value: null },
      u_amount: { value: 0 },
      u_saturation: { value: 1 }
    })
    this.compositeMaterial = fsMaterial(CONVOLUTION_COMPOSITE_FRAG, {
      u_texture: { value: null },
      u_bloomTexture: { value: this.bloomOutRT.texture },
      u_convolutionBuffer: { value: GOAL_CONVOLUTION_BUFFER }
    })
    this.blur9Material = fsMaterial(BLUR9_FRAG, {
      u_texture: { value: null },
      u_delta: { value: new THREE.Vector2() }
    })
    this.fsMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copyMaterial)
    this.fsMesh.frustumCulled = false
    this.fsScene.add(this.fsMesh)
  }

  /** drawing buffer 像素尺寸（CSS × DPR，由调用方按 renderQuality 算）。 */
  resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width))
    const h = Math.max(1, Math.floor(height))
    if (w === this.width && h === this.height) return
    this.width = w
    this.height = h
    this.hasSizeChanged = true
    this.sceneRT.setSize(w, h)
    this.efxRT.setSize(w, h)
    this.compositeRT.setSize(w, h)
    this.finalRT.setSize(w, h)
    this.screenPaint.resize(w, h)
    const fft = goalConvolutionSize(w, h)
    this.highPassRT.setSize(fft.width, fft.height)
    if (fft.width !== this.fftWidth || fft.height !== this.fftHeight) {
      this.fftWidth = fft.width
      this.fftHeight = fft.height
      this.fftSrcRT.setSize(fft.width, fft.height)
      this.fftCacheRT1.setSize(fft.width, fft.height)
      this.fftCacheRT2.setSize(fft.width, fft.height)
      this.bloomOutRT.setSize(fft.width, fft.height)
      // 核只随尺寸重建：src → FFT(forward) 存入 fftSrcRT（原版同）。
      const aspectScale = h / Math.max(w, h)
      this.convolutionSrcMaterial.uniforms.u_aspect.value.set(
        (w / h) * aspectScale,
        aspectScale
      )
      this.renderFs(this.convolutionSrcMaterial, this.fftCacheRT1)
      this.renderFFT(this.fftCacheRT1, this.fftSrcRT, true)
      this.convolutionMixMaterial.uniforms.u_kernelTexture.value = this.fftSrcRT.texture
      this.compositeMaterial.uniforms.u_bloomTexture.value = this.bloomOutRT.texture
    }
  }

  /**
   * 原版 renderFFT：横向 log2(w) 遍 + 纵向 log2(h) 遍蝶形，
   * 第一遍 normalization=1/sqrt(w×h)，其后为 1；总遍数为偶数时
   * 结果落在输入 RT，copy 回输出 RT。
   */
  private renderFFT(
    input: THREE.WebGLRenderTarget,
    output: THREE.WebGLRenderTarget,
    forward: boolean
  ): void {
    const w = input.width
    const h = input.height
    const horizontalPasses = Math.round(Math.log2(w))
    const verticalPasses = Math.round(Math.log2(h))
    const totalPasses = horizontalPasses + verticalPasses
    const uniforms = this.fftHorizontalMaterial.uniforms
    let source = input
    let target = output
    for (let pass = 0; pass < totalPasses; pass += 1) {
      const horizontal = pass < horizontalPasses
      uniforms.u_texture.value = source.texture
      uniforms.u_normalization.value = pass === 0 ? 1 / Math.sqrt(w * h) : 1
      uniforms.u_isForward.value = forward
      uniforms.u_texelSize.value.set(1 / w, 1 / h)
      uniforms.u_subtransformSize.value = 2 ** ((horizontal ? pass : pass - horizontalPasses) + 1)
      this.renderFs(
        horizontal ? this.fftHorizontalMaterial : this.fftVerticalMaterial,
        target
      )
      const swap = source
      source = target
      target = swap
    }
    if (totalPasses % 2 === 0) {
      this.copyTexture(source.texture, target)
    }
  }

  get sceneTexture(): THREE.Texture {
    return this.sceneRT.texture
  }

  /** Bloom 合成结果（PreUfx 之前），玻璃 u_backgroundTexture 用。 */
  get compositeTexture(): THREE.Texture {
    return this.compositeRT.texture
  }

  private renderFs(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.fsMesh.material = material
    this.renderer.setRenderTarget(target)
    this.renderer.render(this.fsScene, this.fsCamera)
  }

  /** fboHelper.copy 等价：全屏拷贝纹理到 RT（反馈 FBO / 环境 RT 用）。 */
  copyTexture(texture: THREE.Texture, target: THREE.WebGLRenderTarget): void {
    this.copyMaterial.uniforms.u_texture.value = texture
    this.renderFs(this.copyMaterial, target)
  }

  /**
   * Blur.blur(radius, scale, rt, inter) 原式：inter 缩到 ceil(rt×scale)，
   * delta=radius/interSize×.25，横向 rt→inter、纵向 inter→rt。
   */
  blur9(radius: number, scale: number, rt: THREE.WebGLRenderTarget, inter: THREE.WebGLRenderTarget): void {
    const w = Math.max(1, Math.ceil(rt.width * scale))
    const h = Math.max(1, Math.ceil(rt.height * scale))
    if (inter.width !== w || inter.height !== h) inter.setSize(w, h)
    this.blur9Material.uniforms.u_texture.value = rt.texture
    this.blur9Material.uniforms.u_delta.value.set((radius / w) * 0.25, 0)
    this.renderFs(this.blur9Material, inter)
    this.blur9Material.uniforms.u_texture.value = inter.texture
    this.blur9Material.uniforms.u_delta.value.set(0, (radius / h) * 0.25)
    this.renderFs(this.blur9Material, rt)
  }

  /** 每帧清 Efx offset（updateRatios L25221），隧道 update 再覆写。 */
  resetEfxOffsets(): void {
    this.efxOffsetPosition.set(0, 0, 0)
    this.efxOffsetRotation.set(0, 0, 0)
    this.efxAmount = 1
  }

  private renderEfx(camera: THREE.PerspectiveCamera): THREE.Texture {
    const needsRender = this.efxAmount > 0 && this.efxActive
    if (!needsRender) {
      this.efxNeedsSync = true
      return this.sceneRT.texture
    }
    camera.updateMatrixWorld()
    if (this.efxNeedsSync || this.hasSizeChanged) {
      this.projectionViewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      this.prevProjectionViewMatrix.copy(this.projectionViewMatrix)
      this.efxNeedsSync = false
    } else {
      this.prevProjectionViewMatrix.copy(this.projectionViewMatrix)
    }
    this.projectionViewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.projectionViewInverseMatrix.copy(this.projectionViewMatrix).invert()
    this.extraTransformMatrix
      .compose(
        this.efxOffsetPosition,
        this.tmpQuaternion.setFromEuler(this.efxOffsetRotation),
        this.unitScale
      )
      .invert()
    this.finalPrevMatrix.copy(this.prevProjectionViewMatrix).multiply(this.extraTransformMatrix)
    const aspectScale = (this.height / Math.hypot(this.width, this.height)) * 2
    this.efxMaterial.uniforms.u_aspect.value.set((this.width / this.height) * aspectScale, aspectScale)
    this.efxMaterial.uniforms.u_texture.value = this.sceneRT.texture
    this.efxMaterial.uniforms.u_depthTexture.value = this.sceneRT.depthTexture
    this.efxMaterial.uniforms.u_amount.value = this.efxAmount
    this.renderFs(this.efxMaterial, this.efxRT)
    return this.efxRT.texture
  }

  private renderBloom(fromTexture: THREE.Texture, params: GoalPostParams): void {
    const w = this.width
    const h = this.height
    // highPass：alpha 掩码 × highPassMultiplier（卷积模式 =1）+ halo。
    const hp = this.highPassMaterial
    hp.uniforms.u_texture.value = fromTexture
    hp.uniforms.u_amount.value = 1
    hp.uniforms.u_convolutionBuffer.value = GOAL_CONVOLUTION_BUFFER
    hp.uniforms.u_haloWidth.value = params.haloWidth
    hp.uniforms.u_haloRGBShift.value = params.haloRGBShift * w
    hp.uniforms.u_haloStrength.value = params.haloStrength
    hp.uniforms.u_haloMaskInner.value = params.haloMaskInner
    hp.uniforms.u_haloMaskOuter.value = params.haloMaskOuter
    hp.uniforms.u_texelSize.value.set(1 / w, 1 / h)
    const aspectScale = (h / Math.hypot(w, h)) * 2
    hp.uniforms.u_aspect.value.set((w / h) * aspectScale, aspectScale)
    const useHalo = params.haloStrength > 0
    if (Boolean(hp.defines.USE_HALO) !== useHalo) {
      if (useHalo) hp.defines.USE_HALO = '1'
      else delete hp.defines.USE_HALO
      hp.needsUpdate = true
    }
    this.renderFs(hp, this.highPassRT)
    // FFT 卷积：highPass → 频域 × 核 → 逆变换 → 增益/饱和度缓存。
    this.copyTexture(this.highPassRT.texture, this.fftCacheRT1)
    this.renderFFT(this.fftCacheRT1, this.fftCacheRT2, true)
    this.convolutionMixMaterial.uniforms.u_texture.value = this.fftCacheRT2.texture
    this.convolutionMixMaterial.uniforms.u_kernelTexture.value = this.fftSrcRT.texture
    this.renderFs(this.convolutionMixMaterial, this.fftCacheRT1)
    this.renderFFT(this.fftCacheRT1, this.fftCacheRT2, false)
    const cache = this.convolutionCacheMaterial
    cache.uniforms.u_texture.value = this.fftCacheRT2.texture
    cache.uniforms.u_amount.value = goalConvolutionGain(
      params.bloomAmount,
      this.fftWidth,
      this.fftHeight
    )
    cache.uniforms.u_saturation.value = params.bloomSaturation
    this.renderFs(cache, this.bloomOutRT)
    const composite = this.compositeMaterial
    composite.uniforms.u_texture.value = fromTexture
    composite.uniforms.u_bloomTexture.value = this.bloomOutRT.texture
    composite.uniforms.u_convolutionBuffer.value = GOAL_CONVOLUTION_BUFFER
    this.renderFs(composite, this.compositeRT)
  }

  /**
   * 一帧完整管线：场景→RT（clearColor/clearAlpha）→Efx→Bloom→
   * 合成到画布→PreUfx 三子 pass（遮罩[主相机]→掉落宇航员[extra
   * 相机]→玻璃[主相机]，顺序与原版 renderOrder −1/0/100/1000 一致）。
   * onSceneRendered 在场景 RT 渲染后、Efx 前调用（宇航员环境 blur 用，
   * 原版在 astronaut update 内、渲染前做；本站挪到场景后等价一帧延迟，
   * 反馈图本身即上一帧内容，见日志）。
   */
  render(args: {
    scene: THREE.Scene
    camera: THREE.PerspectiveCamera
    overlayCamera: THREE.PerspectiveCamera
    clearColor: THREE.Color
    clearAlpha: number
    post: GoalPostParams
    overlay: GoalOverlayPasses
    onSceneRendered?: () => void
    /** ScreenPaint 滚动刷轨迹系数（1−E，computeGoalFrameState 预留接口）。 */
    screenPaintOffsetRatio?: number
    /** 本帧 dt（s，paint 速度注入用）。 */
    dt?: number
  }): void {
    const { scene, camera, overlayCamera, clearColor, clearAlpha, post, overlay } = args
    this.renderer.setRenderTarget(this.sceneRT)
    this.renderer.setClearColor(clearColor, clearAlpha)
    this.renderer.render(scene, camera)
    args.onSceneRendered?.()
    const fromTexture = this.renderEfx(camera)
    if (post.bloomAmount !== 0) {
      this.renderBloom(fromTexture, post)
    } else {
      this.copyTexture(fromTexture, this.compositeRT)
    }
    // 合成到 finalRT（PreUfx 在其上叠加，随后整幅经 ScreenPaint
    // 扭曲输出——原版 PreUfx 50 在扭曲 75 之前，遮罩/掉落宇航员/
    // 玻璃同样被扭曲；PostUfx 卡片不在本管线内，不扭曲）。
    this.copyMaterial.uniforms.u_texture.value = this.compositeRT.texture
    this.renderFs(this.copyMaterial, this.finalRT)
    // PreUfx 子 pass：不自动清屏，深度手动清一次。
    const prevAutoClear = this.renderer.autoClear
    this.renderer.autoClear = false
    this.renderer.setRenderTarget(this.finalRT)
    this.renderer.clearDepth()
    const maskVisible = overlay.mask?.visible ?? false
    const glassVisible = overlay.glass?.visible ?? false
    const astronautVisible = overlay.astronaut?.visible ?? false
    if (overlay.mask) overlay.mask.visible = maskVisible
    if (overlay.glass) overlay.glass.visible = false
    if (overlay.astronaut) overlay.astronaut.visible = false
    if (maskVisible) this.renderer.render(overlay.scene, camera)
    if (overlay.mask) overlay.mask.visible = false
    if (overlay.astronaut) {
      overlay.astronaut.visible = astronautVisible
      if (astronautVisible) this.renderer.render(overlay.scene, overlayCamera)
      overlay.astronaut.visible = false
    }
    if (overlay.glass) {
      overlay.glass.visible = glassVisible
      if (glassVisible) this.renderer.render(overlay.scene, camera)
    }
    if (overlay.mask) overlay.mask.visible = maskVisible
    if (overlay.glass) overlay.glass.visible = glassVisible
    if (overlay.astronaut) overlay.astronaut.visible = astronautVisible
    this.renderer.autoClear = prevAutoClear
    // ScreenPaint 扭曲输出到画布（reduced-motion 时直拷不扭曲）。
    if (!prefersReducedMotionNow()) {
      this.screenPaint.update(this.renderer, {
        dt: args.dt ?? 1 / 60,
        offsetRatio: args.screenPaintOffsetRatio ?? 1
      })
    }
    this.screenPaint.distortTexture(this.renderer, this.finalRT.texture)
    this.hasSizeChanged = false
  }

  dispose(): void {
    this.sceneRT.depthTexture?.dispose()
    this.sceneRT.dispose()
    this.efxRT.dispose()
    this.compositeRT.dispose()
    this.finalRT.dispose()
    this.screenPaint.dispose()
    this.highPassRT.dispose()
    this.fftSrcRT.dispose()
    this.fftCacheRT1.dispose()
    this.fftCacheRT2.dispose()
    this.bloomOutRT.dispose()
    for (const material of [
      this.copyMaterial,
      this.efxMaterial,
      this.highPassMaterial,
      this.fftHorizontalMaterial,
      this.fftVerticalMaterial,
      this.convolutionSrcMaterial,
      this.convolutionMixMaterial,
      this.convolutionCacheMaterial,
      this.compositeMaterial,
      this.blur9Material
    ]) {
      material.dispose()
    }
    this.fsMesh.geometry.dispose()
  }
}
