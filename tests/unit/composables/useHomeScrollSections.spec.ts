import { describe, expect, it } from 'vitest'
import { gsap } from 'gsap'
import {
  HOME_SCROLL_EASE,
  HOME_SCROLL_ENTRANCE,
  HOME_SCROLL_ENTRANCE_WINDOW_VH,
  HOME_SCROLL_EXIT_OPACITY_FLOOR,
  HOME_SCROLL_EXIT_Y_OFFSET,
  HOME_SCROLL_GSAP_EASE,
  HOME_SCROLL_SECTIONS,
  HOME_SCROLL_STAGGER_PROGRESS,
  HOME_SCROLL_TINTS,
  HOME_SCROLL_TRIGGER_LINE,
  HOME_SCROLL_TRIGGER_START,
  HOME_SCROLL_Y_OFFSET,
  clamp01,
  entranceProgress,
  headerVisualState,
  laggedProgress,
  lusionEaseValue,
  pickActiveSectionId,
  resolveHomeScrollSections,
  resolveTintState,
  sectionEntranceProgresses,
  sectionTriggerScrollY
} from '@/composables/useHomeScrollSections'

describe('useHomeScrollSections — 三段映射表', () => {
  it('三段顺序为 Hero → Featured → Goal', () => {
    expect(HOME_SCROLL_SECTIONS.map((section) => section.id)).toEqual([
      'hero',
      'featured',
      'goal'
    ])
  })

  it('每段根选择器取已有稳定 class / data 属性，且互不相同', () => {
    expect(HOME_SCROLL_SECTIONS.map((section) => section.rootSelector)).toEqual([
      '[data-effect-consumer="shader-ribbon"]',
      '.stripe-section--projects',
      '[data-testid="astronaut-section"]'
    ])
    const roots = HOME_SCROLL_SECTIONS.map((section) => section.rootSelector)
    expect(new Set(roots).size).toBe(roots.length)
  })

  it('Hero / Featured 有标题区与段尾 CTA 选择器', () => {
    const [hero, featured] = HOME_SCROLL_SECTIONS
    expect(hero?.headerSelector).toBe('.max-w-3xl > p, .max-w-3xl > h1')
    expect(hero?.ctaSelector).toBe('.max-w-3xl > .mt-10')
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
      'featured'
    ])
  })
})

describe('useHomeScrollSections — 触发配置', () => {
  it('触发点为段顶进入视口 75%', () => {
    expect(HOME_SCROLL_TRIGGER_START).toBe('top 75%')
    expect(HOME_SCROLL_ENTRANCE.start).toBe('top 75%')
  })

  it('入场是滚动距离量不是时间量：触发线 75%、窗 0.3 视口高、位移 y 24→0', () => {
    // Batch3②：M3 的 0.7s 时长 + 0.1s 时间 stagger 已废止——scrub 驱动下
    // 入场时长没有意义，改成“触发点后 0.3 个视口高走满”+“进度 stagger 0.12”。
    expect(HOME_SCROLL_TRIGGER_LINE).toBe(0.75)
    expect(HOME_SCROLL_ENTRANCE_WINDOW_VH).toBe(0.3)
    expect(HOME_SCROLL_STAGGER_PROGRESS).toBe(0.12)
    expect(HOME_SCROLL_Y_OFFSET).toBe(24)
    expect(HOME_SCROLL_EXIT_Y_OFFSET).toBe(-20)
    expect(HOME_SCROLL_EXIT_OPACITY_FLOOR).toBe(0.15)
    expect(HOME_SCROLL_ENTRANCE.start).toBe('top 75%')
    expect(HOME_SCROLL_ENTRANCE.triggerLine).toBe(0.75)
    expect(HOME_SCROLL_ENTRANCE.windowVh).toBe(0.3)
    expect(HOME_SCROLL_ENTRANCE.staggerProgress).toBe(0.12)
    expect(HOME_SCROLL_ENTRANCE.yOffset).toBe(24)
    expect(HOME_SCROLL_ENTRANCE.exitYOffset).toBe(-20)
    expect(HOME_SCROLL_ENTRANCE.exitOpacityFloor).toBe(0.15)
  })

  it('主缓动为确证的 ease.lusion：cubic-bezier(0.35, 0, 0, 1)', () => {
    expect(HOME_SCROLL_EASE).toBe('cubic-bezier(0.35, 0, 0, 1)')
    // 传给 GSAP 的是 CustomEase 注册名（GSAP 不解析 CSS 字串）。
    expect(HOME_SCROLL_GSAP_EASE).toBe('lusion')
    expect(HOME_SCROLL_ENTRANCE.ease).toBe('lusion')
  })

  it('注册的 lusion 缓动采样与参考曲线一致（dot 实测问题 ① 回归）', () => {
    // 参考曲线 cubic-bezier(0.35, 0, 0, 1) 的真实采样（node 二分求解）：
    // 25% → 48.03%、50% → 86.61%、75% → 97.47%。旧实现传 CSS 字串，
    // GSAP 静默回退 power1.out，25% 处只输出 43.75%。
    const ease = gsap.parseEase(HOME_SCROLL_GSAP_EASE)
    expect(ease(0.25)).toBeCloseTo(0.4803, 2)
    expect(ease(0.5)).toBeCloseTo(0.8661, 2)
    expect(ease(0.75)).toBeCloseTo(0.9747, 2)
    // 旧 bug 的值不在容差内：确认不是 power1.out。
    expect(ease(0.25)).not.toBeCloseTo(0.4375, 2)
  })
})

describe('useHomeScrollSections — 段色调映射表', () => {
  it('只含浅色 tint class，Goal 段为 null（深色段归宇航员自己）', () => {
    expect(HOME_SCROLL_TINTS).toEqual({
      hero: 'home--tint-hero',
      featured: 'home--tint-featured',
      goal: null
    })
    expect(HOME_SCROLL_SECTIONS.map((section) => section.tintClass)).toEqual([
      'home--tint-hero',
      'home--tint-featured',
      null
    ])
  })

  it('tint class 名里没有任何深色字样', () => {
    const tints = Object.values(HOME_SCROLL_TINTS).filter(
      (tint): tint is string => tint !== null
    )
    expect(tints.length).toBe(2)
    for (const tint of tints) {
      expect(tint).toMatch(/^home--tint-/)
      expect(tint).not.toMatch(/dark|black|night/)
    }
  })
})

describe('pickActiveSectionId — 色调激活判定', () => {
  it('取页面顺序里最后一道已越过“视口 75% 线”的段', () => {
    // 视口 900，线在 675：Hero 已过线，Featured 未到 → hero。
    expect(pickActiveSectionId([72, 2000, 3000], 900)).toBe('hero')
    // Hero / Featured 已过线，Goal 未到 → featured。
    expect(pickActiveSectionId([-100, 100, 2000], 900)).toBe('featured')
    // 三段全过线 → goal（tint 为 null，深色段归宇航员）。
    expect(pickActiveSectionId([-100, -200, 100], 900)).toBe('goal')
  })

  it('没有段过线时返回 null（调用方保持上一个 tint）', () => {
    expect(pickActiveSectionId([800, 2000, 3000], 900)).toBeNull()
  })

  it('段顶恰好压在线上也算激活', () => {
    expect(pickActiveSectionId([675, 2000, 3000], 900)).toBe('hero')
  })
})

describe('resolveHomeScrollSections — 减少动态', () => {
  it('减少动态时返回空配置（不创建任何监听、不写任何内联样式）', () => {
    expect(resolveHomeScrollSections(true)).toEqual([])
  })

  it('正常时返回三段完整映射', () => {
    const sections = resolveHomeScrollSections(false)
    expect(sections.length).toBe(3)
    expect(sections.map((section) => section.id)).toEqual(['hero', 'featured', 'goal'])
  })
})

describe('lusionEaseValue — ease.lusion 纯函数', () => {
  it('采样与 GSAP 注册曲线一致（25% → 48.03%、50% → 86.61%、75% → 97.47%）', () => {
    expect(lusionEaseValue(0)).toBe(0)
    expect(lusionEaseValue(0.25)).toBeCloseTo(0.4803, 2)
    expect(lusionEaseValue(0.5)).toBeCloseTo(0.8661, 2)
    expect(lusionEaseValue(0.75)).toBeCloseTo(0.9747, 2)
    expect(lusionEaseValue(1)).toBe(1)
  })

  it('与 GSAP 解析出的注册缓动逐点一致', () => {
    const ease = gsap.parseEase(HOME_SCROLL_GSAP_EASE)
    for (const t of [0.1, 0.3, 0.6, 0.9]) {
      expect(lusionEaseValue(t)).toBeCloseTo(ease(t), 3)
    }
  })

  it('单调递增、越界钳制', () => {
    let prev = -1
    for (let i = 0; i <= 20; i++) {
      const v = lusionEaseValue(i / 20)
      expect(v).toBeGreaterThanOrEqual(prev)
      prev = v
    }
    expect(lusionEaseValue(-0.5)).toBe(0)
    expect(lusionEaseValue(1.5)).toBe(1)
    expect(clamp01(-1)).toBe(0)
    expect(clamp01(2)).toBe(1)
    expect(clamp01(0.4)).toBe(0.4)
  })
})

describe('entranceProgress — 每段连续进度 0..1', () => {
  it('触发点前为 0，触发点后 0.3 视口高内走满，之后保持 1', () => {
    // 视口 900：触发点 1000，窗 270。
    expect(entranceProgress(999, 1000, 900)).toBe(0)
    expect(entranceProgress(1000, 1000, 900)).toBe(0)
    expect(entranceProgress(1135, 1000, 900)).toBeCloseTo(0.5, 6)
    expect(entranceProgress(1270, 1000, 900)).toBe(1)
    expect(entranceProgress(5000, 1000, 900)).toBe(1)
  })

  it('Hero 触发值为负：加载时 scrollY=0 进度已为 1', () => {
    expect(sectionTriggerScrollY(100, 900)).toBe(-575)
    expect(entranceProgress(0, -575, 900)).toBe(1)
  })

  it('三段进度表：跳滚/End 直达底部时三段全为 1（同一函数值，与逐段经过无关）', () => {
    // 触发点取基线三段值（Hero -575 / Featured 2617 / Goal 3997，视口 900）。
    const triggers = [-575, 2617, 3997]
    expect(sectionEntranceProgresses(0, triggers, 900)).toEqual([1, 0, 0])
    // Featured 交接窗中点：触发点 2617 + 窗 270 的一半 = 2752，进度 0.5。
    expect(sectionEntranceProgresses(2752, triggers, 900)).toEqual([1, 0.5, 0])
    expect(sectionEntranceProgresses(6500, triggers, 900)).toEqual([1, 1, 1])
    // 反滚回同一 scrollY 得同一进度：可逆。
    expect(sectionEntranceProgresses(2752, triggers, 900)).toEqual(
      sectionEntranceProgresses(2752, triggers, 900)
    )
  })

  it('进度 stagger：同段内后一个元素滞后 0.12', () => {
    expect(laggedProgress(0.5, 0)).toBeCloseTo(0.5, 6)
    expect(laggedProgress(0.5, 1)).toBeCloseTo(0.38, 6)
    expect(laggedProgress(0.5, 2)).toBeCloseTo(0.26, 6)
    expect(laggedProgress(0.05, 1)).toBe(0)
    expect(laggedProgress(1, 3)).toBeCloseTo(0.64, 6)
  })
})

describe('headerVisualState — 标题区入场 + 交接', () => {
  it('未入场：opacity 0、y 24', () => {
    expect(headerVisualState(0, 0)).toEqual({ opacity: 0, y: 24 })
  })

  it('入场走满且无交接：opacity 1、y 0', () => {
    expect(headerVisualState(1, 0)).toEqual({ opacity: 1, y: 0 })
  })

  it('入场中：opacity 与 y 按缓动进度插值', () => {
    const state = headerVisualState(lusionEaseValue(0.5), 0)
    expect(state.opacity).toBeCloseTo(0.8661, 2)
    expect(state.y).toBeCloseTo(24 * (1 - 0.8661), 2)
  })

  it('交接走满：上一段淡出到 0.15、y -20（交叉淡化）', () => {
    const state = headerVisualState(1, 1)
    expect(state.opacity).toBeCloseTo(0.15, 6)
    expect(state.y).toBe(-20)
  })

  it('交接中：入场完成段随下一段进度渐淡渐升', () => {
    const state = headerVisualState(1, lusionEaseValue(0.5))
    expect(state.opacity).toBeCloseTo(1 - 0.85 * 0.8661, 2)
    expect(state.y).toBeCloseTo(-20 * 0.8661, 2)
  })

  it('同一输入恒得同一输出（可逆、与滚动方向无关）', () => {
    expect(headerVisualState(0.6, 0.3)).toEqual(headerVisualState(0.6, 0.3))
  })
})

describe('resolveTintState — tint 连续过渡', () => {
  it('只有 Hero 入场：hero tint、强度 1', () => {
    expect(resolveTintState([1, 0, 0])).toEqual({ tintClass: 'home--tint-hero', strength: 1 })
  })

  it('交接窗前半段：仍挂上一段 tint，强度 1→0.5', () => {
    expect(resolveTintState([1, 0.25, 0])).toEqual({
      tintClass: 'home--tint-hero',
      strength: 0.75
    })
  })

  it('交接窗中点：强度 0.5，两侧连续', () => {
    expect(resolveTintState([1, 0.5, 0]).strength).toBeCloseTo(0.5, 6)
    expect(resolveTintState([1, 0.5, 0]).tintClass).toBe('home--tint-hero')
  })

  it('交接窗后半段：换成下一段 tint，强度 0.5→1', () => {
    expect(resolveTintState([1, 0.75, 0])).toEqual({
      tintClass: 'home--tint-featured',
      strength: 0.75
    })
    expect(resolveTintState([1, 1, 0])).toEqual({ tintClass: 'home--tint-featured', strength: 1 })
  })

  it('Featured→Goal 交接：上一段 tint 在整个交接窗内 1→0，不换 class、不跳变', () => {
    expect(resolveTintState([1, 1, 0.25])).toEqual({
      tintClass: 'home--tint-featured',
      strength: 0.75
    })
    expect(resolveTintState([1, 1, 0.75])).toEqual({
      tintClass: 'home--tint-featured',
      strength: 0.25
    })
    expect(resolveTintState([1, 1, 1])).toEqual({ tintClass: null, strength: 0 })
  })

  it('还没有一段走满时：强度跟第一段自身的入场进度', () => {
    expect(resolveTintState([0.4, 0, 0])).toEqual({
      tintClass: 'home--tint-hero',
      strength: 0.4
    })
    expect(resolveTintState([0, 0, 0])).toEqual({ tintClass: 'home--tint-hero', strength: 0 })
  })
})

describe('useHomeScrollSections — Phase 1 回归：Reel 段已移除，三段表', () => {
  it('段表恰好 3 个 id：hero / featured / goal', () => {
    expect(HOME_SCROLL_SECTIONS.map((section) => section.id)).toEqual([
      'hero',
      'featured',
      'goal'
    ])
    expect(HOME_SCROLL_SECTIONS.length).toBe(3)
  })

  it('段表与色调表里没有任何 reel', () => {
    expect(HOME_SCROLL_SECTIONS.map((section) => section.id)).not.toContain('reel')
    expect(Object.keys(HOME_SCROLL_TINTS)).not.toContain('reel')
    // 根选择器里也不应残留任何 reel 段选择器（用 includes('reel') 判定，
    // 避免在本文件里再写出已删选择器的字面量）。
    expect(
      HOME_SCROLL_SECTIONS.every((section) => !section.rootSelector.includes('reel'))
    ).toBe(true)
  })

  it('色调表里没有 reel tint', () => {
    expect(
      Object.values(HOME_SCROLL_TINTS).every((tint) => tint === null || !tint.includes('reel'))
    ).toBe(true)
    expect(
      HOME_SCROLL_SECTIONS.every(
        (section) => section.tintClass === null || !section.tintClass.includes('reel')
      )
    ).toBe(true)
  })

  it('Hero→Featured 交接窗中点强度连续：中点两侧强度都趋近 0.5', () => {
    const before = resolveTintState([1, 0.49, 0])
    const at = resolveTintState([1, 0.5, 0])
    const after = resolveTintState([1, 0.51, 0])
    expect(before.tintClass).toBe('home--tint-hero')
    expect(after.tintClass).toBe('home--tint-featured')
    expect(at.strength).toBeCloseTo(0.5, 6)
    expect(Math.abs(before.strength - at.strength)).toBeLessThan(0.02)
    expect(Math.abs(after.strength - at.strength)).toBeLessThan(0.02)
  })

  it('Featured→Goal 交接：强度从 1 连续淡出到 0，走满后 tint 归 null', () => {
    expect(resolveTintState([1, 1, 0]).strength).toBe(1)
    expect(resolveTintState([1, 1, 0.5]).strength).toBeCloseTo(0.5, 6)
    expect(resolveTintState([1, 1, 0.5]).tintClass).toBe('home--tint-featured')
    expect(resolveTintState([1, 1, 1])).toEqual({ tintClass: null, strength: 0 })
  })
})

