<script setup lang="ts">
/**
 * FeaturedBlog — Content-Focused v9.0 + Stripe Motion
 *
 * Stripe-level entrance choreography:
 * - GSAP sectionChoreography: label → title → featured → list items → CTA
 * - Stripe hover micro-interactions
 */
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useBlogStore } from '@/stores/useBlogStore'
import { useStripeScrollAnimation } from '@/composables/useStripeScrollAnimation'
import CTA from '@/components/ui/CTA.vue'

const router = useRouter()
const blogStore = useBlogStore()

const sectionRef = ref<HTMLElement | null>(null)
const contentRef = ref<HTMLElement | null>(null)

// Stripe-level GSAP scroll animation system
const { sectionChoreography, cleanup } = useStripeScrollAnimation()

const featuredArticle = computed(() =>
  blogStore.recentPosts?.[0] ?? null
)

const timelinePosts = computed(() =>
  blogStore.recentPosts?.slice(1, 4) ?? []
)

const hasPosts = computed(() => blogStore.recentPosts && blogStore.recentPosts.length > 0)

const formatDate = (dateStr: string) => {
  if (!dateStr) return ''
  const date = new Date(dateStr)
  const month = date.toLocaleDateString('zh-CN', { month: 'short' })
  const day = date.getDate()
  return `${month} ${day}`
}

const formatReadTime = (minutes: number | undefined) => {
  if (!minutes) return ''
  return `${minutes} min read`
}

const handlePostClick = (post: { id: string }) => {
  router.push(`/blog/${post.id}`)
}

const handleViewAll = () => {
  router.push('/blog')
}

// ── Initialize blog data synchronously (from static blog-meta.json) ──
blogStore.loadPosts()

onMounted(() => {
  // GSAP choreographed entrance: label → title → cards → CTA
  sectionChoreography({
    sectionRef,
    titleSelector: '.fb__title',
    subtitleSelector: '.fb__label',
    cardSelector: '.fb__featured, .fb__item',
    ctaSelector: '.fb__cta',
    entrance: {
      start: 'top 85%',
      duration: 0.8,
      ease: 'power3.out',
      stagger: 0.1,
      yOffset: 40,
    },
  })
})

onUnmounted(() => {
  cleanup()
})
</script>

<template>
  <!-- v4 体系扩展：LATEST WRITING display + 最新文章声明句，
       去时间线/光晕/Editor's Pick 假徽章，发丝线行列表。 -->
  <section ref="sectionRef" class="fb">
    <div class="fb__container">
      <div class="fb__header">
        <h2 class="fb__display fb__label">
          <span class="fb__display-line"><span>Latest</span></span>
          <span class="fb__display-line"><span>Writing</span></span>
        </h2>
        <p class="fb__title">最新文章</p>
      </div>

      <div v-if="blogStore.loading" class="fb__loading">
        <div class="fb__spinner" />
        <p class="fb__loading-text">加载文章中...</p>
      </div>

      <div v-else-if="blogStore.error" class="fb__error">
        <p class="fb__error-text">{{ blogStore.error }}</p>
        <button class="fb__retry" @click="blogStore.loadPosts()">重试</button>
      </div>

      <div v-else-if="hasPosts" ref="contentRef" class="fb__content">
        <!-- Featured Article -->
        <div
v-if="featuredArticle" class="fb__featured"
          @click="handlePostClick(featuredArticle)">
          <div class="fb__featured__meta">
            <span v-if="featuredArticle.category" class="fb__featured__category">
              {{ featuredArticle.category }}
            </span>
            <span class="fb__featured__date">{{ formatDate(featuredArticle.publishedAt) }}</span>
            <span v-if="featuredArticle.readTime" class="fb__featured__read-time">
              {{ formatReadTime(featuredArticle.readTime) }}
            </span>
          </div>
          <h3 class="fb__featured__title">{{ featuredArticle.title }}</h3>
          <p v-if="featuredArticle.excerpt" class="fb__featured__excerpt">
            {{ featuredArticle.excerpt }}
          </p>
          <div class="fb__featured__action">
            <span>阅读全文</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </div>
        </div>

        <!-- Visual Breath -->
        <div v-if="timelinePosts.length > 0" class="fb__breath" />

        <!-- Reading Flow List -->
        <div v-if="timelinePosts.length > 0" class="fb__list">
          <div
v-for="post of timelinePosts" :key="post.id" class="fb__item"
            @click="handlePostClick(post)">
            <div class="fb__item__progress">
              <span class="fb__item__progress-dot" />
            </div>
            <div class="fb__item__accent-bar" />
            <div class="fb__item__content">
              <div class="fb__item__meta">
                <span class="fb__item__date">{{ formatDate(post.publishedAt) }}</span>
                <span v-if="post.readTime" class="fb__item__read-time">
                  {{ formatReadTime(post.readTime) }}
                </span>
              </div>
              <h4 class="fb__item__title">{{ post.title }}</h4>
              <p v-if="post.excerpt" class="fb__item__excerpt">{{ post.excerpt }}</p>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="fb__empty">
        <p class="fb__empty-text">暂无文章</p>
      </div>

      <!-- CTA -->
      <div v-if="hasPosts" class="fb__cta">
        <CTA href="/blog" variant="lusion" label="查看全部文章" @click="handleViewAll">查看全部文章</CTA>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* v4 体系：offWhite 平涂、12 列贴边、display 8vw + 声明句右下；
   精选文白面无边框无阴影，列表发丝线行（日期 .9vw / 标题大字）。 */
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

.fb__title {
  margin: 1em 0 0;
  font-size: clamp(1.25rem, 2.5vw, 3rem);
  font-weight: 500;
  line-height: 1.1;
}

@media (min-width: 1024px) {
  .fb__title {
    position: absolute;
    right: 0;
    bottom: 0;
    margin: 0;
  }
}

.fb__content {
  grid-column: 1 / span 12;
  margin-top: 8vh;
  font-size: clamp(.875rem, 1vw, 2rem);
}

/* 精选文：纯白浮起面（体系唯一卡面形态），无边框无阴影 */
.fb__featured {
  position: relative;
  background: var(--color-white);
  border-radius: var(--global-border-radius);
  cursor: pointer;
  padding: 2.5em;
  display: flex;
  flex-direction: column;
  gap: 1em;
}

.fb__featured__meta {
  display: flex;
  align-items: center;
  gap: 1.2em;
  font-size: max(.9vw, .75rem);
  text-transform: uppercase;
  color: rgba(0, 0, 0, .55);
}

.fb__featured__category {
  font-weight: 500;
  color: var(--color-black);
}

.fb__featured__title {
  margin: 0;
  max-width: 22em;
  font-size: clamp(1.75rem, 3vw, 3.5rem);
  font-weight: 500;
  line-height: 1.12;
  letter-spacing: -.01em;
}

.fb__featured__excerpt {
  margin: 0;
  max-width: 44em;
  font-size: clamp(.9375rem, 1.1vw, 1.375rem);
  line-height: 1.5;
  color: rgba(0, 0, 0, .7);
}

.fb__featured__action {
  display: inline-flex;
  align-items: center;
  gap: .5em;
  font-size: max(.9vw, .8125rem);
  font-weight: 500;
  text-transform: uppercase;
  transition: color .3s var(--ease-ui), gap .3s var(--ease-ui);
}

.fb__featured:hover .fb__featured__action {
  color: var(--color-blue);
  gap: .9em;
}

.fb__breath {
  height: 3.5em;
}

/* 列表：发丝线分隔行，hover 标题变蓝（蓝只做交互态） */
.fb__item {
  position: relative;
  padding: 1.8em 0;
  border-top: 1px solid rgba(0, 0, 0, .14);
  cursor: pointer;
}

.fb__item:last-child {
  border-bottom: 1px solid rgba(0, 0, 0, .14);
}

.fb__item__progress,
.fb__item__accent-bar {
  display: none;
}

.fb__item__meta {
  display: flex;
  gap: 1.2em;
  font-size: max(.9vw, .75rem);
  text-transform: uppercase;
  color: rgba(0, 0, 0, .55);
  margin-bottom: .8em;
}

.fb__item__title {
  margin: 0;
  max-width: 30em;
  font-size: clamp(1.375rem, 2vw, 2.5rem);
  font-weight: 500;
  line-height: 1.18;
  letter-spacing: -.01em;
  transition: color .3s var(--ease-ui);
}

.fb__item:hover .fb__item__title {
  color: var(--color-blue);
}

.fb__item__excerpt {
  margin: .6em 0 0;
  max-width: 52em;
  font-size: clamp(.9375rem, 1.05vw, 1.25rem);
  line-height: 1.5;
  color: rgba(0, 0, 0, .7);
}

.fb__loading,
.fb__error,
.fb__empty {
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

.fb__loading-text,
.fb__error-text,
.fb__empty-text {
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

.fb__cta {
  grid-column: 1 / span 12;
  margin-top: 4em;
}

@media (max-width: 812px) {
  .fb__container {
    padding-left: 25px;
    padding-right: 25px;
  }

  .fb__featured {
    padding: 1.5em;
  }
}

@media (prefers-reduced-motion: reduce) {
  .fb__spinner {
    animation-duration: 0.01ms !important;
  }

  .fb__featured__action,
  .fb__item__title {
    transition: none;
  }

  .fb__label,
  .fb__title,
  .fb__featured,
  .fb__item,
  .fb__cta {
    opacity: 1 !important;
    transform: none !important;
    filter: none !important;
  }
}
</style>