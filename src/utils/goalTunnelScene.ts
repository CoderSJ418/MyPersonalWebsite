/**
 * goalTunnelScene — 宇航员段隧道系统 + 窗口遮罩（第 2 步）
 *
 * 按复刻版 bundle 原文 shader/公式重实现（清单 INVENTORY.md §2/§3）：
 * - 黑隧道 GoalBlackTunnel（pretty L22860–23098）：LD/HD 双层实例化
 *   网格 vert$h/frag$k + goalBlackTunnelTransform Möbius 扭转、
 *   greeble armb 合成、反馈 FBO（1/4 分辨率 MirroredRepeat，HD
 *   onAfterRender copy 当前场景 RT，下一帧采样调制）、颜色四段、
 *   u_offsetZ/u_showRatio/outBloom 按 GoalBlackTunnel.update。
 * - 白隧道 GoalWhiteTunnel（L24049–24116）：tunnel_block base/wall
 *   实例化 blockVert/blockFrag、BLOCK_COUNT 16、white_block 贴图。
 * - 地球背景 GoalTunnelsBackground（L24839–24890）：earth_card +
 *   earth_landscape，vert$e/frag$i。
 * - 钻石粒子 GoalWhiteTunnelParticles（L24891–24961）：64 实例、
 *   vert$d/frag$h、25 平面数据照抄；贴纸 GoalWhiteTunnelStickers
 *   （L24962–25165）：26 实例、vert$c/frag$g、图集矩形照抄。
 * - 碎玻璃 GoalTunnelGlass（L24118–24258）：946 片 vert$f/frag$j、
 *   动画 DataTexture、EndCameraDepthToFrame=2、renderOrder 1000。
 * - 窗口遮罩 frameBgMesh（L25234–25237、L25332–25387）：
 *   frameBgVert/frameBgFrag 原文（sdRoundedBox 孔 + 辉光 +
 *   tablet/desktop 设备图灰度染色），驱动量由 goalTunnel.ts
 *   computeGoalFrameState 按 GoalSection.update 公式给出。
 *
 * 适配说明：shader 公式照搬，只去掉 GLSLIFY 头与 three 已注入的
 * attribute/uniform 声明（position/normal/uv/cameraPosition 等）；
 * getBlueNoise 无蓝噪声贴图资产，用 hash 噪声等价（地球 frag 里
 * 本就只算不用）；钻石种子随机原版 getSeedRandomFn("diamonds-3")
 * 算法未知，用同种子字符串哈希的 mulberry32（分布等价、具体
 * 位置不同；旋转轴原版即 Math.random）；armb 合成复用第 1 步
 * CPU mergeArmbTexture（等价 mixChannels FBO）。
 */
import * as THREE from 'three'

import { BrownianMotion, type GoalRanges, type GoalRatios } from '@/utils/astronautFall'
import { mergeArmbTexture } from '@/utils/astronautShaders'
import {
  astronautEnvSize,
  BlackTunnelAdvance,
  blackTunnelParams,
  earthBackgroundParams,
  feedbackSize,
  goalGlobalRadius,
  waitParticlesActiveRatio,
  whiteTunnelEfx,
  type GoalFrameState
} from '@/utils/goalTunnel'
import type { GoalPostPipeline } from '@/utils/goalPost'
import { fetchBuf, type DecodedBuf } from '@/utils/replicaBuf'

const MODEL_BASE = '/models/tunnels/'
const TEXTURE_BASE = '/textures/tunnels/'

// ---------------------------------------------------------------------------
// GLSL（原文照搬，见文件头适配说明）
// ---------------------------------------------------------------------------

const BLACK_TUNNEL_TRANSFORM_GLSL = /* glsl */ `
uniform float u_blackTunnelTransformRatio;
vec3 goalBlackTunnelTransform(vec3 pos) {
  float t = u_blackTunnelTransformRatio * 6.2831853;
  float zWeight = pos.z * 0.025;
  float angle = t * zWeight * zWeight * sign(zWeight);
  float sa = sin(angle); float ca = cos(angle);
  mat2 m2 = mat2(ca, -sa, sa, ca); pos.xy = m2 * pos.xy; pos.z += t * 1.;
  pos = pos.xzy; float rad = 20.; pos /= rad; vec3 a = pos;
  vec2 pq = vec2(-1., .5) * t; float ada = dot(a, a);
  vec4 b = vec4(2. * a, ada - 1.) / (1. + ada);
  vec4 pq_cs = vec4(cos(pq), sin(pq)).xzyw; vec2 np1 = vec2(-1., 1.);
  vec4 c = (b.xxyy * np1.yxyy * pq_cs + b.zzww * np1.yyxy * pq_cs.yxwz).xzyw;
  pos = c.xyz / (1. - c.w); pos = pos.xzy; return pos * rad;
}
`

/** vert$h（L22860–22886）。 */
const GRID_VERT = /* glsl */ `
attribute float ao;
attribute float areaRatio;
attribute float cluster;
attribute float height;
attribute vec3 center;
attribute vec3 instancePos;
attribute vec3 instanceGridIds;
attribute vec3 instanceAxis;
attribute vec4 tangent;
uniform float u_time;
uniform float u_showRatio;
uniform float u_offsetZ;
varying vec3 v_worldPosition;
varying vec4 v_worldTangent;
varying vec3 v_worldNormal;
varying float v_ao;
varying float v_opacity;
varying float v_emission;
varying vec2 v_uv;
varying vec4 v_rands;
varying float v_depth;
#define PI 3.14159265359
vec3 qrotate(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec4 quaternion(vec3 axis, float angle) {
  float halfAngle = angle * 0.5;
  return vec4(axis * sin(halfAngle), cos(halfAngle));
}
float linearStep(float edge0, float edge1, float x) {
  return clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
}
vec4 hash44(vec4 p4) {
  p4 = fract(p4 * vec4(.1031, .1030, .0973, .1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}
vec3 inverseTransformDirection(in vec3 dir, in mat4 matrix) {
  return normalize((vec4(dir, 0.0) * matrix).xyz);
}
${BLACK_TUNNEL_TRANSFORM_GLSL}
void main() {
  vec3 pos = position;
  vec3 nor = normal;
  vec3 tang = tangent.xyz;
  #ifdef IS_HD
  float blockId = floor(pos.x + 0.5);
  #else
  float blockId = 0.;
  #endif
  vec4 q;
  vec3 offsetInstanceGridIds = instanceGridIds;
  offsetInstanceGridIds.z -= floor(u_offsetZ / float(GRID_SIZE)) * 2.;
  vec4 instanceRand1s = hash44(floor(vec4(offsetInstanceGridIds + .5, blockId + cluster)));
  v_rands = hash44(floor(vec4(offsetInstanceGridIds + .5, 100.0)));
  float showRatio = u_showRatio;
  showRatio *= 1. - step(10.5, instanceGridIds.z) * mod(u_offsetZ / float(GRID_SIZE), 1.);
  #ifdef IS_HD
  pos = mix(center, pos, showRatio);
  #else
  pos.xy *= showRatio * showRatio; pos.z *= showRatio;
  #endif
  #ifdef IS_HD
  pos.x -= blockId;
  float blockOffset = sin(u_time * 2. + cos(u_time * 4. + 0.2 + offsetInstanceGridIds.z)) * 0.15 * instanceRand1s.y;
  float heightRatio = 1.;
  pos.y = pos.y * height * heightRatio + (0.025 + blockOffset);
  float variation = floor(instanceRand1s.x * 8.);
  q = quaternion(vec3(0., 0., variation > 3.5 ? -1. : 1.), (mod(blockId, 4.) + mod(variation, 4.)) * PI * 0.5);
  pos = qrotate(q, pos); nor = qrotate(q, nor); tang = qrotate(q, tang);
  #endif
  q = quaternion(instanceAxis, PI * 0.5);
  pos = qrotate(q, pos) * float(GRID_SIZE) + instancePos;
  nor = qrotate(q, nor); tang = qrotate(q, tang);
  pos.z += mod(u_offsetZ, float(GRID_SIZE));
  v_depth = -pos.z;
  pos = goalBlackTunnelTransform(pos);
  #ifdef IS_HD
  v_ao = ao; v_emission = areaRatio < 0.25 ? sin(pos.z * 0.25 - u_time) * 0.5 + 0.5 : 0.;
  #else
  v_ao = 1.; v_emission = 0.;
  #endif
  v_opacity = linearStep(57., 30., length(pos.xy)) *
              linearStep(5. + 100., 5. + 100. - 20., cameraPosition.z - pos.z);
  v_worldPosition = (modelMatrix * vec4(pos, 1.0)).xyz;
  v_worldTangent = vec4(inverseTransformDirection(normalMatrix * tang, viewMatrix), tangent.w);
  v_worldNormal = inverseTransformDirection(normalMatrix * nor, viewMatrix);
  v_uv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`

/** frag$k（L22887–22894）。 */
const GRID_FRAG = /* glsl */ `
uniform sampler2D u_feedbackTexture;
uniform sampler2D u_greebleArmbTexture;
uniform sampler2D u_greebleNormalTexture;
uniform vec2 u_resolution;
uniform float u_outRatio;
uniform vec3 u_outBloomFromToStrength;
uniform vec3 u_color1;
uniform vec3 u_color2;
varying vec3 v_worldPosition;
varying vec4 v_worldTangent;
varying vec3 v_worldNormal;
varying vec4 v_rands;
varying float v_ao;
varying float v_opacity;
varying float v_emission;
varying float v_depth;
varying vec2 v_uv;
float linearStep(float edge0, float edge1, float x) {
  return clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
}
void main() {
  vec2 screenUv = gl_FragCoord.xy / u_resolution;
  float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
  vec3 worldNormal = normalize(v_worldNormal) * faceDirection;
  vec3 worldTangent = normalize(v_worldTangent.xyz) * faceDirection;
  vec3 worldBinormal = normalize(cross(worldNormal, worldTangent)) * -v_worldTangent.w;
  worldTangent = normalize(cross(worldBinormal, worldNormal));
  vec3 tangentSpaceNormal = normalize(texture2D(u_greebleNormalTexture, v_uv).xyz - .5);
  worldNormal = normalize(
    tangentSpaceNormal.x * worldTangent +
    tangentSpaceNormal.y * worldBinormal +
    tangentSpaceNormal.z * worldNormal
  );
  vec4 armb = texture2D(u_greebleArmbTexture, v_uv);
  float ao = v_ao * armb.r;
  float roughness = armb.g;
  float metalness = armb.b;
  float albedo = armb.a;
  vec3 lightPos = vec3(0.0, -0.0, -100.0);
  vec3 toLight = normalize(lightPos - v_worldPosition);
  float diffuse = (dot(worldNormal, toLight) * 0.5 + 0.5);
  #ifdef IS_HD
  float feedbackMultiplier = 2.5;
  #else
  float feedbackMultiplier = 2.0;
  #endif
  vec3 color1 = u_color1;
  vec3 color2 = u_color2;
  vec3 baseColor = 0.5 + mix(color1, color2, v_rands.x) * 1.2;
  vec3 emissiveColor = mix(color1, color2, v_rands.y) * 3.5;
  diffuse *= (0.5 + texture2D(u_feedbackTexture, screenUv + worldNormal.xy * 0.02).r * feedbackMultiplier);
  gl_FragColor.rgb = baseColor * vec3(ao * 0.75 * diffuse) + emissiveColor * v_emission;
  gl_FragColor.rgb *= v_opacity;
  float endBloomStrength = linearStep(u_outBloomFromToStrength.x, u_outBloomFromToStrength.y, v_depth) * u_outBloomFromToStrength.z;
  float bloomScale = linearStep(5.0, 20.0, v_depth) * (1.0 - linearStep(15.0, 25.0, length(v_worldPosition.xy)));
  gl_FragColor.a = bloomScale * max(0., dot(gl_FragColor.rgb, vec3(.299, .587, .114)) * 2.5 - 1.) + endBloomStrength * 0.75;
  gl_FragColor.rgb += endBloomStrength * (0.35 + gl_FragColor.rgb * 0.65);
}
`

/** blockVert（L24049–24050）。 */
const BLOCK_VERT = /* glsl */ `
attribute float a_instanceId;
uniform float u_time;
uniform float u_ratio;
uniform float u_ratioInverse;
varying vec3 v_worldPosition;
varying vec3 v_worldNormal;
varying vec3 v_localPosition;
varying vec2 v_uv;
varying vec3 v_viewPosition;
varying float v_lengthRatio;
varying float v_fog;
vec3 deform(in vec3 pos) {
  float origZ = pos.z;
  float blockCount = float(BLOCK_COUNT);
  float ratio = mix(.1, 1., u_ratioInverse);
  float lengthRatio = -pos.z / blockCount;
  float scalar = mix(0.25, ratio, lengthRatio);
  pos.x *= 1.0 + scalar * 0.5 * sin(lengthRatio * 6.283184);
  pos.y *= 1.0 + scalar * 0.5 * cos(lengthRatio * 6.283184 + 3.1415926);
  float angleRatio = smoothstep(0.25, 1., u_ratioInverse);
  float angle = (angleRatio + angleRatio * lengthRatio * lengthRatio * 1.) * -6.283184;
  float s = sin(angle); float c = cos(angle);
  mat2 m = mat2(c, -s, s, c);
  pos.xy = m * pos.xy;
  pos.y += ratio * sin(ratio * lengthRatio * 3.141592 * 4.) * 0.25;
  pos.z -= (cos(ratio * 1.5 + (1.0 - ratio) * lengthRatio * 3.141592 * 0.5) * 0.5 + 0.5 - 1.0) * blockCount;
  pos.z *= 1.0 + 16.0 * (ratio * lengthRatio * lengthRatio) + 2.0 * ratio * (sin(8.0 * lengthRatio) * 0.5 + 0.5);
  pos.z *= (1. - ratio * ratio * ratio) * 0.9 + 0.1;
  pos.z += blockCount / 4.;
  return pos * 15.;
}
vec3 inverseTransformDirection(in vec3 dir, in mat4 matrix) {
  return normalize((vec4(dir, 0.0) * matrix).xyz);
}
void main() {
  float blockCount = float(BLOCK_COUNT);
  vec3 pos = position;
  pos.z -= a_instanceId;
  pos.z /= blockCount;
  float lengthRatio = -pos.z;
  pos.z *= blockCount;
  v_localPosition = pos;
  v_lengthRatio = lengthRatio;
  vec3 nor = deform(pos + normal * 0.01);
  pos = deform(pos);
  nor = normalize(nor - pos);
  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  v_viewPosition = mvPosition.xyz;
  v_fog = -0.005 * mvPosition.z / mvPosition.w;
  gl_Position = projectionMatrix * mvPosition;
  v_worldPosition = (modelMatrix * vec4(pos, 1.0)).xyz;
  v_worldNormal = inverseTransformDirection(normalMatrix * nor, viewMatrix);
  v_uv = uv;
}
`

/** blockFrag（L24051–24052）。 */
const BLOCK_FRAG = /* glsl */ `
uniform sampler2D u_texture;
uniform float u_ratioInverse;
uniform vec3 u_fbm;
varying vec3 v_localPosition;
varying vec2 v_uv;
varying vec3 v_worldPosition;
varying vec3 v_worldNormal;
varying vec3 v_viewPosition;
varying float v_lengthRatio;
varying float v_fog;
uniform float u_time;
float sphOcclusion(in vec3 pos, in vec3 nor, in vec4 sph) {
  vec3 di = sph.xyz - pos;
  float l = length(di);
  float nl = dot(nor, di / l);
  float h = l / sph.w;
  float h2 = h * h;
  float k2 = 1.0 - h2 * nl * nl;
  return max(0.0, nl) / h2;
}
float linearStep(float edge0, float edge1, float x) {
  return clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
}
vec4 hash(vec4 p4) {
  p4 = fract(p4 * vec4(.1031, .1030, .0973, .1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}
vec3 voronoi(const in vec4 x) {
  vec4 p = floor(x);
  vec4 f = fract(x);
  float id = 0.0;
  vec2 res = vec2(100.0);
  for (int l = -1; l <= 1; l++) {
    for (int k = -1; k <= 1; k++) {
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          vec4 b = vec4(float(i), float(j), float(k), float(l));
          vec4 r = vec4(b) - f + hash(p + b);
          float d = dot(r, r);
          float cond = max(sign(res.x - d), 0.0);
          float nCond = 1.0 - cond;
          float cond2 = nCond * max(sign(res.y - d), 0.0);
          float nCond2 = 1.0 - cond2;
          id = (dot(p + b, vec4(1.0, 57.0, 113.0, 421.)) * cond) + (id * nCond);
          res = vec2(d, res.x) * cond + res * nCond;
          res.y = cond2 * d + nCond2 * res.y;
        }
      }
    }
  }
  return vec3(sqrt(res), abs(id));
}
vec4 hash(float p) {
  vec4 p4 = fract(vec4(p) * vec4(.1031, .1030, .0973, .1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}
void main() {
  vec4 sph = vec4(u_fbm.x * 2., u_fbm.y * 2. + 1., 0., 2.5);
  vec3 worldNormal = normalize(v_worldNormal);
  float ao = 1. - sphOcclusion(v_worldPosition, worldNormal, sph) * 2. * smoothstep(0.8, 0.5, u_ratioInverse);
  float shade = texture2D(u_texture, v_uv).r;
  float brightness = pow(v_lengthRatio, 5.);
  float t = u_ratioInverse * -2. + u_time * 0.2;
  vec3 vn = voronoi(vec4(v_localPosition * 2. + vec3(0., 0., -t * 0.5), t * 0.25));
  vec4 rnd = hash(vn.z);
  float threshold = 0.05 + rnd.x * 0.1;
  float r = abs(vn.x - .5) * (1.75 + rnd.y * 0.5);
  float pattern = max(0., 1. - smoothstep(threshold - fwidth(r), threshold, r));
  vec3 color = mix(vec3(0.102, 0.184, 0.984), vec3(1.), pattern);
  color *= (.35 + shade) * ao;
  color += brightness;
  gl_FragColor = vec4(color, shade + brightness);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), smoothstep(0.8, 1.0, u_ratioInverse) * 0.5);
  gl_FragColor.a *= ao * mix(1., 0.15, pattern);
  gl_FragColor += linearStep(-10., -11., v_localPosition.z);
}
`

/** vert$e / frag$i（L24839–24851；getBlueNoise 结果原版未用，省略调用）。 */
const EARTH_VERT = /* glsl */ `
varying vec3 v_viewPosition;
varying vec3 v_worldPosition;
varying vec3 v_viewNormal;
varying vec2 v_uv;
varying vec3 v_localPosition;
void main() {
  vec3 pos = position;
  pos.z *= 0.1;
  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.);
  gl_Position = projectionMatrix * mvPosition;
  v_worldPosition = (modelMatrix * vec4(pos, 1.)).xyz;
  v_viewNormal = normalMatrix * normal;
  v_viewPosition = -mvPosition.xyz;
  v_uv = uv;
  v_localPosition = pos;
}
`

const EARTH_FRAG = /* glsl */ `
varying vec3 v_viewPosition;
varying vec3 v_worldPosition;
varying vec3 v_viewNormal;
varying vec2 v_uv;
varying vec3 v_localPosition;
uniform sampler2D u_earthTexture;
uniform vec3 u_bgColor;
uniform vec3 u_atmosphereColor;
void main() {
  float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
  vec3 earthMap = texture2D(u_earthTexture, v_uv).rgb;
  gl_FragColor.rgb = earthMap;
  gl_FragColor.a = 0.0;
}
`

/** vert$d / frag$h（L24891–24898）。 */
const DIAMOND_VERT = /* glsl */ `
attribute vec3 a_instancePosition;
attribute vec3 a_instanceRotationAxis;
attribute vec4 a_instanceRand;
attribute float thickness;
uniform float u_time;
uniform float u_aspect;
uniform float u_activeRatio;
varying vec3 v_viewNormal;
varying float v_thickness;
varying vec3 v_cameraPositionLS;
varying vec3 v_positionLS;
varying vec3 v_normalLS;
varying vec4 v_orient;
varying float v_fadeOut;
#ifndef HALF_PI
#define HALF_PI 1.5707963267948966
#endif
float elasticOut(float t) {
  return sin(-13.0 * (t + 1.0) * HALF_PI) * pow(2.0, -10.0 * t) + 1.0;
}
float linearStep(float edge0, float edge1, float x) {
  return clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
}
vec3 qrotate(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}
vec4 quaternion(vec3 axis, float halfAngle) {
  return vec4(axis * sin(halfAngle), cos(halfAngle));
}
vec3 rotate(vec3 v, vec3 axis, float angle) {
  vec4 q = quaternion(axis, angle * .5);
  return qrotate(q, v);
}
void main() {
  float time = 0.5 * u_time + 4. * a_instanceRand.x;
  float scale = 0.75;
  vec3 pos = position;
  vec4 orient = quaternion(a_instanceRotationAxis, (0.5 + a_instanceRand.y) * time);
  pos = qrotate(orient, pos);
  pos *= scale;
  vec3 nor = qrotate(orient, normal);
  vec3 instancePosition = a_instancePosition;
  instancePosition.y += 0.5 * u_time * (1. + a_instanceRand.x);
  float yLimit = 20.0 / u_aspect;
  instancePosition.y = mod(instancePosition.y, yLimit) - 0.5 * yLimit;
  v_fadeOut = abs(instancePosition.y) / (yLimit * 0.5);
  pos *= linearStep(a_instanceRand.w * 0.5, a_instanceRand.w * 0.5 + 0.5, u_activeRatio);
  pos += instancePosition;
  vec4 orientInv = vec4(-orient.xyz, orient.w);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.);
  v_cameraPositionLS = qrotate(orientInv, (cameraPosition - instancePosition) / scale);
  v_positionLS = position * scale;
  v_normalLS = normal;
  v_orient = orient;
  v_viewNormal = normalMatrix * nor;
  v_thickness = thickness;
}
`

const DIAMOND_FRAG = /* glsl */ `
uniform vec3 u_color;
uniform vec3 u_bgColor;
uniform vec4 u_planes[25];
uniform mat3 normalMatrix;
varying vec3 v_viewNormal;
varying float v_thickness;
varying vec3 v_cameraPositionLS;
varying vec3 v_positionLS;
varying vec3 v_normalLS;
varying vec4 v_orient;
varying float v_fadeOut;
float linearStep(float edge0, float edge1, float x) {
  return clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
}
float plaIntersect(in vec3 ro, in vec3 rd, in vec4 p) {
  return -(dot(ro, p.xyz) + p.w) / dot(rd, p.xyz);
}
vec4 getColorShade(vec3 dir, vec3 vn) {
  float d = dot(dir, vn);
  float shade = (1.0 - max(0., vn.z)) * v_thickness * 5.;
  shade *= (pow(linearStep(2., -1., d), 4.) * 0.15 + pow(linearStep(1., -2., d), 5.) * 7.);
  vec3 rgb = mix(
    vec3(0.8),
    clamp(abs(mod((d + vn.z) * 12. + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0),
    1. - shade
  );
  return vec4((vec3(u_color) + rgb * 1.2) * shade, 0.035 + (1. - v_thickness) * shade * shade) *
         (1. - abs(vn.z));
}
vec3 qrotate(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}
void main() {
  vec3 localDir = normalize(v_positionLS);
  vec3 viewNormal = normalize(v_viewNormal);
  float ior = 2.418;
  vec3 norLS = normalize(v_normalLS);
  vec3 refrLS = refract(normalize(v_positionLS - v_cameraPositionLS), norLS, 1. / ior);
  float dist = 100.;
  vec3 planeDir = vec3(0.);
  for (int i = 0; i < 25; i++) {
    vec4 plane = u_planes[i];
    plane.xyz *= -1.;
    plane.w *= 0.7501;
    float hitDist = plaIntersect(v_positionLS + refrLS * 0.001, refrLS, plane);
    if (hitDist > 0. && hitDist < dist) {
      dist = hitDist;
      planeDir = u_planes[i].xyz;
    }
  }
  vec3 refrPosLS = v_positionLS + refrLS * dist;
  refrLS = refract(refrLS, planeDir, ior);
  vec3 refrLocalDir = qrotate(v_orient, normalize(refrPosLS));
  vec3 viewPlaneNor = normalMatrix * qrotate(v_orient, planeDir);
  vec4 frontColorShade = getColorShade(localDir, viewNormal);
  vec4 backColorShade = getColorShade(refrLocalDir, viewPlaneNor);
  gl_FragColor = frontColorShade * 1.5 + vec4(backColorShade.rgb * 0.75, backColorShade.a * .5);
  gl_FragColor.rgb = mix(u_bgColor, gl_FragColor.rgb, linearStep(0.0, 0.1, 1.0 - v_fadeOut));
}
`

/** 钻石 25 平面数据（L24922 照抄）。 */
const DIAMOND_PLANES = [
  -.694747, .694747, .186157, -.239229, -.50859, .694747, .50859, -.239229, -.186157, .694747,
  .694747, -.239229, .186157, .694747, .694747, -.239229, .50859, .694747, .50859, -.239229,
  .694747, .694747, .186157, -.239229, .694747, .694747, -.186157, -.239229, .50859, .694747,
  -.50859, -.239229, .186157, .694747, -.694746, -.239229, -.186156, .694747, -.694747, -.239229,
  -.508589, .694747, -.50859, -.239229, -.694747, .694747, -.186157, -.239229, -.694747, -.694747,
  .186157, -.455518, -.50859, -.694747, .50859, -.455518, -.186157, -.694747, .694747, -.455518,
  .186157, -.694747, .694747, -.455518, .50859, -.694747, .50859, -.455518, .694746, -.694747,
  .186157, -.455518, .694746, -.694747, -.186157, -.455518, .50859, -.694747, -.50859, -.455518,
  .186157, -.694747, -.694746, -.455518, -.186156, -.694747, -.694747, -.455518, -.508589,
  -.694747, -.50859, -.455518, -.694747, -.694747, -.186157, -.455518, -0, -1, -0, -.34434
]

/** vert$c / frag$g（L24962–24965）。 */
const STICKER_VERT = /* glsl */ `
attribute float instanceId;
attribute vec4 instanceUvInfo;
attribute vec4 instanceRands;
uniform float u_time;
uniform float u_activeRatio;
uniform float u_aspect;
uniform vec2 u_textureSize;
varying float v_fadeOut;
varying vec2 v_uv;
vec4 hash42(vec2 p) {
  vec4 p4 = fract(vec4(p.xyxy) * vec4(.1031, .1030, .0973, .1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}
vec2 rotate(vec2 v, float a) {
  float s = sin(a); float c = cos(a);
  mat2 m = mat2(c, s, -s, c);
  return m * v;
}
float linearStep(float edge0, float edge1, float x) {
  return clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
}
void main() {
  vec3 pos = position;
  pos.xy *= instanceUvInfo.zw * u_textureSize * 0.01;
  float t = u_time * mix(0.05, 0.1, instanceRands.x) + instanceRands.y;
  float cycle = floor(t);
  float ratio = fract(t);
  vec4 cycleRands = hash42(vec2(cycle, instanceId));
  pos.xy = rotate(
    pos.xy,
    instanceRands.z * 6.28 + sign(cycleRands.z - .5) * u_time * mix(.5, 1., cycleRands.y)
  ) * linearStep(instanceRands.w * 0.5, instanceRands.w * 0.5 + 0.5, u_activeRatio) * 0.35;
  float yLimit = 7.0 / u_aspect;
  vec3 instancePos = vec3(
    mix(-5., 5., cycleRands.x),
    yLimit * mix(-1.0, 1.0, ratio),
    20. + instanceId / float(COUNT)
  );
  pos += instancePos;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  v_uv = instanceUvInfo.xy + instanceUvInfo.zw * vec2(uv.x, 1. - uv.y);
  v_uv.y = 1.0 - v_uv.y;
  v_fadeOut = 2.0 * abs(ratio - 0.5);
}
`

const STICKER_FRAG = /* glsl */ `
uniform sampler2D u_texture;
uniform vec3 u_bgColor;
varying vec2 v_uv;
varying float v_fadeOut;
float linearStep(float edge0, float edge1, float x) {
  return clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
}
void main() {
  gl_FragColor = texture2D(u_texture, v_uv);
  gl_FragColor.rgb = mix(u_bgColor, gl_FragColor.rgb, linearStep(0.0, 0.1, 1.0 - v_fadeOut));
}
`

/** 贴纸图集矩形（L24966–25096 照抄，1465×1024）。 */
const STICKER_DATA: Array<{ x: number; y: number; w: number; h: number }> = [
  { x: 1132, y: 3, w: 195, h: 195 }, { x: 744, y: 3, w: 195, h: 256 },
  { x: 525, y: 3, w: 213, h: 282 }, { x: 242, y: 3, w: 277, h: 286 },
  { x: 1055, y: 633, w: 209, h: 209 }, { x: 1076, y: 398, w: 209, h: 209 },
  { x: 3, y: 772, w: 298, h: 249 }, { x: 945, y: 3, w: 181, h: 249 },
  { x: 1291, y: 389, w: 160, h: 197 }, { x: 1055, y: 848, w: 83, h: 122 },
  { x: 1132, y: 204, w: 167, h: 179 }, { x: 1270, y: 828, w: 192, h: 193 },
  { x: 780, y: 265, w: 182, h: 167 }, { x: 564, y: 445, w: 294, h: 184 },
  { x: 307, y: 683, w: 205, h: 334 }, { x: 864, y: 438, w: 206, h: 189 },
  { x: 968, y: 258, w: 149, h: 134 }, { x: 734, y: 635, w: 165, h: 382 },
  { x: 605, y: 291, w: 169, h: 141 }, { x: 302, y: 445, w: 256, h: 232 },
  { x: 518, y: 683, w: 210, h: 266 }, { x: 242, y: 295, w: 357, h: 144 },
  { x: 3, y: 3, w: 233, h: 469 }, { x: 905, y: 633, w: 144, h: 340 },
  { x: 1270, y: 613, w: 187, h: 209 }, { x: 3, y: 478, w: 293, h: 288 }
]

/** vert$f / frag$j（L24118–24121）。 */
const GLASS_VERT = /* glsl */ `
attribute float piece;
uniform sampler2D u_positionTexture;
uniform sampler2D u_orientTexture;
uniform vec2 u_textureSize;
uniform float u_frameFrom;
uniform float u_frameTo;
uniform float u_frameRatio;
uniform float u_fragmentScale;
varying vec3 v_viewPosition;
varying vec3 v_localDir;
vec3 qrotate(vec4 q, vec3 v) {
  return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}
void main() {
  vec4 animationUvs = (vec4(piece, u_frameFrom, piece, u_frameTo) + .5) / u_textureSize.xyxy;
  vec3 piecePosFrom = texture2D(u_positionTexture, animationUvs.xy).xyz;
  vec4 pieceOrientFrom = texture2D(u_orientTexture, animationUvs.xy);
  vec3 piecePosTo = texture2D(u_positionTexture, animationUvs.zw).xyz;
  vec4 pieceOrientTo = texture2D(u_orientTexture, animationUvs.zw);
  float radius = length(position) * u_fragmentScale;
  vec3 dir = position / radius;
  vec3 posFrom = qrotate(pieceOrientFrom, dir);
  vec3 posTo = qrotate(pieceOrientTo, dir);
  v_localDir = normalize(mix(posFrom, posTo, u_frameRatio));
  vec3 pos = v_localDir * radius + mix(piecePosFrom, piecePosTo, u_frameRatio);
  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  v_viewPosition = mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
}
`

const GLASS_FRAG = /* glsl */ `
uniform sampler2D u_backgroundTexture;
uniform vec2 u_resolution;
varying vec3 v_viewPosition;
varying vec3 v_localDir;
vec3 hue2RGBSmooth(in float hue) {
  vec3 rgb = clamp(abs(mod(hue * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return rgb * rgb * (3.0 - 2.0 * rgb);
}
void main() {
  vec3 fdx = dFdx(v_viewPosition);
  vec3 fdy = dFdy(v_viewPosition);
  vec3 viewNormal = normalize(cross(fdx, fdy));
  float alpha = abs(1. - viewNormal.z);
  vec3 localDir = normalize(v_localDir);
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec3 bgColor = texture2D(u_backgroundTexture, uv).rgb;
  vec2 refl = reflect(normalize(v_viewPosition), viewNormal).xy;
  vec2 uvOffset = refl.xy * 0.2 * vec2(u_resolution.x / u_resolution.y, 1.);
  vec3 color = texture2D(u_backgroundTexture, uv + uvOffset).rgb;
  color += clamp(abs(mod((alpha) * 8. + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0) *
           (1. - alpha) * (1. - bgColor);
  gl_FragColor = vec4(color, alpha);
}
`

/** frameBgVert / frameBgFrag（L25234–25237）原文；position 由 three 注入（vec3）。 */
const FRAME_BG_VERT = /* glsl */ `
uniform vec2 u_viewportResolution;
uniform vec2 u_frameOffset;
uniform float u_frameScale;
uniform float u_frameRotate;
uniform vec2 u_domXY;
uniform vec2 u_domWH;
uniform vec2 u_dom2Offset;
uniform vec2 u_dom2WH;
varying vec2 v_uv;
varying vec2 v_uv2;
mat2 getRotation2D(float a) {
  float s = sin(a); float c = cos(a);
  return mat2(c, -s, s, c);
}
void main() {
  v_uv = position.xy * 0.5 + 0.5;
  v_uv.y = 1.0 - v_uv.y;
  v_uv = (v_uv * u_viewportResolution - u_domXY - u_domWH * 0.5);
  v_uv -= u_frameOffset;
  v_uv = getRotation2D(u_frameRotate) * v_uv;
  v_uv /= u_frameScale;
  v_uv2 = v_uv + (-u_dom2Offset);
  v_uv2 = (v_uv2 + u_dom2WH * 0.5) / u_dom2WH;
  v_uv = (v_uv + u_domWH * 0.5) / u_domWH;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const FRAME_BG_FRAG = /* glsl */ `
uniform sampler2D u_dom2Texture;
uniform vec3 u_bgColor;
uniform vec2 u_domWH;
uniform vec2 u_dom2WH;
uniform float u_globalRadius;
uniform float u_radiusScale;
uniform vec3 u_glowColor;
uniform float u_glowRadius;
uniform float u_glowUpperBound;
uniform float u_glowPow;
uniform float u_glowTint;
varying vec2 v_uv;
varying vec2 v_uv2;
float linearStep(float edge0, float edge1, float x) {
  return clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
}
float sdRoundedBox(in vec2 p, in vec2 b, in float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}
float getRoundedCornerMask(vec2 uv, vec2 size, float radius, float ratio) {
  vec2 halfSize = size * 0.5;
  float maxDist = length(halfSize);
  float minSize = min(halfSize.x, halfSize.y);
  float maxSize = max(halfSize.x, halfSize.y);
  float t = ratio * maxDist;
  radius = mix(minSize * linearStep(0., minSize, t), radius, linearStep(maxSize, maxDist, t));
  halfSize = min(halfSize, vec2(t));
  float d = sdRoundedBox((uv - .5) * size, halfSize, radius);
  return smoothstep(0., 0. - fwidth(d), d);
}
float sdBox(in vec2 p, in vec2 b) {
  vec2 w = abs(p) - b;
  vec2 s = vec2(p.x < 0.0 ? -1 : 1, p.y < 0.0 ? -1 : 1);
  float g = max(w.x, w.y);
  return (g > 0.0) ? length(max(w, 0.0)) : g;
}
void main() {
  vec3 map = texture2D(u_dom2Texture, v_uv2).rgb;
  float opacity = 1. - getRoundedCornerMask(v_uv, u_domWH, u_globalRadius * u_radiusScale, 1.);
  vec3 color = u_bgColor;
  float shadow = 1.0;
  vec2 lightPos = vec2(2., 1.5);
  vec2 tabletSize = vec2(u_domWH.x / u_domWH.y, 1.);
  float tabletRadiusOffset = 0.05;
  vec2 pos = (v_uv * 2. - 1.) * tabletSize;
  vec2 toLight = normalize(lightPos - pos);
  float dist = sdBox(pos, tabletSize - tabletRadiusOffset) - u_glowRadius - tabletRadiusOffset;
  color = mix(u_glowColor, color, pow(linearStep(0., u_glowUpperBound, dist), u_glowPow));
  color = mix(color, mix(map.ggg, map.ggg * u_glowColor, u_glowTint), 1. - map.r);
  gl_FragColor = vec4(color, opacity);
}
`

// ---------------------------------------------------------------------------
// 几何/贴图加载辅助
// ---------------------------------------------------------------------------

const geometryFromDecoded = (decoded: DecodedBuf): THREE.BufferGeometry => {
  const geometry = new THREE.BufferGeometry()
  for (const spec of decoded.header.attributes) {
    if (spec.id === 'indices') continue
    const array = decoded.attributes[spec.id]
    geometry.setAttribute(spec.id, new THREE.BufferAttribute(array, spec.componentSize))
  }
  const indices = decoded.attributes.indices
  if (indices) {
    const indexArray =
      indices instanceof Uint8Array ? Uint16Array.from(indices) : (indices as Uint16Array | Uint32Array)
    geometry.setIndex(new THREE.BufferAttribute(indexArray, 1))
  }
  return geometry
}

const instancedFrom = (
  base: DecodedBuf,
  instanceAttributes: Record<string, { array: Float32Array | Uint8Array; itemSize: number }>
): THREE.InstancedBufferGeometry => {
  const geometry = new THREE.InstancedBufferGeometry()
  const baseGeometry = geometryFromDecoded(base)
  for (const name of Object.keys(baseGeometry.attributes)) {
    geometry.setAttribute(name, baseGeometry.getAttribute(name))
  }
  geometry.setIndex(baseGeometry.getIndex())
  for (const [name, attr] of Object.entries(instanceAttributes)) {
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(attr.array, attr.itemSize))
  }
  return geometry
}

const loadTexture = async (
  url: string,
  options: { repeat?: boolean; flipY?: boolean; linear?: boolean } = {}
): Promise<THREE.Texture> => {
  const texture = await new THREE.TextureLoader().loadAsync(url)
  texture.colorSpace = THREE.NoColorSpace
  if (options.repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  if (options.flipY !== undefined) texture.flipY = options.flipY
  if (options.linear) {
    texture.minFilter = THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.generateMipmaps = false
  }
  return texture
}

/** "diamonds-3" 种子随机（算法偏差见文件头）。 */
const seedRandom = (seedText: string): (() => number) => {
  let a = 2166136261
  for (let i = 0; i < seedText.length; i += 1) {
    a ^= seedText.charCodeAt(i)
    a = Math.imul(a, 16777619)
  }
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------------------------------------------------------------------
// GoalTunnelScene
// ---------------------------------------------------------------------------

export interface GoalTunnelUpdateInput {
  ratios: GoalRatios
  ranges: GoalRanges
  offsetY: number
  /** tunnelTime（u_tunnelTime，黑/白隧道 shader 时间）。 */
  tunnelTime: number
  /** 全局时间（钻石/贴纸 u_time = properties.sharedUniforms.u_time）。 */
  time: number
  tunnelDeltaTime: number
  scrollDirection: number
  viewportWidth: number
  viewportHeight: number
  bgColor: string
  frame: GoalFrameState
  camera: THREE.PerspectiveCamera
}

export class GoalTunnelScene {
  /** 主场景容器（地球/黑/白/钻石/贴纸），加进主 scene。 */
  readonly container = new THREE.Group()
  /** PreUfx 容器（遮罩 + 玻璃），加进 overlay scene。 */
  readonly overlayContainer = new THREE.Group()
  readonly maskMesh: THREE.Mesh
  glassMesh: THREE.Mesh | null = null
  /** 宇航员环境 RT（反馈 blur 结果），rig.setBlackTunnelTexture 用。 */
  readonly astronautEnvRT: THREE.WebGLRenderTarget
  private readonly astronautEnvInterRT: THREE.WebGLRenderTarget
  private readonly feedbackRT: THREE.WebGLRenderTarget

  private readonly blackContainer = new THREE.Group()
  private readonly whiteContainer = new THREE.Group()
  private readonly earthContainer = new THREE.Group()
  private earthMesh: THREE.Mesh | null = null
  private diamondContainer = new THREE.Group()
  private stickerContainer = new THREE.Group()
  readonly glassContainer = new THREE.Group()
  private glassFrameCount = 0

  private readonly advance = new BlackTunnelAdvance()
  private prevWhiteRatio = 0
  private readonly whiteFbm = new BrownianMotion({
    positionAmplitude: 2,
    positionFrequency: 1
  })
  private readonly whiteFbmVector = new THREE.Vector3()

  private readonly sharedTime = { value: 0 }
  private readonly tunnelTimeUniform = { value: 0 }
  private readonly aspectUniform = { value: 1 }
  private readonly resolutionUniform = { value: new THREE.Vector2(1, 1) }
  private readonly blackUniforms: Record<string, THREE.IUniform>
  private readonly whiteUniforms: Record<string, THREE.IUniform>
  private readonly maskUniforms: Record<string, THREE.IUniform>
  private readonly glassUniforms: Record<string, THREE.IUniform>
  private tabletTexture: THREE.Texture | null = null
  private desktopTexture: THREE.Texture | null = null
  private readonly disposables: Array<{ dispose: () => void }> = []
  private pipeline: GoalPostPipeline | null = null
  private drawingWidth = 1
  private drawingHeight = 1

  constructor(sharedBlackUniforms: {
    u_offsetZ: THREE.IUniform
    u_blackTunnelTransformRatio: THREE.IUniform
  }) {
    // 原版 feedback RT 为默认 UnsignedByteType：反馈值钳在 0..1，
    // diffuse 乘数 0.5+feedback.r×2.5 的正反馈环路才有界（v6 过曝修复）。
    this.feedbackRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false
    })
    this.feedbackRT.texture.wrapS = THREE.MirroredRepeatWrapping
    this.feedbackRT.texture.wrapT = THREE.MirroredRepeatWrapping
    const makeEnvRT = (): THREE.WebGLRenderTarget =>
      new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.UnsignedByteType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false
      })
    this.astronautEnvRT = makeEnvRT()
    this.astronautEnvInterRT = makeEnvRT()

    this.blackUniforms = {
      u_time: this.tunnelTimeUniform,
      u_resolution: this.resolutionUniform,
      u_blackTunnelTransformRatio: sharedBlackUniforms.u_blackTunnelTransformRatio,
      u_showRatio: { value: 1 },
      u_outBloomFromToStrength: { value: new THREE.Vector3(0, 70, 0) },
      u_offsetZ: sharedBlackUniforms.u_offsetZ,
      u_feedbackTexture: { value: this.feedbackRT.texture },
      u_greebleArmbTexture: { value: null },
      u_greebleNormalTexture: { value: null },
      u_color1: { value: new THREE.Color() },
      u_color2: { value: new THREE.Color() },
      u_outRatio: { value: 0 }
    }
    this.whiteUniforms = {
      u_texture: { value: null },
      u_ratioInverse: { value: 0 },
      u_fbm: { value: this.whiteFbmVector },
      u_ratio: { value: 0 },
      u_time: this.tunnelTimeUniform
    }
    this.maskUniforms = {
      u_bgColor: { value: new THREE.Color('#f0f1fa') },
      u_frameOffset: { value: new THREE.Vector2() },
      u_frameScale: { value: 1 },
      u_frameRotate: { value: 0 },
      u_radiusScale: { value: 0 },
      u_glowColor: { value: new THREE.Color(0, 0, 0) },
      u_glowRadius: { value: 0.11 },
      u_glowUpperBound: { value: 0.5 },
      u_glowPow: { value: 0.1 },
      u_glowTint: { value: 0 },
      u_dom2Offset: { value: new THREE.Vector2() },
      u_dom2WH: { value: new THREE.Vector2() },
      u_dom2Texture: { value: null },
      u_viewportResolution: { value: new THREE.Vector2(1, 1) },
      u_time: this.sharedTime,
      u_globalRadius: { value: 20 },
      u_domXY: { value: new THREE.Vector2() },
      u_domWH: { value: new THREE.Vector2() }
    }
    const maskMaterial = new THREE.ShaderMaterial({
      uniforms: this.maskUniforms,
      vertexShader: FRAME_BG_VERT,
      fragmentShader: FRAME_BG_FRAG,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.NormalBlending
    })
    maskMaterial.extensions.derivatives = true
    this.maskMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), maskMaterial)
    this.maskMesh.frustumCulled = false
    this.maskMesh.renderOrder = -1
    this.maskMesh.visible = false
    this.overlayContainer.add(this.maskMesh)
    this.overlayContainer.add(this.glassContainer)
    this.glassUniforms = {
      u_backgroundTexture: { value: null },
      u_resolution: this.resolutionUniform,
      u_positionTexture: { value: null },
      u_orientTexture: { value: null },
      u_textureSize: { value: new THREE.Vector2(0, 0) },
      u_frameFrom: { value: 0 },
      u_frameTo: { value: 0 },
      u_frameRatio: { value: 0 },
      u_fragmentScale: { value: 0 }
    }
    this.container.add(this.earthContainer)
    this.container.add(this.blackContainer)
    this.container.add(this.whiteContainer)
    this.container.add(this.diamondContainer)
    this.container.add(this.stickerContainer)
    this.disposables.push(maskMaterial, this.maskMesh.geometry)
  }

  /** 接入后期管线（反馈 copy / 环境 blur / 玻璃背景纹理）。 */
  attachPipeline(pipeline: GoalPostPipeline): void {
    this.pipeline = pipeline
    this.glassUniforms.u_backgroundTexture.value = pipeline.compositeTexture
  }

  /** 宇航员 rig 就绪后把黑隧道 u_offsetZ/扭转 uniform 换成与 rig 共享的对象。 */
  bindSharedUniforms(shared: {
    u_offsetZ: THREE.IUniform
    u_blackTunnelTransformRatio: THREE.IUniform
  }): void {
    this.blackUniforms.u_offsetZ = shared.u_offsetZ
    this.blackUniforms.u_blackTunnelTransformRatio = shared.u_blackTunnelTransformRatio
  }

  /** drawing buffer 尺寸变化：反馈/环境 RT 按原版公式缩放。 */
  resize(drawingWidth: number, drawingHeight: number): void {
    this.drawingWidth = Math.max(1, Math.floor(drawingWidth))
    this.drawingHeight = Math.max(1, Math.floor(drawingHeight))
    this.resolutionUniform.value.set(this.drawingWidth, this.drawingHeight)
    const feedback = feedbackSize(this.drawingWidth, this.drawingHeight)
    if (this.feedbackRT.width !== feedback.width || this.feedbackRT.height !== feedback.height) {
      this.feedbackRT.setSize(feedback.width, feedback.height)
    }
    const env = astronautEnvSize(this.drawingWidth, this.drawingHeight)
    if (this.astronautEnvRT.width !== env.width || this.astronautEnvRT.height !== env.height) {
      this.astronautEnvRT.setSize(env.width, env.height)
      this.astronautEnvInterRT.setSize(env.width, env.height)
    }
  }

  async load(): Promise<void> {
    const [
      gridStructureHd,
      gridBaseHd,
      gridStructureLd,
      gridBaseLd,
      blockBase,
      blockWall,
      brokenGlass,
      brokenGlassAnim,
      diamond,
      earthCard
    ] = await Promise.all([
      fetchBuf(`${MODEL_BASE}grid_structure_hd.buf`),
      fetchBuf(`${MODEL_BASE}grid_base_hd.buf`),
      fetchBuf(`${MODEL_BASE}grid_structure_ld.buf`),
      fetchBuf(`${MODEL_BASE}grid_base_ld.buf`),
      fetchBuf(`${MODEL_BASE}tunnel_block_base.buf`),
      fetchBuf(`${MODEL_BASE}tunnel_block_wall.buf`),
      fetchBuf(`${MODEL_BASE}broken_glass.buf`),
      fetchBuf(`${MODEL_BASE}broken_glass_animation.buf`),
      fetchBuf(`${MODEL_BASE}diamond.buf`),
      fetchBuf(`${MODEL_BASE}earth_card.buf`)
    ])
    const [greebleArm, greebleBase, greebleNor, whiteBlock, earthLandscape, tablet, desktop, stickers] =
      await Promise.all([
        loadTexture(`${TEXTURE_BASE}grids/greeble_arm.webp`, { repeat: true }),
        loadTexture(`${TEXTURE_BASE}grids/greeble_base.webp`, { repeat: true }),
        loadTexture(`${TEXTURE_BASE}grids/greeble_nor.webp`, { repeat: true }),
        loadTexture(`${TEXTURE_BASE}white_block.webp`),
        loadTexture(`${TEXTURE_BASE}earth_landscape.jpg`, { linear: true }),
        loadTexture(`${TEXTURE_BASE}tablet.png`, { flipY: false, linear: true }),
        loadTexture(`${TEXTURE_BASE}desktop.png`, { flipY: false, linear: true }),
        loadTexture(
          `${TEXTURE_BASE}${window.innerWidth <= 812 ? 'stickers_low.png' : 'stickers.png'}`
        )
      ])
    this.tabletTexture = tablet
    this.desktopTexture = desktop

    // 黑隧道网格（LD renderOrder 1 / HD 2 + onAfterRender 反馈 copy）。
    const greebleArmb = mergeArmbTexture(greebleArm, greebleBase)
    greebleArmb.wrapS = THREE.RepeatWrapping
    greebleArmb.wrapT = THREE.RepeatWrapping
    greebleArm.dispose()
    greebleBase.dispose()
    this.blackUniforms.u_greebleArmbTexture.value = greebleArmb
    this.blackUniforms.u_greebleNormalTexture.value = greebleNor
    this.disposables.push(greebleArmb, greebleNor)
    const buildGrid = (
      structure: DecodedBuf,
      base: DecodedBuf,
      isHd: boolean
    ): THREE.Mesh => {
      const geometry = instancedFrom(base, {
        instancePos: { array: structure.attributes.position as Float32Array, itemSize: 3 },
        instanceGridIds: { array: structure.attributes.gridIds as Uint8Array, itemSize: 3 },
        instanceAxis: { array: structure.attributes.rotAxis as Float32Array, itemSize: 3 }
      })
      const material = new THREE.ShaderMaterial({
        uniforms: this.blackUniforms,
        vertexShader: GRID_VERT,
        fragmentShader: GRID_FRAG,
        side: THREE.DoubleSide
      })
      material.defines.GRID_SIZE = '20'
      if (isHd) material.defines.IS_HD = '1'
      const mesh = new THREE.Mesh(geometry, material)
      mesh.frustumCulled = false
      mesh.renderOrder = isHd ? 2 : 1
      if (isHd) {
        mesh.onAfterRender = (renderer) => {
          if (!this.pipeline) return
          const currentTarget = renderer.getRenderTarget()
          this.pipeline.copyTexture(this.pipeline.sceneTexture, this.feedbackRT)
          renderer.setRenderTarget(currentTarget)
        }
      }
      this.disposables.push(geometry, material)
      return mesh
    }
    this.blackContainer.add(buildGrid(gridStructureLd, gridBaseLd, false))
    this.blackContainer.add(buildGrid(gridStructureHd, gridBaseHd, true))
    this.blackContainer.visible = false

    // 白隧道块（base / wall IS_WALL，BLOCK_COUNT 16 实例）。
    this.whiteUniforms.u_texture.value = whiteBlock
    this.disposables.push(whiteBlock)
    const buildBlock = (decoded: DecodedBuf, isWall: boolean): THREE.Mesh => {
      const ids = new Float32Array(16)
      for (let i = 0; i < 16; i += 1) ids[i] = i
      const geometry = instancedFrom(decoded, {
        a_instanceId: { array: ids, itemSize: 1 }
      })
      const material = new THREE.ShaderMaterial({
        uniforms: this.whiteUniforms,
        vertexShader: BLOCK_VERT,
        fragmentShader: BLOCK_FRAG
      })
      material.defines.BLOCK_COUNT = '16'
      if (isWall) material.defines.IS_WALL = '1'
      material.extensions.derivatives = true
      const mesh = new THREE.Mesh(geometry, material)
      mesh.frustumCulled = false
      this.disposables.push(geometry, material)
      return mesh
    }
    this.whiteContainer.add(buildBlock(blockBase, false))
    this.whiteContainer.add(buildBlock(blockWall, true))
    this.whiteContainer.visible = false

    // 地球背景卡。
    const earthGeometry = geometryFromDecoded(earthCard)
    const earthMaterial = new THREE.ShaderMaterial({
      uniforms: {
        u_bgColor: { value: new THREE.Color() },
        u_atmosphereColor: { value: new THREE.Color('#4169E1') },
        u_earthTexture: { value: earthLandscape }
      },
      vertexShader: EARTH_VERT,
      fragmentShader: EARTH_FRAG
    })
    this.earthMesh = new THREE.Mesh(earthGeometry, earthMaterial)
    this.earthMesh.renderOrder = -1
    this.earthMesh.frustumCulled = false
    this.earthContainer.add(this.earthMesh)
    this.disposables.push(earthGeometry, earthMaterial, earthLandscape)

    // 钻石粒子 64。
    const particleCount = 64
    const random = seedRandom('diamonds-3')
    const instancePosition = new Float32Array(particleCount * 3)
    const instanceAxis = new Float32Array(particleCount * 3)
    const instanceRand = new Float32Array(particleCount * 4)
    const axisVector = new THREE.Vector3()
    for (let i = 0; i < particleCount; i += 1) {
      instancePosition[i * 3] = 16 * (random() * 2 - 1)
      instancePosition[i * 3 + 1] = 16 * (random() * 2 - 1)
      instancePosition[i * 3 + 2] = 19 - ((particleCount - i - 1) / (particleCount - 1)) * 8
      axisVector.randomDirection()
      instanceAxis[i * 3] = axisVector.x
      instanceAxis[i * 3 + 1] = axisVector.y
      instanceAxis[i * 3 + 2] = axisVector.z
      for (let j = 0; j < 4; j += 1) instanceRand[i * 4 + j] = random()
    }
    const diamondGeometry = instancedFrom(diamond, {
      a_instancePosition: { array: instancePosition, itemSize: 3 },
      a_instanceRotationAxis: { array: instanceAxis, itemSize: 3 },
      a_instanceRand: { array: instanceRand, itemSize: 4 }
    })
    const diamondMaterial = new THREE.ShaderMaterial({
      uniforms: {
        u_time: this.sharedTime,
        u_activeRatio: { value: 0 },
        u_color: { value: new THREE.Color('#689aff') },
        u_planes: { value: DIAMOND_PLANES },
        u_bgColor: { value: new THREE.Color() },
        u_aspect: this.aspectUniform
      },
      vertexShader: DIAMOND_VERT,
      fragmentShader: DIAMOND_FRAG,
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.ZeroFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneFactor
    })
    const diamondMesh = new THREE.Mesh(diamondGeometry, diamondMaterial)
    diamondMesh.frustumCulled = false
    this.diamondContainer.add(diamondMesh)
    this.diamondContainer.visible = false
    this.diamondContainer.userData.material = diamondMaterial
    this.disposables.push(diamondGeometry, diamondMaterial)

    // 贴纸 26。
    const stickerCount = 26
    const textureSize = new THREE.Vector2(1465, 1024)
    const plane = new THREE.PlaneGeometry(1, 1)
    const stickerGeometry = new THREE.InstancedBufferGeometry()
    for (const name of Object.keys(plane.attributes)) {
      stickerGeometry.setAttribute(name, plane.getAttribute(name))
    }
    stickerGeometry.setIndex(plane.getIndex())
    const stickerIds = new Float32Array(stickerCount)
    const stickerUvInfo = new Float32Array(stickerCount * 4)
    const stickerRands = new Float32Array(stickerCount * 4)
    for (let i = 0; i < stickerCount; i += 1) {
      stickerIds[i] = i / stickerCount
      const data = STICKER_DATA[i % STICKER_DATA.length]
      stickerUvInfo[i * 4] = data.x / textureSize.x
      stickerUvInfo[i * 4 + 1] = data.y / textureSize.y
      stickerUvInfo[i * 4 + 2] = data.w / textureSize.x
      stickerUvInfo[i * 4 + 3] = data.h / textureSize.y
      for (let j = 0; j < 4; j += 1) stickerRands[i * 4 + j] = Math.random()
    }
    stickerGeometry.setAttribute('instanceId', new THREE.InstancedBufferAttribute(stickerIds, 1))
    stickerGeometry.setAttribute(
      'instanceUvInfo',
      new THREE.InstancedBufferAttribute(stickerUvInfo, 4)
    )
    stickerGeometry.setAttribute(
      'instanceRands',
      new THREE.InstancedBufferAttribute(stickerRands, 4)
    )
    const stickerMaterial = new THREE.ShaderMaterial({
      uniforms: {
        u_time: this.sharedTime,
        u_activeRatio: { value: 0 },
        u_texture: { value: stickers },
        u_textureSize: { value: textureSize },
        u_bgColor: { value: new THREE.Color() },
        u_aspect: this.aspectUniform
      },
      vertexShader: STICKER_VERT,
      fragmentShader: STICKER_FRAG,
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.ZeroFactor
    })
    stickerMaterial.defines.COUNT = String(stickerCount)
    const stickerMesh = new THREE.Mesh(stickerGeometry, stickerMaterial)
    stickerMesh.frustumCulled = false
    this.stickerContainer.add(stickerMesh)
    this.stickerContainer.visible = false
    this.stickerContainer.userData.material = stickerMaterial
    this.disposables.push(stickerGeometry, stickerMaterial, stickers, plane)

    // 碎玻璃 946 片 + 动画纹理。
    const pieceCount = 946
    const animPositions = brokenGlassAnim.attributes.position as Float32Array
    const frameCount = animPositions.length / (pieceCount * 3)
    this.glassFrameCount = frameCount
    const positionData = new Float32Array((animPositions.length / 3) * 4)
    for (let i = 0, j = 0; i < animPositions.length; i += 3, j += 4) {
      positionData[j] = animPositions[i]
      positionData[j + 1] = animPositions[i + 1]
      positionData[j + 2] = animPositions[i + 2]
      positionData[j + 3] = 0
    }
    const makeDataTexture = (data: Float32Array): THREE.DataTexture => {
      const texture = new THREE.DataTexture(data, pieceCount, frameCount, THREE.RGBAFormat, THREE.FloatType)
      texture.minFilter = THREE.NearestFilter
      texture.magFilter = THREE.NearestFilter
      texture.generateMipmaps = false
      texture.needsUpdate = true
      return texture
    }
    const positionTexture = makeDataTexture(positionData)
    const orientTexture = makeDataTexture(brokenGlassAnim.attributes.orient as Float32Array)
    this.glassUniforms.u_positionTexture.value = positionTexture
    this.glassUniforms.u_orientTexture.value = orientTexture
    this.glassUniforms.u_textureSize.value.set(pieceCount, frameCount)
    const glassGeometry = geometryFromDecoded(brokenGlass)
    const glassMaterial = new THREE.ShaderMaterial({
      uniforms: this.glassUniforms,
      vertexShader: GLASS_VERT,
      fragmentShader: GLASS_FRAG,
      transparent: true
    })
    glassMaterial.extensions.derivatives = true
    this.glassMesh = new THREE.Mesh(glassGeometry, glassMaterial)
    this.glassMesh.visible = false
    this.glassMesh.frustumCulled = false
    this.glassMesh.renderOrder = 1000
    this.glassContainer.add(this.glassMesh)
    this.glassContainer.visible = false
    this.disposables.push(glassGeometry, glassMaterial, positionTexture, orientTexture)
    this.disposables.push(tablet, desktop)
  }

  /**
   * 每帧驱动（GoalTunnels.update/updateRatios + GoalSection.update 的
   * 隧道侧）：容器可见性、黑/白隧道参数、Efx offset、背景/粒子/贴纸、
   * 遮罩 uniform、玻璃位姿。Efx offset 先由调用方 resetEfxOffsets。
   */
  update(input: GoalTunnelUpdateInput): void {
    const { ratios, ranges, offsetY, frame, camera } = input
    this.sharedTime.value = input.time
    this.tunnelTimeUniform.value = input.tunnelTime
    this.aspectUniform.value = input.viewportWidth / Math.max(1, input.viewportHeight)

    this.blackContainer.visible = ratios.isBlackTunnelActive
    this.whiteContainer.visible = ratios.isWhiteTunnelActive && ratios.astronautDropRatio < 1
    this.glassContainer.visible = frame.glassVisible

    // efxActive 由调用方按段激活状态写（原版 goalTunnels.isActive）。
    if (ratios.isBlackTunnelActive) {
      const params = blackTunnelParams(ratios)
      const delta = this.advance.update(ratios, input.tunnelDeltaTime, input.scrollDirection)
      this.blackContainer.position.z = params.containerZ
      this.blackUniforms.u_showRatio.value = params.showRatio
      this.blackUniforms.u_outBloomFromToStrength.value.set(...params.outBloom)
      this.blackUniforms.u_offsetZ.value = this.advance.offsetZ
      this.blackUniforms.u_blackTunnelTransformRatio.value = params.transformRatio
      ;(this.blackUniforms.u_color1.value as THREE.Color).set(params.color1)
      ;(this.blackUniforms.u_color2.value as THREE.Color).set(params.color2)
      if (this.pipeline) {
        this.pipeline.efxOffsetPosition.z =
          delta * Math.min(1, Math.max(0, ratios.blackTunnelRatio / 0.2))
        this.pipeline.efxOffsetRotation.z = delta * params.transformRatio * 0.01
        this.pipeline.efxAmount = 1
      }
    }
    if (ratios.isWhiteTunnelActive) {
      this.whiteUniforms.u_ratioInverse.value = 1 - ratios.whiteTunnelRatio
      this.whiteUniforms.u_ratio.value = ratios.whiteTunnelRatio
      const efx = whiteTunnelEfx(ratios.whiteTunnelRatio, this.prevWhiteRatio)
      this.prevWhiteRatio = ratios.whiteTunnelRatio
      this.whiteFbm.update(input.tunnelDeltaTime)
      this.whiteFbmVector.set(
        this.whiteFbm.position[0],
        this.whiteFbm.position[1],
        this.whiteFbm.position[2]
      )
      if (this.pipeline) {
        this.pipeline.efxOffsetPosition.z = efx.offsetZ
        this.pipeline.efxOffsetRotation.z = efx.offsetRotationZ
        this.pipeline.efxAmount = efx.amount
      }
    } else {
      this.prevWhiteRatio = ratios.whiteTunnelRatio
    }

    // 地球背景。
    if (this.earthMesh) {
      const earth = earthBackgroundParams(ranges, offsetY)
      this.earthMesh.position.y = earth.y
      this.earthMesh.scale.setScalar(earth.scale)
      this.earthContainer.rotation.x = earth.rotationX
      this.earthMesh.visible = earth.visible
      const material = this.earthMesh.material as THREE.ShaderMaterial
      ;(material.uniforms.u_bgColor.value as THREE.Color).set(input.bgColor)
    }

    // 钻石/贴纸。
    const activeRatio = waitParticlesActiveRatio(ratios)
    for (const container of [this.diamondContainer, this.stickerContainer]) {
      container.visible = activeRatio > 0
      const material = container.userData.material as THREE.ShaderMaterial | undefined
      if (material) {
        material.uniforms.u_activeRatio.value = activeRatio
        ;(material.uniforms.u_bgColor.value as THREE.Color).set(input.bgColor)
      }
    }

    // 窗口遮罩 uniform（GoalSection.update L25457）。
    const mask = this.maskUniforms
    this.maskMesh.visible = frame.visible
    mask.u_dom2Texture.value = frame.isInFrame ? this.tabletTexture : this.desktopTexture
    mask.u_frameOffset.value.set(frame.g * frame.e, frame.v * frame.e)
    mask.u_frameScale.value = frame.scale
    mask.u_frameRotate.value = frame.rotate
    mask.u_radiusScale.value = frame.radiusScale
    ;(mask.u_bgColor.value as THREE.Color).set(frame.bgColor)
    mask.u_glowRadius.value = frame.glowRadius
    mask.u_glowUpperBound.value = frame.glowUpperBound
    mask.u_glowPow.value = frame.glowPow
    mask.u_glowTint.value = frame.glowTint
    ;(mask.u_glowColor.value as THREE.Color)
      .set(frame.glowColorFrom)
      .lerp(new THREE.Color(frame.glowColorTo), frame.glowColorT)
    mask.u_domXY.value.set(frame.domX, frame.domY)
    mask.u_domWH.value.set(frame.domWidth, frame.domHeight)
    mask.u_dom2Offset.value.set(frame.dom2OffsetX, frame.dom2OffsetY)
    mask.u_dom2WH.value.set(frame.dom2Width, frame.dom2Height)
    mask.u_viewportResolution.value.set(input.viewportWidth, input.viewportHeight)
    mask.u_globalRadius.value = goalGlobalRadius(input.viewportWidth)

    // 碎玻璃（GoalTunnelGlass.update L24242–24256）。
    if (this.glassMesh && this.glassContainer.visible) {
      if (frame.glassRatio > 0) {
        const endDepth = 2
        this.glassMesh.position.copy(camera.position)
        this.glassMesh.quaternion.copy(camera.quaternion)
        this.glassMesh.translateZ(-endDepth)
        const r = Math.tan(((camera.fov * Math.PI) / 180) / 2) * endDepth * 2
        const scale =
          (frame.glassFrameHeight / Math.max(1, input.viewportHeight)) * r * frame.glassScale
        const q = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 0, 1),
          -frame.glassRotation
        )
        this.glassMesh.quaternion.multiply(q)
        this.glassMesh.scale.setScalar(scale)
        const frameFloat = frame.glassRatio * (this.glassFrameCount - 1)
        const from = Math.floor(frameFloat)
        const to = Math.min(from + 1, this.glassFrameCount - 1)
        this.glassUniforms.u_frameFrom.value = from
        this.glassUniforms.u_frameTo.value = to
        this.glassUniforms.u_frameRatio.value = frameFloat - from
        this.glassUniforms.u_fragmentScale.value = frame.fragmentScale
        this.glassMesh.visible = true
      } else {
        this.glassMesh.visible = false
      }
    }
  }

  /**
   * 宇航员环境：copy(feedback → envRT) + blur(16,.5) + blur(4,.5)
   * （L24043）。黑隧道激活时每帧在场景渲染后调用（见 goalPost 注释）。
   */
  updateAstronautEnv(ratios: GoalRatios): void {
    if (!this.pipeline || !ratios.isBlackTunnelActive) return
    this.pipeline.copyTexture(this.feedbackRT.texture, this.astronautEnvRT)
    this.pipeline.blur9(16, 0.5, this.astronautEnvRT, this.astronautEnvInterRT)
    this.pipeline.blur9(4, 0.5, this.astronautEnvRT, this.astronautEnvInterRT)
  }

  dispose(): void {
    for (const disposable of this.disposables) disposable.dispose()
    this.feedbackRT.dispose()
    this.astronautEnvRT.dispose()
    this.astronautEnvInterRT.dispose()
  }
}
