import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import projectsJson from '@/assets/data/projects.json'
import type { ProjectDetail, ProjectGalleryItem } from '@/types/project'

/**
 * Phase 2 回归：projects.json 画廊数据真实性。
 *
 * - 只认工作树内真实存在的文件（防 agricultural-machinery.svg 这类 missing-svg 复发）；
 * - P3 不得再出现别项目的图（auskang）；
 * - 每个画廊项的文字必须来自本项目自己的 narrative / features / techHighlights，
 *   用交叉断言锁住（P4 的文字里不得出现 P6 / P5 的专属词，反之亦然）。
 */

const projects = projectsJson as unknown as ProjectDetail[]

const byId = (id: string): ProjectDetail => {
  const project = projects.find((item) => item.id === id)
  expect(project, `project ${id} should exist`).toBeDefined()
  return project as ProjectDetail
}

const publicFileExists = (src: string): boolean =>
  existsSync(join(process.cwd(), 'public', src.replace(/^\/+/, '')))

const galleryTextOf = (project: ProjectDetail): string =>
  (project.gallery ?? [])
    .filter((item): item is Extract<ProjectGalleryItem, { type: 'text' }> => item.type === 'text')
    .map((item) => [item.title, ...item.body].join('\n'))
    .join('\n')

describe('projects gallery data (phase 2)', () => {
  it('P3 carries no auskang reference in any field', () => {
    const p3 = byId('3')
    expect(JSON.stringify(p3).toLowerCase()).not.toContain('auskang')
    // v4 图二：P3 封面为自有 SVG 演示面（4s→1.8s），不再借 auskang 图、也不再空封面平涂
    expect(p3.coverImage).toBe('/images/projects/rixoptics.svg')
    expect(p3.screenshots).toEqual([])
    expect(p3.gallery).toHaveLength(1)
    expect(p3.gallery?.[0]?.type).toBe('text')
  })

  it('P6 screenshots point at the real desensitized webp, not the missing svg', () => {
    const p6 = byId('6')
    expect(p6.screenshots).toEqual(['/images/projects/agricultural-machinery.webp'])
    expect(JSON.stringify(projects)).not.toContain('agricultural-machinery.svg')
    expect(p6.gallery?.[0]).toMatchObject({
      type: 'image',
      src: '/images/projects/agricultural-machinery.webp',
      label: '示意 · 复现'
    })
  })

  it('every coverImage / screenshot / gallery media src referenced under /images exists in public/', () => {
    for (const project of projects) {
      const refs: string[] = []
      if (project.coverImage) refs.push(project.coverImage)
      refs.push(...project.screenshots)
      for (const item of project.gallery ?? []) {
        if (item.type === 'image' || item.type === 'video') refs.push(item.src)
      }
      for (const src of refs) {
        expect(src.startsWith('/images/'), `${project.id} ref ${src} should be a site path`).toBe(
          true
        )
        expect(publicFileExists(src), `${project.id} references missing file: ${src}`).toBe(true)
      }
    }
  })

  it('every gallery media item is labelled 示意 · 复现; every text item has title and body', () => {
    for (const project of projects) {
      for (const item of project.gallery ?? []) {
        if (item.type === 'text') {
          expect(item.label).toBe('文字版')
          expect(item.title.trim().length).toBeGreaterThan(0)
          expect(item.body.length).toBeGreaterThan(0)
          for (const line of item.body) expect(line.trim().length).toBeGreaterThan(0)
          for (const metric of item.metrics ?? []) {
            expect(metric.label.trim().length).toBeGreaterThan(0)
            expect(metric.value.trim().length).toBeGreaterThan(0)
          }
        } else {
          expect(item.label).toBe('示意 · 复现')
          expect(item.alt.trim().length).toBeGreaterThan(0)
        }
      }
    }
  })

  it('gallery text never borrows another project’s exclusive terms', () => {
    const p4Text = galleryTextOf(byId('4'))
    for (const word of [
      '农业机械',
      '蜂鸟',
      '小程序码',
      'scene',
      'pid',
      '4.06MB',
      '地块',
      '整田',
      'OpenLayers',
      'WordPress',
      'auskang'
    ]) {
      expect(p4Text).not.toContain(word)
    }

    const p5Text = galleryTextOf(byId('5'))
    for (const word of [
      '竞拍',
      'VALID_TRANSITIONS',
      'serverTimeOffset',
      'requestSeq',
      '黑桃奢',
      '农业机械',
      '地块',
      'OpenLayers',
      'WordPress',
      'auskang'
    ]) {
      expect(p5Text).not.toContain(word)
    }

    const p6Text = galleryTextOf(byId('6'))
    for (const word of [
      '竞拍',
      '黑桃奢',
      '蜂鸟',
      '小程序',
      'VALID_TRANSITIONS',
      'requestSeq',
      'WordPress',
      'auskang',
      '4.06MB'
    ]) {
      expect(p6Text).not.toContain(word)
    }

    const p3Text = galleryTextOf(byId('3'))
    for (const word of ['auskang', '农业机械', '黑桃奢', '蜂鸟', '竞拍']) {
      expect(p3Text).not.toContain(word)
    }
  })

  it('featured display order is still P6 → P4 → P5 (order 0 / 1 / 2)', () => {
    const ordered = [...projects]
      .filter((project) => project.featured)
      .sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER))
    expect(ordered.slice(0, 3).map((project) => project.id)).toEqual(['6', '4', '5'])
  })

  it('P4 / P5 screenshots are empty: the SVG shows once in the gallery only, never again in Reader', () => {
    for (const [id, svg] of [
      ['4', '/images/projects/heitaoshe-platform.svg'],
      ['5', '/images/projects/fengniao-migration.svg']
    ] as const) {
      const project = byId(id)
      expect(project.screenshots).toEqual([])
      // 画廊首项仍是各自的 SVG（唯一一次展示），徽章不变。
      expect(project.gallery?.[0]).toMatchObject({
        type: 'image',
        src: svg,
        label: '示意 · 复现'
      })
      // Reader 截图区按 screenshots.length > 0 渲染（ProjectDetailContent），
      // 为空即无截图区、无重复。
      const galleryMediaSrcs = (project.gallery ?? [])
        .filter(
          (item): item is Extract<ProjectGalleryItem, { type: 'image' | 'video' }> =>
            item.type === 'image' || item.type === 'video'
        )
        .map((item) => item.src)
      expect(galleryMediaSrcs).toContain(svg)
      expect(project.screenshots.some((src) => galleryMediaSrcs.includes(src))).toBe(false)
    }
    // P6 不动：截图仍是 webp（画廊首项同图是既定行为，本轮只清 P4/P5）。
    expect(byId('6').screenshots).toEqual(['/images/projects/agricultural-machinery.webp'])
  })

  it('P6 / P4 / P5 each have one media item followed by two text items', () => {
    for (const id of ['6', '4', '5']) {
      const gallery = byId(id).gallery ?? []
      expect(gallery.map((item) => item.type)).toEqual(['image', 'text', 'text'])
    }
  })
})
