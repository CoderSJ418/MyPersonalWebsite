import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import ProjectGallery from '@/components/projects/ProjectGallery.vue'
import type { Project, ProjectDetail } from '@/types/project'

const makeProject = (overrides: Partial<ProjectDetail> = {}): ProjectDetail => ({
  id: '1',
  title: '澳斯康生物官网重构项目',
  description: 'Vue 3 + TypeScript 重构的生物制药企业官网',
  coverImage: '/images/projects/auskang.svg',
  techStack: [],
  category: '企业官网',
  featured: true,
  createdAt: '2023-12-01',
  updatedAt: '2024-03-31',
  background: '',
  goals: [],
  features: [],
  techHighlights: {},
  results: {},
  screenshots: [],
  ...overrides
})

const makeNext = (): Project => makeProject({ id: '2', title: '企业后台管理系统' })

describe('project gallery', () => {
  it('shows gradient placeholders with the project title when no gallery media exists', () => {
    const wrapper = mount(ProjectGallery, {
      props: { project: makeProject(), nextProject: makeNext() }
    })
    expect(wrapper.text()).toContain('澳斯康生物官网重构项目')
    expect(wrapper.text()).toContain('项目截图待补充')
    expect(wrapper.text()).toContain('01 / 03')
    expect(wrapper.findAll('[data-gallery-item]')).toHaveLength(4)
    expect(wrapper.find('img').exists()).toBe(false)
  })

  it('renders real gallery images instead of placeholders', () => {
    const wrapper = mount(ProjectGallery, {
      props: {
        project: makeProject({
          gallery: [
            { type: 'image', src: '/images/projects/auskang-1.svg', alt: '首页截图' },
            { type: 'image', src: '/images/projects/auskang-2.svg', alt: '产品页截图' }
          ]
        }),
        nextProject: makeNext()
      }
    })
    expect(wrapper.text()).not.toContain('项目截图待补充')
    const images = wrapper.findAll('img')
    expect(images).toHaveLength(2)
    expect(images[0]?.attributes('src')).toBe('/images/projects/auskang-1.svg')
    expect(images[0]?.attributes('alt')).toBe('首页截图')
  })

  it('lazy-loads video src only after it enters the viewport', async () => {
    let observerCallback: IntersectionObserverCallback | null = null
    class MockIntersectionObserver implements IntersectionObserver {
      readonly root: Element | Document | null = null
      readonly rootMargin = '400px'
      readonly thresholds: ReadonlyArray<number> = []
      constructor(callback: IntersectionObserverCallback) {
        observerCallback = callback
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
      takeRecords(): IntersectionObserverEntry[] {
        return []
      }
    }
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver)
    try {
      const wrapper = mount(ProjectGallery, {
        props: {
          project: makeProject({
            gallery: [{ type: 'video', src: '/videos/demo.mp4', alt: '演示视频' }]
          }),
          nextProject: makeNext()
        }
      })
      const video = wrapper.find('video')
      expect(video.attributes('src')).toBeUndefined()
      expect(video.attributes('preload')).toBe('none')
      observerCallback?.(
        [{ isIntersecting: true, target: video.element } as IntersectionObserverEntry],
        new MockIntersectionObserver(() => {})
      )
      await nextTick()
      expect(wrapper.find('video').attributes('src')).toBe('/videos/demo.mp4')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('emits navigate-next with the next project id from both the end card and the button', async () => {
    const wrapper = mount(ProjectGallery, {
      props: { project: makeProject(), nextProject: makeNext() }
    })
    const endCard = wrapper.find('[aria-label="下一篇：企业后台管理系统"]')
    await endCard.trigger('click')
    const nextButton = wrapper
      .findAll('button')
      .find((button) => button.text().includes('下一篇：企业后台管理系统'))
    await nextButton?.trigger('click')
    expect(wrapper.emitted('navigateNext')).toEqual([['2'], ['2']])
  })
})
