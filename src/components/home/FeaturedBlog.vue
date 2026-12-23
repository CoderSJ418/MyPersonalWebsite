<script setup lang="ts">
/**
 * FeaturedBlog — v6 编辑式索引。
 *
 * 最近 5 篇全部以发丝线索引行展示（编号 / 日期 / 标题 / 摘要 / 阅读时长），
 * 第一篇标题放大一级立层级，不再套白卡、不再静默丢弃第 5 篇。
 * 标题与摘要沿用 blog-meta 已人话化的文案，本组件不改写。
 */
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useBlogStore } from '@/stores/useBlogStore'
import { useStripeScrollAnimation } from '@/composables/useStripeScrollAnimation'
import CTA from '@/components/ui/CTA.vue'

const router = useRouter()
const blogStore = useBlogStore()

const sectionRef = ref<HTMLElement | null>(null)

const { sectionChoreography, cleanup } = useStripeScrollAnimation()

/** recentPosts 已截取最近 5 篇，这里全量展示，不再二次截断。 */
const posts = computed(() => blogStore.recentPosts ?? [])
const hasPosts = computed(() => posts.value.length > 0)

const formatDate = (dateStr: string) => {
  if (!dateStr) return ''
  const date = new Date(dateStr)
  if (Number.isNaN(date.getTime())) return ''
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}.${month}.${day}`
}

const formatReadTime = (minutes: number | undefined) => {
  if (!minutes) return ''
  return `约 ${minutes} 分钟`
}

const handlePostClick = (event: MouseEvent, post: { id: string }) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
  event.preventDefault()
  void router.push(`/blog/${post.id}`)
}

const handleViewAll = () => {
  void router.push('/blog')
}

// 文章数据来自静态 blog-meta.json，同步载入即可。
blogStore.loadPosts()

onMounted(() => {
  sectionChoreography({
    sectionRef,
    titleSelector: '.fb__title',
    subtitleSelector: '.fb__label',
    cardSelector: '.fb__item',
    ctaSelector: '.fb__cta',
    entrance: {
      start: 'top 85%',
      duration: 0.8,
      ease: 'power3.out',
      stagger: 0.08,
      yOffset: 32,
    },
  })
})

onUnmounted(() => {
  cleanup()
})
</script>

<template>
  <!-- v6：LATEST WRITING display + 一句真话声明，下接编辑式索引行。 -->
  <section ref="sectionRef" class="fb">
    <div class="fb__container">
      <div class="fb__header">
        <h2 class="fb__display fb__label">
          <span class="fb__display-line"><span>Latest</span></span>
          <span class="fb__display-line"><span>Writing</span></span>
        </h2>
        <p class="fb__title">最近写的几篇，都是做站和做项目时的复盘。</p>
      </div>

      <div v-if="blogStore.loading" class="fb__state">
        <div class="fb__spinner" />
        <p class="fb__state-text">文章加载中…</p>
      </div>

      <div v-else-if="blogStore.error" class="fb__state">
        <p class="fb__state-text">{{ blogStore.error }}</p>
        <button class="fb__retry" @click="blogStore.loadPosts()">重试</button>
      </div>

      <ol v-else-if="hasPosts" class="fb__list">
        <li v-for="(post, index) in posts" :key="post.id" class="fb__item">
          <a
            class="fb__row"
            :class="{ 'fb__row--lead': index === 0 }"
            :href="`/blog/${post.id}`"
            @click="handlePostClick($event, post)"
          >
            <span class="fb__index" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
            <span class="fb__meta">
              <span v-if="post.category" class="fb__category">{{ post.category }}</span>
              <span>{{ formatDate(post.publishedAt) }}</span>
              <span v-if="post.readTime">{{ formatReadTime(post.readTime) }}</span>
            </span>
            <span class="fb__body">
              <span class="fb__post-title">{{ post.title }}</span>
              <span v-if="post.excerpt" class="fb__excerpt">{{ post.excerpt }}</span>
            </span>
            <span class="fb__arrow" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M7 17L17 7M17 7H7M17 7V17" />
              </svg>
            </span>
          </a>
        </li>
      </ol>

      <div v-else class="fb__state">
        <p class="fb__state-text">还没有文章。</p>
      </div>

      <div v-if="hasPosts" class="fb__cta">
        <CTA href="/blog" variant="lusion" label="看全部文章" @click="handleViewAll">看全部文章</CTA>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* v6 体系：offWhite 平涂、12 列贴边、display 8vw + 声明句右下；
   索引行发丝线分隔，蓝只做 hover 交互态，无白卡无阴影。 */
.fb {
  position: relative;
  background: var(--color-off-white);
  color: var(--color-black);
}

.fb__container {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  column-gap: var(--grid-gap);
  padding: var(--base-padding-y) var(--base-padding-x);
}

.fb__header {
  position: relative;
  grid-column: 1 / span 12;
}

.fb__display {
  margin: 0;
  font-size: max(8vw, 2.75rem);
  font-weight: 400;
  line-height: .9;
  letter-spacing: -.02em;
  text-transform: uppercase;
}

.fb__display-line {
  display: block;
  overflow: hidden;
}

.fb__display-line > span {
  display: block;
  margin-left: -.07em;
}

/* 声明句：真句子，右下与 display 底对齐，限宽成两行 */
.fb__title {
  margin: 1em 0 0;
  max-width: 14em;
  font-size: clamp(1.25rem, 2.5vw, 3rem);
  font-weight: 500;
  line-height: 1.18;
}

@media (min-width: 1024px) {
  .fb__title {
    position: absolute;
    right: 0;
    bottom: 0;
    margin: 0;
    text-align: right;
  }
}

.fb__list {
  grid-column: 1 / span 12;
  margin: 7vh 0 0;
  padding: 0;
  list-style: none;
  font-size: clamp(.875rem, 1vw, 2rem);
}

.fb__item {
  border-top: 1px solid rgba(0, 0, 0, .14);
}

.fb__item:last-child {
  border-bottom: 1px solid rgba(0, 0, 0, .14);
}

/* 索引行：编号 / 元信息 / 标题摘要 / 箭头，四列对齐成编辑索引 */
.fb__row {
  display: grid;
  grid-template-columns: 3.5em 11em minmax(0, 1fr) 2em;
  column-gap: 2em;
  align-items: baseline;
  padding: 1.9em 0;
  color: inherit;
  text-decoration: none;
}

.fb__row:focus-visible {
  outline: 2px solid var(--color-blue);
  outline-offset: 4px;
}

.fb__index {
  font-size: max(.9vw, .75rem);
  font-weight: 500;
  color: rgba(0, 0, 0, .4);
}

.fb__meta {
  display: flex;
  flex-direction: column;
  gap: .35em;
  font-size: max(.9vw, .75rem);
  line-height: 1.4;
  color: rgba(0, 0, 0, .55);
}

.fb__category {
  font-weight: 500;
  color: var(--color-black);
}

.fb__body {
  display: flex;
  flex-direction: column;
  gap: .55em;
  min-width: 0;
}

.fb__post-title {
  max-width: 28em;
  font-size: clamp(1.375rem, 2vw, 2.5rem);
  font-weight: 500;
  line-height: 1.18;
  letter-spacing: -.01em;
  transition: color .3s var(--ease-ui);
}

/* 第一篇放大一级，层级来自字号而非盒子 */
.fb__row--lead .fb__post-title {
  font-size: clamp(1.75rem, 3vw, 3.5rem);
  line-height: 1.12;
}

.fb__excerpt {
  max-width: 52em;
  font-size: clamp(.9375rem, 1.05vw, 1.25rem);
  line-height: 1.5;
  color: rgba(0, 0, 0, .7);
}

.fb__arrow {
  justify-self: end;
  color: rgba(0, 0, 0, .4);
  transition: color .3s var(--ease-ui), transform .3s var(--ease-ui);
}

.fb__row:hover .fb__post-title {
  color: var(--color-blue);
}

.fb__row:hover .fb__arrow {
  color: var(--color-blue);
  transform: translate(3px, -3px);
}

.fb__state {
  grid-column: 1 / span 12;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1em;
  padding: 4em 0;
}

.fb__spinner {
  width: 28px;
  height: 28px;
  border: 2.5px solid rgba(0, 0, 0, .14);
  border-top-color: var(--color-black);
  border-radius: 50%;
  animation: fb-spin .8s linear infinite;
}

@keyframes fb-spin {
  to { transform: rotate(360deg); }
}

.fb__state-text {
  margin: 0;
  color: rgba(0, 0, 0, .55);
}

.fb__retry {
  padding: .7em 1.6em;
  font-weight: 500;
  color: var(--color-black);
  background: var(--color-dark-white);
  border: 0;
  border-radius: 6.25em;
  cursor: pointer;
}

/* CTA 紧跟索引行，不再留死间距 */
.fb__cta {
  grid-column: 1 / span 12;
  margin-top: 2.5rem;
}

@media (max-width: 1023px) {
  .fb__row {
    grid-template-columns: 2.5em minmax(0, 1fr) 1.5em;
  }

  .fb__meta {
    grid-column: 2;
    flex-direction: row;
    flex-wrap: wrap;
    gap: .35em 1.2em;
    order: 2;
  }

  .fb__body {
    grid-column: 2;
    order: 1;
  }

  .fb__index {
    grid-row: span 2;
  }

  .fb__arrow {
    grid-row: span 2;
  }
}

@media (max-width: 812px) {
  .fb__container {
    padding-left: 25px;
    padding-right: 25px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .fb__spinner {
    animation-duration: 0.01ms !important;
  }

  .fb__post-title,
  .fb__arrow {
    transition: none;
  }

  .fb__label,
  .fb__title,
  .fb__item,
  .fb__cta {
    opacity: 1 !important;
    transform: none !important;
    filter: none !important;
  }
}
</style>
