/**
 * astronautShaders — 复刻版宇航员本体真 shader（第 1 步：本体材质）
 *
 * 来源：复刻版 bundle 美化版 GoalTunnelAstronauts（pretty L23606–24053），
 * 清单见 ~/workspace/personal-site-astronaut-replica/v2/INVENTORY.md §5。
 * fragWhite / fragBlack（含 IS_CLONE 分支、sdBoxFrame 网格 SDF 辉光、
 * blackTunnelTexture 环境采样）/ fragCard / astronautCommon 的公式逐项
 * 照搬原文，只做下面三处站内适配（数学等价或明确标注偏差）：
 *
 * 1. 顶点 shader vert$g 适配 three SkinnedMesh：原版是实例化 +
 *    动画纹理（双骨骼 × 双帧 × 双通道 × instancePos/Orient）。
 *    本站骨骼在 CPU 侧已完成双通道/双帧混合（useAstronautFall 的
 *    slerp/lerp，见 astronautModel 文件头），实例位姿挂在实例 Group 上，
 *    故顶点 shader 用 three 的 skinning chunk（boneTexture/bindMatrix，
 *    渲染器自动喂）做双骨骼蒙皮，modelMatrix 即实例位姿。
 *    偏差：CPU 四元数 slerp 与原版 GPU 线性 mix 结果不逐位相同；
 *    原版 computeFrameTransform 首帧 nor/tang 实参互换的 quirk
 *    （pretty L23609）依赖动画纹理双帧结构，本站不复刻该 bug。
 * 2. armb 合并：原版 textureHelper.mixChannels 用 FBO 把
 *    arm(RGB) + base.r(A) 合成 armb（L23850–23858）。本站 CPU 合成
 *    DataTexture（composeArmbPixels）：不用 canvas 纹理直传，因为
 *    canvas 预乘 alpha 会污染低 albedo 区的 RGB；DataTexture flipY
 *    不生效，故合成时手动翻行，与 nor 贴图 flipY=true 的采样对齐。
 *    色彩空间：原版自定义 shader 不做色彩空间转换，全部贴图
 *    NoColorSpace，fragment 也不调用 linearToOutputTexel。
 * 3. gl_FragColor.a 按原版写 bloom 掩码（白 0.01、黑/克隆/卡片按
 *    公式），混合为原版状态（第 2 步后期 RT 接入后切换）：主材质
 *    NoBlending（rgb/a 直写场景 RT，a 即 highPass 发光强度，清单
 *    §0.2）；克隆/卡片 CustomBlending One/One（rgb 与 alpha 均加）。
 *    u_blackTunnelTexture 由黑隧道反馈 FBO blur 结果经
 *    rig.setBlackTunnelTexture 接入；u_offsetZ /
 *    u_blackTunnelTransformRatio 与黑隧道共享同一 uniform 对象，
 *    由 goalTunnelScene 每帧写（见 useAstronautFall）。
 */
import * as THREE from 'three'

import { fit, smoothstep } from '@/utils/astronautFall'

export type AstronautPartId = 'helmet' | 'helmet_glass' | 'glove_shoes' | 'wearpack' | 'card'
export const ASTRONAUT_PART_IDS: AstronautPartId[] = [
  'helmet',
  'helmet_glass',
  'glove_shoes',
  'wearpack',
  'card'
]
/** 有独立 arm/base/nor 贴图的部件；helmet_glass 与 card 借 helmet 的 armb/nor（原版 L23863）。 */
export const ASTRONAUT_TEXTURED_PART_IDS: AstronautPartId[] = ['helmet', 'glove_shoes', 'wearpack']

// ---------------------------------------------------------------------------
// armb 合并（原版 mixChannels(arm, rt, 0,1,2,-1) + mixChannels(base, rt, -1,-1,-1,0)）
// ---------------------------------------------------------------------------

/**
 * 把 arm RGBA 像素与 base RGBA 像素合成为 armb：RGB = arm.rgb，A = base.r。
 * 输入为 canvas ImageData 顺序（首行 = 图像顶部）；输出按 DataTexture
 * 内存顺序翻行（首行 = 图像底部 = v 0），与 flipY=true 的 nor 对齐。
 */
export const composeArmbPixels = (
  armPixels: Uint8ClampedArray,
  basePixels: Uint8ClampedArray,
  width: number,
  height: number
): Uint8Array => {
  const out = new Uint8Array(width * height * 4)
  const rowBytes = width * 4
  for (let y = 0; y < height; y += 1) {
    const srcRow = (height - 1 - y) * rowBytes
    const dstRow = y * rowBytes
    for (let x = 0; x < width; x += 1) {
      const src = srcRow + x * 4
      const dst = dstRow + x * 4
      out[dst] = armPixels[src]
      out[dst + 1] = armPixels[src + 1]
      out[dst + 2] = armPixels[src + 2]
      out[dst + 3] = basePixels[src]
    }
  }
  return out
}

const imagePixels = (image: HTMLImageElement): { data: Uint8ClampedArray; width: number; height: number } => {
  const width = image.naturalWidth || image.width
  const height = image.naturalHeight || image.height
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('astronautShaders: canvas 2d 不可用，armb 合并失败')
  ctx.drawImage(image, 0, 0)
  return { data: ctx.getImageData(0, 0, width, height).data, width, height }
}

/** arm + base 两张已加载贴图 → armb DataTexture（原版 FBO 合并的 CPU 等价）。 */
export const mergeArmbTexture = (arm: THREE.Texture, base: THREE.Texture): THREE.DataTexture => {
  const armImg = imagePixels(arm.image as HTMLImageElement)
  const baseImg = imagePixels(base.image as HTMLImageElement)
  if (armImg.width !== baseImg.width || armImg.height !== baseImg.height) {
    throw new Error(
      `astronautShaders: arm/base 尺寸不一致 ${armImg.width}x${armImg.height} vs ${baseImg.width}x${baseImg.height}`
    )
  }
  const data = composeArmbPixels(armImg.data, baseImg.data, armImg.width, armImg.height)
  const texture = new THREE.DataTexture(data, armImg.width, armImg.height, THREE.RGBAFormat)
  // 与原版 FBO RT 一致：Linear 过滤、无 mipmap、flipY=false（已手动翻行）、无色彩空间转换。
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  texture.flipY = false
  texture.colorSpace = THREE.NoColorSpace
  texture.needsUpdate = true
  return texture
}

/**
 * LED 纹理（原版 _initLedTexture L23839–23846）：11×11 canvas，
 * 黑底 + 红/绿/蓝三条竖条（x=1/4/7，宽 3，高 9，y=1）。
 */
export const createLedTexture = (): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas')
  canvas.width = 11
  canvas.height = 11
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('astronautShaders: canvas 2d 不可用，LED 纹理生成失败')
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, 11, 11)
  ctx.fillStyle = '#f00'
  ctx.fillRect(1, 1, 3, 9)
  ctx.fillStyle = '#0f0'
  ctx.fillRect(4, 1, 3, 9)
  ctx.fillStyle = '#00f'
  ctx.fillRect(7, 1, 3, 9)
  const texture = new THREE.CanvasTexture(canvas)
  texture.minFilter = THREE.LinearFilter
  texture.colorSpace = THREE.NoColorSpace
  texture.needsUpdate = true
  return texture
}

// ---------------------------------------------------------------------------
// GLSL（公式照搬 pretty L23606–23648；#include <astronautCommon*> 内联展开）
// ---------------------------------------------------------------------------

/**
 * vert$g 的 three 适配版。原版输出 varying 与公式保持一致：
 * v_worldPosition / v_worldTangent / v_worldNormal / v_viewPosition /
 * v_uv / v_ao。双骨骼权重取 skinWeight.xy（本站 padSkinAttributes
 * 把原 boneWeights(2) 填入 xy，zw=0）。
 */
export const ASTRONAUT_VERTEX_SHADER = /* glsl */ `
attribute vec4 tangent;
attribute float ao;
varying vec3 v_worldPosition;
varying vec4 v_worldTangent;
varying vec3 v_worldNormal;
varying vec3 v_viewPosition;
varying vec2 v_uv;
varying float v_ao;
#include <skinning_pars_vertex>
vec3 inverseTransformDirection(in vec3 dir, in mat4 matrix) {
  return normalize((vec4(dir, 0.0) * matrix).xyz);
}
void main() {
  v_ao = ao;
  vec3 pos = position;
  vec3 nor = normal;
  vec3 tang = tangent.xyz;
  #ifdef USE_SKINNING
    mat4 skinMatrix = skinWeight.x * getBoneMatrix(skinIndex.x)
                    + skinWeight.y * getBoneMatrix(skinIndex.y);
    skinMatrix = bindMatrixInverse * skinMatrix * bindMatrix;
    pos = (skinMatrix * vec4(pos, 1.0)).xyz;
    nor = normalize((skinMatrix * vec4(nor, 0.0)).xyz);
    tang = normalize((skinMatrix * vec4(tang, 0.0)).xyz);
  #endif
  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  v_worldPosition = (modelMatrix * vec4(pos, 1.0)).xyz;
  v_worldTangent = vec4(inverseTransformDirection(normalMatrix * tang, viewMatrix), tangent.w);
  v_worldNormal = inverseTransformDirection(normalMatrix * nor, viewMatrix);
  v_uv = uv;
  v_viewPosition = -mvPos.xyz;
  gl_Position = projectionMatrix * mvPos;
}
`

/** astronautCommon_pars（L23639–23648）内联。 */
const ASTRONAUT_COMMON_PARS = /* glsl */ `
uniform sampler2D u_armbTexture;
uniform sampler2D u_norTexture;
uniform float u_time;
uniform vec3 u_bgColor;
uniform float u_showRatio;
#ifdef IS_WHITE
uniform float u_whiteTunnelRatio;
#endif
varying vec3 v_worldPosition;
varying vec4 v_worldTangent;
varying vec3 v_worldNormal;
varying vec2 v_uv;
varying float v_ao;
varying vec3 v_viewPosition;
const float PI = 3.14159265359;
const float RECIPROCAL_PI = 0.31830988618;
const float RECIPROCAL_PI2 = 0.15915494;
const float LN2 = 0.6931472;
const float ENV_LODS = 6.0;
#ifndef saturate
#define saturate(a) clamp(a, 0.0, 1.0)
#endif
float linearStep(float edge0, float edge1, float x) {
  return clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
}
vec2 cartesianToPolar(vec3 n) {
  vec2 uv;
  uv.x = atan(n.z, n.x) * RECIPROCAL_PI2 + 0.5;
  uv.y = asin(n.y) * RECIPROCAL_PI + 0.5;
  return uv;
}
mat4 rotation3d(vec3 axis, float angle) {
  axis = normalize(axis);
  float s = sin(angle);
  float c = cos(angle);
  float oc = 1.0 - c;
  return mat4(
    oc * axis.x * axis.x + c, oc * axis.x * axis.y - axis.z * s, oc * axis.z * axis.x + axis.y * s, 0.0,
    oc * axis.x * axis.y + axis.z * s, oc * axis.y * axis.y + c, oc * axis.y * axis.z - axis.x * s, 0.0,
    oc * axis.z * axis.x - axis.y * s, oc * axis.y * axis.z + axis.x * s, oc * axis.z * axis.z + c, 0.0,
    0.0, 0.0, 0.0, 1.0
  );
}
`

/** astronautCommon（L23637–23638）内联：TBN 法线重建 + armb 解包。 */
const ASTRONAUT_COMMON = /* glsl */ `
vec3 worldNormal = normalize(v_worldNormal);
vec3 worldTangent = normalize(v_worldTangent.xyz);
vec3 worldBinormal = normalize(cross(worldNormal, worldTangent)) * -v_worldTangent.w;
worldTangent = normalize(cross(worldBinormal, worldNormal));
vec3 tangentSpaceNormal = normalize(texture2D(u_norTexture, v_uv).xyz - .5);
worldNormal = normalize(
  tangentSpaceNormal.x * worldTangent +
  tangentSpaceNormal.y * worldBinormal +
  tangentSpaceNormal.z * worldNormal
);
vec4 armb = texture2D(u_armbTexture, v_uv);
float ao = v_ao * armb.r;
float roughness = armb.g;
float metalness = armb.b;
float albedo = armb.a;
vec3 N = worldNormal;
vec3 V = normalize(cameraPosition - v_worldPosition);
vec3 reflection = normalize(reflect(-V, N));
float NdV = clamp(abs(dot(N, V)), 0.001, 1.0);
float fresnel = pow(1.0 - NdV, 5.0);
`

const GET_METAL_SHININESS = /* glsl */ `
float getMetalShininess(vec3 viewDir, vec3 lightPosition, vec3 worldNormal, float roughness, float metalness) {
  vec3 lightDir = normalize(lightPosition - v_worldPosition);
  vec3 H = normalize(viewDir + lightDir);
  float dotNL = max(0., dot(worldNormal, lightDir));
  float dotNH = max(0., dot(worldNormal, H));
  float alpha = max(0.01, roughness * roughness);
  float alphaSqr = alpha * alpha;
  float pi = 3.14159;
  float denom = dotNH * dotNH * (alphaSqr - 1.0) + 1.0;
  float D = alphaSqr / (pi * denom * denom);
  float specular = metalness * D * 5.0;
  return specular * dotNL;
}
`

/** fragWhite（L23610–23619）。 */
export const ASTRONAUT_FRAG_WHITE = /* glsl */ `
uniform sampler2D u_matcapTexture;
uniform float u_frameOutRatio;
uniform float u_faceLedLight;
uniform vec3 u_tintColor;
uniform vec3 u_cardPosition;
uniform vec3 u_sunPosition;
uniform vec3 u_ambientColor;
uniform vec3 u_faceLedColor;
uniform sampler2D u_envTexture;
${ASTRONAUT_COMMON_PARS}
${GET_METAL_SHININESS}
vec2 boxIntersection(in vec3 ro, in vec3 rd, vec3 boxSize) {
  vec3 m = 1.0 / rd;
  vec3 n = m * ro;
  vec3 k = abs(m) * boxSize;
  vec3 t1 = -n - k;
  vec3 t2 = -n + k;
  float tN = max(max(t1.x, t1.y), t1.z);
  float tF = min(min(t2.x, t2.y), t2.z);
  if (tN > tF || tF < 0.0) return vec2(-1.0);
  return vec2(tN, tF);
}
void main() {
  ${ASTRONAUT_COMMON}
  mat4 frameInRotation = rotation3d(vec3(1.0, 0.0, 0.0), 1.);
  vec3 viewDir = (vec4(normalize(v_worldPosition), 1.0) * frameInRotation).xyz;
  vec3 x = normalize(vec3(viewDir.z, 0.0, -viewDir.x));
  vec3 y = cross(viewDir, x);
  vec2 uv = vec2(dot(x, worldNormal), dot(y, worldNormal)) * 0.495 + 0.5;
  float zAxisShading = linearStep(-0.2, 1.3, worldNormal.z) * (0.65 + ao * 0.35);
  float outOfFrameRatio = linearStep(0.35, 1.0, u_frameOutRatio);
  vec3 sunPosition = u_sunPosition;
  vec3 L = normalize(sunPosition - v_worldPosition);
  float sunNdLRaw = dot(N, L);
  float sunNdL = saturate(sunNdLRaw);
  float matcapShading = 0.5 + 0.5 * (1.0 - texture2D(u_matcapTexture, uv).r);
  float metalMask = 1.0 - metalness;
  vec3 color = vec3(matcapShading * albedo);
  color += 0.8 * zAxisShading;
  color *= u_ambientColor * (0.85 + sunNdL * 0.5);
  color *= metalMask;
  color += (0.5 + 0.5 * outOfFrameRatio) * metalMask *
           (0.5 * (0.4 + 0.2 * ao + 0.5 * sunNdL) + 0.1 * sunNdL * sunNdL);
  color *= 0.7 + 0.3 * ao;
  color += linearStep(0., 1., -sunNdLRaw) * u_ambientColor * 0.1;
  vec3 tunnelColor = color * 0.75;
  vec2 dists = boxIntersection(
    v_worldPosition + vec3(0., 0., u_whiteTunnelRatio * 7.5 * 5.) + worldNormal * 200.,
    -worldNormal, vec3(7.5, 7.5, 100.));
  float dist = 200. - dists.x;
  vec3 hitPos = v_worldPosition + dist * worldNormal;
  tunnelColor += vec3(1.) * (abs(worldNormal.x) * 0.5 + 0.5) / dist * (0.25 + 0.75 * ao) *
                 (cos(u_whiteTunnelRatio * 6.283185307179586 * 5.) * 0.3 + 0.7) * 3.5 * (1. - metalness);
  color = mix(tunnelColor, color, outOfFrameRatio) * (0.7 + armb.r * 0.3);
  vec3 ledLightPos = u_cardPosition;
  vec3 ledLightDir = ledLightPos - v_worldPosition;
  float ledLightDist = length(ledLightDir);
  ledLightDir /= ledLightDist;
  float attenuationLed = 1.0 / (16.0 * ledLightDist);
  color += attenuationLed * u_faceLedLight * u_faceLedColor *
           getMetalShininess(V, u_cardPosition, N, (1.0 - metalness), metalness);
  attenuationLed = 1.0 / (16.0 * ledLightDist * ledLightDist);
  color += 0.5 * u_faceLedLight * u_faceLedColor * albedo * attenuationLed *
           (0.5 + 0.5 * saturate(dot(ledLightDir, N)));
  gl_FragColor.rgb = mix(u_bgColor, color, vec3(u_showRatio * 0.8 + 0.2));
  #ifndef IS_HELMET_GLASS
  gl_FragColor.rgb += outOfFrameRatio * max(worldNormal.z * 2. * sunNdL, metalness) *
                      texture2D(u_envTexture, 1.2 * (uv - 0.5) + vec2(0.5, 0.5)).rgb * 0.75 * v_ao;
  #endif
  gl_FragColor.rgb = min(vec3(1.), gl_FragColor.rgb +
                     u_tintColor * (1. - u_frameOutRatio * 0.3) * (0.4 + gl_FragColor.b * 0.6));
  gl_FragColor.rgb *= 0.95 + mix(u_tintColor, vec3(1.0), v_ao) * 0.1;
  gl_FragColor.rgb *= mix(1., metalMask * 0.7 + 0.3, linearStep(0.8, 1., u_frameOutRatio));
  gl_FragColor.a = 0.01;
}
`

/** fragBlack（L23622–23636），含 IS_CLONE 分支与 sdBoxFrame SDF 辉光。 */
export const ASTRONAUT_FRAG_BLACK = /* glsl */ `
uniform sampler2D u_blackTunnelTexture;
uniform sampler2D u_matcapTexture;
uniform sampler2D u_envTexture;
uniform float u_sunFactor;
uniform vec3 u_sunPosition;
uniform vec3 u_ambientColor;
uniform vec3 u_sunFadeColor;
uniform float u_blackTunnelRatio;
uniform float u_offsetZ;
uniform float u_frameIn;
uniform float u_endRatio;
#ifdef IS_CLONE
uniform float u_alpha;
#endif
${ASTRONAUT_COMMON_PARS}
float sdBoxFrame(vec3 p, vec3 b, float e) {
  p = abs(p) - b;
  vec3 q = abs(p + e) - e;
  return min(min(
    length(max(vec3(p.x, q.y, q.z), 0.0)) + min(max(p.x, max(q.y, q.z)), 0.0),
    length(max(vec3(q.x, p.y, q.z), 0.0)) + min(max(q.x, max(p.y, q.z)), 0.0)),
    length(max(vec3(q.x, q.y, p.z), 0.0)) + min(max(q.x, max(q.y, p.z)), 0.0));
}
${GET_METAL_SHININESS}
void main() {
  ${ASTRONAUT_COMMON}
  vec2 uvDiff = cartesianToPolar(worldNormal);
  vec2 uvSpec = cartesianToPolar(reflection);
  vec3 blackTunnelEnvDiff = texture2D(u_blackTunnelTexture, 0.25 * uvDiff).rgb;
  vec3 blackTunnelEnvSpec = texture2D(u_blackTunnelTexture, 0.25 * uvSpec).rgb *
                            (0.2 + metalness * 0.7) * 2.;
  #ifdef IS_CLONE
  gl_FragColor.rgb = (blackTunnelEnvDiff * 3.5 * blackTunnelEnvDiff + blackTunnelEnvSpec * 3.5) *
                     v_ao * u_alpha * (0.5 + fresnel * 0.9);
  gl_FragColor.a = mix(max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)) * u_alpha,
                       0., u_endRatio);
  #else
  mat4 frameInRotation = rotation3d(vec3(1.0, 0.0, 0.0), 0.2 + 1. * u_frameIn);
  vec3 viewDir = (vec4(normalize(v_worldPosition), 1.0) * frameInRotation).xyz;
  vec3 x = normalize(vec3(viewDir.z, 0.0, -viewDir.x));
  vec3 y = cross(viewDir, x);
  vec2 uv = vec2(dot(x, worldNormal), dot(y, worldNormal)) * 0.495 + 0.5;
  vec3 sunPosition = u_sunPosition;
  vec3 L = normalize(sunPosition - v_worldPosition);
  float sunNdLRaw = dot(N, L);
  float sunNdL = saturate(sunNdLRaw);
  float matcapShading = 0.5 + 0.5 * (1.0 - texture2D(u_matcapTexture, uv).r);
  float zAxisShading = linearStep(-0.2, 1.3, worldNormal.z) * (0.65 + ao * 0.35);
  float metalMask = 1.0 - metalness;
  float metalShininess = u_sunFactor *
    getMetalShininess(V, sunPosition, N, (1.0 - 0.9 * metalness), 0.4 * metalness);
  vec3 color = vec3(matcapShading * albedo);
  color += zAxisShading;
  color *= metalMask;
  color *= mix(u_ambientColor * (0.85 + sunNdL * 0.5), vec3(fresnel * 2.), u_blackTunnelRatio * 0.5);
  color += linearStep(0., 10.0, metalShininess);
  color *= mix(0.5 + 0.5 * ao, 0.75 + 0.25 * ao, u_blackTunnelRatio);
  color += metalMask * u_sunFactor * (0.5 * (0.4 + 0.2 * ao + 0.5 * sunNdL) + 0.1 * sunNdL * sunNdL);
  color += linearStep(0., 1., -sunNdLRaw) * u_ambientColor * 0.1;
  vec3 blackTunnelColor = (color * blackTunnelEnvSpec * (7. + metalness * 10.) +
                           albedo * blackTunnelEnvDiff * 1.6) *
                          (1.3 - abs(reflection.z)) * (0.5 + ao * 0.5);
  float GRID_SIZE = 20.0;
  float offsetZ = mod(u_offsetZ, GRID_SIZE);
  vec3 ro = vec3(0.0, 0.0, offsetZ);
  float t = 0.0;
  vec3 relPos = v_worldPosition + worldNormal * 3. + vec3(0., 0., u_offsetZ);
  float repDist = GRID_SIZE - 1.;
  vec3 relPosRep = mod(relPos + 0.5 * repDist, repDist) - 0.5 * repDist;
  float sdf = sdBoxFrame(relPosRep, vec3(GRID_SIZE - 1.) * .5, 1.);
  blackTunnelColor += exp(-sdf * 0.25) * blackTunnelEnvDiff * 2.;
  gl_FragColor.rgb = color;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, 0.3 * gl_FragColor.rgb + blackTunnelColor,
                         clamp(u_blackTunnelRatio * 2. - 1. + ao, 0., 1.));
  gl_FragColor.rgb = mix(u_bgColor, gl_FragColor.rgb, vec3(u_showRatio));
  gl_FragColor.rgb *= (0.3 + armb.r * 0.7);
  gl_FragColor.rgb += max(worldNormal.z * 2. * sunNdL, metalness) *
                      texture2D(u_envTexture, 1.2 * (uv - 0.5) + vec2(0.5, 0.5)).rgb *
                      0.75 * v_ao * (1. - u_blackTunnelRatio);
  gl_FragColor.a = 0.01 + 0.1 * max(0.0, gl_FragColor.g - 1. + metalness * 0.2) *
                   (0.5 + metalness * 1.5) +
                   gl_FragColor.b * u_blackTunnelRatio *
                   dot(vec3(0.299, 0.587, 0.114), blackTunnelColor) * 5.;
  gl_FragColor.a += metalShininess;
  gl_FragColor.a *= (0.5 + fresnel * 0.9);
  #endif
}
`

/** fragCard（L23620–23621）。u_cardOpacity/u_time 原版 shader 未用，保留 uniform。 */
export const ASTRONAUT_FRAG_CARD = /* glsl */ `
uniform sampler2D u_cardTexture;
uniform sampler2D u_cardLedTexture;
uniform vec2 u_cardUvOffset;
uniform vec2 u_cardTextureSize;
uniform vec3 u_cardColor;
uniform float u_cardOpacity;
uniform float u_time;
varying vec2 v_uv;
void main() {
  vec2 uv = v_uv / u_cardTextureSize;
  vec4 texel = texture2D(u_cardTexture, uv + u_cardUvOffset);
  vec3 ledTexture = pow(texture2D(u_cardLedTexture, fract(v_uv * vec2(20., 15.))).rgb, vec3(2.2));
  float ledMask = dot(ledTexture, u_cardColor * texel.r);
  gl_FragColor.rgb = pow(ledTexture, vec3(1. / 2.2)) * ledMask * 2.5;
  gl_FragColor.a = texel.r * 0.35;
}
`

// ---------------------------------------------------------------------------
// Uniform 袋（原版 sharedUniforms / whiteTunnelUniforms / blackTunnelUniforms /
// cloneUniforms，L23684–23778；同一 uniform 对象被多材质共享引用）
// ---------------------------------------------------------------------------

export type UniformBag = Record<string, THREE.IUniform>

export interface AstronautUniforms {
  shared: UniformBag
  white: UniformBag
  black: UniformBag
  clone: UniformBag
  card: UniformBag
}

export interface AstronautShaderTextures {
  armb: Partial<Record<AstronautPartId, THREE.Texture>>
  nor: Partial<Record<AstronautPartId, THREE.Texture>>
  matcap: THREE.Texture
  env: THREE.Texture
  face: THREE.Texture
  led: THREE.Texture
  /** 初始占位 earth.webp；黑隧道就绪后换反馈 FBO blur 结果。 */
  blackTunnel: THREE.Texture
}

export const createAstronautUniforms = (textures: AstronautShaderTextures): AstronautUniforms => ({
  shared: {
    u_time: { value: 0 },
    u_bgColor: { value: new THREE.Color('#000000') },
    u_showRatio: { value: 0 },
    u_ambientColor: { value: new THREE.Color('#566d80') }
  },
  white: {
    u_matcapTexture: { value: textures.matcap },
    u_frameOutRatio: { value: 0 },
    u_whiteTunnelRatio: { value: 0 },
    u_faceLedLight: { value: 0 },
    u_faceLedColor: { value: new THREE.Color('#aaaafb') },
    u_tintColor: { value: new THREE.Color('#000000') },
    u_cardPosition: { value: new THREE.Vector3() },
    u_sunPosition: { value: new THREE.Vector3(-20, 0, 22) },
    u_envTexture: { value: textures.env }
  },
  black: {
    u_matcapTexture: { value: textures.matcap },
    u_frameIn: { value: 0 },
    u_blackTunnelRatio: { value: 0 },
    u_endRatio: { value: 0 },
    u_blackTunnelTexture: { value: textures.blackTunnel },
    u_sunFactor: { value: 1 },
    u_sunPosition: { value: new THREE.Vector3(-20, 0, 22) },
    // 与黑隧道共享的 uniform（原版 goalBlackTunnel.sharedUniforms）：
    // goalTunnelScene 把同一对象挂进黑隧道材质并每帧写值。
    u_blackTunnelTransformRatio: { value: 0 },
    u_envTexture: { value: textures.env },
    u_offsetZ: { value: 0 },
    u_sunFadeColor: { value: new THREE.Color('#bbb') }
  },
  clone: {
    u_alpha: { value: 0 }
  },
  card: {
    u_cardLedTexture: { value: textures.led },
    u_cardTexture: { value: textures.face },
    u_cardColor: { value: new THREE.Color('#ddddff') },
    u_cardUvOffset: { value: new THREE.Vector2(0, 0) },
    u_cardTextureSize: { value: new THREE.Vector2(5, 23) },
    u_cardOpacity: { value: 1 }
  }
})

export interface AstronautMaterialSet {
  /** 主宇航员每部件白/黑两套（card 白 = fragCard，黑 = fragBlack，与原版一致）。 */
  main: Record<AstronautPartId, { white: THREE.ShaderMaterial; black: THREE.ShaderMaterial }>
  /** 克隆每部件一套 fragBlack+IS_CLONE，4 个克隆实例共享。 */
  clone: Record<AstronautPartId, THREE.ShaderMaterial>
  all: THREE.ShaderMaterial[]
}

/**
 * 原版混合状态（清单 §5.1）：主材质 NoBlending（transparent=true 只为
 * 进透明队列排在不透明隧道之后，rgb/a 直写）；克隆/卡片 One/One 加色
 * （alpha 同样相加进 bloom 掩码）。
 */
const applyOriginalBlending = (material: THREE.ShaderMaterial, additive: boolean): void => {
  if (!additive) {
    material.blending = THREE.NoBlending
    return
  }
  material.blending = THREE.CustomBlending
  material.blendEquation = THREE.AddEquation
  material.blendSrc = THREE.OneFactor
  material.blendDst = THREE.OneFactor
  material.blendEquationAlpha = THREE.AddEquation
  material.blendSrcAlpha = THREE.OneFactor
  material.blendDstAlpha = THREE.OneFactor
}

const partTextures = (
  textures: AstronautShaderTextures,
  partId: AstronautPartId
): { armb: THREE.Texture | null; nor: THREE.Texture | null } => {
  const source = partId === 'helmet_glass' || partId === 'card' ? 'helmet' : partId
  return {
    armb: textures.armb[source] ?? null,
    nor: textures.nor[source] ?? null
  }
}

export const createAstronautMaterials = (
  uniforms: AstronautUniforms,
  textures: AstronautShaderTextures
): AstronautMaterialSet => {
  const main = {} as AstronautMaterialSet['main']
  const clone = {} as AstronautMaterialSet['clone']
  const all: THREE.ShaderMaterial[] = []
  for (const partId of ASTRONAUT_PART_IDS) {
    const { armb, nor } = partTextures(textures, partId)
    const textureUniforms: UniformBag = {
      u_armbTexture: { value: armb },
      u_norTexture: { value: nor }
    }
    // 主白：fragWhite（card 为 fragCard）；NoBlending，a=bloom 掩码。
    const white = new THREE.ShaderMaterial({
      uniforms:
        partId === 'card'
          ? { ...uniforms.card, ...uniforms.shared }
          : { ...uniforms.white, ...uniforms.shared, ...textureUniforms },
      vertexShader: ASTRONAUT_VERTEX_SHADER,
      fragmentShader: partId === 'card' ? ASTRONAUT_FRAG_CARD : ASTRONAUT_FRAG_WHITE,
      side: THREE.DoubleSide,
      transparent: true
    })
    applyOriginalBlending(white, partId === 'card')
    white.defines.IS_WHITE = '1'
    if (partId === 'helmet_glass') white.defines.IS_HELMET_GLASS = '1'
    if (partId === 'card') {
      white.depthTest = false
      white.depthWrite = false
    }
    white.name = `astronaut-${partId}-white`

    // 主黑：fragBlack 非克隆分支；NoBlending，a=bloom 掩码。
    const black = new THREE.ShaderMaterial({
      uniforms: { ...uniforms.black, ...uniforms.shared, ...textureUniforms },
      vertexShader: ASTRONAUT_VERTEX_SHADER,
      fragmentShader: ASTRONAUT_FRAG_BLACK,
      side: THREE.DoubleSide,
      transparent: true
    })
    applyOriginalBlending(black, false)
    black.defines.IS_BLACK = '1'
    if (partId === 'helmet_glass') black.defines.IS_HELMET_GLASS = '1'
    black.name = `astronaut-${partId}-black`

    // 克隆：fragBlack + IS_CLONE，rgb/a One/One 加色，
    // depthTest 关。注意 three defines 值 false 仍会生成 #define，
    // 故非克隆材质绝不写 IS_CLONE 键（原版 IS_CLONE=r 的等价处理）。
    const cloneMaterial = new THREE.ShaderMaterial({
      uniforms: { ...uniforms.black, ...uniforms.shared, ...uniforms.clone, ...textureUniforms },
      vertexShader: ASTRONAUT_VERTEX_SHADER,
      fragmentShader: ASTRONAUT_FRAG_BLACK,
      side: THREE.DoubleSide,
      transparent: true,
      depthTest: false
    })
    applyOriginalBlending(cloneMaterial, true)
    cloneMaterial.defines.IS_BLACK = '1'
    cloneMaterial.defines.IS_CLONE = '1'
    if (partId === 'helmet_glass') cloneMaterial.defines.IS_HELMET_GLASS = '1'
    cloneMaterial.name = `astronaut-${partId}-clone`

    main[partId] = { white, black }
    clone[partId] = cloneMaterial
    all.push(white, black, cloneMaterial)
  }
  return { main, clone, all }
}

// ---------------------------------------------------------------------------
// 每帧 uniform 驱动（原版 GoalTunnelAstronauts.update L24043–24045 + updateCard）
// ---------------------------------------------------------------------------

export interface AstronautUniformParams {
  time: number
  /** 场景背景色（原版 properties.bgColor）：黑段 #000、白段 #fff、掉落后 #000。 */
  bgColor: string
  showRatio: number
  clonesShowRatio: number
  blackFrameInRatio: number
  isBlackTunnelActive: boolean
  blackTunnelRatio: number
  whiteFrameBreakRatio: number
  whiteTunnelRatio: number
  astronautDropRatio: number
  /** 主宇航员根位置（原版 transformObjectList[0].position）；内部 +0.9y。 */
  cardBasePosition: THREE.Vector3
  faceLedLight: number
  cardUvOffset: THREE.Vector2
  cardOpacity: number
}

const TINT_BASE = new THREE.Color('#2533c2')

export const updateAstronautUniforms = (
  uniforms: AstronautUniforms,
  params: AstronautUniformParams
): void => {
  uniforms.shared.u_time.value = params.time
  ;(uniforms.shared.u_bgColor.value as THREE.Color).set(params.bgColor)
  uniforms.shared.u_showRatio.value = params.showRatio

  uniforms.black.u_frameIn.value = params.blackFrameInRatio
  uniforms.black.u_sunFactor.value = params.isBlackTunnelActive
    ? 1 - smoothstep(0.1, 0.2, params.blackTunnelRatio)
    : 1
  uniforms.black.u_blackTunnelRatio.value = params.isBlackTunnelActive
    ? smoothstep(0.1, 0.3, params.blackTunnelRatio)
    : 0
  uniforms.black.u_endRatio.value = params.isBlackTunnelActive
    ? smoothstep(0.65, 0.9, params.blackTunnelRatio)
    : 0
  // u_offsetZ / u_blackTunnelTransformRatio / u_blackTunnelTexture：
  // 与黑隧道共享同一 uniform 对象，由 goalTunnelScene 写，不在此覆盖。

  uniforms.white.u_frameOutRatio.value = params.whiteFrameBreakRatio
  uniforms.white.u_whiteTunnelRatio.value = params.whiteTunnelRatio
  uniforms.white.u_faceLedLight.value = params.faceLedLight
  ;(uniforms.white.u_tintColor.value as THREE.Color)
    .copy(TINT_BASE)
    .multiplyScalar(
      fit(params.astronautDropRatio, 1, 0, 0.2, 1) * (params.whiteFrameBreakRatio > 0 ? 1 : 0)
    )
  ;(uniforms.white.u_cardPosition.value as THREE.Vector3)
    .copy(params.cardBasePosition)
    .y += 0.9

  uniforms.clone.u_alpha.value = params.clonesShowRatio

  ;(uniforms.card.u_cardUvOffset.value as THREE.Vector2).copy(params.cardUvOffset)
  uniforms.card.u_cardOpacity.value = params.cardOpacity
}
