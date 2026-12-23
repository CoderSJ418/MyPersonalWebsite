<template>
  <div class="blog-list">
    <!-- 加载状态 -->
    <div v-if="loading" class="blog-list__loading">
      <SkeletonLoader variant="card" :count="itemsPerPage" />
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="blog-list__state">
      <p class="blog-list__state-title">文章没加载出来。</p>
      <p class="blog-list__state-text">{{ error }}</p>
      <button type="button" class="blog-list__state-btn" @click="emit('retry')">
        <span class="blog-list__state-dot" aria-hidden="true"></span>
        再试一次
      </button>
    </div>

    <!-- 空状态 -->
    <div v-else-if="posts.length === 0" class="blog-list__state">
      <p class="blog-list__state-title">没找到这样的文章。</p>
      <p class="blog-list__state-text">换个关键词，或者把筛选清掉，看全部文章。</p>
      <button type="button" class="blog-list__state-btn" @click="emit('clear-filters')">
        <span class="blog-list__state-dot" aria-hidden="true"></span>
        清除筛选
      </button>
    </div>

    <!-- 编辑式列表：年份大字 + 分隔线行，无时间线 -->
    <div v-else class="blog-index">
      <section
        v-for="group in groupedPosts"
        :key="group.year"
        class="blog-index__group"
        :aria-label="`${group.year} 年的文章`"
      >
        <header class="blog-index__year">
          <h2 class="blog-index__year-num">{{ group.year }}</h2>
          <span class="blog-index__year-count">{{ group.posts.length }} 篇</span>
        </header>

        <a
          v-for="post in group.posts"
          :key="post.id"
          class="blog-row"
          :href="`/blog/${post.id}`"
          @click.prevent="emit('post-click', post)"
        >
          <time class="blog-row__date" :datetime="post.publishedAt">
            {{ formatDate(post.publishedAt) }}
          </time>
          <span class="blog-row__main">
            <span class="blog-row__title">{{ post.title }}</span>
            <span class="blog-row__excerpt">{{ post.excerpt }}</span>
          </span>
          <span class="blog-row__meta">
            <span class="blog-row__category">{{ post.category }}</span>
            <span class="blog-row__read">{{ post.readTime }} 分钟</span>
            <span class="blog-row__arrow" aria-hidden="true">→</span>
          </span>
        </a>
      </section>

      <div v-if="totalPages > 1" class="blog-index__pagination">
        <Pagination :current-page="currentPage" :total-pages="totalPages" @page-change="handlePageChange" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * BlogList — 编辑式索引列表
 * 年份分组 + 分隔线行：日期 | 标题/摘要 | 分类/阅读时长。
 * 不用时间线、不用卡片盒。
 */
import type { BlogPost } from '@/types/blog'
import { computed } from 'vue'
import Pagination from '@/components/common/Pagination.vue'
import SkeletonLoader from '@/components/common/SkeletonLoader.vue'

interface Props {
  posts: BlogPost[]
  currentPage: number
  totalPages: number
  loading?: boolean
  error?: string | null
  itemsPerPage?: number
}

interface Emits {
  (e: 'post-click', post: BlogPost): void
  (e: 'tag-click', tag: string): void
  (e: 'category-click', category: string): void
  (e: 'page-change', page: number): void
  (e: 'retry'): void
  (e: 'clear-filters'): void
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  error: null,
  itemsPerPage: 10
})

const emit = defineEmits<Emits>()

const formatDate = (dateStr: string): string => {
  const date = new Date(dateStr)
  return `${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
}

interface YearGroup {
  year: string
  posts: BlogPost[]
}

const groupedPosts = computed<YearGroup[]>(() => {
  const map = new Map<string, BlogPost[]>()
  for (const post of props.posts) {
    const year = String(new Date(post.publishedAt).getFullYear())
    if (!map.has(year)) map.set(year, [])
    map.get(year)!.push(post)
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => Number(b) - Number(a))
    .map(([year, posts]) => ({ year, posts }))
})

const handlePageChange = (page: number) => {
  emit('page-change', page)
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<style scoped>
.blog-index__group {
  margin-bottom: 4.5em;
}

.blog-index__year {
  display: flex;
  align-items: baseline;
  gap: 1.25em;
  margin-bottom: 0.5em;
}

.blog-index__year-num {
  margin: 0;
  margin-left: -0.04em;
  font-size: clamp(2.5rem, 4.5vw, 4.5rem);
  font-weight: 400;
  line-height: 1;
  letter-spacing: -0.02em;
  color: var(--color-black);
}

.blog-index__year-count {
  font-size: max(0.9vw, 0.8125rem);
  font-weight: 500;
  color: rgba(0, 0, 0, 0.5);
  font-variant-numeric: tabular-nums;
}

/* ── 文章行 ── */
.blog-row {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  column-gap: var(--grid-gap);
  align-items: baseline;
  padding: 1.9em 0;
  border-top: 1px solid rgba(0, 0, 0, 0.14);
  color: var(--color-black);
  text-decoration: none;
}

.blog-row:last-child {
  border-bottom: 1px solid rgba(0, 0, 0, 0.14);
}

.blog-row__date {
  grid-column: 1 / span 1;
  font-size: max(0.95vw, 0.875rem);
  font-weight: 500;
  color: rgba(0, 0, 0, 0.5);
  font-variant-numeric: tabular-nums;
}

.blog-row__main {
  grid-column: 2 / span 7;
  display: flex;
  flex-direction: column;
  gap: 0.45em;
  min-width: 0;
}

.blog-row__title {
  font-size: clamp(1.375rem, 2vw, 2.25rem);
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: -0.01em;
  transition: color 0.3s var(--ease-ui);
}

.blog-row:hover .blog-row__title,
.blog-row:focus-visible .blog-row__title {
  color: var(--color-blue);
}

.blog-row__excerpt {
  max-width: 44em;
  font-size: clamp(0.9375rem, 1.05vw, 1.125rem);
  line-height: 1.6;
  color: rgba(0, 0, 0, 0.65);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.blog-row__meta {
  grid-column: 10 / span 3;
  display: flex;
  align-items: baseline;
  justify-content: flex-end;
  gap: 1.25em;
  font-size: max(0.9vw, 0.8125rem);
  font-weight: 500;
  color: rgba(0, 0, 0, 0.55);
  white-space: nowrap;
}

.blog-row__arrow {
  font-size: 1.15em;
  color: var(--color-black);
  opacity: 0;
  transform: translateX(-0.3em);
  transition: opacity 0.3s var(--ease-ui), transform 0.3s var(--ease-ui);
}

.blog-row:hover .blog-row__arrow,
.blog-row:focus-visible .blog-row__arrow {
  opacity: 1;
  transform: translateX(0);
}

.blog-index__pagination {
  display: flex;
  justify-content: flex-start;
}

/* ── 状态 ── */
.blog-list__loading {
  min-height: 40vh;
}

.blog-list__state {
  padding: 4em 0 6em;
}

.blog-list__state-title {
  margin: 0 0 0.3em;
  font-size: clamp(1.75rem, 3vw, 3rem);
  font-weight: 500;
  line-height: 1.15;
}

.blog-list__state-text {
  margin: 0 0 1.6em;
  font-size: clamp(1rem, 1.1vw, 1.25rem);
  color: rgba(0, 0, 0, 0.65);
}

.blog-list__state-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.55em;
  padding: 0.9em 1.6em;
  background: var(--color-white);
  border: 0;
  border-radius: 6.25em;
  font-size: 0.9375rem;
  font-weight: 500;
  color: var(--color-black);
  cursor: pointer;
  transition: background 0.3s var(--ease-ui), color 0.3s var(--ease-ui);
}

.blog-list__state-dot {
  width: 0.5em;
  height: 0.5em;
  border-radius: 50%;
  background: var(--color-black);
  transition: background 0.3s var(--ease-ui);
}

.blog-list__state-btn:hover {
  background: var(--color-blue);
  color: var(--color-white);
}

.blog-list__state-btn:hover .blog-list__state-dot {
  background: var(--color-white);
}

@media (max-width: 812px) {
  .blog-row {
    grid-template-columns: 1fr;
    row-gap: 0.5em;
    padding: 1.5em 0;
  }

  .blog-row__date,
  .blog-row__main,
  .blog-row__meta {
    grid-column: 1 / -1;
  }

  .blog-row__meta {
    justify-content: flex-start;
  }

  .blog-row__arrow {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .blog-row__title,
  .blog-row__arrow,
  .blog-list__state-btn,
  .blog-list__state-dot {
    transition: none;
  }
}
</style>
