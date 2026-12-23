<script setup lang="ts">
/**
 * DetailNav — 详情页顶部导航组件
 *
 * 职责：
 * - 统一返回按钮样式（BlogDetail/ProjectDetail 共用）
 * - 提供右侧操作区插槽（分享按钮等）
 * - BEM `dn` 前缀，新CSS变量体系，深色模式
 *
 * 设计灵感：
 * - Stripe: 微妙边框 + hover渐变光晕
 * - Josh Comeau: translateX(-2px)返回微动画 + focus-visible
 */

import { ArrowLeft } from 'lucide-vue-next'

interface Props {
  /** 返回按钮文本 */
  backLabel?: string
  /** aria-label */
  backAriaLabel?: string
}

withDefaults(defineProps<Props>(), {
  backLabel: '返回',
  backAriaLabel: '返回列表'
})

const emit = defineEmits<{
  back: []
}>()
</script>

<template>
  <nav class="dn" aria-label="详情页导航">
    <button class="dn__back" :aria-label="backAriaLabel" @click="emit('back')">
      <ArrowLeft :size="18" />
      <span>{{ backLabel }}</span>
    </button>

    <!-- 右侧操作区插槽 -->
    <div class="dn__actions">
      <slot name="actions" />
    </div>
  </nav>
</template>

<style scoped>
/* ===== 导航栏 ===== */
.dn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--us-space-6);
}

@media (min-width: 640px) {
  .dn {
    margin-bottom: var(--us-space-10);
  }
}

/* ===== 返回按钮 ===== */
.dn__back {
  display: inline-flex;
  align-items: center;
  gap: 0.5em;
  min-height: 44px;
  padding: 0.7em 1.4em;
  font-size: 0.9375rem;
  font-weight: 500;
  color: var(--color-black);
  background: var(--color-white);
  border: 0;
  border-radius: 6.25em;
  cursor: pointer;
  transition: background 0.3s var(--ease-ui), color 0.3s var(--ease-ui);
}

.dn__back:hover {
  background: var(--color-blue);
  color: var(--color-white);
}

.dn__back:focus-visible {
  outline: 2px solid var(--color-blue);
  outline-offset: 3px;
}

/* ===== 右侧操作区 ===== */
.dn__actions {
  display: flex;
  align-items: center;
  gap: var(--us-space-2);
}
</style>