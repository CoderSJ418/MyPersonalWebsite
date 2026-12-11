import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import {
  LINE_GOAL_COLOR_0,
  LINE_GOAL_COLOR_1,
  LINE_REEL_COLOR_0,
  LINE_REEL_COLOR_1,
  TUNNEL_DUST_COUNT,
  TUNNEL_FOV,
  TUNNEL_LINE_COUNT,
  TUNNEL_RING_COUNT,
  TUNNEL_RUNWAY_VH,
  buildTunnelScene,
  cameraStateForProgress,
  decideTunnelMode,
  disposeTunnelScene,
  dollyZoomFovOffset,
  isWebGLAvailable,
  lerpHexColor,
  lineColorAt,
  prefersReducedMotion,
  ringColorAt,
  smoothstep,
  stageOpacityForRect,
  tunnelCopyOpacityForRect,
  tunnelProgress
} from '@/utils/tunnelScene'

describe('tunnelScene 颜色（交接单 §4.8 LINES_DATA_LIST，确证）', () => {
  it('线条色常量与交接单一致', () => {
    expect(LINE_GOAL_COLOR_0).toBe('#94fffb')
    expect(LINE_GOAL_COLOR_1).toBe('#1285dc')
    expect(LINE_REEL_COLOR_0).toBe('#5a90ff')
    expect(LINE_REEL_COLOR_1).toBe('#2a38ee')
  })

  it('lerpHexColor：端点原样，中点按通道线性插值，越界钳制', () => {
    expect(lerpHexColor('#94fffb', '#1285dc', 0)).toBe('#94fffb')
    expect(lerpHexColor('#94fffb', '#1285dc', 1)).toBe('#1285dc')
    // r: 148→18 取 83，g: 255→133 取 194，b: 251→220 取 236
    expect(lerpHexColor('#94fffb', '#1285dc', 0.5)).toBe('#53c2ec')
    expect(lerpHexColor('#94fffb', '#1285dc', -1)).toBe('#94fffb')
    expect(lerpHexColor('#94fffb', '#1285dc', 2)).toBe('#1285dc')
  })

  it('ringColorAt：首环 line_goal 起点、末环终点', () => {
    expect(ringColorAt(0, TUNNEL_RING_COUNT)).toBe('#94fffb')
    expect(ringColorAt(TUNNEL_RING_COUNT - 1, TUNNEL_RING_COUNT)).toBe('#1285dc')
  })

  it('lineColorAt：偶数线走 line_goal、奇数线走 line_reel', () => {
    expect(lineColorAt(0, TUNNEL_LINE_COUNT)).toBe('#94fffb')
    expect(lineColorAt(TUNNEL_LINE_COUNT - 1, TUNNEL_LINE_COUNT)).toBe('#2a38ee')
    expect(lineColorAt(2, TUNNEL_LINE_COUNT)).toBe(
      lerpHexColor(LINE_GOAL_COLOR_0, LINE_GOAL_COLOR_1, 0.4)
    )
  })
})

describe('tunnelScene 滚动进度与舞台不透明度', () => {
  it('tunnelProgress：段顶在视口底为 0、完全滚过为 1、中点为 0.5', () => {
    expect(tunnelProgress(800, 1760, 800)).toBe(0)
    expect(tunnelProgress(-1760, 1760, 800)).toBe(1)
    expect(tunnelProgress(-480, 1760, 800)).toBe(0.5)
  })

  it('tunnelProgress：非法尺寸返回 0，不抛错', () => {
    expect(tunnelProgress(0, 0, 800)).toBe(0)
    expect(tunnelProgress(0, 1760, 0)).toBe(0)
  })

  it('stageOpacityForRect：段完全盖住视口为 1，段在视口外为 0', () => {
    expect(stageOpacityForRect(0, 1600, 800)).toBe(1)
    expect(stageOpacityForRect(800, 2400, 800)).toBe(0)
    expect(stageOpacityForRect(-1600, 0, 800)).toBe(0)
  })

  it('stageOpacityForRect：低于 10% 直接归零（防页底残影，与宇航员同式）', () => {
    expect(stageOpacityForRect(780, 2400, 800)).toBe(0)
    expect(stageOpacityForRect(760, 2400, 800)).toBe(0.1)
  })
})

describe('tunnelScene 相机（交接单 §4.6，确证）', () => {
  it('TUNNEL_FOV 为 60（PerspectiveCamera(60, 1)）', () => {
    expect(TUNNEL_FOV).toBe(60)
  })

  it('smoothstep：端点 0/1，中点 0.5，区间外钳制', () => {
    expect(smoothstep(0, 0.2, 0)).toBe(0)
    expect(smoothstep(0, 0.2, 0.2)).toBe(1)
    expect(smoothstep(0, 0.2, 0.1)).toBe(0.5)
    expect(smoothstep(0, 0.2, -1)).toBe(0)
    expect(smoothstep(0, 0.2, 1)).toBe(1)
  })

  it('dollyZoomFovOffset：ratio 0 时恒为 0（smoothstep 门控）', () => {
    expect(dollyZoomFovOffset(0, 0)).toBe(0)
    expect(dollyZoomFovOffset(0, 123.456)).toBe(0)
  })

  it('dollyZoomFovOffset：sin(ratio×10 + time) × 7.5 × smoothstep(0, .2, ratio)', () => {
    // ratio 0.2、time 0：sin(2) × 7.5 ≈ 6.82
    expect(dollyZoomFovOffset(0.2, 0)).toBeCloseTo(6.82, 2)
    // ratio 1、time 0：sin(10) × 7.5 ≈ -4.08
    expect(dollyZoomFovOffset(1, 0)).toBeCloseTo(-4.08, 2)
  })

  it('dollyZoomFovOffset：幅值恒 ≤ 7.5', () => {
    for (const ratio of [0.05, 0.2, 0.5, 0.9, 1]) {
      for (const time of [0, 1.3, 4.7, 9.9]) {
        expect(Math.abs(dollyZoomFovOffset(ratio, time))).toBeLessThanOrEqual(7.5)
      }
    }
  })

  it('cameraStateForProgress：起点 z=10、fov=60、无摆动', () => {
    expect(cameraStateForProgress(0, 0)).toEqual({ x: 0, y: 0, z: 10, fov: 60 })
  })

  it('cameraStateForProgress：终点 z=-40，fov 带 dolly 偏移', () => {
    const state = cameraStateForProgress(1, 0)
    expect(state.z).toBe(-40)
    expect(state.fov).toBeCloseTo(55.92, 2)
    expect(state.x).toBeCloseTo(0, 10)
    expect(state.y).toBeCloseTo(0, 10)
  })

  it('cameraStateForProgress：中点 z=-15，y 摆动到峰值 0.1', () => {
    const state = cameraStateForProgress(0.5, 0)
    expect(state.z).toBe(-15)
    expect(state.y).toBeCloseTo(0.1, 10)
    expect(state.fov).toBeCloseTo(52.81, 2)
  })

  it('cameraStateForProgress：进度钳制到 [0, 1]；同一进度两次求值相同（只依赖进度，可逆）', () => {
    expect(cameraStateForProgress(-0.5, 0).z).toBe(10)
    expect(cameraStateForProgress(1.5, 0).z).toBe(-40)
    expect(cameraStateForProgress(0.25, 0).z).toBe(-2.5)
    expect(cameraStateForProgress(0.25, 0)).toEqual(cameraStateForProgress(0.25, 0))
  })
})

describe('tunnelScene 回退判定', () => {
  it('decideTunnelMode：无 WebGL → static，减少动态 → reduced，其余 → webgl', () => {
    expect(decideTunnelMode({ webglSupported: false, prefersReducedMotion: false })).toBe('static')
    expect(decideTunnelMode({ webglSupported: false, prefersReducedMotion: true })).toBe('static')
    expect(decideTunnelMode({ webglSupported: true, prefersReducedMotion: true })).toBe('reduced')
    expect(decideTunnelMode({ webglSupported: true, prefersReducedMotion: false })).toBe('webgl')
  })

  it('测试环境无 WebGL、无减少动态偏好（探针行为与 AboutParticles 一致）', () => {
    expect(isWebGLAvailable()).toBe(false)
    expect(prefersReducedMotion()).toBe(false)
  })
})

describe('tunnelScene 场景搭建（自建几何，不搬 Lusion grid/greeble）', () => {
  it('buildTunnelScene：相机 fov 60 / near 0.1 / far 200，24 环 + 6 纵线 + 尘点', () => {
    const parts = buildTunnelScene(TUNNEL_DUST_COUNT)
    expect(parts.camera.fov).toBe(60)
    expect(parts.camera.near).toBe(0.1)
    expect(parts.camera.far).toBe(200)
    expect(parts.rings).toHaveLength(TUNNEL_RING_COUNT)
    expect(parts.lines).toHaveLength(TUNNEL_LINE_COUNT)
    expect((parts.dust.geometry.getAttribute('position') as THREE.BufferAttribute).count).toBe(
      TUNNEL_DUST_COUNT
    )
    expect((parts.scene.background as THREE.Color).getHexString()).toBe('020617')
    expect(parts.scene.fog).toBeInstanceOf(THREE.FogExp2)
    expect((parts.scene.fog as THREE.FogExp2).density).toBe(0.045)
    disposeTunnelScene(parts.scene)
  })

  it('buildTunnelScene：首环在 z=2、末环在 z=-44，纵线贯穿首末环', () => {
    const parts = buildTunnelScene(10)
    expect(parts.rings[0]?.position.z).toBe(2)
    expect(parts.rings[TUNNEL_RING_COUNT - 1]?.position.z).toBe(-44)
    const linePosition = parts.lines[0]?.geometry.getAttribute('position') as THREE.BufferAttribute
    expect(linePosition.getZ(0)).toBe(2)
    expect(linePosition.getZ(1)).toBe(-44)
    disposeTunnelScene(parts.scene)
  })

  it('buildTunnelScene：尘点全部落在筒内（半径 ≤ 2.8，z 在首末环之间）', () => {
    const parts = buildTunnelScene(TUNNEL_DUST_COUNT)
    const position = parts.dust.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i)
      const y = position.getY(i)
      const z = position.getZ(i)
      expect(Math.hypot(x, y)).toBeLessThanOrEqual(2.8)
      expect(z).toBeLessThanOrEqual(2)
      expect(z).toBeGreaterThanOrEqual(-44)
    }
    disposeTunnelScene(parts.scene)
  })

  it('disposeTunnelScene：释放不抛错', () => {
    const parts = buildTunnelScene(10)
    expect(() => disposeTunnelScene(parts.scene)).not.toThrow()
  })
})

describe('tunnelScene 跑道常量', () => {
  it('跑道高 220vh（本站自定，替代；比宇航员 260vh 短）', () => {
    expect(TUNNEL_RUNWAY_VH).toBe(220)
  })
})

describe('tunnelCopyOpacityForRect（P4-I1：文案与舞台解耦）', () => {
  it('rectBottom ≥ vh 时为 1，≤ 0.75vh 时为 0，中点 0.875vh 为 0.5', () => {
    expect(tunnelCopyOpacityForRect(800, 800)).toBe(1)
    expect(tunnelCopyOpacityForRect(600, 800)).toBe(0)
    expect(tunnelCopyOpacityForRect(700, 800)).toBe(0.5)
    expect(tunnelCopyOpacityForRect(0, 800)).toBe(0)
    expect(tunnelCopyOpacityForRect(2400, 800)).toBe(1)
  })

  it('视口高非法时归零', () => {
    expect(tunnelCopyOpacityForRect(700, 0)).toBe(0)
    expect(tunnelCopyOpacityForRect(700, -50)).toBe(0)
  })

  it('淡出窗口比舞台退出窗口窄：舞台仍在、文案已先淡出', () => {
    // scrollY 7334 @1440×900：rectBottom 700，舞台 opacity 0.556、文案 0.111。
    expect(stageOpacityForRect(-1280, 700, 900)).toBeCloseTo(0.556, 3)
    expect(tunnelCopyOpacityForRect(700, 900)).toBeCloseTo(0.111, 3)
  })
})
