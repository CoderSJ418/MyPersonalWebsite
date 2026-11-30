import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import AboutRoleSwitcher from '@/components/home/AboutRoleSwitcher.vue'
import type { AboutRole } from '@/types/project'

const makeRoles = (): AboutRole[] => [
  {
    id: '001',
    number: '001',
    name: '佘杰',
    role: '前端开发工程师',
    description: '七年经验，Vue 专家。',
    skills: ['Vue.js'],
    projects: ['澳斯康生物官网重构项目']
  },
  {
    id: '002',
    number: '002',
    name: '佘杰',
    role: '独立开发者 · Project Peach Grove',
    description: '原创 3D 游戏。',
    skills: ['TypeScript'],
    projects: ['Project Peach Grove']
  },
  {
    id: '003',
    number: '003',
    name: '佘杰',
    role: 'AI 原生创造者 · 造境实验室',
    description: '造境实验室。',
    skills: ['Vite'],
    projects: ['Project Peach Grove']
  }
]

describe('about role switcher', () => {
  it('shows the first role by default with its tab selected', () => {
    const wrapper = mount(AboutRoleSwitcher, { props: { roles: makeRoles() } })
    expect(wrapper.text()).toContain('前端开发工程师')
    expect(wrapper.text()).toContain('七年经验，Vue 专家。')
    expect(wrapper.text()).toContain('001 / 003')
    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs).toHaveLength(3)
    expect(tabs[0]?.attributes('aria-selected')).toBe('true')
    expect(tabs[1]?.attributes('aria-selected')).toBe('false')
  })

  it('advances with the next button and wraps from the last role to the first', async () => {
    const wrapper = mount(AboutRoleSwitcher, { props: { roles: makeRoles() } })
    const next = wrapper.find('[aria-label="下一个角色"]')
    await next.trigger('click')
    expect(wrapper.text()).toContain('独立开发者 · Project Peach Grove')
    await next.trigger('click')
    expect(wrapper.text()).toContain('AI 原生创造者 · 造境实验室')
    await next.trigger('click')
    expect(wrapper.text()).toContain('前端开发工程师')
  })

  it('goes back with the previous button and wraps from the first role to the last', async () => {
    const wrapper = mount(AboutRoleSwitcher, { props: { roles: makeRoles() } })
    await wrapper.find('[aria-label="上一个角色"]').trigger('click')
    expect(wrapper.text()).toContain('AI 原生创造者 · 造境实验室')
  })

  it('selects a role by clicking its dot tab', async () => {
    const wrapper = mount(AboutRoleSwitcher, { props: { roles: makeRoles() } })
    await wrapper.findAll('[role="tab"]')[2]?.trigger('click')
    expect(wrapper.text()).toContain('AI 原生创造者 · 造境实验室')
    expect(wrapper.findAll('[role="tab"]')[2]?.attributes('aria-selected')).toBe('true')
  })

  it('supports ArrowRight / ArrowLeft on the tablist', async () => {
    const wrapper = mount(AboutRoleSwitcher, { props: { roles: makeRoles() } })
    const tablist = wrapper.find('[role="tablist"]')
    await tablist.trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.text()).toContain('独立开发者 · Project Peach Grove')
    await tablist.trigger('keydown', { key: 'ArrowLeft' })
    expect(wrapper.text()).toContain('前端开发工程师')
  })

  it('supports Home / End to jump to the first and last role', async () => {
    const wrapper = mount(AboutRoleSwitcher, { props: { roles: makeRoles() } })
    const tablist = wrapper.find('[role="tablist"]')
    await tablist.trigger('keydown', { key: 'End' })
    expect(wrapper.text()).toContain('AI 原生创造者 · 造境实验室')
    await tablist.trigger('keydown', { key: 'Home' })
    expect(wrapper.text()).toContain('前端开发工程师')
  })

  it('renders nothing when the role list is empty', () => {
    const wrapper = mount(AboutRoleSwitcher, { props: { roles: [] } })
    expect(wrapper.find('[data-about-role-switcher]').exists()).toBe(false)
    expect(wrapper.find('[role="tablist"]').exists()).toBe(false)
  })

  it('loads the bundled roles by default (three facets, no invented team)', async () => {
    const wrapper = mount(AboutRoleSwitcher)
    // 默认数据就是 about-roles.json 的三面角色
    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs).toHaveLength(3)
    expect(wrapper.text()).toContain('前端开发工程师')
    await tabs[1]?.trigger('click')
    expect(wrapper.text()).toContain('Project Peach Grove')
  })
})
