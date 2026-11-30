import { describe, it, expect, vi, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import CardWallParallax from '@/components/projects/CardWallParallax.vue'

function mockMatchMedia(matches = false): void {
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

afterEach(() => { vi.restoreAllMocks() })

describe('CardWallParallax 回归：挂载不抛错（M4 修 isTouch 未定义）', () => {
  it('cover mode project 1', () => {
    mockMatchMedia(false)
    const w = mount(CardWallParallax, {
      props: { mode: 'cover', projectId: '1', title: '澳斯康生物官网重构项目', category: '企业官网', coverImage: '/images/projects/auskang.svg' },
      global: { stubs: { SafeImage: true } }
    })
    expect(w.find('[data-project-id]').attributes('data-project-id')).toBe('1')
    console.log('cover html:', w.html().slice(0, 400))
  })
  it('wrap mode project 6', () => {
    mockMatchMedia(false)
    const w = mount(CardWallParallax, {
      props: { mode: 'wrap', projectId: '6', title: '农业机械 App · 二期' },
      slots: { default: '<div>slot</div>' },
      global: { stubs: { SafeImage: true } }
    })
    expect(w.find('[data-project-id]').attributes('data-project-id')).toBe('6')
  })
  it('unknown project id falls back', () => {
    mockMatchMedia(false)
    const w = mount(CardWallParallax, {
      props: { mode: 'cover', projectId: 'zzz', title: '未知项目' },
      global: { stubs: { SafeImage: true } }
    })
    expect(w.find('[data-project-id]').attributes('data-project-id')).toBe('zzz')
    expect(w.find('[data-project-id]').attributes('data-color-bg')).toBe('#2563EB')
  })
})

describe('CardWallParallax 占位大字反缩放（M4 修复 2：scale(1.08) 裁字）', () => {
  it('视差启用时占位容器带 --parallax 类（ghost 反缩放 1/1.08，不被裁）', () => {
    mockMatchMedia(false)
    const w = mount(CardWallParallax, {
      props: { mode: 'cover', projectId: '4', title: '黑桃奢多角色奢侈品交易平台', category: '跨端应用', coverImage: '/images/projects/heitao.svg' },
      global: { stubs: { SafeImage: true } }
    })
    // SVG 封面走占位分支
    expect(w.find('.cwp-band__placeholder').exists()).toBe(true)
    expect(w.find('.cwp-band__placeholder').classes()).toContain('cwp-band__placeholder--parallax')
  })

  it('减少动态时视差关闭，占位容器不带 --parallax 类（内层无 transform，不反缩放）', async () => {
    mockMatchMedia(true)
    const w = mount(CardWallParallax, {
      props: { mode: 'cover', projectId: '4', title: '黑桃奢多角色奢侈品交易平台', category: '跨端应用', coverImage: '/images/projects/heitao.svg' },
      global: { stubs: { SafeImage: true } }
    })
    // prefersReducedMotion 在 onMounted 里才读 matchMedia，须等一次重渲染
    await nextTick()
    await nextTick()
    expect(w.find('.cwp-band__placeholder').exists()).toBe(true)
    expect(w.find('.cwp-band__placeholder').classes()).not.toContain('cwp-band__placeholder--parallax')
  })
})
