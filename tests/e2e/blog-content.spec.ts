import { test, expect } from '@playwright/test'

test.describe('工程化博客内容', () => {
  test('时间线完整展示 2024 至 2026 年各 6 篇文章', async ({ page }) => {
    await page.goto('/blog')

    for (const year of ['2026', '2025', '2024']) {
      const header = page.locator('.blog-index__year').filter({ hasText: year })
      await expect(header).toBeVisible()
      await expect(header).toContainText('6 篇')
    }

    await expect(page.getByText('【2025最新版】3小时学会Vue3')).toHaveCount(0)
  })

  test('长文章先渲染摘要，点击后才显示完整正文', async ({ page }) => {
    await page.goto('/blog/21')
    await expect(
      page.getByRole('heading', { name: '一篇 7 万字的旧稿，把博客详情页拖垮了' })
    ).toBeVisible()
    await expect(page.getByRole('heading', { name: '明确折叠标记，而不是猜长度' })).toHaveCount(0)

    const expand = page.getByRole('button', { name: /展开全文/ })
    await expect(expand).toHaveAttribute('aria-expanded', 'false')
    await expand.click()

    await expect(page.getByRole('heading', { name: '明确折叠标记，而不是猜长度' })).toBeVisible()
    await expect(page.getByRole('button', { name: '收起' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
  })

  test('普通文章直接展示全文且移动端无横向滚动', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/blog/1')

    await expect(
      page.getByRole('heading', { name: '按钮点了没反应，到底卡在哪一段？INP 排查顺序' })
    ).toBeVisible()
    await expect(page.getByRole('button', { name: /展开全文/ })).toHaveCount(0)

    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth
    }))
    expect(dimensions.document).toBe(dimensions.viewport)
  })
})
