import { describe, expect, it } from 'vitest'
import {
  resolvePageBgClass,
  stageBgClass,
  type PageBgInput
} from '@/composables/usePageBackground'

const base: PageBgInput = {
  routePath: '/',
  probeY: 36,
  viewportHeight: 900,
  tunnel: null,
  astronaut: null,
  sections: []
}

describe('resolvePageBgClass — 全站底色类（is-white/black/blue-bg）', () => {
  it('默认 offWhite 白底类；Lab 路由默认黑底类', () => {
    expect(resolvePageBgClass(base)).toBe('is-white-bg')
    expect(resolvePageBgClass({ ...base, routePath: '/projects' })).toBe('is-white-bg')
    expect(resolvePageBgClass({ ...base, routePath: '/blog' })).toBe('is-white-bg')
    expect(resolvePageBgClass({ ...base, routePath: '/lab' })).toBe('is-black-bg')
    expect(resolvePageBgClass({ ...base, routePath: '/lab/shader-ribbon' })).toBe('is-black-bg')
  })

  it('蓝段压住探针线 → 蓝底类；探针在段外 → 白底类', () => {
    const sections = [{ bgClass: 'is-blue-bg' as const, top: -100, bottom: 800 }]
    expect(resolvePageBgClass({ ...base, sections })).toBe('is-blue-bg')
    const below = [{ bgClass: 'is-blue-bg' as const, top: 100, bottom: 900 }]
    expect(resolvePageBgClass({ ...base, sections: below })).toBe('is-white-bg')
  })

  it('页脚白面压住探针 → 强制白底类（DOM 靠后者优先）', () => {
    const sections = [
      { bgClass: 'is-blue-bg' as const, top: -500, bottom: 900 },
      { bgClass: 'is-white-bg' as const, top: -10, bottom: 400 }
    ]
    expect(resolvePageBgClass({ ...base, sections })).toBe('is-white-bg')
  })

  it('隧道舞台不透明 → 黑底类；淡入未过半不翻', () => {
    const tunnel = { opacity: 1, background: '#000000', clipPercent: 0 }
    expect(resolvePageBgClass({ ...base, tunnel })).toBe('is-black-bg')
    expect(
      resolvePageBgClass({ ...base, tunnel: { ...tunnel, opacity: 0.4 } })
    ).toBe('is-white-bg')
  })

  it('宇航员舞台黑→白→黑随 stageBackground 翻类，且优先于隧道', () => {
    const tunnel = { opacity: 1, background: '#000000', clipPercent: 0 }
    const white = { opacity: 1, background: '#ffffff', clipPercent: 0 }
    const black = { opacity: 1, background: '#000000', clipPercent: 0 }
    expect(resolvePageBgClass({ ...base, tunnel, astronaut: white })).toBe('is-white-bg')
    expect(resolvePageBgClass({ ...base, tunnel, astronaut: black })).toBe('is-black-bg')
  })

  it('白条裁切越过探针线 → 白底类（页眉下露出白面）', () => {
    // 视口 900、探针 36：裁切 10% = 90px > 36，白条已盖过页眉。
    const clipped = { opacity: 1, background: '#000000', clipPercent: 10 }
    expect(resolvePageBgClass({ ...base, astronaut: clipped })).toBe('is-white-bg')
    // 裁切 2% = 18px < 36：页眉下仍是黑舞台。
    const slight = { opacity: 1, background: '#000000', clipPercent: 2 }
    expect(resolvePageBgClass({ ...base, astronaut: slight })).toBe('is-black-bg')
  })

  it('宇航员入框窗口段黑色覆盖率低于阈值 → 白底类（页眉黑字压 offWhite）；钻框达阈值翻黑底类', () => {
    const windowStage = { opacity: 1, background: '#000000', clipPercent: 0, blackRatio: 0 }
    expect(resolvePageBgClass({ ...base, astronaut: windowStage })).toBe('is-white-bg')
    expect(
      resolvePageBgClass({ ...base, astronaut: { ...windowStage, blackRatio: 0.24 } })
    ).toBe('is-white-bg')
    // 钻框达阈值 0.25（框涨过页眉带，e=0.35 实帧已盖满）/ 完成 / 黑标题：黑底类，白字。
    expect(
      resolvePageBgClass({ ...base, astronaut: { ...windowStage, blackRatio: 0.25 } })
    ).toBe('is-black-bg')
    expect(
      resolvePageBgClass({ ...base, astronaut: { ...windowStage, blackRatio: 1 } })
    ).toBe('is-black-bg')
    // 无 blackRatio（隧道恒黑 / 无 WebGL 纯黑平涂）缺省按全黑判。
    const { blackRatio: _omitted, ...noRatio } = windowStage
    expect(resolvePageBgClass({ ...base, astronaut: noRatio })).toBe('is-black-bg')
    // 白隧道舞台底白：覆盖率 0 仍是白底类，不受窗口段规则影响。
    expect(
      resolvePageBgClass({
        ...base,
        astronaut: { opacity: 1, background: '#ffffff', clipPercent: 0, blackRatio: 0 }
      })
    ).toBe('is-white-bg')
  })

  it('联系段纸片压住探针 → 白底类优先于已淡入的隧道舞台（v4 图四）', () => {
    const tunnel = { opacity: 1, background: '#000000', clipPercent: 0 }
    const sections = [{ bgClass: 'is-white-bg' as const, top: -300, bottom: 500 }]
    expect(resolvePageBgClass({ ...base, tunnel, sections })).toBe('is-white-bg')
    // 纸片滚走（探针不在段内）后隧道黑底类接管。
    const gone = [{ bgClass: 'is-white-bg' as const, top: -900, bottom: -100 }]
    expect(resolvePageBgClass({ ...base, tunnel, sections: gone })).toBe('is-black-bg')
  })

  it('项目详情深底段 → 黑底类（页眉翻白）', () => {
    const sections = [{ bgClass: 'is-black-bg' as const, top: -200, bottom: 2000 }]
    expect(
      resolvePageBgClass({ ...base, routePath: '/projects/6', sections })
    ).toBe('is-black-bg')
  })
})

describe('stageBgClass', () => {
  it('纯白为白底类，其余深色为黑底类', () => {
    expect(stageBgClass('#ffffff')).toBe('is-white-bg')
    expect(stageBgClass('#fff')).toBe('is-white-bg')
    expect(stageBgClass('#000000')).toBe('is-black-bg')
  })
})
