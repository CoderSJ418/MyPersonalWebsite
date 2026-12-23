<script setup lang="ts">
/**
 * DetailLayout — 详情页通用布局容器
 *
 * 职责：
 * - 统一详情页 max-width 居中 + padding
 * - 提供 ReadingProgress 插槽
 * - 统一 loading / error / not-found 三种状态
 * - 单一亮色视觉模式
 *
 * 设计灵感：
 * - Stripe: 极简边框 + 微妙光影
 * - Apple: 大量留白 + 排版韵律
 * - Josh Comeau: 交互愉悦 + 微动画
 */

interface Props {
  /** 加载中状态 */
  loading?: boolean
  /** 错误信息 */
  error?: string | null
  /** 是否未找到 */
  notFound?: boolean
  /** 未找到提示文本 */
  notFoundText?: string
}

withDefaults(defineProps<Props>(), {
  loading: false,
  error: null,
  notFound: false,
  notFoundText: '内容不存在'
})

const emit = defineEmits<{
  back: []
  retry: []
}>()
</script>

<template>
  <div class="dl">
    <!-- 阅读进度条插槽 -->
    <slot name="progress" />

    <!-- 加载状态 -->
    <div v-if="loading" class="dl__loading">
      <div class="dl__skeleton-cover" />
      <div class="dl__skeleton-body">
        <div class="dl__skeleton-title" />
        <div class="dl__skeleton-line" />
        <div class="dl__skeleton-line dl__skeleton-line--short" />
        <div class="dl__skeleton-block" />
      </div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="dl__state">
      <div class="dl__state-icon">
        <svg
width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"
          stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
      </div>
      <p class="dl__state-text">{{ error }}</p>
      <button class="dl__state-btn" @click="emit('retry')">
        <span class="dl__state-dot" aria-hidden="true"></span>
        再试一次
      </button>
    </div>

    <!-- 未找到状态：display 大字 + 胶囊，与全站 404 同一形态 -->
    <div v-else-if="notFound" class="dl__state">
      <p class="dl__state-code" aria-hidden="true">404</p>
      <p class="dl__state-text">{{ notFoundText }}</p>
      <button class="dl__state-btn" @click="emit('back')">
        <span class="dl__state-dot" aria-hidden="true"></span>
        返回列表
      </button>
    </div>

    <!-- 正常内容 -->
    <template v-else>
      <slot />
    </template>
  </div>
</template>

<style scoped>
/* ===== 根容器 ===== */
.dl {
  padding: var(--base-padding-y) var(--base-padding-x) calc(var(--base-padding-y) * 2);
}

@media (max-width: 812px) {
  .dl {
    padding-left: 25px;
    padding-right: 25px;
  }
}

/* ===== 加载骨架屏 ===== */
.dl__loading {
  padding: var(--us-space-8) 0;
}

.dl__skeleton-cover {
  width: 100%;
  height: 200px;
  background: var(--us-surface-hover);
  border-radius: var(--radius-lg, 0.75rem);
  margin-bottom: var(--us-space-10);
  opacity: 0.6;
}

@media (min-width: 768px) {
  .dl__skeleton-cover {
    height: 360px;
    border-radius: var(--radius-xl, 1rem);
  }
}

.dl__skeleton-body {
  max-width: 46rem;
}

.dl__skeleton-title {
  width: 65%;
  height: 2.5rem;
  background: var(--us-surface-hover);
  border-radius: var(--radius-md, 0.375rem);
  margin-bottom: var(--us-space-5);
  opacity: 0.6;
}

.dl__skeleton-line {
  width: 100%;
  height: 1rem;
  background: var(--us-surface-hover);
  border-radius: var(--radius-md, 0.375rem);
  margin-bottom: var(--us-space-3);
  opacity: 0.6;
}

.dl__skeleton-line--short {
  width: 45%;
}

.dl__skeleton-block {
  width: 100%;
  height: 200px;
  background: var(--us-surface-hover);
  border-radius: var(--radius-lg, 0.75rem);
  margin-top: var(--us-space-8);
  opacity: 0.6;
}

/* ===== 空态/错误状态 ===== */
.dl__state {
  padding: 6vh 0 10vh;
}

.dl__state-icon {
  display: none;
}

.dl__state-code {
  margin: 0 0 0.1em;
  margin-left: -0.05em;
  font-size: max(12vw, 4rem);
  font-weight: 400;
  line-height: 0.9;
  letter-spacing: -0.02em;
  color: var(--us-text-primary);
}

.dl__state-text {
  margin: 0 0 1.6em;
  font-size: clamp(1.25rem, 2vw, 2rem);
  font-weight: 400;
  line-height: 1.4;
  color: var(--us-text-secondary);
}

.dl__state-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.55em;
  padding: 0.9em 1.6em;
  font-size: 0.9375rem;
  font-weight: 500;
  color: var(--color-black);
  background: var(--color-white);
  border: 0;
  border-radius: 6.25em;
  cursor: pointer;
  transition: background 0.3s var(--ease-ui), color 0.3s var(--ease-ui);
}

.dl__state-dot {
  width: 0.5em;
  height: 0.5em;
  border-radius: 50%;
  background: var(--color-black);
  transition: background 0.3s var(--ease-ui);
}

.dl__state-btn:hover {
  background: var(--color-blue);
  color: var(--color-white);
}

.dl__state-btn:hover .dl__state-dot {
  background: var(--color-white);
}

.dl__state-btn:focus-visible {
  outline: 2px solid var(--color-blue);
  outline-offset: 3px;
}
</style>
