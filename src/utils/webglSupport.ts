/**
 * webglSupport — WebGL 可用性显式探测（通用工具，不属于某个效果模块）
 *
 * 用一个探测 canvas 试 getContext（webgl2 优先，webgl 兜底），只有确实
 * 能拿到 context 才返回 true。直接 `new THREE.WebGLRenderer()` 时，
 * THREE 会在抛错前先把 "A WebGL context could not be created" 写进
 * console——try/catch 拦不住日志。所以各渲染器必须先探后建（dot 实测
 * 问题 ③，2026-12-01 最小修复）。本函数不改 console、不屏蔽日志。
 *
 * 原定义在 tunnelScene.ts（隧道先用）；抽到此处后 tunnelScene 改为
 * re-export，旧导入路径 `@/utils/tunnelScene` 仍可用。
 * AboutParticles.vue 另有一份本地同款探针，未动（最小改动范围）。
 */
export const isWebGLAvailable = (): boolean => {
  if (typeof document === 'undefined') return false
  const probe = document.createElement('canvas')
  return probe.getContext('webgl2') !== null || probe.getContext('webgl') !== null
}
