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
    // 无条目回退复刻版蓝 #1a2ffb（全站 accent 对齐）
    expect(w.find('[data-project-id]').attributes('data-color-bg')).toBe('#1a2ffb')
  })
})

describe('CardWallParallax cover 分层（返工第 4 步：删 scale(1.08) 整图平移）', () => {
  it('占位封面渲染背景层 + 前景大字，变换由 props 传入', () => {
    mockMatchMedia(false)
    const w = mount(CardWallParallax, {
      props: {
        mode: 'cover',
        projectId: '4',
        title: '黑桃奢多角色奢侈品交易平台',
        category: '跨端应用',
        coverImage: '/images/projects/heitao.svg',
        bandStyle: { clipPath: 'inset(15% 15% round 20px)' },
        innerStyle: { transform: 'scale(1.33333)' },
        backgroundStyle: { transform: 'scale(1.33333)' }
      },
      global: { stubs: { SafeImage: true } }
    })
    expect(w.find('.cwp-band__bg').exists()).toBe(true)
    expect(w.find('.cwp-band__placeholder').exists()).toBe(true)
    expect(w.find('.cwp-band').attributes('style')).toContain('clip-path: inset(15% 15% round 20px)')
    expect(w.find('.cwp-band__inner').attributes('style')).toContain('scale(1.33333)')
    // 旧反缩放类已删
    expect(w.find('.cwp-band__placeholder--parallax').exists()).toBe(false)
  })

  it('真实封面图不渲染占位背景层', () => {
    mockMatchMedia(false)
    const w = mount(CardWallParallax, {
      props: {
        mode: 'cover',
        projectId: '6',
        title: '农业机械 App · 二期',
        coverImage: '/images/projects/agricultural-machinery.webp'
      },
      global: { stubs: { SafeImage: true } }
    })
    expect(w.find('.cwp-band__bg').exists()).toBe(false)
    expect(w.find('.cwp-band__placeholder').exists()).toBe(false)
  })
})
