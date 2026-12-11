/**
 * goalPost — 宇航员段后期管线（第 2 步）
 *
 * 队列顺序（复刻版 Postprocessing，清单 §4.1）：
 * 场景 → sceneRT（HalfFloat + depth texture，alpha=bloom 掩码）
 * → GoalTunnelEfx 运动模糊（fragmentShader$4 深度重投影 16 tap，
 *   pretty L22917–22972）→ Bloom（highPass alpha 掩码 + halo 鬼影，
 *   L31721–31748；卷积核用 5 级高斯金字塔 + 星芒近似，见下）
 * → PreUfx 层（frameBg 遮罩 / 掉落宇航员 / 碎玻璃，bloom 之后）
 * → ScreenPaintDistortion 全站鼠标扭曲（renderOrder 75，排在
 *   PreUfx 50 之后、PostUfx 100 之前；返工第 4 步，offsetRatio
 *   =1−E 进框后滚动不刷轨迹）→ 画布。DOM 文字永不扭曲。
 *
 * Bloom 偏差（日志同步记录）：原版桌面为 FFT 卷积 bloom（核
 * convolutionSrcFrag L31766：多指数衰减 + 十字/对角星芒）。本站
 * 实现原版移动端同款 5 级高斯金字塔（ITERATION=5、KERNEL_RADIUS=
 * SIGMA=3+2r、权重 amount×(f+(1.2−2f)radius)/2^(4−u)，L31925–
 * 32042，radius=0），并在合成时叠加两条对角星芒模糊（沿 ±45°
 * 方向 16 tap 指数衰减采样 highPass 结果）近似卷积核的星芒项；
 * highPassMultiplier 按原版非卷积模式 ×1.5（清单 §4.1）。
 * alpha 掩码机制与 halo 公式与原版一致，amount/saturation/halo
 * 每帧由 goalPostParams（syncProperties 公式）驱动。高斯路径的
 * amount 等效亮度按线上对照帧标定为 ×0.35（FFT 卷积 amount
 * 换算与高斯权重和不等价，清单 §10.5；不标定时白隧道/掉落段
 * 整幅过曝发蓝，与对照帧不符）。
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

/** highPassFrag（L31721–31748）原文（无 USE_CONVOLUTION/USE_LENS_DIRT 分支）。 */
const HIGH_PASS_FRAG = /* glsl */ `
uniform sampler2D u_texture;
uniform float u_luminosityThreshold;
uniform float u_smoothWidth;
uniform float u_amount;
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
  vec2 uv = v_uv;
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
}
`

/** blurFrag（L31749–31750）原文，KERNEL_RADIUS/SIGMA 由 defines 给。 */
const GAUSSIAN_BLUR_FRAG = /* glsl */ `
varying vec2 v_uv;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform vec2 u_direction;
float gaussianPdf(in float x, in float sigma) {
  return 0.39894 * exp(-0.5 * x * x / (sigma * sigma)) / sigma;
}
void main() {
  vec2 invSize = 1.0 / u_resolution;
  float fSigma = float(SIGMA);
  float weightSum = gaussianPdf(0.0, fSigma);
  vec3 diffuseSum = texture2D(u_texture, v_uv).rgb * weightSum;
  for (int i = 1; i < KERNEL_RADIUS; i++) {
    float x = float(i);
    float w = gaussianPdf(x, fSigma);
    vec2 uvOffset = u_direction * invSize * x;
    vec3 sample1 = texture2D(u_texture, v_uv + uvOffset).rgb;
    vec3 sample2 = texture2D(u_texture, v_uv - uvOffset).rgb;
    diffuseSum += (sample1 + sample2) * w;
    weightSum += 2.0 * w;
  }
  gl_FragColor = vec4(diffuseSum / weightSum, 1.0);
}
`

/**
 * Bloom 合成（frag$2 L31691–31720 原文 + 星芒近似项）：
 * c + Σ weights[i]×blurTexture[i]，饱和度 mix(1,saturation,.5)
 * 由调用方写入 u_saturation；星芒沿两条对角线采样 highPass
 * （u_starTexture），指数衰减，强度随 amount 缩放——近似
 * convolutionSrcFrag 的对角星芒核（exp(−length(rot×vec2(1,20))×60)×300
 * 等项），日志标明偏差。
 */
const BLOOM_COMPOSITE_FRAG = /* glsl */ `
varying vec2 v_uv;
uniform sampler2D u_texture;
uniform float u_saturation;
uniform sampler2D u_blurTexture0;
uniform sampler2D u_blurTexture1;
uniform sampler2D u_blurTexture2;
uniform sampler2D u_blurTexture3;
uniform sampler2D u_blurTexture4;
uniform float u_bloomWeights[5];
uniform sampler2D u_starTexture;
uniform float u_starStrength;
uniform vec2 u_texelSize;
float rand(vec2 co) {
  return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
}
vec3 dithering(vec3 color) {
  float grid_position = rand(gl_FragCoord.xy);
  vec3 dither_shift_RGB = vec3(0.25 / 255.0, -0.25 / 255.0, 0.25 / 255.0);
  dither_shift_RGB = mix(2.0 * dither_shift_RGB, -2.0 * dither_shift_RGB, grid_position);
  return color + dither_shift_RGB;
}
vec3 starStreak(vec2 dir) {
  vec3 sum = vec3(0.0);
  float weightSum = 0.0;
  for (int i = 1; i <= 16; i++) {
    float t = float(i);
    float w = exp(-t * 0.35);
    vec2 offset = dir * t * u_texelSize * 2.0;
    sum += (texture2D(u_starTexture, v_uv + offset).rgb +
            texture2D(u_starTexture, v_uv - offset).rgb) * w;
    weightSum += 2.0 * w;
  }
  return sum / weightSum;
}
void main() {
  vec4 c = texture2D(u_texture, v_uv);
  gl_FragColor = c + (
    u_bloomWeights[0] * texture2D(u_blurTexture0, v_uv) +
    u_bloomWeights[1] * texture2D(u_blurTexture1, v_uv) +
    u_bloomWeights[2] * texture2D(u_blurTexture2, v_uv) +
    u_bloomWeights[3] * texture2D(u_blurTexture3, v_uv) +
    u_bloomWeights[4] * texture2D(u_blurTexture4, v_uv)
  );
  gl_FragColor.rgb += (starStreak(normalize(vec2(1.0, 1.0))) +
                       starStreak(normalize(vec2(1.0, -1.0)))) * u_starStrength;
  gl_FragColor.rgb = mix(
    vec3(dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114))),
    gl_FragColor.rgb,
    u_saturation
  );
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

const makeRenderTarget = (width = 1, height = 1): THREE.WebGLRenderTarget =>
  new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false
  })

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
  private readonly blurMaterials: THREE.ShaderMaterial[] = []
  private readonly compositeMaterial: THREE.ShaderMaterial
  private readonly blur9Material: THREE.ShaderMaterial

  private sceneRT: THREE.WebGLRenderTarget
  private efxRT = makeRenderTarget()
  private compositeRT = makeRenderTarget()
  /** PreUfx 合成目标（扭曲 pass 的输入）；带 depth 供 overlay 三子 pass。 */
  private finalRT = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false
  })
  /** 全站鼠标 ScreenPaint（本段 context 内一份 paint RT）。 */
  private readonly screenPaint = new ScreenPaintPass()
  private highPassRT = makeRenderTarget()
  private readonly blurHorizontal: THREE.WebGLRenderTarget[] = []
  private readonly blurVertical: THREE.WebGLRenderTarget[] = []
  private width = 1
  private height = 1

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
      type: THREE.HalfFloatType,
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
      u_texelSize: { value: new THREE.Vector2(1, 1) },
      u_aspect: { value: new THREE.Vector2(1, 1) },
      u_haloWidth: { value: 0.6 },
      u_haloRGBShift: { value: 0.015 },
      u_haloStrength: { value: 0 },
      u_haloMaskInner: { value: 0.3 },
      u_haloMaskOuter: { value: 0.5 }
    })
    for (let i = 0; i < 5; i += 1) {
      const kernel = 3 + i * 2
      const material = fsMaterial(GAUSSIAN_BLUR_FRAG, {
        u_texture: { value: null },
        u_resolution: { value: new THREE.Vector2(1, 1) },
        u_direction: { value: new THREE.Vector2(1, 0) }
      })
      material.defines.KERNEL_RADIUS = String(kernel)
      material.defines.SIGMA = String(kernel)
      this.blurMaterials.push(material)
      this.blurHorizontal.push(makeRenderTarget())
      this.blurVertical.push(makeRenderTarget())
    }
    this.compositeMaterial = fsMaterial(BLOOM_COMPOSITE_FRAG, {
      u_texture: { value: null },
      u_saturation: { value: 1 },
      u_blurTexture0: { value: null },
      u_blurTexture1: { value: null },
      u_blurTexture2: { value: null },
      u_blurTexture3: { value: null },
      u_blurTexture4: { value: null },
      u_bloomWeights: { value: [0, 0, 0, 0, 0] },
      u_starTexture: { value: null },
      u_starStrength: { value: 0 },
      u_texelSize: { value: new THREE.Vector2(1, 1) }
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
    let levelW = Math.ceil(w / 2)
    let levelH = Math.ceil(h / 2)
    this.highPassRT.setSize(levelW, levelH)
    for (let i = 0; i < 5; i += 1) {
      this.blurHorizontal[i].setSize(levelW, levelH)
      this.blurVertical[i].setSize(levelW, levelH)
      this.blurMaterials[i].uniforms.u_resolution.value.set(levelW, levelH)
      levelW = Math.ceil(levelW / 2)
      levelH = Math.ceil(levelH / 2)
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
    // highPass：alpha 掩码 × highPassMultiplier（非卷积 ×1.5）+ halo。
    const hp = this.highPassMaterial
    hp.uniforms.u_texture.value = fromTexture
    hp.uniforms.u_amount.value = 1.5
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
    // 5 级高斯金字塔（原版移动路径）。
    let source: THREE.WebGLRenderTarget = this.highPassRT
    for (let i = 0; i < 5; i += 1) {
      const material = this.blurMaterials[i]
      material.uniforms.u_texture.value = source.texture
      material.uniforms.u_direction.value.set(1, 0)
      this.renderFs(material, this.blurHorizontal[i])
      material.uniforms.u_texture.value = this.blurHorizontal[i].texture
      material.uniforms.u_direction.value.set(0, 1)
      this.renderFs(material, this.blurVertical[i])
      source = this.blurVertical[i]
    }
    const composite = this.compositeMaterial
    composite.uniforms.u_texture.value = fromTexture
    composite.uniforms.u_saturation.value = 1 + (params.bloomSaturation - 1) * 0.5
    for (let i = 0; i < 5; i += 1) {
      composite.uniforms[`u_blurTexture${i}`].value = this.blurVertical[i].texture
      const f = (5 - i) / 5
      composite.uniforms.u_bloomWeights.value[i] =
        (params.bloomAmount * 0.35 * f) / Math.pow(2, 5 - i - 1)
    }
    composite.uniforms.u_starTexture.value = this.highPassRT.texture
    // 星芒强度：随 amount 缩放的小量（卷积核星芒项的近似，见文件头）。
    composite.uniforms.u_starStrength.value = params.bloomAmount * 0.0014
    composite.uniforms.u_texelSize.value.set(1 / w, 1 / h)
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
    for (const rt of [...this.blurHorizontal, ...this.blurVertical]) rt.dispose()
    for (const material of [
      this.copyMaterial,
      this.efxMaterial,
      this.highPassMaterial,
      this.compositeMaterial,
      this.blur9Material,
      ...this.blurMaterials
    ]) {
      material.dispose()
    }
    this.fsMesh.geometry.dispose()
  }
}
