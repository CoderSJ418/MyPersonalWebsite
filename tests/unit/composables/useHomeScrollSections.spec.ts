import { describe, expect, it } from 'vitest'
import {
  HOME_SCROLL_EASE,
  HOME_SCROLL_ENTRANCE,
  HOME_SCROLL_ENTRANCE_DURATION,
  HOME_SCROLL_SECTIONS,
  HOME_SCROLL_STAGGER,
  HOME_SCROLL_TINTS,
  HOME_SCROLL_TRIGGER_START,
  HOME_SCROLL_Y_OFFSET,
  pickActiveSectionId,
  resolveHomeScrollSections
} from '@/composables/useHomeScrollSections'

describe('useHomeScrollSections — 四段映射表', () => {
  it('四段顺序为 Hero → Reel → Featured → Goal', () => {
    expect(HOME_SCROLL_SECTIONS.map((section) => section.id)).toEqual([
      'hero',
      'reel',
      'featured',
      'goal'
    ])
  })

  it('每段根选择器取已有稳定 class / data 属性，且互不相同', () => {
    expect(HOME_SCROLL_SECTIONS.map((section) => section.rootSelector)).toEqual([
      '[data-effect-consumer="shader-ribbon"]',
      '[data-testid="reel-section"]',
      '.stripe-section--projects',
      '[data-testid="astronaut-section"]'
    ])
    const roots = HOME_SCROLL_SECTIONS.map((section) => section.rootSelector)
    expect(new Set(roots).size).toBe(roots.length)
  })

  it('Hero / Reel / Featured 有标题区与（除 Reel 外）段尾 CTA 选择器', () => {
    const [hero, reel, featured] = HOME_SCROLL_SECTIONS
    expect(hero?.headerSelector).toBe('.max-w-3xl > p, .max-w-3xl > h1')
    expect(hero?.ctaSelector).toBe('.max-w-3xl > .mt-10')
    expect(reel?.headerSelector).toBe('.max-w-3xl > p, .max-w-3xl > h2')
    // Reel 没有段尾 CTA 链接：播放按钮驱动视频浮层，不动。
    expect(reel?.ctaSelector).toBeNull()
    expect(featured?.headerSelector).toBe('.fp__header > *')
    expect(featured?.ctaSelector).toBe('.fp__cta-link')
  })

  it('Goal 段不做标题入场：AstronautFall 自有滚动逻辑，不加 transform / opacity', () => {
    const goal = HOME_SCROLL_SECTIONS.find((section) => section.id === 'goal')
    expect(goal?.animateTitle).toBe(false)
    expect(goal?.headerSelector).toBeNull()
    expect(goal?.ctaSelector).toBeNull()
    expect(HOME_SCROLL_SECTIONS.filter((section) => section.animateTitle).map((s) => s.id)).toEqual([
      'hero',
      'reel',
      'featured'
    ])
  })
})

describe('useHomeScrollSections — 触发配置', () => {
  it('触发点为段顶进入视口 75%', () => {
    expect(HOME_SCROLL_TRIGGER_START).toBe('top 75%')
    expect(HOME_SCROLL_ENTRANCE.start).toBe('top 75%')
  })

  it('入场时长约 0.7s、stagger 0.1s、位移 y 24→0', () => {
    expect(HOME_SCROLL_ENTRANCE_DURATION).toBe(0.7)
    expect(HOME_SCROLL_STAGGER).toBe(0.1)
    expect(HOME_SCROLL_Y_OFFSET).toBe(24)
    expect(HOME_SCROLL_ENTRANCE.duration).toBe(0.7)
    expect(HOME_SCROLL_ENTRANCE.stagger).toBe(0.1)
    expect(HOME_SCROLL_ENTRANCE.yOffset).toBe(24)
  })

  it('主缓动为确证的 ease.lusion：cubic-bezier(0.35, 0, 0, 1)', () => {
    expect(HOME_SCROLL_EASE).toBe('cubic-bezier(0.35, 0, 0, 1)')
    expect(HOME_SCROLL_ENTRANCE.ease).toBe('cubic-bezier(0.35, 0, 0, 1)')
  })
})

describe('useHomeScrollSections — 段色调映射表', () => {
  it('只含浅色 tint class，Goal 段为 null（深色段归宇航员自己）', () => {
    expect(HOME_SCROLL_TINTS).toEqual({
      hero: 'home--tint-hero',
      reel: 'home--tint-reel',
      featured: 'home--tint-featured',
      goal: null
    })
    expect(HOME_SCROLL_SECTIONS.map((section) => section.tintClass)).toEqual([
      'home--tint-hero',
      'home--tint-reel',
      'home--tint-featured',
      null
    ])
  })

  it('tint class 名里没有任何深色字样', () => {
    const tints = Object.values(HOME_SCROLL_TINTS).filter(
      (tint): tint is string => tint !== null
    )
    expect(tints.length).toBe(3)
    for (const tint of tints) {
      expect(tint).toMatch(/^home--tint-/)
      expect(tint).not.toMatch(/dark|black|night/)
    }
  })
})

describe('pickActiveSectionId — 色调激活判定', () => {
  it('取页面顺序里最后一道已越过“视口 75% 线”的段', () => {
    // 视口 900，线在 675：Hero 已过线，Reel 未到 → hero。
    expect(pickActiveSectionId([72, 2000, 3000, 5000], 900)).toBe('hero')
    // Reel / Featured 已过线，Goal 未到 → featured。
    expect(pickActiveSectionId([-100, -200, 100, 2000], 900)).toBe('featured')
    // 四段全过线 → goal（tint 为 null，深色段归宇航员）。
    expect(pickActiveSectionId([-100, -200, -300, 100], 900)).toBe('goal')
  })

  it('没有段过线时返回 null（调用方保持上一个 tint）', () => {
    expect(pickActiveSectionId([800, 2000, 3000, 5000], 900)).toBeNull()
  })

  it('段顶恰好压在线上也算激活', () => {
    expect(pickActiveSectionId([675, 2000, 3000, 5000], 900)).toBe('hero')
  })
})

describe('resolveHomeScrollSections — 减少动态', () => {
  it('减少动态时返回空配置（不创建任何 ScrollTrigger / tween）', () => {
    expect(resolveHomeScrollSections(true)).toEqual([])
  })

  it('正常时返回四段完整映射', () => {
    const sections = resolveHomeScrollSections(false)
    expect(sections.length).toBe(4)
    expect(sections.map((section) => section.id)).toEqual(['hero', 'reel', 'featured', 'goal'])
  })
})
