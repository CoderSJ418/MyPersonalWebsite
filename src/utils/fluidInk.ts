/**
 * fluidInk — 自研精简 stable-fluids 墨水流体（WebGL2，零依赖）
 *
 * 机制借鉴经典 Jos Stam stable fluids 与浅底减法墨：染料场存的是
 * “从底色里减掉的量”，display 做 bg − dye，所以无墨处与
 * offWhite 纸面精确同色，流体带上下边缘天然不可见。代码与
 * shader 为本站自写，不搬任何模板原文。
 *
 * 管线：splat（高斯注入速度+染料）→ curl → vorticity（涡量约束）
 * → divergence → pressure（Jacobi 迭代）→ gradient（投影去散度）
 * → advect（半拉格朗日平流，手动双线性，不依赖 float linear）
 * → display（减法合成 + 浓度梯度弱方向光 + 抖动）。
 * 需要 WebGL2 + EXT_color_buffer_float；不支持时 create 返回 null，
 * 调用方走平涂降级，0 报错。
 */

export interface FluidInkOptions {
  /** 底色（0..1 RGB），须与页面纸面同色。 */
  background: [number, number, number]
  /** 低端机：降低 dye 分辨率与 pressure 迭代。 */
  lowEnd?: boolean
}

export interface FluidInk {
  resize: (cssWidth: number, cssHeight: number, pixelRatio: number) => void
  /** 在 uv 处注入一团墨：velocity 为 uv/秒，color 为目标墨色 0..1。 */
  splat: (
    u: number,
    v: number,
    velocityU: number,
    velocityV: number,
    color: [number, number, number],
    strength?: number
  ) => void
  step: (dtSeconds: number) => void
  render: () => void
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
  vec2 velocity = texture(u_velocity, v_uv).xy;
  outColor = vec4(velocity + force * u_dt, 0.0, 1.0);
}
`

const DIVERGENCE_FRAG = `${FRAG_HEAD}
uniform sampler2D u_velocity;
uniform vec2 u_texel;
void main() {
  float left = texture(u_velocity, v_uv - vec2(u_texel.x, 0.0)).x;
  float right = texture(u_velocity, v_uv + vec2(u_texel.x, 0.0)).x;
  float bottom = texture(u_velocity, v_uv - vec2(0.0, u_texel.y)).y;
  float top = texture(u_velocity, v_uv + vec2(0.0, u_texel.y)).y;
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
  vec2 prevUv = v_uv - velocity * u_dt;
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

const DISPLAY_FRAG = `${FRAG_HEAD}
uniform sampler2D u_dye;
uniform vec3 u_background;
uniform vec2 u_texel;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
void main() {
  vec3 dye = texture(u_dye, v_uv).rgb;
  float center = dot(dye, vec3(0.299, 0.587, 0.114));
  float right = dot(texture(u_dye, v_uv + vec2(u_texel.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
  float top = dot(texture(u_dye, v_uv + vec2(0.0, u_texel.y)).rgb, vec3(0.299, 0.587, 0.114));
  vec3 normal = normalize(vec3((center - right) * 2.2, (center - top) * 2.2, 1.0));
  float light = dot(normal, normalize(vec3(-0.45, 0.65, 0.8)));
  vec3 color = (u_background - dye) * (0.94 + 0.10 * light);
  color += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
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
    const sim = fluidGridSize(aspect, options.lowEnd ? 72 : 96, 256)
    const dyeSize = fluidGridSize(aspect, options.lowEnd ? 256 : 384, 1536)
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
    velocity = makeDoubleFbo(simWidth, simHeight)
    dye = makeDoubleFbo(dyeWidth, dyeHeight)
    pressure = makeDoubleFbo(simWidth, simHeight)
    divergence = makeFbo(simWidth, simHeight)
    curl = makeFbo(simWidth, simHeight)
  }

  const splat = (
    u: number,
    v: number,
    velocityU: number,
    velocityV: number,
    color: [number, number, number],
    strength = 1
  ): void => {
    if (disposed || !velocity || !dye) return
    gl.useProgram(splatProgram.program)
    gl.uniform1f(splatProgram.uniforms.u_aspect ?? null, aspect)
    gl.uniform2f(splatProgram.uniforms.u_point ?? null, u, v)
    // 速度注入：半径略大，让墨团先动起来。
    gl.uniform1f(splatProgram.uniforms.u_radius ?? null, 0.005)
    gl.uniform3f(
      splatProgram.uniforms.u_color ?? null,
      velocityU,
      velocityV,
      0
    )
    bindTexture(splatProgram, 'u_target', velocity.read.texture, 0)
    blit(velocity.write)
    velocity.swap()
    // 染料注入：减法量，强度由调用方控制浓度。
    const ink = inkSubtractColor(options.background, color, strength)
    gl.uniform1f(splatProgram.uniforms.u_radius ?? null, 0.0042)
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
    gl.uniform1f(vorticityProgram.uniforms.u_strength ?? null, 22)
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
    gl.uniform1f(clearProgram.uniforms.u_value ?? null, 0.82)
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
    gl.uniform1f(
      advectProgram.uniforms.u_dissipation ?? null,
      Math.exp(-dt * 0.22)
    )
    bindTexture(advectProgram, 'u_source', velocity.read.texture, 1)
    blit(velocity.write)
    velocity.swap()

    gl.uniform2f(
      advectProgram.uniforms.u_sourceTexel ?? null,
      dyeTexel[0],
      dyeTexel[1]
    )
    gl.uniform1f(
      advectProgram.uniforms.u_dissipation ?? null,
      Math.exp(-dt * 0.045)
    )
    bindTexture(advectProgram, 'u_source', dye.read.texture, 1)
    blit(dye.write)
    dye.swap()
  }

  const render = (): void => {
    if (disposed || !dye) return
    gl.useProgram(displayProgram.program)
    gl.uniform3f(
      displayProgram.uniforms.u_background ?? null,
      options.background[0],
      options.background[1],
      options.background[2]
    )
    gl.uniform2f(
      displayProgram.uniforms.u_texel ?? null,
      1 / dyeWidth,
      1 / dyeHeight
    )
    bindTexture(displayProgram, 'u_dye', dye.read.texture, 0)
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
    for (const item of [
      splatProgram,
      curlProgram,
      vorticityProgram,
      divergenceProgram,
      pressureProgram,
      gradientProgram,
      advectProgram,
      clearProgram,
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
