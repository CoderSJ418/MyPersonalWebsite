/**
 * screenPaint — 全站鼠标流体涂抹场 + 扭曲后期（返工第 4 步）
 *
 * 机制来源：INVENTORY-CARDS-MOUSE.md §1（复刻版 ScreenPaint L19147 +
 * ScreenPaintDistortion L32050）。参数照抄 defaults（§1.5）：
 * paint RT 1/4 分辨率 ping-pong、low RT 1/8、线段笔刷半径随帧间
 * 距离（maxRadius=max(40,vw/20)、range=100px）、速度/权重双层、
 * 自平流 pushStrength=25、curl 噪声（scale 0.02 / strength 3）、
 * 衰减 0.975/0.95/0.8 按帧、滚动刷轨迹（offsetRatio 段覆盖，
 * Goal 进框后 1−E 由 computeGoalFrameState 预留接口传入）、
 * 扭曲 9-tap 拖影 + 虹彩（amount 3 / multiplier 5 / rgbShift 0.5 /
 * colorMultiplier 10 / shade 1.25）。线上对照：效果存在但很弱，
 * 按源码参数复刻、不做强。
 *
 * 本站适配（与原版的必然偏差，STEP4-LOG 同步记录）：
 * - 原版单全屏画布；本站分段独立画布（Hero/隧道/宇航员/About 粒子），
 *   GPU 纹理不能跨 WebGL context 共享。故共享的是输入单例（指针/
 *   滚动状态 + 参数），每段在自己的 context 内维护一份 paint RT 并
 *   在其后期链末尾采样。DOM 文字与 Featured 卡片永不扭曲（原版
 *   卡片在 PostUfx 层排在扭曲 pass 之后，同样不扭曲，清单 §1.4）。
 * - 蓝噪声纹理无资产：hash 噪声替代（goalPost 同款做法），只影响
 *   采样抖动相位。
 * - u_scrollOffset.x 原版未赋值（疑 bug，L19248）：按意图双轴赋值。
 * - 衰减按帧不按时间（原版行为，120Hz 寿命减半，照抄）。
 * - reduced-motion：不注入轨迹且扭曲 amount=0（原版无此处理，
 *   本站加严）；触屏按下拖动才画（原版同）；无 WebGL 段不建实例、
 *   DOM 不受影响。指针监听全 passive、不挡点击。
 */
import * as THREE from 'three'

/** 参数表（清单 §1.5 defaults + 类内写死值）。 */
export const SCREEN_PAINT_PARAMS = {
  offsetRatio: 1,
  needsMouseDown: false,
  radiusDistanceRange: 100,
  pushStrength: 25,
  velocityDissipation: 0.975,
  weight1Dissipation: 0.95,
  weight2Dissipation: 0.8,
  useNoise: true,
  curlScale: 0.02,
  curlStrength: 3,
  distortionAmount: 3,
  distortionRGBShift: 0.5,
  distortionColorMultiplier: 10,
  distortionMultiplier: 5,
  /** 类内写死（L19163）。 */
  accelerationDissipation: 0.8,
  /** 类内写死（L32056）。 */
  shade: 1.25
} as const

/** paint RT 尺寸：渲染分辨率 >>2（L19222）。 */
export function paintSize(width: number, height: number): { width: number; height: number } {
  return { width: Math.max(1, width >> 2), height: Math.max(1, height >> 2) }
}

/** low RT 尺寸：渲染分辨率 >>3（L19222）。 */
export function lowSize(width: number, height: number): { width: number; height: number } {
  return { width: Math.max(1, width >> 3), height: Math.max(1, height >> 3) }
}

/** maxRadius 每帧强制 max(40, vw/20)（L33591）。 */
export function maxBrushRadius(viewportWidth: number): number {
  return Math.max(40, viewportWidth / 20)
}

/**
 * 笔刷半径（CSS px）：fit(dist, 0, 100, 0, maxRadius)（L19235）。
 * dist 为含滚动补偿的帧间鼠标距离。
 */
export function brushRadius(dist: number, viewportWidth: number): number {
  const t = Math.min(1, Math.max(0, dist / SCREEN_PAINT_PARAMS.radiusDistanceRange))
  return t * maxBrushRadius(viewportWidth)
}

/** 半径换算到 paint RT 像素：radius / viewportHeight × paintHeight。 */
export function brushRadiusInPaintPx(
  radiusCssPx: number,
  viewportHeight: number,
  paintHeight: number
): number {
  return viewportHeight > 0 ? (radiusCssPx / viewportHeight) * paintHeight : 0
}

/**
 * 衰减单步（纯函数）：速度 xy 向零速编码 0.5 衰减 ×0.975、权重1
 * ×0.95、权重2 ×0.8（按帧，L19135）。权重保底步长 0.004 防粘住。
 */
export function dissipatePaintData(data: {
  x: number
  y: number
  z: number
  w: number
}): { x: number; y: number; z: number; w: number } {
  const p = SCREEN_PAINT_PARAMS
  // 与 shader 同式：delta.zw = sign×max(0.004,|delta.zw|)，结果 clamp 0..1
  const decayWeight = (v: number, d: number): number => {
    const delta = (d - 1) * v
    const stepped = Math.sign(delta) * Math.max(0.004, Math.abs(delta))
    return Math.min(1, Math.max(0, v + stepped))
  }
  const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))
  return {
    x: clamp01(0.5 + (data.x - 0.5) * p.velocityDissipation),
    y: clamp01(0.5 + (data.y - 0.5) * p.velocityDissipation),
    z: decayWeight(data.z, p.weight1Dissipation),
    w: decayWeight(data.w, p.weight2Dissipation)
  }
}

/**
 * u_vel 注入惯性（L19235）：vel = vel×0.8 + (to−from)×dt×0.8，
 * to/from 为 paint RT 像素坐标。
 */
export function stepPaintVelocity(
  vel: { x: number; y: number },
  from: { x: number; y: number },
  to: { x: number; y: number },
  dt: number
): { x: number; y: number } {
  const a = SCREEN_PAINT_PARAMS.accelerationDissipation
  return {
    x: vel.x * a + (to.x - from.x) * dt * a,
    y: vel.y * a + (to.y - from.y) * dt * a
  }
}

/** 是否绘制本帧笔刷（L19235–19250 静止/按下守卫 + reduced-motion 加严）。 */
export function shouldDrawBrush(input: {
  moved: boolean
  isTouchPointer: boolean
  pointerDown: boolean
  needsMouseDown: boolean
  reducedMotion: boolean
  scrollDeltaScreens: number
}): boolean {
  if (input.reducedMotion) return false
  if ((input.needsMouseDown || input.isTouchPointer) && !input.pointerDown) return false
  return input.moved || input.scrollDeltaScreens !== 0
}

// ---------------------------------------------------------------------------
// 共享输入单例：指针/滚动状态全站一份，各段实例各自消费（记自己的上帧值）
// ---------------------------------------------------------------------------

export interface ScreenPaintInputState {
  /** 指针 client 坐标（未移动过为 null）。 */
  clientX: number | null
  clientY: number | null
  pointerDown: boolean
  /** 最近一次指针是否为触摸（触摸须按下才画）。 */
  isTouchPointer: boolean
  scrollX: number
  scrollY: number
}

const inputState: ScreenPaintInputState = {
  clientX: null,
  clientY: null,
  pointerDown: false,
  isTouchPointer: false,
  scrollX: 0,
  scrollY: 0
}

let inputRefCount = 0
let inputListenersInstalled = false

const onPointerMove = (event: PointerEvent): void => {
  inputState.clientX = event.clientX
  inputState.clientY = event.clientY
  inputState.isTouchPointer = event.pointerType === 'touch'
}
const onPointerDown = (event: PointerEvent): void => {
  inputState.clientX = event.clientX
  inputState.clientY = event.clientY
  inputState.isTouchPointer = event.pointerType === 'touch'
  inputState.pointerDown = true
}
const onPointerUp = (): void => {
  inputState.pointerDown = false
}
const onScrollInput = (): void => {
  inputState.scrollX = window.scrollX
  inputState.scrollY = window.scrollY
}

/** 引用计数式安装共享监听（passive，不挡点击）；返回释放函数。 */
export function acquireScreenPaintInput(): () => void {
  inputRefCount += 1
  if (!inputListenersInstalled && typeof window !== 'undefined') {
    inputListenersInstalled = true
    inputState.scrollX = window.scrollX
    inputState.scrollY = window.scrollY
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    window.addEventListener('pointerup', onPointerUp, { passive: true })
    window.addEventListener('pointercancel', onPointerUp, { passive: true })
    window.addEventListener('scroll', onScrollInput, { passive: true })
  }
  let released = false
  return () => {
    if (released) return
    released = true
    inputRefCount = Math.max(0, inputRefCount - 1)
    if (inputRefCount === 0 && inputListenersInstalled && typeof window !== 'undefined') {
      inputListenersInstalled = false
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('scroll', onScrollInput)
    }
  }
}

export function screenPaintInput(): Readonly<ScreenPaintInputState> {
  return inputState
}

export function prefersReducedMotionNow(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

// ---------------------------------------------------------------------------
// GLSL
// ---------------------------------------------------------------------------

const FS_VERTEX = /* glsl */ `
varying vec2 v_uv;
void main() {
  v_uv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const HASH_NOISE_GLSL = /* glsl */ `
vec3 getBlueNoise(vec2 coord) {
  vec3 p = fract(vec3(coord.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.xxy + p.yzz) * p.zyx);
}
`

/**
 * 绘制 shader（frag$n L19135–19146 机制复刻）：线段笔刷 + 自平流
 * （低清模糊场速度反推）+ curl 噪声 + 衰减 + 注入。
 * 坐标：gl_FragCoord / u_drawFrom / u_drawTo 均为 paint RT 像素（y 向上）。
 */
const PAINT_FRAG = /* glsl */ `
uniform sampler2D u_prevPaint;
uniform sampler2D u_lowPaint;
uniform vec4 u_drawFrom;
uniform vec4 u_drawTo;
uniform vec2 u_vel;
uniform vec2 u_scrollOffset;
uniform vec2 u_paintTexelSize;
uniform vec4 u_dissipations;
uniform float u_pushStrength;
uniform float u_curlScale;
uniform float u_curlStrength;
varying vec2 v_uv;

float sdSegment(vec2 p, vec2 a, vec2 b, out float h) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
  return length(pa - ba * h);
}

#ifdef USE_NOISE
vec2 hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy) * 2.0 - 1.0;
}

// 梯度噪声及其导数（noised 原式）
vec3 noised(in vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 ga = hash(i + vec2(0.0, 0.0));
  vec2 gb = hash(i + vec2(1.0, 0.0));
  vec2 gc = hash(i + vec2(0.0, 1.0));
  vec2 gd = hash(i + vec2(1.0, 1.0));
  float va = dot(ga, f - vec2(0.0, 0.0));
  float vb = dot(gb, f - vec2(1.0, 0.0));
  float vc = dot(gc, f - vec2(0.0, 1.0));
  float vd = dot(gd, f - vec2(1.0, 1.0));
  return vec3(
    va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * (va - vb - vc + vd),
    ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) +
      du * (u.yx * (va - vb - vc + vd) + vec2(vb, vc) - va)
  );
}
#endif

void main() {
  float h = 0.0;
  float dist = sdSegment(gl_FragCoord.xy, u_drawFrom.xy, u_drawTo.xy, h);
  vec2 radiusWeight = mix(u_drawFrom.zw, u_drawTo.zw, h);
  float d = 1.0 - smoothstep(-0.01, max(radiusWeight.x, 0.0001), dist);
  if (radiusWeight.x <= 0.0) d = 0.0;
  vec4 lowData = texture2D(u_lowPaint, v_uv - u_scrollOffset);
  vec2 velInv = (0.5 - lowData.xy) * u_pushStrength;
  #ifdef USE_NOISE
    vec3 noise3 = noised(gl_FragCoord.xy * u_curlScale * (1.0 - lowData.xy));
    vec2 noise = noised(
      gl_FragCoord.xy * u_curlScale *
        (2.0 - lowData.xy * (0.5 + noise3.x) + noise3.yz * 0.1)
    ).yz;
    velInv += noise * (lowData.z + lowData.w) * u_curlStrength;
  #endif
  vec4 data = texture2D(
    u_prevPaint,
    v_uv - u_scrollOffset + velInv * u_paintTexelSize
  );
  data.xy -= 0.5;
  vec4 delta = (u_dissipations.xxyz - 1.0) * data;
  delta += vec4(u_vel * d, radiusWeight.y * d, radiusWeight.y * d);
  delta.zw = sign(delta.zw) * max(vec2(0.004), abs(delta.zw));
  data += delta;
  data.xy += 0.5;
  gl_FragColor = clamp(data, vec4(0.0), vec4(1.0));
}
`

const COPY_FRAG = /* glsl */ `
uniform sampler2D u_texture;
varying vec2 v_uv;
void main() { gl_FragColor = texture2D(u_texture, v_uv); }
`

/** blur9（原版 Blur 类权重，goalPost 同款）。 */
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
 * 扭曲 shader（frag$1 L32049 机制复刻）：沿轨迹速度 9-tap 拖影 +
 * 虹彩镶边。蓝噪声以 hash 替代（见文件头）。
 */
const DISTORTION_FRAG = /* glsl */ `
uniform sampler2D u_texture;
uniform sampler2D u_screenPaintTexture;
uniform vec2 u_screenPaintTexelSize;
uniform float u_amount;
uniform float u_multiplier;
uniform float u_rgbShift;
uniform float u_colorMultiplier;
uniform float u_shade;
uniform float u_convertOutput;
varying vec2 v_uv;
${HASH_NOISE_GLSL}
vec3 linearToSrgb(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}
void main() {
  vec4 data = texture2D(u_screenPaintTexture, v_uv);
  float weight = (data.z + data.w) * 0.5;
  vec2 vel = (0.5 - data.xy - 0.001) * 2.0 * weight;
  vec2 velocity = vel * u_amount / 4.0 * u_screenPaintTexelSize * u_multiplier;
  vec3 bnoise = getBlueNoise(gl_FragCoord.xy);
  vec2 uv = v_uv + bnoise.xy * velocity;
  vec4 color = vec4(0.0);
  for (int i = 0; i < 9; i++) {
    color += texture2D(u_texture, uv);
    uv += velocity;
  }
  color /= 9.0;
  color.rgb += sin(vec3(vel.x + vel.y) * 40.0 + vec3(0.0, 2.0, 4.0) * u_rgbShift)
    * smoothstep(0.4, -0.9, weight) * u_shade
    * max(abs(vel.x), abs(vel.y)) * u_colorMultiplier;
  // 场景直渲画布时内置材质做 linear→sRGB 编码；经 RT+本 pass 后
  // 须补编码，否则整段变暗（Hero/隧道/About）。goalPost 管线第 2 步
  // 已按无编码标定，调用方传 convertOutput=false 保持原样。
  if (u_convertOutput > 0.5) color.rgb = linearToSrgb(color.rgb);
  gl_FragColor = color;
}
`

function makePaintTarget(width: number, height: number): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(Math.max(1, width), Math.max(1, height), {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false
  })
}

export interface ScreenPaintFrameOptions {
  /** 滚动刷轨迹系数（段覆盖：Goal 进框后 1−E，默认 1）。 */
  offsetRatio?: number
  /** 虹彩相位覆盖（About 段压到 0 等，默认 0.5）。 */
  rgbShift?: number
  /** 段画布在视口中的矩形（指针映射用；缺省全视口）。 */
  rect?: { left: number; top: number; width: number; height: number }
  /** 本帧 dt（s）。 */
  dt: number
}

/**
 * 单段 ScreenPaint 实例（一个 WebGL context 一份）：维护 paint
 * ping-pong RT + low 模糊场 + 扭曲 pass。用法：
 *   paint.resize(drawingBufferW, drawingBufferH)
 *   paint.renderScene(renderer, scene, camera, { clearColor, clearAlpha, ...frame })
 * 或已有合成纹理时 paint.distortTexture(renderer, texture, frame)。
 * reduced-motion 时 renderScene 直出场景、distortTexture 直拷。
 */
export class ScreenPaintPass {
  private readonly fsScene = new THREE.Scene()
  private readonly fsCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly fsMesh: THREE.Mesh
  private readonly paintMaterial: THREE.ShaderMaterial
  private readonly copyMaterial: THREE.ShaderMaterial
  private readonly blurMaterial: THREE.ShaderMaterial
  private readonly distortionMaterial: THREE.ShaderMaterial

  private prevPaint = makePaintTarget(1, 1)
  private currPaint = makePaintTarget(1, 1)
  private lowPaint = makePaintTarget(1, 1)
  private lowBlur = makePaintTarget(1, 1)
  private sceneRT: THREE.WebGLRenderTarget | null = null
  private width = 1
  private height = 1
  private needsClear = true

  private lastClientX: number | null = null
  private lastClientY: number | null = null
  /** 上一帧 u_drawTo（x,y,radius,weight），本帧 u_drawFrom 原样复制。 */
  private prevDrawTo: { x: number; y: number; radius: number } | null = null
  private lastScrollX = 0
  private lastScrollY = 0
  private vel = { x: 0, y: 0 }
  private readonly releaseInput: () => void

  constructor() {
    const fsMaterial = (
      fragmentShader: string,
      uniforms: Record<string, THREE.IUniform>
    ): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: FS_VERTEX,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending
      })
    const p = SCREEN_PAINT_PARAMS
    this.paintMaterial = fsMaterial(PAINT_FRAG, {
      u_prevPaint: { value: null },
      u_lowPaint: { value: null },
      u_drawFrom: { value: new THREE.Vector4(0, 0, 0, 1) },
      u_drawTo: { value: new THREE.Vector4(0, 0, 0, 1) },
      u_vel: { value: new THREE.Vector2(0, 0) },
      u_scrollOffset: { value: new THREE.Vector2(0, 0) },
      u_paintTexelSize: { value: new THREE.Vector2(1, 1) },
      u_dissipations: {
        value: new THREE.Vector4(
          p.velocityDissipation,
          p.weight1Dissipation,
          p.weight2Dissipation,
          1
        )
      },
      u_pushStrength: { value: p.pushStrength },
      u_curlScale: { value: p.curlScale },
      u_curlStrength: { value: p.curlStrength }
    })
    if (p.useNoise) this.paintMaterial.defines.USE_NOISE = '1'
    this.copyMaterial = fsMaterial(COPY_FRAG, { u_texture: { value: null } })
    this.blurMaterial = fsMaterial(BLUR9_FRAG, {
      u_texture: { value: null },
      u_delta: { value: new THREE.Vector2(0, 0) }
    })
    this.distortionMaterial = fsMaterial(DISTORTION_FRAG, {
      u_texture: { value: null },
      u_screenPaintTexture: { value: null },
      u_screenPaintTexelSize: { value: new THREE.Vector2(1, 1) },
      u_amount: { value: p.distortionAmount },
      u_multiplier: { value: p.distortionMultiplier },
      u_rgbShift: { value: p.distortionRGBShift },
      u_colorMultiplier: { value: p.distortionColorMultiplier },
      u_shade: { value: p.shade },
      u_convertOutput: { value: 0 }
    })
    this.fsMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copyMaterial)
    this.fsMesh.frustumCulled = false
    this.fsScene.add(this.fsMesh)
    this.lastScrollX = inputState.scrollX
    this.lastScrollY = inputState.scrollY
    this.releaseInput = acquireScreenPaintInput()
  }

  /** drawing buffer 像素尺寸。 */
  resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width))
    const h = Math.max(1, Math.floor(height))
    if (w === this.width && h === this.height && !this.needsClear) return
    this.width = w
    this.height = h
    const paint = paintSize(w, h)
    const low = lowSize(w, h)
    this.prevPaint.setSize(paint.width, paint.height)
    this.currPaint.setSize(paint.width, paint.height)
    this.lowPaint.setSize(low.width, low.height)
    this.lowBlur.setSize(low.width, low.height)
    if (this.sceneRT) this.sceneRT.setSize(w, h)
    this.needsClear = true
  }

  private renderFs(
    renderer: THREE.WebGLRenderer,
    material: THREE.ShaderMaterial,
    target: THREE.WebGLRenderTarget | null
  ): void {
    this.fsMesh.material = material
    renderer.setRenderTarget(target)
    renderer.render(this.fsScene, this.fsCamera)
  }

  private clearPaintTargets(renderer: THREE.WebGLRenderer): void {
    const prevColor = new THREE.Color()
    renderer.getClearColor(prevColor)
    const prevAlpha = renderer.getClearAlpha()
    // 清屏色 (0.5,0.5,0,0)：xy 零速编码、zw 权重零（L19232）。
    renderer.setClearColor(new THREE.Color(0.5, 0.5, 0), 0)
    for (const rt of [this.prevPaint, this.currPaint, this.lowPaint, this.lowBlur]) {
      renderer.setRenderTarget(rt)
      renderer.clear(true, false, false)
    }
    renderer.setClearColor(prevColor, prevAlpha)
    renderer.setRenderTarget(null)
    this.needsClear = false
  }

  /**
   * 更新 paint 场一帧（原版 ScreenPaint.update L19235–19250）。
   * 指针映射到段画布矩形；滚动按 offsetRatio 刷轨迹并让轨迹粘页面。
   */
  update(renderer: THREE.WebGLRenderer, options: ScreenPaintFrameOptions): void {
    if (this.needsClear) this.clearPaintTargets(renderer)
    const offsetRatio = options.offsetRatio ?? SCREEN_PAINT_PARAMS.offsetRatio
    const vw = typeof window !== 'undefined' ? window.innerWidth : this.width
    const vh = typeof window !== 'undefined' ? window.innerHeight : this.height
    const rect = options.rect ?? { left: 0, top: 0, width: vw, height: vh }
    const input = inputState
    const scrollDeltaX = (input.scrollX - this.lastScrollX) / Math.max(1, vw)
    const scrollDeltaY = (input.scrollY - this.lastScrollY) / Math.max(1, vh)
    this.lastScrollX = input.scrollX
    this.lastScrollY = input.scrollY

    const paintW = this.currPaint.width
    const paintH = this.currPaint.height
    const toPaint = (clientX: number, clientY: number): { x: number; y: number } => ({
      x: ((clientX - rect.left) / Math.max(1, rect.width)) * paintW,
      y: (1 - (clientY - rect.top) / Math.max(1, rect.height)) * paintH
    })

    const hasPointer = input.clientX !== null && input.clientY !== null
    const moved =
      hasPointer &&
      this.lastClientX !== null &&
      (input.clientX !== this.lastClientX || input.clientY !== this.lastClientY)
    const draw = shouldDrawBrush({
      moved,
      isTouchPointer: input.isTouchPointer,
      pointerDown: input.pointerDown,
      needsMouseDown: SCREEN_PAINT_PARAMS.needsMouseDown,
      reducedMotion: prefersReducedMotionNow(),
      scrollDeltaScreens: scrollDeltaY * offsetRatio
    })

    // 绘制点（L19242–19248 原式）：半径距离用 mousePixelXY +
    // a×viewport×3 与 prevMousePixelXY 之距；drawTo 用 mouseXY(NDC)
    // + a 换算 paint 像素（a 为滚动屏数×offsetRatio，NDC +a 即
    // paint 尺寸一半×a）；drawFrom = 上一帧 drawTo 原样复制。
    const curClientX = input.clientX ?? rect.left + rect.width / 2
    const curClientY = input.clientY ?? rect.top + rect.height / 2
    const prevClientX = this.lastClientX ?? curClientX
    const prevClientY = this.lastClientY ?? curClientY
    const aX = scrollDeltaX * offsetRatio
    const aY = scrollDeltaY * offsetRatio
    const distCss = Math.hypot(
      curClientX + aX * vw * 3 - prevClientX,
      curClientY + aY * vh * 3 - prevClientY
    )
    const toBase = toPaint(curClientX, curClientY)
    const to = {
      x: toBase.x + (aX * paintW) / 2,
      y: toBase.y + (aY * paintH) / 2
    }
    this.lastClientX = input.clientX
    this.lastClientY = input.clientY

    const radiusCss = draw ? brushRadius(distCss, vw) : 0
    const radiusPaint = brushRadiusInPaintPx(radiusCss, vh, paintH)
    const from = this.prevDrawTo ?? { x: to.x, y: to.y, radius: 0 }
    this.vel = stepPaintVelocity(this.vel, from, to, options.dt)
    this.prevDrawTo = { x: to.x, y: to.y, radius: radiusPaint }

    const m = this.paintMaterial
    m.uniforms.u_prevPaint.value = this.prevPaint.texture
    m.uniforms.u_lowPaint.value = this.lowPaint.texture
    m.uniforms.u_drawFrom.value.set(from.x, from.y, from.radius, 1)
    m.uniforms.u_drawTo.value.set(to.x, to.y, radiusPaint, 1)
    m.uniforms.u_vel.value.set(this.vel.x, this.vel.y)
    // 轨迹粘页面：平流采样反向偏移（双轴赋值，修原版 x 未赋值 bug）。
    m.uniforms.u_scrollOffset.value.set(
      scrollDeltaX * offsetRatio,
      scrollDeltaY * offsetRatio
    )
    m.uniforms.u_paintTexelSize.value.set(1 / paintW, 1 / paintH)
    this.renderFs(renderer, m, this.currPaint)

    // curr → low 拷贝 + blur(8,1,low,lowBlur)（结果回 low）。
    this.copyMaterial.uniforms.u_texture.value = this.currPaint.texture
    this.renderFs(renderer, this.copyMaterial, this.lowPaint)
    const lowW = this.lowPaint.width
    const lowH = this.lowPaint.height
    this.blurMaterial.uniforms.u_texture.value = this.lowPaint.texture
    this.blurMaterial.uniforms.u_delta.value.set((8 / lowW) * 0.25, 0)
    this.renderFs(renderer, this.blurMaterial, this.lowBlur)
    this.blurMaterial.uniforms.u_texture.value = this.lowBlur.texture
    this.blurMaterial.uniforms.u_delta.value.set(0, (8 / lowH) * 0.25)
    this.renderFs(renderer, this.blurMaterial, this.lowPaint)

    const swap = this.prevPaint
    this.prevPaint = this.currPaint
    this.currPaint = swap
    renderer.setRenderTarget(null)
  }

  /** 当前 paint 纹理（update 后 prevPaint 即最新帧）。 */
  get paintTexture(): THREE.Texture {
    return this.prevPaint.texture
  }

  /**
   * 把已有合成纹理经扭曲 pass 输出到画布（goalPost 管线用）。
   * 调用前须先 update()。reduced-motion 时直拷不扭曲。
   */
  distortTexture(
    renderer: THREE.WebGLRenderer,
    texture: THREE.Texture,
    options: { rgbShift?: number; convertOutput?: boolean } = {}
  ): void {
    if (prefersReducedMotionNow()) {
      this.copyMaterial.uniforms.u_texture.value = texture
      this.renderFs(renderer, this.copyMaterial, null)
      return
    }
    const m = this.distortionMaterial
    m.uniforms.u_texture.value = texture
    m.uniforms.u_screenPaintTexture.value = this.paintTexture
    m.uniforms.u_screenPaintTexelSize.value.set(
      1 / this.currPaint.width,
      1 / this.currPaint.height
    )
    m.uniforms.u_rgbShift.value =
      options.rgbShift ?? SCREEN_PAINT_PARAMS.distortionRGBShift
    m.uniforms.u_convertOutput.value = options.convertOutput ? 1 : 0
    this.renderFs(renderer, m, null)
  }

  /**
   * 场景 → RT → 扭曲 → 画布（Hero/隧道/About 粒子用）。
   * clearColor/clearAlpha 为场景 RT 清屏（透明画布段传其底色不透明
   * 清屏，避免拖影采样到透明黑产生暗边；见各段调用处注释）。
   */
  renderScene(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    options: ScreenPaintFrameOptions & {
      clearColor: THREE.ColorRepresentation
      clearAlpha: number
    }
  ): void {
    if (prefersReducedMotionNow()) {
      renderer.setRenderTarget(null)
      renderer.render(scene, camera)
      return
    }
    if (!this.sceneRT) {
      this.sceneRT = new THREE.WebGLRenderTarget(this.width, this.height, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
        samples: 4
      })
    }
    this.update(renderer, options)
    const prevColor = new THREE.Color()
    renderer.getClearColor(prevColor)
    const prevAlpha = renderer.getClearAlpha()
    renderer.setRenderTarget(this.sceneRT)
    renderer.setClearColor(options.clearColor, options.clearAlpha)
    renderer.render(scene, camera)
    renderer.setClearColor(prevColor, prevAlpha)
    this.distortTexture(renderer, this.sceneRT.texture, {
      rgbShift: options.rgbShift,
      convertOutput: true
    })
  }

  dispose(): void {
    this.releaseInput()
    this.prevPaint.dispose()
    this.currPaint.dispose()
    this.lowPaint.dispose()
    this.lowBlur.dispose()
    this.sceneRT?.dispose()
    this.paintMaterial.dispose()
    this.copyMaterial.dispose()
    this.blurMaterial.dispose()
    this.distortionMaterial.dispose()
    this.fsMesh.geometry.dispose()
  }
}
