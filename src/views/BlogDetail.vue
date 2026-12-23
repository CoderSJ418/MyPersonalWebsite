<template>
  <div class="blog-detail-page">
    <SEOHead
:title="post?.title || '文章详情'" :description="post?.excerpt || ''" type="article"
      :publish-date="post?.publishedAt" :modified-date="post?.updatedAt" :tags="post?.tags"
      :structured-data="post ? blogPostStructuredData(post) : undefined" />
    <!-- 加载状态 -->
    <div v-if="loading" class="blog-detail-page__loading">
      <div class="skeleton skeleton--header"></div>
      <div class="skeleton skeleton--content"></div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="blog-detail-page__state">
      <p class="blog-detail-page__state-code" aria-hidden="true">404</p>
      <h2 class="blog-detail-page__state-title">这篇文章没打开。</h2>
      <p class="blog-detail-page__state-message">可能已经删了，或者链接写错了。</p>
      <button class="blog-detail-page__state-button" @click="$router.push({ name: 'Blog' })">
        <span class="blog-detail-page__state-dot" aria-hidden="true"></span>
        回博客看看别的
      </button>
    </div>

    <!-- 文章未找到 -->
    <div v-else-if="!post" class="blog-detail-page__state">
      <p class="blog-detail-page__state-code" aria-hidden="true">404</p>
      <h2 class="blog-detail-page__state-title">这篇文章不存在。</h2>
      <p class="blog-detail-page__state-message">可能已经删了，或者链接写错了。</p>
      <button class="blog-detail-page__state-button" @click="$router.push({ name: 'Blog' })">
        <span class="blog-detail-page__state-dot" aria-hidden="true"></span>
        回博客看看别的
      </button>
    </div>

    <!-- 文章内容 -->
    <BlogDetail v-else :post="post" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useBlogStore } from '@/stores/useBlogStore'
import BlogDetail from '@/components/blog/BlogDetail.vue'
import SEOHead from '@/components/common/SEOHead.vue'
import { blogPostStructuredData } from '@/utils/structuredData'

const route = useRoute()
const blogStore = useBlogStore()

// Ensure metadata is loaded (sync, instant from blog-meta.json)
if (blogStore.posts.length === 0) {
  blogStore.loadPosts()
}

const loading = ref(false)
const error = ref<string | null>(null)

// Get post metadata from store (instant — from static index)
const post = computed(() => blogStore.getPostById(route.params.id as string))

// 加载文章完整内容（异步 — 按需加载单篇 .md）
const loadPost = async () => {
  try {
    loading.value = true
    error.value = null
    const postId = route.params.id as string

    // Load full content for this post
    const loadedPost = await blogStore.loadSinglePost(postId)
    if (!loadedPost) {
      error.value = '文章未找到'
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Failed to load post'
  } finally {
    loading.value = false
  }
}

// 监听路由参数变化（immediate: true 已处理首次加载，无需 onMounted 重复调用）
watch(
  () => route.params.id,
  () => {
    loadPost()
  },
  { immediate: true }
)
</script>

<style scoped>
.blog-detail-page {
  min-height: 100vh;
  min-height: 100dvh;
  padding-top: var(--us-header-height);
  background: var(--color-off-white);
  color: var(--color-black);
}

.blog-detail-page__loading {
  padding: var(--base-padding-y) var(--base-padding-x);
}

.skeleton {
  background: var(--color-dark-white);
  animation: skeleton-loading 1.5s ease-in-out infinite;
  border-radius: 1.25rem;
}

.skeleton--header {
  height: 200px;
  margin-bottom: 2rem;
}

.skeleton--content {
  height: 400px;
  max-width: 46rem;
}

@keyframes skeleton-loading {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0.55;
  }
}

/* 404 / 错误：display 大字 + 胶囊，与全站 404 同一形态 */
.blog-detail-page__state {
  padding: calc(var(--base-padding-y) * 2) var(--base-padding-x) 12vh;
}

.blog-detail-page__state-code {
  margin: 0 0 0.1em;
  margin-left: -0.05em;
  font-size: max(12vw, 4rem);
  font-weight: 400;
  line-height: 0.9;
  letter-spacing: -0.02em;
}

.blog-detail-page__state-title {
  margin: 0 0 0.3em;
  font-size: clamp(1.5rem, 2.5vw, 2.5rem);
  font-weight: 500;
  line-height: 1.2;
}

.blog-detail-page__state-message {
  margin: 0 0 1.8em;
  font-size: clamp(1rem, 1.1vw, 1.25rem);
  color: rgba(0, 0, 0, 0.65);
}

.blog-detail-page__state-button {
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

.blog-detail-page__state-dot {
  width: 0.5em;
  height: 0.5em;
  border-radius: 50%;
  background: var(--color-black);
  transition: background 0.3s var(--ease-ui);
}

.blog-detail-page__state-button:hover {
  background: var(--color-blue);
  color: var(--color-white);
}

.blog-detail-page__state-button:hover .blog-detail-page__state-dot {
  background: var(--color-white);
}

@media (max-width: 812px) {
  .blog-detail-page__loading,
  .blog-detail-page__state {
    padding-left: 25px;
    padding-right: 25px;
  }
}
</style>
