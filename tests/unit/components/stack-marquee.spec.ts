import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import StackMarquee from '@/components/home/StackMarquee.vue'
import skillsData from '@/assets/data/skills.json'
import type { Skill } from '@/types/project'
import {
  MARQUEE_DUPLICATE_COUNT,
  MARQUEE_DURATION_SECONDS_DESKTOP,
  MARQUEE_DURATION_SECONDS_NARROW,
  MARQUEE_NARROW_BREAKPOINT_PX,
  duplicateForSeamlessLoop,
  isNarrowViewport,
  marqueeDurationSeconds,
  marqueeNames,
  shouldAnimateMarquee
} from '@/utils/stackMarquee'

/** skills.json 的 10 个栈名（按 JSON 原顺序）：单测的期望值，不编造、不重排。 */
const EXPECTED_SKILL_NAMES = [
  'Vue.js',
  'TypeScript',
  'JavaScript',
  'Vite',
  'Pinia',
  'Element Plus',
  'Tailwind CSS',
  'ECharts',
  'Git',
  'Webpack'
]

const skills = skillsData as Skill[]

function mockMatchMedia(matches: boolean): void {
  const query = {
    matches,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn()
  } as unknown as MediaQueryList
  vi.spyOn(window, 'matchMedia').mockReturnValue(query)
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('stackMarquee 纯函数', () => {
  it('栈名取自 skills.json：数量与名字一致，无编造', () => {
    expect(marqueeNames(skills)).toEqual(EXPECTED_SKILL_NAMES)
    expect(marqueeNames(skills)).toHaveLength(10)
  })

  it('无缝循环恰好复制 2 份：内容 = 原列表首尾相接两次', () => {
    expect(MARQUEE_DUPLICATE_COUNT).toBe(2)
    const looped = duplicateForSeamlessLoop(EXPECTED_SKILL_NAMES)
    expect(looped).toHaveLength(20)
    expect(looped.slice(0, 10)).toEqual(EXPECTED_SKILL_NAMES)
    expect(looped.slice(10)).toEqual(EXPECTED_SKILL_NAMES)
  })

  it('减少动态守卫：偏好减少动态时不动画，否则动画', () => {
    expect(shouldAnimateMarquee(true)).toBe(false)
    expect(shouldAnimateMarquee(false)).toBe(true)
  })

  it('时长：桌面 30s、窄屏 45s，分界 813px（Lusion MOBILE_WIDTH 812 + 1）', () => {
    expect(MARQUEE_DURATION_SECONDS_DESKTOP).toBe(30)
    expect(MARQUEE_DURATION_SECONDS_NARROW).toBe(45)
    expect(MARQUEE_NARROW_BREAKPOINT_PX).toBe(813)
    expect(isNarrowViewport(812)).toBe(true)
    expect(isNarrowViewport(813)).toBe(false)
    expect(isNarrowViewport(375)).toBe(true)
    expect(isNarrowViewport(1440)).toBe(false)
    expect(marqueeDurationSeconds(true)).toBe(45)
    expect(marqueeDurationSeconds(false)).toBe(30)
  })
})

describe('StackMarquee 组件', () => {
  it('渲染两份相同列表共 20 项，复制份 aria-hidden，首份名字与 skills.json 一致', async () => {
    mockMatchMedia(false)
    const wrapper = mount(StackMarquee)
    await nextTick()
    const lists = wrapper.findAll('ul')
    expect(lists).toHaveLength(2)
    expect(lists[0]?.attributes('aria-hidden')).toBeUndefined()
    expect(lists[1]?.attributes('aria-hidden')).toBe('true')

    const items = wrapper.findAll('.sm__item')
    expect(items).toHaveLength(20)
    const firstCopyNames = items.slice(0, 10).map((item) => item.find('.sm__name').text())
    expect(firstCopyNames).toEqual(EXPECTED_SKILL_NAMES)
    const secondCopyNames = items.slice(10).map((item) => item.find('.sm__name').text())
    expect(secondCopyNames).toEqual(EXPECTED_SKILL_NAMES)

    expect(wrapper.find('section').attributes('aria-label')).toBe('技术栈跑马灯')
    wrapper.unmount()
  })

  it('减少动态时不渲染复制份：只留一份 10 项静态列表', async () => {
    mockMatchMedia(true)
    const wrapper = mount(StackMarquee)
    await nextTick()
    const lists = wrapper.findAll('ul')
    expect(lists).toHaveLength(2)
    // v-show：复制份留在 DOM 但 display:none，首份可见。
    expect(lists[0]?.attributes('style') ?? '').not.toContain('display: none')
    expect(lists[1]?.attributes('style') ?? '').toContain('display: none')
    const firstCopyNames = wrapper
      .findAll('.sm__item')
      .slice(0, 10)
      .map((item) => item.find('.sm__name').text())
    expect(firstCopyNames).toEqual(EXPECTED_SKILL_NAMES)
    wrapper.unmount()
  })
})
