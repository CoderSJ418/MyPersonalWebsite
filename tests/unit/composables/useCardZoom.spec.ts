import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  CARD_ANCHOR_MIN_WAIT_MS,
  cardRevealOffsetY,
  computeCardAnchorScrollY,
  FEATURED_CARD_REVEAL_OFFSET_Y_PX,
  measureCardAnchorGeometry,
  measureCardLayoutTop,
  readScrollPaddingBottom,
  readScrollPaddingTop,
  resolveFocusTarget
} from '@/composables/useCardZoom'

/**
 * 返回锚点公式的 8 条实测参照（2026-12-01，新鲜上下文基线，
 * verify/drift-fix/flows-ref-baseline.json）：
 * 参照 scrollY 是 scrollIntoViewIfNeeded 把卡片滚到视口中央后的值，
 * layoutTop / collapsedHeight 在展开前实测，revealOffset 首页 12 / 列表 0，
 * scrollPaddingTop 72（html 的 scroll-padding-top: 4.5rem）。
 * 公式残差全部 ≤ 1px（首页系统性 +1 是浮现过渡中的 1px 舍入，未深究）。
 */
const REFERENCE_FLOWS = [
  { flow: '1440-P6 首页', layoutTop: 2540, height: 288, reveal: 12, vh: 900, ref: 2209 },
  { flow: '1440-P4 首页', layoutTop: 2843, height: 288, reveal: 12, vh: 900, ref: 2512 },
  { flow: '1440-P5 首页', layoutTop: 3147, height: 288, reveal: 12, vh: 900, ref: 2816 },
  { flow: '1440-P3 列表', layoutTop: 1215, height: 397, reveal: 0, vh: 900, ref: 928 },
  { flow: '1920-P6 首页', layoutTop: 2720, height: 288, reveal: 12, vh: 1080, ref: 2299 },
  { flow: '1920-P4 首页', layoutTop: 3023, height: 288, reveal: 12, vh: 1080, ref: 2602 },
  { flow: '1920-P5 首页', layoutTop: 3327, height: 288, reveal: 12, vh: 1080, ref: 2906 },
  { flow: '1920-P3 列表', layoutTop: 1215, height: 397, reveal: 0, vh: 1080, ref: 838 }
] as const

const SCROLL_PADDING_TOP = 72

function anchorInput(flow: (typeof REFERENCE_FLOWS)[number]) {
  return {
    geometry: {
      layoutTop: flow.layoutTop,
      collapsedHeight: flow.height,
      revealOffsetY: flow.reveal
    },
    viewportHeight: flow.vh,
    scrollPaddingTop: SCROLL_PADDING_TOP,
    maxScroll: 9053 - flow.vh
  }
}

describe('computeCardAnchorScrollY', () => {
  it.each(REFERENCE_FLOWS)('matches the measured reference scrollY within 1px ($flow)', (flow) => {
    const target = computeCardAnchorScrollY(anchorInput(flow))
    expect(Math.abs(target - flow.ref)).toBeLessThanOrEqual(1)
  })

  it('shifts the target up by half the bottom padding while the banner is shown', () => {
    // 横幅显示时 scroll-padding-bottom 65px：可视区变为 [72, H-65]，
    // 居中落点上移 32.5px——1440-P6：2210 → 2243（2696 - 453.5，.5 向上舍入）；
    // 列表卡：928 → 960。
    expect(
      computeCardAnchorScrollY({ ...anchorInput(REFERENCE_FLOWS[0]), scrollPaddingBottom: 65 })
    ).toBe(2243)
    expect(
      computeCardAnchorScrollY({ ...anchorInput(REFERENCE_FLOWS[3]), scrollPaddingBottom: 65 })
    ).toBe(960)
  })

  it('defaults scrollPaddingBottom to 0 (banner decided)', () => {
    expect(computeCardAnchorScrollY(anchorInput(REFERENCE_FLOWS[0]))).toBe(2210)
  })

  it('clamps below zero and above maxScroll', () => {
    const base = {
      geometry: { layoutTop: 100, collapsedHeight: 288, revealOffsetY: 0 },
      viewportHeight: 900,
      scrollPaddingTop: SCROLL_PADDING_TOP,
      maxScroll: 8000
    }
    // 目标为负 -> 0
    expect(computeCardAnchorScrollY(base)).toBe(0)
    // 目标超上限 -> maxScroll
    expect(
      computeCardAnchorScrollY({
        ...base,
        geometry: { layoutTop: 9000, collapsedHeight: 288, revealOffsetY: 0 }
      })
    ).toBe(8000)
  })

  it('top-aligns a card taller than the viewport below the header', () => {
    expect(
      computeCardAnchorScrollY({
        geometry: { layoutTop: 2000, collapsedHeight: 1200, revealOffsetY: 0 },
        viewportHeight: 900,
        scrollPaddingTop: SCROLL_PADDING_TOP,
        maxScroll: 8000
      })
    ).toBe(2000 - SCROLL_PADDING_TOP)
  })

  it('returns 0 for degenerate geometry', () => {
    const base = {
      viewportHeight: 900,
      scrollPaddingTop: SCROLL_PADDING_TOP,
      maxScroll: 8000
    }
    expect(
      computeCardAnchorScrollY({
        ...base,
        geometry: { layoutTop: 2000, collapsedHeight: 0, revealOffsetY: 0 }
      })
    ).toBe(0)
    expect(
      computeCardAnchorScrollY({
        ...base,
        viewportHeight: 0,
        geometry: { layoutTop: 2000, collapsedHeight: 288, revealOffsetY: 0 }
      })
    ).toBe(0)
  })
})

describe('measureCardLayoutTop', () => {
  it('sums the offsetTop chain (transforms and scrolling cannot move it)', () => {
    const grandParent = { offsetTop: 100, offsetParent: null }
    const parent = { offsetTop: 200, offsetParent: grandParent }
    const card = { offsetTop: 50, offsetParent: parent }
    expect(measureCardLayoutTop(card as unknown as HTMLElement)).toBe(350)
  })

  it('handles a top-level element (offsetParent null)', () => {
    expect(
      measureCardLayoutTop({ offsetTop: 2540, offsetParent: null } as unknown as HTMLElement)
    ).toBe(2540)
  })
})

describe('cardRevealOffsetY', () => {
  const withClasses = (...classes: string[]) =>
    ({
      classList: { contains: (name: string) => classes.includes(name) }
    }) as unknown as HTMLElement

  it('is 12px for home featured cards (.fp__card--reveal)', () => {
    expect(cardRevealOffsetY(withClasses('fp__card--reveal'))).toBe(
      FEATURED_CARD_REVEAL_OFFSET_Y_PX
    )
    expect(cardRevealOffsetY(withClasses('fp__card--reveal'))).toBe(12)
  })

  it('is 0 for list cards (.vs-reveal) and plain cards', () => {
    expect(cardRevealOffsetY(withClasses('vs-reveal'))).toBe(0)
    expect(cardRevealOffsetY(withClasses())).toBe(0)
  })
})

describe('measureCardAnchorGeometry', () => {
  it('reads layout top, collapsed height and reveal offset together', () => {
    const parent = { offsetTop: 40, offsetParent: null }
    const card = {
      offsetTop: 2500,
      offsetParent: parent,
      offsetHeight: 288,
      classList: { contains: (name: string) => name === 'fp__card--reveal' }
    } as unknown as HTMLElement
    expect(measureCardAnchorGeometry(card)).toEqual({
      layoutTop: 2540,
      collapsedHeight: 288,
      revealOffsetY: 12
    })
  })
})

describe('resolveFocusTarget', () => {
  it('prefers the in-card link to the detail page', () => {
    const card = document.createElement('div')
    const other = document.createElement('a')
    other.setAttribute('href', '/projects/4')
    const trigger = document.createElement('a')
    trigger.setAttribute('href', '/projects/6')
    card.append(other, trigger)
    expect(resolveFocusTarget(card, '/projects/6')).toBe(trigger)
  })

  it('falls back to the card root when no link matches the detail path', () => {
    const card = document.createElement('div')
    const other = document.createElement('a')
    other.setAttribute('href', '/demo')
    card.append(other)
    expect(resolveFocusTarget(card, '/projects/6')).toBe(card)
    expect(resolveFocusTarget(document.createElement('div'), '/projects/6')).not.toBeNull()
  })

  it('returns the card root itself when the root is the detail link (list card shape)', () => {
    const card = document.createElement('a')
    card.setAttribute('href', '/projects/6')
    card.setAttribute('data-card-zoom-id', 'project-6')
    expect(resolveFocusTarget(card, '/projects/6')).toBe(card)
  })

  it('returns null for a missing card', () => {
    expect(resolveFocusTarget(null, '/projects/6')).toBeNull()
  })
})

describe('readScrollPaddingTop', () => {
  afterEach(() => {
    document.documentElement.style.scrollPaddingTop = ''
  })

  it('reads the html scroll-padding-top from computed style', () => {
    document.documentElement.style.scrollPaddingTop = '72px'
    expect(readScrollPaddingTop()).toBe(72)
  })

  it('returns 0 when unset or unparsable', () => {
    expect(readScrollPaddingTop()).toBe(0)
  })
})

describe('readScrollPaddingBottom', () => {
  afterEach(() => {
    document.documentElement.style.scrollPaddingBottom = ''
  })

  it('reads the html scroll-padding-bottom from computed style', () => {
    document.documentElement.style.scrollPaddingBottom = '65px'
    expect(readScrollPaddingBottom()).toBe(65)
  })

  it('returns 0 when unset or unparsable', () => {
    expect(readScrollPaddingBottom()).toBe(0)
  })
})

/**
 * installCardZoom 接线：真实 router + 真实 DOM（happy-dom）。
 * installCardZoom 只能装一次（guardsInstalled），所以每个接线用例都
 * vi.resetModules() 后动态 import 全新模块实例；纯函数用例不受影响。
 */
describe('installCardZoom anchor correction (wiring)', () => {
  const CARD_ID = 'project-6'
  let scrollToSpy: ReturnType<typeof vi.spyOn>
  let originalInnerHeight: number
  let originalScrollHeight: PropertyDescriptor | undefined
  let originalMatchMedia: typeof window.matchMedia | undefined

  beforeEach(() => {
    vi.resetModules()
    originalInnerHeight = window.innerHeight
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })
    originalScrollHeight = Object.getOwnPropertyDescriptor(document.documentElement, 'scrollHeight')
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      value: 9053,
      configurable: true
    })
    document.documentElement.style.scrollPaddingTop = '72px'
    scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
  })

  afterEach(() => {
    scrollToSpy.mockRestore()
    Object.defineProperty(window, 'innerHeight', {
      value: originalInnerHeight,
      configurable: true
    })
    if (originalScrollHeight) {
      Object.defineProperty(document.documentElement, 'scrollHeight', originalScrollHeight)
    } else {
      Reflect.deleteProperty(document.documentElement, 'scrollHeight')
    }
    if (originalMatchMedia) {
      window.matchMedia = originalMatchMedia
      originalMatchMedia = undefined
    }
    document.documentElement.style.scrollPaddingTop = ''
    document.documentElement.style.scrollPaddingBottom = ''
    document.body.innerHTML = ''
  })

  async function setupZoomReturn(options: { reducedMotion?: boolean } = {}) {
    const mod = await import('@/composables/useCardZoom')
    if (options.reducedMotion) {
      originalMatchMedia = window.matchMedia
      window.matchMedia = ((query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)',
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined
      })) as typeof window.matchMedia
    }
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div />' } },
        { path: '/projects/6', component: { template: '<div />' } }
      ]
    })
    mod.installCardZoom(router)
    const card = document.createElement('div')
    card.setAttribute('data-card-zoom-id', CARD_ID)
    card.classList.add('fp__card--reveal')
    const link = document.createElement('a')
    link.setAttribute('href', '/projects/6')
    link.textContent = '查看详情'
    card.appendChild(link)
    document.body.appendChild(card)
    // happy-dom 无布局：mock 布局几何与可视 rect（与 1440-P6 实测一致）。
    Object.defineProperty(card, 'offsetTop', { value: 2540, configurable: true })
    Object.defineProperty(card, 'offsetHeight', { value: 288, configurable: true })
    Object.defineProperty(card, 'getBoundingClientRect', {
      value: () => ({
        left: 100,
        top: 100,
        width: 200,
        height: 288,
        right: 300,
        bottom: 388,
        x: 100,
        y: 100,
        toJSON: () => ({})
      }),
      configurable: true
    })
    const harness = defineComponent({
      setup() {
        const { zoomTo } = mod.useCardZoom()
        return { zoomTo }
      },
      render() {
        return h('div')
      }
    })
    const wrapper = mount(harness, {
      attachTo: document.body,
      global: { plugins: [router] }
    })
    await router.push('/')
    await router.isReady()
    return { mod, router, wrapper, card, link }
  }

  it('corrects scroll to the anchor before the reverse zoom on a zoom return', async () => {
    const { mod, router, wrapper, card } = await setupZoomReturn()
    const vm = wrapper.vm as unknown as {
      zoomTo: (to: string, el: HTMLElement, id: string) => void
    }
    vm.zoomTo('/projects/6', card, CARD_ID)
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(router.currentRoute.value.fullPath).toBe('/projects/6')
    await router.push('/')
    // 等锚点采样稳定（2 个 100ms 采样 + 最小等待）再校正。
    await new Promise((resolve) => setTimeout(resolve, CARD_ANCHOR_MIN_WAIT_MS + 450))
    const expected = mod.computeCardAnchorScrollY({
      geometry: { layoutTop: 2540, collapsedHeight: 288, revealOffsetY: 12 },
      viewportHeight: 900,
      scrollPaddingTop: 72,
      maxScroll: 9053 - 900
    })
    expect(expected).toBe(2210)
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 2210, behavior: 'instant' })
    wrapper.unmount()
  })

  it('restores focus to the trigger link on back under reduced motion', async () => {
    const { router, wrapper, card, link } = await setupZoomReturn({ reducedMotion: true })
    const vm = wrapper.vm as unknown as {
      zoomTo: (to: string, el: HTMLElement, id: string) => void
    }
    link.focus()
    expect(document.activeElement).toBe(link)
    // 减少动态时 zoomTo 走普通 push（不启动缩放动画），但焦点记录与
    // 返回锚点照样记；返回时焦点回触发链接、instant 校正也跑。
    vm.zoomTo('/projects/6', card, CARD_ID)
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(router.currentRoute.value.fullPath).toBe('/projects/6')
    // 真实导航会卸载卡片、焦点落回 body；测试里卡片常驻 DOM，用 blur 模拟。
    link.blur()
    expect(document.activeElement).toBe(document.body)
    await router.push('/')
    await new Promise((resolve) => setTimeout(resolve, CARD_ANCHOR_MIN_WAIT_MS + 450))
    expect(document.activeElement).toBe(link)
    // 减少动态下揭示位移不存在，目标为 2210 − 12 = 2198（与参照 2197 差 1px，
    // 正常模式的 2210 含 12px 揭示偏移；见 useCardZoom.ts finish() 注释）。
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 2198, behavior: 'instant' })
    wrapper.unmount()
  })

  it('restores focus to the trigger link and still corrects scroll in normal mode', async () => {
    const { router, wrapper, card, link } = await setupZoomReturn()
    const vm = wrapper.vm as unknown as {
      zoomTo: (to: string, el: HTMLElement, id: string) => void
    }
    link.focus()
    vm.zoomTo('/projects/6', card, CARD_ID)
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(router.currentRoute.value.fullPath).toBe('/projects/6')
    link.blur()
    await router.push('/')
    await new Promise((resolve) => setTimeout(resolve, CARD_ANCHOR_MIN_WAIT_MS + 450))
    expect(document.activeElement).toBe(link)
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 2210, behavior: 'instant' })
    wrapper.unmount()
  })

  it('does not steal focus when the user already focused elsewhere', async () => {
    const { router, wrapper, card, link } = await setupZoomReturn()
    const vm = wrapper.vm as unknown as {
      zoomTo: (to: string, el: HTMLElement, id: string) => void
    }
    const persistent = document.createElement('button')
    persistent.textContent = 'persistent'
    document.body.appendChild(persistent)
    link.focus()
    vm.zoomTo('/projects/6', card, CARD_ID)
    await new Promise((resolve) => setTimeout(resolve, 100))
    link.blur()
    persistent.focus()
    expect(document.activeElement).toBe(persistent)
    await router.push('/')
    await new Promise((resolve) => setTimeout(resolve, CARD_ANCHOR_MIN_WAIT_MS + 450))
    expect(document.activeElement).toBe(persistent)
    wrapper.unmount()
  })

  it('does not correct on a plain (non-zoom) return', async () => {
    const { router, wrapper } = await setupZoomReturn()
    await router.push('/projects/6')
    await router.push('/')
    await new Promise((resolve) => setTimeout(resolve, CARD_ANCHOR_MIN_WAIT_MS + 450))
    expect(scrollToSpy).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('corrects scroll under reduced motion with instant scroll and no reverse zoom', async () => {
    const { mod, router, wrapper, card } = await setupZoomReturn({ reducedMotion: true })
    const vm = wrapper.vm as unknown as {
      zoomTo: (to: string, el: HTMLElement, id: string) => void
    }
    // 减少动态时 zoomTo 本身走普通 push（不启动缩放动画），但仍记下返回锚点。
    vm.zoomTo('/projects/6', card, CARD_ID)
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(router.currentRoute.value.fullPath).toBe('/projects/6')
    await router.push('/')
    await new Promise((resolve) => setTimeout(resolve, CARD_ANCHOR_MIN_WAIT_MS + 450))
    // instant 校正跑了（无动画，不违反减少动态本意），反向缩放没启动。
    // 目标为 2210 − 12 = 2198：减少动态下揭示位移不存在（见 finish() 注释）。
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 2198, behavior: 'instant' })
    expect(mod.cardZoomActive.value).toBe(false)
    expect(mod.cardZoomSnapshot.value).toBeNull()
    wrapper.unmount()
  })

  it('accounts for scroll-padding-bottom when the banner is shown', async () => {
    const { router, wrapper, card } = await setupZoomReturn()
    document.documentElement.style.scrollPaddingBottom = '65px'
    const vm = wrapper.vm as unknown as {
      zoomTo: (to: string, el: HTMLElement, id: string) => void
    }
    vm.zoomTo('/projects/6', card, CARD_ID)
    await new Promise((resolve) => setTimeout(resolve, 100))
    await router.push('/')
    await new Promise((resolve) => setTimeout(resolve, CARD_ANCHOR_MIN_WAIT_MS + 450))
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 2243, behavior: 'instant' })
    wrapper.unmount()
  })
})
