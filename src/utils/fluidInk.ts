/**
 * fluidInk — 自研 stable-fluids 墨水流体（WebGL2，零依赖）v8 重做。
 *
 * v6/v7 拉垮根因（2026-12-23 复盘）：染料耗散 exp(-0.028t) 半衰期
 * 约 25 秒，墨几乎不消散；闲置每 1.8 秒掉一团 strength 1.35 的
 * 饱和墨、速度很快耗散完，于是画面是白色纸面上静止的深色污渍块。
 * divergence 模板（drleaves-rebuild/template/fluid.js）恰相反：
 * densityDiss 0.9（半衰期 <1 秒）、指针弱注入靠轨迹累积、bloom
 * 晕染、底图承托层次——墨是“流过”的，不是“钉住”的。
 *
 * v8 路线：保留 stable-fluids 核心，改生命周期与渲染——
 * 1) 染料耗散提到 0.20/s（半衰期约 3.5 秒），墨迹边流边淡；
 * 2) 不再周期掉团，改三条持续游走的发射轨迹（inkEmitterState）
 *    每帧小剂量注入，静止时也有连续墨带流动；
 * 3) 显示去掉浮雕式法线光，改浓淡色阶（淡墨青灰边缘→浓墨深靛
 *    核心）+ 低分辨率模糊晕染层（halo）+ 缓慢漂移的纸面水痕；
 * 4) 上下边缘淡出到 offWhite，带子与纸面无缝。
 * 减法墨：染料存“从底色减掉的量”，无墨处与纸面同色。
 * 需要 WebGL2 + EXT_color_buffer_float；不支持时返回 null 平涂降级。
 */

export interface FluidInkOptions {
  /** 底色（0..1 RGB），须与页面纸面同色。 */
  background: [number, number, number]
  /** 低端机：降低 dye 分辨率与 pressure 迭代。 */
  lowEnd?: boolean
}

export interface FluidInk {
  resize: (cssWidth: number, cssHeight: number, pixelRatio: number) => void
  /**
   * 在 uv 处注入一团墨：velocity 为 uv/秒，color 为目标墨色 0..1，
   * strength 为单次剂量（持续注入时按 dt 缩放），radiusMul 缩放半径。
   */
  splat: (
    u: number,
    v: number,
    velocityU: number,
    velocityV: number,
    color: [number, number, number],
    strength?: number,
    radiusMul?: number
  ) => void
  step: (dtSeconds: number) => void
  /** timeSeconds 驱动纸面水痕的缓慢漂移；静帧传固定值。 */
  render: (timeSeconds?: number) => void
  dispose: () => void
}

/** 网格尺寸：短边固定，长边按宽高比展开并封顶。 */
export function fluidGridSize(
  aspect: number,
  shortSide: number,
  maxLongSide: number
): { width: number; height: number } {
  const safeAspect = Math.max(0.2, Math.min(6, aspect || 1))
  if (safeAspect >= 1) {
    return {
      width: Math.min(maxLongSide, Math.max(shortSide, Math.round(shortSide * safeAspect))),
      height: shortSide
    }
  }
  return {
    width: shortSide,
    height: Math.min(maxLongSide, Math.max(shortSide, Math.round(shortSide / safeAspect)))
  }
}

/** 减法墨：染料增量 = max(bg − 目标色, 0) × 强度。 */
export function inkSubtractColor(
  background: [number, number, number],
  target: [number, number, number],
  strength: number
): [number, number, number] {
  return [
    Math.max(0, background[0] - target[0]) * strength,
    Math.max(0, background[1] - target[1]) * strength,
    Math.max(0, background[2] - target[2]) * strength
  ]
}

/** 指针 client 坐标 → 带内 uv（y 翻转到 GL 方向）。 */
export function pointerToUv(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number }
): { u: number; v: number } {
  return {
    u: rect.width > 0 ? (clientX - rect.left) / rect.width : 0.5,
    v: rect.height > 0 ? 1 - (clientY - rect.top) / rect.height : 0.5
  }
}

export interface InkEmitterState {
  u: number
  v: number
  /** 轨迹切向速度（uv/秒），注入时放大作为推墨方向。 */
  velocityU: number
  velocityV: number
}

/**
 * 三条持续游走的落墨轨迹：双频正弦叠加，周期互质不重复成环。
 * 位置始终落在带内安全区，速度为位置的解析导数。
 */
const EMITTERS = [
  { cx: 0.3, cy: 0.55, ax: 0.23, ay: 0.24, wx: 0.34, wy: 0.53, px: 0.0, py: 1.3 },
  { cx: 0.68, cy: 0.45, ax: 0.25, ay: 0.26, wx: 0.26, wy: 0.41, px: 2.4, py: 0.4 },
  { cx: 0.5, cy: 0.5, ax: 0.39, ay: 0.2, wx: 0.19, wy: 0.3, px: 4.2, py: 2.9 }
] as const

export function inkEmitterState(timeSeconds: number, index: number): InkEmitterState {
  const e = EMITTERS[Math.abs(index) % EMITTERS.length] as (typeof EMITTERS)[number]
  const t = timeSeconds
  const u =
    e.cx + e.ax * Math.sin(t * e.wx + e.px) + 0.045 * Math.sin(t * e.wx * 2.7 + e.py)
  const v =
    e.cy + e.ay * Math.sin(t * e.wy + e.py) + 0.04 * Math.sin(t * e.wy * 2.3 + e.px)
  const velocityU =
    e.ax * e.wx * Math.cos(t * e.wx + e.px) +
    0.045 * e.wx * 2.7 * Math.cos(t * e.wx * 2.7 + e.py)
  const velocityV =
    e.ay * e.wy * Math.cos(t * e.wy + e.py) +
    0.04 * e.wy * 2.3 * Math.cos(t * e.wy * 2.3 + e.px)
  return {
    u: Math.min(0.97, Math.max(0.03, u)),
    v: Math.min(0.84, Math.max(0.16, v)),
    velocityU,
    velocityV
  }
}

const VERT = `#version 300 es
layout(location = 0) in vec2 a_position;
out vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`

const FRAG_HEAD = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
`

const SPLAT_FRAG = `${FRAG_HEAD}
uniform sampler2D u_target;
uniform float u_aspect;
uniform vec2 u_point;
uniform vec3 u_color;
uniform float u_radius;
void main() {
  vec2 p = (v_uv - u_point) * vec2(u_aspect, 1.0);
  float falloff = exp(-dot(p, p) / u_radius);
  vec3 base = texture(u_target, v_uv).rgb;
  outColor = vec4(base + falloff * u_color, 1.0);
}
`

const CURL_FRAG = `${FRAG_HEAD}
uniform sampler2D u_velocity;
uniform vec2 u_texel;
void main() {
  float left = texture(u_velocity, v_uv - vec2(u_texel.x, 0.0)).y;
  float right = texture(u_velocity, v_uv + vec2(u_texel.x, 0.0)).y;
  float bottom = texture(u_velocity, v_uv - vec2(0.0, u_texel.y)).x;
  float top = texture(u_velocity, v_uv + vec2(0.0, u_texel.y)).x;
  outColor = vec4(0.5 * (right - left - top + bottom), 0.0, 0.0, 1.0);
}
`

const VORTICITY_FRAG = `${FRAG_HEAD}
uniform sampler2D u_velocity;
uniform sampler2D u_curl;
uniform vec2 u_texel;
uniform float u_strength;
uniform float u_dt;
void main() {
  float left = texture(u_curl, v_uv - vec2(u_texel.x, 0.0)).x;
  float right = texture(u_curl, v_uv + vec2(u_texel.x, 0.0)).x;
  float bottom = texture(u_curl, v_uv - vec2(0.0, u_texel.y)).x;
  float top = texture(u_curl, v_uv + vec2(0.0, u_texel.y)).x;
  float center = texture(u_curl, v_uv).x;
  vec2 force = 0.5 * vec2(abs(top) - abs(bottom), abs(right) - abs(left));
  force /= length(force) + 0.0001;
  force *= u_strength * center;
  force.y *= -1.0;
  vec2 velocity = texture(u_velocity, v_uv).xy + force * u_dt;
  float speed = length(velocity);
  if (speed > 1.6) velocity *= 1.6 / speed;
  outColor = vec4(velocity, 0.0, 1.0);
}
`

const DIVERGENCE_FRAG = `${FRAG_HEAD}
uniform sampler2D u_velocity;
uniform vec2 u_texel;
void main() {
  vec2 center = texture(u_velocity, v_uv).xy;
  float left = texture(u_velocity, v_uv - vec2(u_texel.x, 0.0)).x;
  float right = texture(u_velocity, v_uv + vec2(u_texel.x, 0.0)).x;
  float bottom = texture(u_velocity, v_uv - vec2(0.0, u_texel.y)).y;
  float top = texture(u_velocity, v_uv + vec2(0.0, u_texel.y)).y;
  // 壁面反射：墨不冲出带子上下缘，在带内回卷。
  if (v_uv.x - u_texel.x < 0.0) left = -center.x;
  if (v_uv.x + u_texel.x > 1.0) right = -center.x;
  if (v_uv.y - u_texel.y < 0.0) bottom = -center.y;
  if (v_uv.y + u_texel.y > 1.0) top = -center.y;
  outColor = vec4(0.5 * (right - left + top - bottom), 0.0, 0.0, 1.0);
}
`

const PRESSURE_FRAG = `${FRAG_HEAD}
uniform sampler2D u_pressure;
uniform sampler2D u_divergence;
uniform vec2 u_texel;
void main() {
  float left = texture(u_pressure, v_uv - vec2(u_texel.x, 0.0)).x;
  float right = texture(u_pressure, v_uv + vec2(u_texel.x, 0.0)).x;
  float bottom = texture(u_pressure, v_uv - vec2(0.0, u_texel.y)).x;
  float top = texture(u_pressure, v_uv + vec2(0.0, u_texel.y)).x;
  float divergence = texture(u_divergence, v_uv).x;
  outColor = vec4((left + right + bottom + top - divergence) * 0.25, 0.0, 0.0, 1.0);
}
`

const GRADIENT_FRAG = `${FRAG_HEAD}
uniform sampler2D u_pressure;
uniform sampler2D u_velocity;
uniform vec2 u_texel;
void main() {
  float left = texture(u_pressure, v_uv - vec2(u_texel.x, 0.0)).x;
  float right = texture(u_pressure, v_uv + vec2(u_texel.x, 0.0)).x;
  float bottom = texture(u_pressure, v_uv - vec2(0.0, u_texel.y)).x;
  float top = texture(u_pressure, v_uv + vec2(0.0, u_texel.y)).x;
  vec2 velocity = texture(u_velocity, v_uv).xy;
  velocity -= vec2(right - left, top - bottom);
  outColor = vec4(velocity, 0.0, 1.0);
}
`

const ADVECT_FRAG = `${FRAG_HEAD}
uniform sampler2D u_velocity;
uniform sampler2D u_source;
uniform vec2 u_texel;
uniform vec2 u_sourceTexel;
uniform float u_dt;
uniform float u_dissipation;
vec4 bilinear(sampler2D tex, vec2 uv, vec2 texel) {
  vec2 grid = uv / texel - 0.5;
  vec2 base = floor(grid);
  vec2 frac = grid - base;
  vec2 uv00 = (base + 0.5) * texel;
  vec4 c00 = texture(tex, uv00);
  vec4 c10 = texture(tex, uv00 + vec2(texel.x, 0.0));
  vec4 c01 = texture(tex, uv00 + vec2(0.0, texel.y));
  vec4 c11 = texture(tex, uv00 + texel);
  return mix(mix(c00, c10, frac.x), mix(c01, c11, frac.x), frac.y);
}
void main() {
  vec2 velocity = bilinear(u_velocity, v_uv, u_texel).xy;
  vec2 prevUv = clamp(v_uv - velocity * u_dt, vec2(0.0), vec2(1.0));
  vec4 result = bilinear(u_source, prevUv, u_sourceTexel);
  outColor = result * u_dissipation;
}
`

const CLEAR_FRAG = `${FRAG_HEAD}
uniform sampler2D u_texture;
uniform float u_value;
void main() {
  outColor = texture(u_texture, v_uv) * u_value;
}
`

const BLUR_FRAG = `${FRAG_HEAD}
uniform sampler2D u_texture;
uniform vec2 u_dir;
void main() {
  vec3 sum = texture(u_texture, v_uv).rgb * 0.227;
  sum += (texture(u_texture, v_uv + u_dir * 1.385).rgb +
          texture(u_texture, v_uv - u_dir * 1.385).rgb) * 0.316;
  sum += (texture(u_texture, v_uv + u_dir * 3.231).rgb +
          texture(u_texture, v_uv - u_dir * 3.231).rgb) * 0.070;
  outColor = vec4(sum, 1.0);
}
`

const DISPLAY_FRAG = `${FRAG_HEAD}
uniform sampler2D u_dye;
uniform sampler2D u_halo;
uniform vec3 u_background;
uniform vec2 u_dyeTexel;
uniform vec2 u_haloTexel;
uniform float u_aspect;
uniform float u_time;
vec3 bilinear(sampler2D tex, vec2 uv, vec2 texel) {
  vec2 grid = uv / texel - 0.5;
  vec2 base = floor(grid);
  vec2 frac = grid - base;
  vec2 uv00 = (base + 0.5) * texel;
  vec3 c00 = texture(tex, uv00).rgb;
  vec3 c10 = texture(tex, uv00 + vec2(texel.x, 0.0)).rgb;
  vec3 c01 = texture(tex, uv00 + vec2(0.0, texel.y)).rgb;
  vec3 c11 = texture(tex, uv00 + texel).rgb;
  return mix(mix(c00, c10, frac.x), mix(c01, c11, frac.x), frac.y);
}
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 s = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), s.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), s.x),
    s.y
  );
}
float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.55;
  for (int i = 0; i < 3; i += 1) {
    value += amplitude * valueNoise(p);
    p = p * 2.03 + vec2(17.3, 9.1);
    amplitude *= 0.5;
  }
  return value;
}
void main() {
  vec3 dye = max(bilinear(u_dye, v_uv, u_dyeTexel), vec3(0.0));
  vec3 halo = max(bilinear(u_halo, v_uv, u_haloTexel), vec3(0.0));
  // 浓淡色阶：低浓度是青灰淡墨，高浓度才沉到注入的深墨色。
  dye = mix(dye, halo, 0.16);
  vec3 ink = 1.0 - exp(-dye * 1.65);
  float density = dot(ink, vec3(0.35, 0.45, 0.2));
  vec3 pale = vec3(0.36, 0.32, 0.15) * density * 1.05;
  vec3 subtract = mix(pale, ink, smoothstep(0.04, 0.34, density));
  // 晕染层：模糊后的墨在核心外扩出一圈淡青灰水痕。
  vec3 haloInk = 1.0 - exp(-halo * 1.15);
  subtract += haloInk * vec3(0.34, 0.31, 0.16) * 0.5;
  // 纸面水痕：大尺度缓慢漂移的极淡云絮，让无墨处也不是死白。
  vec2 washP = vec2(v_uv.x * u_aspect, v_uv.y) * vec2(1.35, 2.1)
    + vec2(u_time * 0.012, u_time * -0.006);
  float wash = smoothstep(0.35, 0.85, fbm(washP));
  subtract += vec3(0.13, 0.12, 0.06) * wash;
  // 上下缘淡出到纸面，带子与上下文无接缝；左右缘轻淡。
  float fade = smoothstep(0.0, 0.1, v_uv.y) * smoothstep(1.0, 0.9, v_uv.y);
  fade *= 0.35 + 0.65 * smoothstep(0.0, 0.05, v_uv.x) * smoothstep(1.0, 0.95, v_uv.x);
  vec3 color = u_background - subtract * fade;
  color += (hash(gl_FragCoord.xy) - 0.5) * 1.6 / 255.0;
  outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`

interface Fbo {
  texture: WebGLTexture
  framebuffer: WebGLFramebuffer
  width: number
  height: number
}

interface DoubleFbo {
  read: Fbo
  write: Fbo
  swap: () => void
}

export function createFluidInk(
  canvas: HTMLCanvasElement,
  options: FluidInkOptions
): FluidInk | null {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false
  })
  if (!gl) return null
  if (!gl.getExtension('EXT_color_buffer_float')) return null

  const compile = (type: number, source: string): WebGLShader | null => {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader)
      return null
    }
    return shader
  }

  const vertexShader = compile(gl.VERTEX_SHADER, VERT)
  if (!vertexShader) return null

  interface Program {
    program: WebGLProgram
    uniforms: Record<string, WebGLUniformLocation | null>
  }

  const makeProgram = (fragmentSource: string): Program | null => {
    const fragmentShader = compile(gl.FRAGMENT_SHADER, fragmentSource)
    if (!fragmentShader) return null
    const program = gl.createProgram()
    if (!program) return null
    gl.attachShader(program, vertexShader)
    gl.attachShader(program, fragmentShader)
    gl.linkProgram(program)
    gl.deleteShader(fragmentShader)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program)
      return null
    }
    const uniforms: Record<string, WebGLUniformLocation | null> = {}
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number
    for (let i = 0; i < count; i += 1) {
      const info = gl.getActiveUniform(program, i)
      if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name)
    }
    return { program, uniforms }
  }

  const splatProgram = makeProgram(SPLAT_FRAG)
  const curlProgram = makeProgram(CURL_FRAG)
  const vorticityProgram = makeProgram(VORTICITY_FRAG)
  const divergenceProgram = makeProgram(DIVERGENCE_FRAG)
  const pressureProgram = makeProgram(PRESSURE_FRAG)
  const gradientProgram = makeProgram(GRADIENT_FRAG)
  const advectProgram = makeProgram(ADVECT_FRAG)
  const clearProgram = makeProgram(CLEAR_FRAG)
  const blurProgram = makeProgram(BLUR_FRAG)
  const displayProgram = makeProgram(DISPLAY_FRAG)
  if (
    !splatProgram ||
    !curlProgram ||
    !vorticityProgram ||
    !divergenceProgram ||
    !pressureProgram ||
    !gradientProgram ||
    !advectProgram ||
    !clearProgram ||
    !blurProgram ||
    !displayProgram
  ) {
    return null
  }

  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW
  )
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

  const makeFbo = (width: number, height: number): Fbo | null => {
    const texture = gl.createTexture()
    const framebuffer = gl.createFramebuffer()
    if (!texture || !framebuffer) return null
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA16F,
      width,
      height,
      0,
      gl.RGBA,
      gl.HALF_FLOAT,
      null
    )
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      texture,
      0
    )
    // 必须清零：未初始化的浮点纹理可能是 NaN，会沿流场扩散成白斑。
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    const complete =
      gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    if (!complete) {
      gl.deleteTexture(texture)
      gl.deleteFramebuffer(framebuffer)
      return null
    }
    return { texture, framebuffer, width, height }
  }

  const makeDoubleFbo = (width: number, height: number): DoubleFbo | null => {
    const first = makeFbo(width, height)
    const second = makeFbo(width, height)
    if (!first || !second) return null
    const pair: DoubleFbo = {
      read: first,
      write: second,
      swap: () => {
        const tmp = pair.read
        pair.read = pair.write
        pair.write = tmp
      }
    }
    return pair
  }

  let velocity: DoubleFbo | null = null
  let dye: DoubleFbo | null = null
  let pressure: DoubleFbo | null = null
  let divergence: Fbo | null = null
  let curl: Fbo | null = null
  let haloA: Fbo | null = null
  let haloB: Fbo | null = null
  let simWidth = 1
  let simHeight = 1
  let dyeWidth = 1
  let dyeHeight = 1
  let aspect = 1
  let disposed = false

  const deleteFbo = (fbo: Fbo | null): void => {
    if (!fbo) return
    gl.deleteTexture(fbo.texture)
    gl.deleteFramebuffer(fbo.framebuffer)
  }
  const deleteDouble = (pair: DoubleFbo | null): void => {
    if (!pair) return
    deleteFbo(pair.read)
    deleteFbo(pair.write)
  }

  const blit = (target: Fbo | null): void => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.framebuffer ?? null)
    gl.viewport(0, 0, target?.width ?? canvas.width, target?.height ?? canvas.height)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  const bindTexture = (
    program: Program,
    name: string,
    texture: WebGLTexture,
    unit: number
  ): void => {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform1i(program.uniforms[name] ?? null, unit)
  }

  const resize = (cssWidth: number, cssHeight: number, pixelRatio: number): void => {
    if (disposed || cssWidth <= 0 || cssHeight <= 0) return
    const ratio = Math.max(0.5, Math.min(1.25, pixelRatio || 1))
    canvas.width = Math.max(1, Math.round(cssWidth * ratio))
    canvas.height = Math.max(1, Math.round(cssHeight * ratio))
    aspect = cssWidth / cssHeight
    const sim = fluidGridSize(aspect, options.lowEnd ? 88 : 112, 448)
    const dyeSize = fluidGridSize(aspect, options.lowEnd ? 288 : 384, 1792)
    if (
      velocity &&
      sim.width === simWidth &&
      sim.height === simHeight &&
      dyeSize.width === dyeWidth &&
      dyeSize.height === dyeHeight
    ) {
      return
    }
    simWidth = sim.width
    simHeight = sim.height
    dyeWidth = dyeSize.width
    dyeHeight = dyeSize.height
    deleteDouble(velocity)
    deleteDouble(dye)
    deleteDouble(pressure)
    deleteFbo(divergence)
    deleteFbo(curl)
    deleteFbo(haloA)
    deleteFbo(haloB)
    velocity = makeDoubleFbo(simWidth, simHeight)
    dye = makeDoubleFbo(dyeWidth, dyeHeight)
    pressure = makeDoubleFbo(simWidth, simHeight)
    divergence = makeFbo(simWidth, simHeight)
    curl = makeFbo(simWidth, simHeight)
    haloA = makeFbo(Math.max(2, dyeWidth >> 2), Math.max(2, dyeHeight >> 2))
    haloB = makeFbo(Math.max(2, dyeWidth >> 2), Math.max(2, dyeHeight >> 2))
  }

  const splat = (
    u: number,
    v: number,
    velocityU: number,
    velocityV: number,
    color: [number, number, number],
    strength = 1,
    radiusMul = 1
  ): void => {
    if (disposed || !velocity || !dye) return
    const radiusScale = Math.max(0.2, radiusMul) ** 2
    gl.useProgram(splatProgram.program)
    gl.uniform1f(splatProgram.uniforms.u_aspect ?? null, aspect)
    gl.uniform2f(splatProgram.uniforms.u_point ?? null, u, v)
    // 速度注入半径大于染料：先把水搅动，墨随流场摊开成带。
    gl.uniform1f(splatProgram.uniforms.u_radius ?? null, 0.0075 * radiusScale)
    gl.uniform3f(
      splatProgram.uniforms.u_color ?? null,
      velocityU,
      velocityV,
      0
    )
    bindTexture(splatProgram, 'u_target', velocity.read.texture, 0)
    blit(velocity.write)
    velocity.swap()
    const ink = inkSubtractColor(options.background, color, strength)
    gl.uniform1f(splatProgram.uniforms.u_radius ?? null, 0.0034 * radiusScale)
    gl.uniform3f(splatProgram.uniforms.u_color ?? null, ink[0], ink[1], ink[2])
    bindTexture(splatProgram, 'u_target', dye.read.texture, 0)
    blit(dye.write)
    dye.swap()
  }

  const step = (dtSeconds: number): void => {
    if (disposed || !velocity || !dye || !pressure || !divergence || !curl) return
    const dt = Math.max(0.001, Math.min(0.033, dtSeconds))
    const simTexel: [number, number] = [1 / simWidth, 1 / simHeight]
    const dyeTexel: [number, number] = [1 / dyeWidth, 1 / dyeHeight]

    gl.useProgram(curlProgram.program)
    gl.uniform2f(curlProgram.uniforms.u_texel ?? null, simTexel[0], simTexel[1])
    bindTexture(curlProgram, 'u_velocity', velocity.read.texture, 0)
    blit(curl)

    gl.useProgram(vorticityProgram.program)
    gl.uniform2f(vorticityProgram.uniforms.u_texel ?? null, simTexel[0], simTexel[1])
    gl.uniform1f(vorticityProgram.uniforms.u_strength ?? null, 38)
    gl.uniform1f(vorticityProgram.uniforms.u_dt ?? null, dt)
    bindTexture(vorticityProgram, 'u_velocity', velocity.read.texture, 0)
    bindTexture(vorticityProgram, 'u_curl', curl.texture, 1)
    blit(velocity.write)
    velocity.swap()

    gl.useProgram(divergenceProgram.program)
    gl.uniform2f(
      divergenceProgram.uniforms.u_texel ?? null,
      simTexel[0],
      simTexel[1]
    )
    bindTexture(divergenceProgram, 'u_velocity', velocity.read.texture, 0)
    blit(divergence)

    gl.useProgram(clearProgram.program)
    gl.uniform1f(clearProgram.uniforms.u_value ?? null, 0.8)
    bindTexture(clearProgram, 'u_texture', pressure.read.texture, 0)
    blit(pressure.write)
    pressure.swap()

    gl.useProgram(pressureProgram.program)
    gl.uniform2f(pressureProgram.uniforms.u_texel ?? null, simTexel[0], simTexel[1])
    bindTexture(pressureProgram, 'u_divergence', divergence.texture, 1)
    const iterations = options.lowEnd ? 10 : 16
    for (let i = 0; i < iterations; i += 1) {
      bindTexture(pressureProgram, 'u_pressure', pressure.read.texture, 0)
      blit(pressure.write)
      pressure.swap()
    }

    gl.useProgram(gradientProgram.program)
    gl.uniform2f(gradientProgram.uniforms.u_texel ?? null, simTexel[0], simTexel[1])
    bindTexture(gradientProgram, 'u_pressure', pressure.read.texture, 0)
    bindTexture(gradientProgram, 'u_velocity', velocity.read.texture, 1)
    blit(velocity.write)
    velocity.swap()

    gl.useProgram(advectProgram.program)
    gl.uniform2f(advectProgram.uniforms.u_texel ?? null, simTexel[0], simTexel[1])
    gl.uniform1f(advectProgram.uniforms.u_dt ?? null, dt)
    bindTexture(advectProgram, 'u_velocity', velocity.read.texture, 0)
    gl.uniform2f(
      advectProgram.uniforms.u_sourceTexel ?? null,
      simTexel[0],
      simTexel[1]
    )
    // 速度耗散 0.14/s：涡旋能活几秒，墨带持续回卷而不是停住。
    gl.uniform1f(
      advectProgram.uniforms.u_dissipation ?? null,
      Math.exp(-dt * 0.14)
    )
    bindTexture(advectProgram, 'u_source', velocity.read.texture, 1)
    blit(velocity.write)
    velocity.swap()

    gl.uniform2f(
      advectProgram.uniforms.u_sourceTexel ?? null,
      dyeTexel[0],
      dyeTexel[1]
    )
    // 染料耗散 0.20/s（半衰期约 3.5 秒）：墨迹边流边淡，
    // 靠持续注入维持，不再累积成永久污渍（v7 为 0.028/s）。
    gl.uniform1f(
      advectProgram.uniforms.u_dissipation ?? null,
      Math.exp(-dt * 0.2)
    )
    bindTexture(advectProgram, 'u_source', dye.read.texture, 1)
    blit(dye.write)
    dye.swap()
  }

  const render = (timeSeconds = 0): void => {
    if (disposed || !dye || !haloA || !haloB) return
    // 晕染层：染料降到 1/4 分辨率后两轮可分离模糊。
    gl.useProgram(blurProgram.program)
    const haloTexel: [number, number] = [1 / haloA.width, 1 / haloA.height]
    for (let pass = 0; pass < 2; pass += 1) {
      const spread = pass === 0 ? 1 : 2.2
      gl.uniform2f(
        blurProgram.uniforms.u_dir ?? null,
        haloTexel[0] * spread,
        0
      )
      bindTexture(
        blurProgram,
        'u_texture',
        pass === 0 ? dye.read.texture : haloA.texture,
        0
      )
      blit(haloB)
      gl.uniform2f(
        blurProgram.uniforms.u_dir ?? null,
        0,
        haloTexel[1] * spread
      )
      bindTexture(blurProgram, 'u_texture', haloB.texture, 0)
      blit(haloA)
    }
    gl.useProgram(displayProgram.program)
    gl.uniform3f(
      displayProgram.uniforms.u_background ?? null,
      options.background[0],
      options.background[1],
      options.background[2]
    )
    gl.uniform2f(
      displayProgram.uniforms.u_dyeTexel ?? null,
      1 / dyeWidth,
      1 / dyeHeight
    )
    gl.uniform2f(
      displayProgram.uniforms.u_haloTexel ?? null,
      haloTexel[0],
      haloTexel[1]
    )
    gl.uniform1f(displayProgram.uniforms.u_aspect ?? null, aspect)
    gl.uniform1f(displayProgram.uniforms.u_time ?? null, timeSeconds)
    bindTexture(displayProgram, 'u_dye', dye.read.texture, 0)
    bindTexture(displayProgram, 'u_halo', haloA.texture, 1)
    blit(null)
  }

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    deleteDouble(velocity)
    deleteDouble(dye)
    deleteDouble(pressure)
    deleteFbo(divergence)
    deleteFbo(curl)
    deleteFbo(haloA)
    deleteFbo(haloB)
    for (const item of [
      splatProgram,
      curlProgram,
      vorticityProgram,
      divergenceProgram,
      pressureProgram,
      gradientProgram,
      advectProgram,
      clearProgram,
      blurProgram,
      displayProgram
    ]) {
      gl.deleteProgram(item.program)
    }
    gl.deleteShader(vertexShader)
    if (buffer) gl.deleteBuffer(buffer)
    if (vao) gl.deleteVertexArray(vao)
  }

  return { resize, splat, step, render, dispose }
}
