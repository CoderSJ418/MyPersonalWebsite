import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { defineComponent, h, nextTick } from 'vue'
import EndOfPageTurn from '@/components/ui/EndOfPageTurn.vue'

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

function makeRouter() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: defineComponent({ render: () => h('div') }) },
      { path: '/projects', component: defineComponent({ render: () => h('div') }) },
      { path: '/blog', component: defineComponent({ render: () => h('div') }) },
      { path: '/lab', component: defineComponent({ render: () => h('div') }) }
    ]
  })
  return router
}

afterEach(() => {
  vi.restoreAllMocks()
  document.querySelector('#page-turn-sentinel-target')?.remove()
})

describe('EndOfPageTurn 哨兵落点（8.8 回归：Teleport to="#app" 会插到页顶）', () => {
  it('有专用容器时，哨兵是容器的子节点（不是 #app 第一个子节点）', async () => {
    mockMatchMedia(false)
    const target = document.createElement('div')
    target.id = 'page-turn-sentinel-target'
    document.body.appendChild(target)
    const router = makeRouter()
    await router.push('/')
    await router.isReady()
    const w = mount(EndOfPageTurn, {
      attachTo: document.body,
      global: { plugins: [router] }
    })
    await nextTick()
    await nextTick()
    const sentinel = document.querySelector('[data-testid="page-turn-sentinel"]')
    expect(sentinel).not.toBeNull()
    // 哨兵必须落在专用容器内；容器内只有哨兵（+ Vue 锚点文本），
    // 无论 Teleport 插前插后都在页底。
    expect(sentinel?.parentElement?.id).toBe('page-turn-sentinel-target')
    w.unmount()
  })

  it('无专用容器时降级为就地渲染（不抛错）', async () => {
    mockMatchMedia(false)
    const router = makeRouter()
    await router.push('/')
    await router.isReady()
    const w = mount(EndOfPageTurn, {
      attachTo: document.body,
      global: { plugins: [router] }
    })
    await nextTick()
    await nextTick()
    const sentinel = document.querySelector('[data-testid="page-turn-sentinel"]')
    expect(sentinel).not.toBeNull()
    expect(sentinel?.parentElement?.id).not.toBe('page-turn-sentinel-target')
    w.unmount()
  })

  it('容器由同一棵树后渲染（真实 App 挂载顺序）：defer 让哨兵仍落进容器', async () => {
    mockMatchMedia(false)
    const router = makeRouter()
    await router.push('/')
    await router.isReady()
    // 模拟 App.vue：EndOfPageTurn 在前，容器在最后。挂载瞬间整棵子树
    // 脱离文档，querySelector 找不到容器；无 defer 时 target 被记成
    // null，切 enabled 即抛“Cannot read properties of null (insertBefore)”。
    const Wrapper = defineComponent({
      components: { EndOfPageTurn },
      template: `<div><EndOfPageTurn /><div id="page-turn-sentinel-target" aria-hidden="true"></div></div>`
    })
    const w = mount(Wrapper, {
      attachTo: document.body,
      global: { plugins: [router] }
    })
    await nextTick()
    await nextTick()
    await nextTick()
    const sentinel = document.querySelector('[data-testid="page-turn-sentinel"]')
    expect(sentinel).not.toBeNull()
    expect(sentinel?.parentElement?.id).toBe('page-turn-sentinel-target')
    w.unmount()
  })
})

describe('EndOfPageTurn 提示条（DEFECT-1 回归：窄屏贴底）', () => {
  it('提示条根节点带窄屏 fixed 贴底类，桌面仍为文档流', async () => {
    mockMatchMedia(false)
    const router = makeRouter()
    await router.push('/')
    await router.isReady()
    const w = mount(EndOfPageTurn, {
      attachTo: document.body,
      global: { plugins: [router] }
    })
    await nextTick()
    await nextTick()
    const prompt = document.querySelector('[data-testid="page-turn-prompt"]')
    expect(prompt).not.toBeNull()
    const classes = (prompt as HTMLElement | null)?.className ?? ''
    // 窄屏（<768px）贴底：武装即在视口内可见，不再被固定顶栏盖住。
    expect(classes).toContain('max-md:fixed')
    expect(classes).toContain('max-md:bottom-0')
    expect(classes).toContain('max-md:inset-x-0')
    // 无无条件的 fixed：桌面仍走文档流，行为不变。
    expect(classes).not.toMatch(/(^|\s)fixed(\s|$)/)
    w.unmount()
  })
})
