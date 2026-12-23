<template>
  <div class="blog-page">
    <SEOHead title="博客" description="做项目时踩过的坑和想清楚的事，写下来备查。" />

    <!-- 首屏：12vw display + 右下副句，12 列贴边（与 Projects 同一体系） -->
    <section class="blog-hero">
      <div class="blog-hero__grid">
        <h1 class="blog-hero__display">Blog</h1>
        <p class="blog-hero__title">博客</p>
        <p class="blog-hero__subtitle">
          做项目时踩过的坑、想清楚的事，写下来备查。没有教程腔，都是我实际用过的做法。
        </p>
      </div>
    </section>

    <!-- 筛选：一排分类胶囊 + 搜索胶囊。标签太多不常驻，
         从文章页带过来的标签以可清除胶囊出现。 -->
    <section class="blog-controls" aria-label="筛选文章">
      <div class="blog-controls__inner">
        <div class="blog-controls__filters" role="group" aria-label="按分类筛选">
          <button
            type="button"
            class="blog-controls__pill"
            :class="{ 'blog-controls__pill--active': !blogStore.selectedCategory }"
            @click="handleCategoryClick(null)"
          >
            全部
          </button>
          <button
            v-for="category in blogStore.allCategories"
            :key="category"
            type="button"
            class="blog-controls__pill"
            :class="{ 'blog-controls__pill--active': blogStore.selectedCategory === category }"
            @click="handleCategoryClick(category)"
          >
            {{ category }}
          </button>
          <button
            v-if="blogStore.selectedTag"
            type="button"
            class="blog-controls__pill blog-controls__pill--active"
            :aria-label="`清除标签筛选 ${blogStore.selectedTag}`"
            @click="handleTagClick(null)"
          >
            #{{ blogStore.selectedTag }}
            <X :size="13" aria-hidden="true" />
          </button>
        </div>

        <div class="blog-controls__search">
          <Search class="blog-controls__search-icon" aria-hidden="true" />
          <input
            v-model="blogStore.searchQuery"
            type="text"
            placeholder="搜文章，比如 INP、Vue、光效"
            aria-label="搜索文章"
            class="blog-controls__search-input"
            @input="handleSearch"
          />
          <button
            v-if="blogStore.searchQuery"
            type="button"
            class="blog-controls__search-clear"
            aria-label="清除搜索"
            @click="clearSearch"
          >
            <X :size="15" aria-hidden="true" />
          </button>
          <span v-if="blogStore.searchQuery" class="blog-controls__search-count">
            {{ blogStore.filteredPosts.length }} 篇
          </span>
        </div>
      </div>
    </section>

    <section class="blog-page__content">
      <BlogList
        :posts="blogStore.paginatedPosts"
        :current-page="blogStore.currentPage"
        :total-pages="blogStore.totalPages"
        :loading="blogStore.loading"
        :error="blogStore.error"
        :items-per-page="blogStore.itemsPerPage"
        @post-click="handlePostClick"
        @tag-click="handleTagClick"
        @category-click="handleCategoryClick"
        @page-change="handlePageChange"
        @retry="blogStore.loadPosts"
        @clear-filters="clearAllFilters"
      />
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useBlogStore } from '@/stores/useBlogStore'
import { Search, X } from 'lucide-vue-next'
import SEOHead from '@/components/common/SEOHead.vue'
import BlogList from '@/components/blog/BlogList.vue'
import type { BlogPost } from '@/types/blog'

const router = useRouter()
const route = useRoute()
const blogStore = useBlogStore()

const handlePostClick = (post: BlogPost) => {
  router.push(`/blog/${post.id}`)
}

const handleTagClick = (tag: string | null) => {
  blogStore.filterByTag(tag)
}

const handleCategoryClick = (category: string | null) => {
  blogStore.filterByCategory(category)
}

const handleSearch = () => {
  blogStore.searchPosts(blogStore.searchQuery)
}

const clearAllFilters = () => {
  blogStore.filterByTag(null)
  blogStore.filterByCategory(null)
  blogStore.searchPosts('')
}

const clearSearch = () => {
  blogStore.searchPosts('')
}

const handlePageChange = (page: number) => {
  blogStore.setPage(page)
}

// ── URL Sync ──
const restoreFiltersFromUrl = () => {
  blogStore.filterByTag(null)
  blogStore.filterByCategory(null)
  blogStore.searchPosts('')
  blogStore.setPage(1)

  const { tag, category, q, page } = route.query
  if (tag && typeof tag === 'string') blogStore.filterByTag(tag)
  if (category && typeof category === 'string') blogStore.filterByCategory(category)
  if (q && typeof q === 'string') blogStore.searchPosts(q)
  if (page && typeof page === 'string') {
    const pageNum = parseInt(page, 10)
    if (!isNaN(pageNum) && pageNum >= 1) blogStore.setPage(pageNum)
  }
}

const syncFiltersToUrl = () => {
  const query: Record<string, string> = {}
  if (blogStore.selectedTag) query.tag = blogStore.selectedTag
  if (blogStore.selectedCategory) query.category = blogStore.selectedCategory
  if (blogStore.searchQuery) query.q = blogStore.searchQuery
  if (blogStore.currentPage > 1) query.page = String(blogStore.currentPage)
  router.replace({ query })
}

watch(
  () => [blogStore.selectedTag, blogStore.selectedCategory, blogStore.searchQuery, blogStore.currentPage],
  () => { syncFiltersToUrl() }
)

// ── Initialize blog data synchronously (from static blog-meta.json) ──
blogStore.loadPosts()
restoreFiltersFromUrl()

onMounted(() => {
  document.title = '博客 - 佘杰'
  window.scrollTo({ top: 0, behavior: 'smooth' })
})
</script>

<style scoped>
.blog-page {
  min-height: 100vh;
  min-height: 100dvh;
  padding-top: var(--us-header-height);
  background: var(--color-off-white);
  color: var(--color-black);
}

.blog-hero__grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  column-gap: var(--grid-gap);
  padding: var(--base-padding-y) var(--base-padding-x);
}

.blog-hero__display {
  grid-column: 1 / span 12;
  margin: 0;
  margin-left: -0.07em;
  font-size: max(12vw, 3.5rem);
  font-weight: 400;
  line-height: 0.9;
  letter-spacing: -0.02em;
  text-transform: uppercase;
}

.blog-hero__title {
  grid-column: 1 / span 6;
  margin: 1em 0 0;
  font-size: clamp(1.25rem, 2.5vw, 3rem);
  font-weight: 500;
  line-height: 1.1;
}

.blog-hero__subtitle {
  grid-column: 8 / span 5;
  align-self: end;
  margin: 1em 0 0;
  max-width: 30em;
  font-size: clamp(1rem, 1.25vw, 1.5rem);
  line-height: 1.5;
  color: rgba(0, 0, 0, 0.7);
}

/* ── 筛选行 ── */
.blog-controls {
  padding: var(--base-padding-y) var(--base-padding-x) 0;
}

.blog-controls__inner {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1em 2em;
}

.blog-controls__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6em;
  flex: 1 1 32em;
}

.blog-controls__pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4em;
  padding: 0.8em 1.5em;
  background: var(--color-dark-white);
  color: var(--color-black);
  font-size: max(0.9vw, 0.8125rem);
  font-weight: 500;
  border: 0;
  border-radius: 6.25em;
  cursor: pointer;
  transition: background 0.3s var(--ease-ui), color 0.3s var(--ease-ui);
}

.blog-controls__pill:hover {
  background: var(--color-white);
}

.blog-controls__pill--active {
  background: var(--color-black);
  color: var(--color-white);
}

.blog-controls__pill--active:hover {
  background: var(--color-blue);
  color: var(--color-white);
}

.blog-controls__search {
  position: relative;
  flex: 0 1 26em;
  min-width: min(100%, 18em);
}

.blog-controls__search-icon {
  position: absolute;
  left: 1.3em;
  top: 50%;
  transform: translateY(-50%);
  width: 1.1em;
  height: 1.1em;
  color: rgba(0, 0, 0, 0.45);
  pointer-events: none;
}

.blog-controls__search-input {
  width: 100%;
  padding: 1em 4.5em 1em 3.1em;
  background: var(--color-white);
  border: 0;
  border-radius: 6.25em;
  font-size: max(0.95vw, 0.9375rem);
  font-weight: 400;
  color: var(--color-black);
  outline: none;
}

.blog-controls__search-input:focus-visible {
  box-shadow: 0 0 0 2px var(--color-blue);
}

.blog-controls__search-input::placeholder {
  color: rgba(0, 0, 0, 0.4);
}

.blog-controls__search-clear {
  position: absolute;
  right: 0.6em;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2em;
  height: 2em;
  background: var(--color-off-white);
  border: 0;
  border-radius: 50%;
  color: rgba(0, 0, 0, 0.6);
  cursor: pointer;
}

.blog-controls__search-clear:hover {
  color: var(--color-blue);
}

.blog-controls__search-count {
  position: absolute;
  right: 3.2em;
  top: 50%;
  transform: translateY(-50%);
  font-size: 0.8125rem;
  color: rgba(0, 0, 0, 0.5);
  font-variant-numeric: tabular-nums;
}

.blog-page__content {
  padding: var(--base-padding-y) var(--base-padding-x) calc(var(--base-padding-y) * 3);
}

@media (max-width: 812px) {
  .blog-hero__grid,
  .blog-controls,
  .blog-page__content {
    padding-left: 25px;
    padding-right: 25px;
  }

  .blog-hero__title,
  .blog-hero__subtitle {
    grid-column: 1 / span 12;
  }
}

@media (prefers-reduced-motion: reduce) {
  .blog-controls__pill {
    transition: none;
  }
}
</style>
