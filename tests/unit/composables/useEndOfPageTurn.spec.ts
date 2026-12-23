import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  END_SECTION_ACTIVE_THRESHOLD,
  PAGE_TURN_ARM_SETTLE_MS,
  PAGE_TURN_COOLDOWN_MS,
  PAGE_TURN_EASE,
  PAGE_TURN_INTENT_GAP_MS,
  PAGE_TURN_NEAR_BOTTOM_PX,
  PAGE_TURN_OVERSHOOT_PX,
  computeNextRoute,
  createPageTurnMachine,
  isNearBottom,
  normalizePagePath,
  shouldArm,
  useEndOfPageTurn,
  type PageTurnGuardContext,
  type PageTurnIntent,
  type UseEndOfPageTurnOptions
} from '@/composables/useEndOfPageTurn'
import type { PageTurnEntry } from '@/types/pageTurn'

const PAGES: readonly PageTurnEntry[] = [
  { path: '/', name: '首页' },
  { path: '/projects', name: '项目展示' },
  { path: '/blog', name: '技术博客' },
  { path: '/lab', name: '交互实验室' }
]

const clearCtx = (overrides: Partial<PageTurnGuardContext> = {}): PageTurnGuardContext => ({
  nowMs: 10_000,
  wipeActive: false,
  preloaderVisible: false,
  prefersReducedMotion: false,
  ...overrides
})

describe('normalizePagePath', () => {
  it('根路径保持 "/"，去查询串与 hash', () => {
    expect(normalizePagePath('/')).toBe('/')
    expect(normalizePagePath('/?x=1')).toBe('/')
    expect(normalizePagePath('/#top')).toBe('/')
    expect(normalizePagePath('')).toBe('/')
  })

  it('去末尾斜杠，去查询串与 hash', () => {
    expect(normalizePagePath('/projects/')).toBe('/projects')
    expect(normalizePagePath('/projects?page=2')).toBe('/projects')
    expect(normalizePagePath('/blog/a-b-c#title')).toBe('/blog/a-b-c')
  })
})

describe('computeNextRoute — 页序', () => {
  it('四页顺序为 / → /projects → /blog → /lab', () => {
    expect(computeNextRoute('/', PAGES)?.path).toBe('/projects')
    expect(computeNextRoute('/projects', PAGES)?.path).toBe('/blog')
    expect(computeNextRoute('/blog', PAGES)?.path).toBe('/lab')
  })

  it('下一页带中文名', () => {
    expect(computeNextRoute('/', PAGES)?.name).toBe('项目展示')
    expect(computeNextRoute('/projects', PAGES)?.name).toBe('技术博客')
    expect(computeNextRoute('/blog', PAGES)?.name).toBe('交互实验室')
  })

  it('Lab 是最后一页，不循环回首页', () => {
    expect(computeNextRoute('/lab', PAGES)).toBeNull()
  })

  it('详情页不参与自动转页', () => {
    expect(computeNextRoute('/projects/abc', PAGES)).toBeNull()
    expect(computeNextRoute('/blog/some-post', PAGES)).toBeNull()
    expect(computeNextRoute('/lab/scenes/abc', PAGES)).toBeNull()
    expect(computeNextRoute('/lab/prompts/abc', PAGES)).toBeNull()
    expect(computeNextRoute('/lab/abc', PAGES)).toBeNull()
  })

  it('404 与未知路径返回 null', () => {
    expect(computeNextRoute('/nope', PAGES)).toBeNull()
    expect(computeNextRoute('/about', PAGES)).toBeNull()
  })

  it('末尾斜杠与查询串不影响判定', () => {
    expect(computeNextRoute('/projects/', PAGES)?.path).toBe('/blog')
    expect(computeNextRoute('/projects?page=2', PAGES)?.path).toBe('/blog')
  })
})

describe('shouldArm / isNearBottom — 武装阈值', () => {
  it('末段可见比例恰好 0.9 且接近底部时武装（交接单阈值）', () => {
    expect(END_SECTION_ACTIVE_THRESHOLD).toBe(0.9)
    expect(shouldArm(0.9, true)).toBe(true)
    expect(shouldArm(1, true)).toBe(true)
  })

  it('可见比例 0.89 不武装', () => {
    expect(shouldArm(0.89, true)).toBe(false)
    expect(shouldArm(0, true)).toBe(false)
  })

  it('未接近底部时不武装，即使哨兵全可见', () => {
    expect(shouldArm(1, false)).toBe(false)
  })

  it('isNearBottom：到底与 48px 容差边界', () => {
    expect(PAGE_TURN_NEAR_BOTTOM_PX).toBe(48)
    // 文档高 5000、视口 900：scrollY 4100 恰好到底。
    expect(isNearBottom(4100, 900, 5000)).toBe(true)
    // 还差 48px 在容差内；还差 49px 不在容差内。
    expect(isNearBottom(4052, 900, 5000)).toBe(true)
    expect(isNearBottom(4051, 900, 5000)).toBe(false)
  })
})

describe('createPageTurnMachine — 状态机', () => {
  const armAt = (machine: ReturnType<typeof createPageTurnMachine>, nowMs: number) => {
    machine.resetForRoute(0)
    return machine.arm(1, true, nowMs, 5000)
  }

  it('未武装时任何意图都不触发', () => {
    const machine = createPageTurnMachine(PAGES)
    expect(machine.shouldTurn('wheel-down', clearCtx())).toBe(false)
    expect(machine.shouldTurn('touch-up', clearCtx())).toBe(false)
  })

  it('武装后须静置并累计三格滚轮才触发，向上与键盘意图不触发', () => {
    const machine = createPageTurnMachine(PAGES)
    expect(armAt(machine, 2000)).toBe(true)
    expect(machine.state.armed).toBe(true)
    // 静置期 900ms 未过；这一格还把静置计时推到 2200。
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 2200 }))).toBe(false)
    // 静置满后逐格累计 120px，第三格才满 360px。
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 3100 }))).toBe(false)
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 3200 }))).toBe(false)
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 3300 }))).toBe(true)
    expect(machine.shouldTurn('wheel-up', clearCtx({ nowMs: 3300 }))).toBe(false)
    expect(machine.shouldTurn('touch-down', clearCtx({ nowMs: 3300 }))).toBe(false)
    expect(machine.shouldTurn('keyboard', clearCtx({ nowMs: 3300 }))).toBe(false)
  })

  it('连续滚动惯性永远攒不满：每格重置静置计时', () => {
    expect(PAGE_TURN_ARM_SETTLE_MS).toBe(900)
    expect(PAGE_TURN_OVERSHOOT_PX).toBe(360)
    expect(PAGE_TURN_INTENT_GAP_MS).toBe(700)
    const machine = createPageTurnMachine(PAGES)
    armAt(machine, 2000)
    for (let nowMs = 2200; nowMs <= 5000; nowMs += 200) {
      expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs }))).toBe(false)
    }
    expect(machine.state.overshootPx).toBe(0)
    // 停满 900ms 后，故意三格才触发。
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 5900 }))).toBe(false)
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 6000 }))).toBe(false)
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 6100 }))).toBe(true)
  })

  it('把页面滚到底的那一滑本身不计数，静置后的明确上滑才计数', () => {
    const machine = createPageTurnMachine(PAGES)
    armAt(machine, 2000)
    // 手势 2500 开始（静置未满）、3500 结束，即使位移 500px 也不触发。
    expect(machine.shouldTurn('touch-up', clearCtx({ nowMs: 3500 }), 500, 2500)).toBe(false)
    // 停满静置后新的一滑，位移满 360px 触发。
    expect(machine.shouldTurn('touch-up', clearCtx({ nowMs: 4500 }), 360, 4400)).toBe(true)
  })

  it('累计间隔超时清零，零星误触不跨时累加', () => {
    const machine = createPageTurnMachine(PAGES)
    armAt(machine, 2000)
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 3000 }))).toBe(false)
    expect(machine.state.overshootPx).toBe(120)
    // 间隔 800ms（>700 且 <900）：清零且这一格不计数。
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 3800 }))).toBe(false)
    expect(machine.state.overshootPx).toBe(0)
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 4700 }))).toBe(false)
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 4800 }))).toBe(false)
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 4900 }))).toBe(true)
  })

  it('冷却期内不触发：刚 resetForRoute 时 1500ms 内全拦', () => {
    expect(PAGE_TURN_COOLDOWN_MS).toBe(1500)
    const machine = createPageTurnMachine(PAGES)
    machine.resetForRoute(5000)
    // 即使在此之前已武装过，reset 也会清掉武装；重新武装仍受冷却拦。
    expect(machine.state.armed).toBe(false)
    machine.arm(1, true, 5100, 5000)
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 6400 }))).toBe(false)
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 7300 }), 360)).toBe(true)
  })

  it('转场进行中 / 预加载器显示中 / 减少动态时不触发', () => {
    const machine = createPageTurnMachine(PAGES)
    armAt(machine, 2000)
    const nowMs = 3000
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs, wipeActive: true }))).toBe(false)
    expect(
      machine.shouldTurn('wheel-down', clearCtx({ nowMs, preloaderVisible: true }))
    ).toBe(false)
    expect(
      machine.shouldTurn('wheel-down', clearCtx({ nowMs, prefersReducedMotion: true }))
    ).toBe(false)
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 3900 }), 360)).toBe(true)
  })

  it('同一页内触发一次后锁住，向上滚动解除后才能再次武装', () => {
    const machine = createPageTurnMachine(PAGES)
    armAt(machine, 2000)
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 3000 }), 360)).toBe(true)
    machine.markTurned(3000)
    expect(machine.state.armed).toBe(false)
    expect(machine.state.turnedOnce).toBe(true)
    // 滚到底也武装不了。
    expect(machine.arm(1, true, 5000, 5000)).toBe(false)
    // 只向上滚一点点（< 24px）不够。
    machine.noteScrollUp(4990)
    expect(machine.arm(1, true, 5100, 4990)).toBe(false)
    // 向上滚过 24px：解锁。
    machine.noteScrollUp(4970)
    expect(machine.state.turnedOnce).toBe(false)
    expect(machine.arm(1, true, 5200, 4970)).toBe(true)
  })

  it('向上滚动解除武装（未触发时同样生效）', () => {
    const machine = createPageTurnMachine(PAGES)
    armAt(machine, 2000)
    machine.noteScrollUp(4970)
    expect(machine.state.armed).toBe(false)
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 3000 }))).toBe(false)
  })

  it('markTurned 后进入冷却，resetForRoute 清掉全部状态', () => {
    const machine = createPageTurnMachine(PAGES)
    armAt(machine, 2000)
    machine.markTurned(3000)
    expect(machine.state.cooldownUntilMs).toBe(4500)
    machine.resetForRoute(6000)
    expect(machine.state).toEqual({
      armed: false,
      turnedOnce: false,
      cooldownUntilMs: 7500,
      armedAtMs: 0,
      armedScrollY: 0,
      overshootPx: 0,
      lastDownIntentAtMs: 0
    })
  })

  it('主缓动为确证的 ease.lusion', () => {
    expect(PAGE_TURN_EASE).toBe('cubic-bezier(0.35, 0, 0, 1)')
  })

  it('DEFECT-1 回归：提示条不可见（promptVisible: false）时绝不触发', () => {
    const machine = createPageTurnMachine(PAGES)
    armAt(machine, 2000)
    expect(
      machine.shouldTurn('wheel-down', clearCtx({ nowMs: 3000, promptVisible: false }))
    ).toBe(false)
    expect(
      machine.shouldTurn('touch-up', clearCtx({ nowMs: 3000, promptVisible: false }))
    ).toBe(false)
  })

  it('DEFECT-1 回归：提示条可见 / 未提供可见性信息时照常转页（fail-open）', () => {
    const machine = createPageTurnMachine(PAGES)
    armAt(machine, 2000)
    expect(
      machine.shouldTurn('wheel-down', clearCtx({ nowMs: 3000, promptVisible: true }), 360)
    ).toBe(true)
    expect(machine.shouldTurn('wheel-down', clearCtx({ nowMs: 3000 }), 360)).toBe(true)
  })
})

describe('useEndOfPageTurn — Vue 包装', () => {
  const mediaQueryController = (initialMatches: boolean) => {
    const target = new EventTarget()
    const query: MediaQueryList = {
      matches: initialMatches,
      media: '(prefers-reduced-motion: reduce)',
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(target.addEventListener.bind(target)),
      removeEventListener: vi.fn(target.removeEventListener.bind(target)),
      dispatchEvent: target.dispatchEvent.bind(target)
    }
    return { query }
  }

  const buildRouter = async (initialPath: string) => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div>home</div>' } },
        { path: '/projects', component: { template: '<div>projects</div>' } },
        { path: '/blog', component: { template: '<div>blog</div>' } },
        { path: '/lab', component: { template: '<div>lab</div>' } }
      ]
    })
    await router.push(initialPath)
    await router.isReady()
    return router
  }

  const mountHost = (router: Router, extra: Partial<UseEndOfPageTurnOptions> = {}) => {
    let api: ReturnType<typeof useEndOfPageTurn> | undefined
    const wrapper = mount(
      defineComponent({
        setup() {
          api = useEndOfPageTurn(router, { pages: PAGES, ...extra })
          return () => h('div')
        }
      }),
      { global: { plugins: [router] } }
    )
    return { wrapper, api: api as ReturnType<typeof useEndOfPageTurn> }
  }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(window, 'matchMedia').mockReturnValue(mediaQueryController(false).query)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('初始下一页正确；武装 + 静置后向下滚动意图触发 router.push', async () => {
    const router = await buildRouter('/')
    const { wrapper, api } = mountHost(router)
    expect(api.nextRoute.value).toEqual({ path: '/projects', name: '项目展示' })
    expect(api.armed.value).toBe(false)

    // 冷却过后武装；静置 900ms 后累计三格滚轮才转页。
    vi.advanceTimersByTime(2000)
    expect(api.armFromObserver(1, true, 5000)).toBe(true)
    expect(api.armed.value).toBe(true)
    expect(api.tryTurn('wheel-down')).toBe(false)
    vi.advanceTimersByTime(900)
    expect(api.tryTurn('wheel-down')).toBe(false)
    vi.advanceTimersByTime(100)
    expect(api.tryTurn('wheel-down')).toBe(false)
    vi.advanceTimersByTime(100)
    expect(api.tryTurn('wheel-down')).toBe(true)
    await vi.advanceTimersByTimeAsync(0)
    await nextTick()
    expect(router.currentRoute.value.path).toBe('/projects')
    // 路由变化后复位：下一页变为 /blog，武装解除并重新冷却。
    expect(api.nextRoute.value).toEqual({ path: '/blog', name: '技术博客' })
    expect(api.armed.value).toBe(false)
    wrapper.unmount()
  })

  it('键盘意图绝不触发转页', async () => {
    const router = await buildRouter('/')
    const { wrapper, api } = mountHost(router)
    vi.advanceTimersByTime(2000)
    expect(api.armFromObserver(1, true, 5000)).toBe(true)
    vi.advanceTimersByTime(500)
    expect(api.tryTurn('keyboard' as PageTurnIntent)).toBe(false)
    expect(router.currentRoute.value.path).toBe('/')
    wrapper.unmount()
  })

  it('Lab 页无下一页：武装返回 false，tryTurn 不导航', async () => {
    const router = await buildRouter('/lab')
    const { wrapper, api } = mountHost(router)
    expect(api.nextRoute.value).toBeNull()
    vi.advanceTimersByTime(2000)
    expect(api.armFromObserver(1, true, 5000)).toBe(false)
    expect(api.tryTurn('wheel-down')).toBe(false)
    expect(router.currentRoute.value.path).toBe('/lab')
    wrapper.unmount()
  })

  it('减少动态：armed 可见但 tryTurn 永不触发', async () => {
    vi.mocked(window.matchMedia).mockReturnValue(mediaQueryController(true).query)
    const router = await buildRouter('/')
    const { wrapper, api } = mountHost(router)
    expect(api.prefersReducedMotion.value).toBe(true)
    vi.advanceTimersByTime(2000)
    // 提示照常武装、链接照常显示，只是自动转页被拦。
    expect(api.armFromObserver(1, true, 5000)).toBe(true)
    vi.advanceTimersByTime(500)
    expect(api.tryTurn('wheel-down')).toBe(false)
    expect(api.tryTurn('touch-up')).toBe(false)
    expect(router.currentRoute.value.path).toBe('/')
    wrapper.unmount()
  })

  it('DEFECT-1 回归：promptVisible 回调返回 false 时 tryTurn 不导航（已武装 + 已静置）', async () => {
    const router = await buildRouter('/')
    const { wrapper, api } = mountHost(router, { promptVisible: () => false })
    vi.advanceTimersByTime(2000)
    expect(api.armFromObserver(1, true, 5000)).toBe(true)
    vi.advanceTimersByTime(500)
    expect(api.tryTurn('wheel-down')).toBe(false)
    expect(router.currentRoute.value.path).toBe('/')
    wrapper.unmount()
  })

  it('DEFECT-1 回归：promptVisible 回调返回 true 时照常转页', async () => {
    const router = await buildRouter('/')
    const { wrapper, api } = mountHost(router, { promptVisible: () => true })
    vi.advanceTimersByTime(2000)
    expect(api.armFromObserver(1, true, 5000)).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(api.tryTurn('wheel-down', 360)).toBe(true)
    await vi.advanceTimersByTimeAsync(0)
    await nextTick()
    expect(router.currentRoute.value.path).toBe('/projects')
    wrapper.unmount()
  })
})
