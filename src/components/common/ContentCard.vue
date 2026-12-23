<script setup lang="ts">
/**
 * ContentCard — Unified Visual System v6.0
 *
 * Migrated from --vs- tokens to --us- unified system tokens.
 * All visual properties now reference unified-system.css tokens.
 *
 * Retained Interactions:
 * 1. Card = 有体积的物体 (rgba + blur + border)
 * 2. 3D Tilt Effect — rotateX/rotateY 鼠标驱动
 * 3. Border Glow — accent 色边框光晕
 * 4. Shadow Expansion — hover 时 shadow 扩散
 *
 * Token 依赖: --us-surface, --us-border, --us-depth-*,
 *   --us-text-primary/secondary/tertiary, --us-accent,
 *   --us-duration-*, --us-easing
 */

interface Metric {
  label: string
  value: string
}

interface Props {
  /** 卡片变体：blog 或 project */
  variant?: 'blog' | 'project'
  /** 博客布局模式：card(精选大卡) / feed(分割线列表) */
  layout?: 'card' | 'feed'
  /** 封面图URL */
  coverImage?: string
  /** 封面图alt文本 */
  coverAlt?: string
  /** 标题 */
  title: string
  /** 描述/摘要 */
  description?: string
  /** 标签列表 */
  tags?: string[]
  /** 最大显示标签数 */
  maxTags?: number
  /** 是否精选/置顶 */
  featured?: boolean

  // Blog 专属
  category?: string
  date?: string
  readTime?: number

  // Project 专属
  year?: string
  linkUrl?: string
  linkLabel?: string
  /** Impact metrics — 视觉权重最高 */
  metrics?: Metric[]
  /** 卡片链接地址 — 用于语义化 a 标签导航 */
  href?: string
}

interface Emits {
  (e: 'click'): void
  (e: 'tag-click', tag: string): void
  (e: 'category-click', category: string): void
}

const props = withDefaults(defineProps<Props>(), {
  variant: 'blog',
  layout: 'card',
  coverImage: '',
  coverAlt: '',
  description: '',
  tags: () => [],
  maxTags: 3,
  featured: false,
  category: '',
  date: '',
  readTime: 0,
  year: '',
  linkUrl: '',
  linkLabel: '打开站点',
  metrics: () => [],
  href: ''
})

const emit = defineEmits<Emits>()

const handleClick = (event: MouseEvent) => {
  // 当 href 存在时阻止默认导航，由父组件通过 @click + router.push 处理 SPA 路由
  if (props.href) {
    event.preventDefault()
  }
  emit('click')
}
const handleTagClick = (tag: string) => {
  emit('tag-click', tag)
}
const handleCategoryClick = () => {
  emit('category-click', props.category)
}

const formatShortDate = (dateStr: string): string => {
  if (!dateStr) return ''
  try {
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return dateStr
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
  } catch {
    return dateStr
  }
}

import { ref } from 'vue'
import SafeImage from './SafeImage.vue'

// ── Unified Visual System v6.0 — no legacy data-surface/data-magnetic ──
// 3D tilt and hover effects driven by CSS transitions only
const cardRef = ref<HTMLElement | null>(null)

</script>

<template>
  <!-- ===== PROJECT VARIANT — Solid Card + Visual Focus ===== -->
  <a
    v-if="variant === 'project'"
    ref="cardRef"
    class="pc"
    :href="href || undefined"
    @click="handleClick"
  >
    <div v-if="coverImage" class="pc__cover">
      <SafeImage
        :src="coverImage"
        :alt="coverAlt || title"
        image-class="pc__cover-img"
        object-fit="contain"
      />
    </div>

    <!-- Content -->
    <div class="pc__content">
      <!-- Impact Metrics — floating badges -->
      <div v-if="metrics.length > 0" class="pc__metrics">
        <div v-for="m in metrics.slice(0, 3)" :key="m.label" class="pc__metric">
          <span class="pc__metric-value">{{ m.value }}</span>
          <span class="pc__metric-label">{{ m.label }}</span>
        </div>
      </div>

      <!-- v4 体系：.9vw 标签行 → 大标题（图外下方） -->
      <p v-if="category" class="pc__category">{{ category }}</p>
      <h3 class="pc__title">{{ title }}</h3>

      <!-- Description — secondary fade -->
      <p v-if="description" class="pc__desc">{{ description }}</p>

      <!-- Footer: Tags pill system + Link -->
      <div class="pc__footer">
        <div v-if="tags.length > 0" class="pc__tags">
          <span
            v-for="tag in tags.slice(0, maxTags)"
            :key="tag"
            class="pc__tag"
            @click.stop="handleTagClick(tag)"
            >{{ tag }}</span
          >
          <span v-if="tags.length > maxTags" class="pc__tag pc__tag--more"
            >+{{ tags.length - maxTags }}</span
          >
        </div>

        <a
          v-if="linkUrl"
          :href="linkUrl"
          class="pc__link"
          target="_blank"
          rel="noopener noreferrer"
          @click.stop
        >
          {{ linkLabel }}
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <path d="M7 17L17 7M17 7H7M17 7v10" />
          </svg>
        </a>
      </div>
    </div>
  </a>
  <!-- ===== BLOG VARIANT — CARD mode (featured) ===== -->
  <a
    v-else-if="variant === 'blog' && layout === 'card'"
    class="bc"
    :class="featured ? 'bc--featured' : 'bc--standard'"
    :href="href || undefined"
    @click="handleClick"
  >
    <!-- 封面图 -->
    <div v-if="coverImage" class="bc__cover">
      <SafeImage
        :src="coverImage"
        :alt="coverAlt || title"
        image-class="bc__cover-img"
        object-fit="cover"
      />
    </div>

    <!-- 内容区 -->
    <div class="bc__body">
      <!-- Meta: category · date · readTime -->
      <div v-if="category || date || readTime" class="bc__meta">
        <button
          v-if="category"
          type="button"
          class="bc__category"
          @click.stop="handleCategoryClick"
        >
          {{ category }}
        </button>
        <span v-if="category && (date || readTime)" class="bc__dot">·</span>
        <time v-if="date" :datetime="date" class="bc__date">{{ formatShortDate(date) }}</time>
        <span v-if="date && readTime" class="bc__dot">·</span>
        <span v-if="readTime" class="bc__read-time">{{ readTime }} 分钟</span>
      </div>

      <!-- Title -->
      <h3 class="bc__title">{{ title }}</h3>

      <!-- Excerpt -->
      <p v-if="description" class="bc__excerpt">{{ description }}</p>

      <!-- Footer: Tags + Arrow -->
      <div class="bc__footer">
        <div v-if="tags.length > 0" class="bc__tags">
          <span
            v-for="tag in tags.slice(0, maxTags)"
            :key="tag"
            class="bc__tag"
            @click.stop="handleTagClick(tag)"
          >
            {{ tag }}
          </span>
        </div>
        <span class="bc__arrow" aria-hidden="true">
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
          >
            <path d="M3 8h10M9 4l4 4-4 4" />
          </svg>
        </span>
      </div>
    </div>
  </a>
  <!-- ===== BLOG VARIANT — FEED mode (divider-line thought flow) ===== -->
  <a v-else class="bf" :href="href || undefined" @click="handleClick">
    <div class="bf__inner">
      <h3 class="bf__title">{{ title }}</h3>
      <p v-if="description" class="bf__insight">{{ description }}</p>
      <div class="bf__meta">
        <span v-if="category" class="bf__category">{{ category }}</span>
        <span v-if="category && date" class="bf__dot">·</span>
        <time v-if="date" :datetime="date" class="bf__date">{{ formatShortDate(date) }}</time>
        <span v-if="date && readTime" class="bf__dot">·</span>
        <span v-if="readTime" class="bf__read-time">{{ readTime }} 分钟</span>
      </div>
    </div>
    <span class="bf__arrow" aria-hidden="true">
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
      >
        <path d="M3 8h10M9 4l4 4-4 4" />
      </svg>
    </span>
  </a>
</template>

<style scoped>
/* ============================================================
   ContentCard — Unified Visual System v6.0
   ============================================================
   Migrated from --vs- tokens to --us- unified system tokens.
   
   Retained Interactions:
   - Card = 有体积的物体 (rgba + blur + border)
   - Border Glow: accent 色边框光晕
   - Shadow Expansion: hover 时 shadow 扩散
   ============================================================ */

/* ===== PROJECT CARD (pc) — v4 体系无盒卡（图八）=====
   图即卡面（radius20、1.54:1）→ .9vw 标签 → 大标题 → 说明 → 标签行；
   无卡片盒、无边框阴影、无顶部/左侧彩色细线。 */
.pc {
  position: relative;
  display: flex;
  flex-direction: column;
  text-decoration: none;
  color: inherit;
  background: transparent;
  font-size: clamp(.875rem, 1vw, 2rem);
}

.pc:focus-visible {
  outline: 2px solid var(--color-blue);
  outline-offset: 4px;
}

.pc__cover {
  position: relative;
  aspect-ratio: 1.54 / 1;
  overflow: hidden;
  border-radius: var(--global-border-radius);
  background: #f8fafc;
}

.pc__cover :deep(.image-wrapper),
.pc__cover :deep(.pc__cover-img) {
  width: 100%;
  height: 100%;
}

.pc__cover :deep(.pc__cover-img) {
  object-fit: contain;
  transition: transform .5s var(--ease-lusion);
}

.pc:hover .pc__cover :deep(.pc__cover-img) {
  transform: scale(1.03);
}

.pc__content {
  display: flex;
  flex-direction: column;
  gap: .6em;
  flex: 1;
  padding: 0;
}

.pc__metrics {
  display: flex;
  gap: 2em;
  flex-wrap: wrap;
  margin-top: 1.2em;
}

.pc__metric {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  gap: .2em;
}

.pc__metric-value {
  font-size: clamp(1.5rem, 2vw, 2.5rem);
  font-weight: 500;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.pc__metric-label {
  font-size: max(.8vw, .75rem);
  color: rgba(0, 0, 0, .55);
}

.pc__category {
  margin: 1.5em 0 0;
  font-size: max(.9vw, .75rem);
  font-weight: 400;
  line-height: 1.4;
  text-transform: uppercase;
  color: var(--color-black);
}

.pc__title {
  margin: 0;
  margin-left: -.04em;
  font-size: clamp(1.625rem, 2.6vw, 3.25rem);
  font-weight: 500;
  line-height: 1.08;
  letter-spacing: -.01em;
  transition: color .3s var(--ease-ui);
}

.pc:hover .pc__title {
  color: var(--color-blue);
}

.pc__desc {
  margin: 0;
  max-width: 36em;
  font-size: clamp(.9375rem, 1.05vw, 1.25rem);
  line-height: 1.5;
  color: rgba(0, 0, 0, .7);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.pc__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1em;
  margin-top: auto;
  padding-top: .8em;
}

.pc__tags {
  display: flex;
  flex-wrap: wrap;
  gap: .5em 1.2em;
}

.pc__tag {
  font-size: max(.85vw, .75rem);
  font-weight: 500;
  text-transform: uppercase;
  color: rgba(0, 0, 0, .55);
  cursor: pointer;
  transition: color .3s var(--ease-ui);
}

.pc__tag:hover {
  color: var(--color-blue);
}

.pc__tag--more {
  cursor: default;
}

.pc__link {
  display: inline-flex;
  align-items: center;
  gap: .4em;
  font-size: max(.9vw, .8125rem);
  font-weight: 500;
  text-transform: uppercase;
  color: var(--color-black);
  text-decoration: none;
  flex-shrink: 0;
  transition: color .3s var(--ease-ui);
}

.pc__link:hover {
  color: var(--color-blue);
}

@media (prefers-reduced-motion: reduce) {
  .pc__cover :deep(.pc__cover-img),
  .pc__title,
  .pc__tag,
  .pc__link {
    transition: none;
  }

  .pc:hover .pc__cover :deep(.pc__cover-img) {
    transform: none;
  }
}

/* ===== BLOG CARD (bc) — 无盒：封面即卡面，文字在图外下方 ===== */
.bc {
  position: relative;
  display: block;
  text-decoration: none;
  color: inherit;
  background: transparent;
}

.bc:focus-visible {
  outline: 2px solid var(--color-blue);
  outline-offset: 4px;
}

.bc__cover {
  position: relative;
  overflow: hidden;
  border-radius: 1.25rem;
  background: var(--color-dark-white);
}

.bc--standard .bc__cover {
  aspect-ratio: 16 / 9;
}

.bc--featured .bc__cover {
  aspect-ratio: 21 / 9;
}

.bc__cover :deep(.image-wrapper) {
  width: 100%;
  height: 100%;
}

.bc__cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.5s var(--ease-lusion, ease);
}

.bc:hover :deep(.bc__cover-img) {
  transform: scale(1.03);
}

.bc__body {
  padding: 1.4em 0 0;
  display: flex;
  flex-direction: column;
  gap: 0.6em;
}

.bc__meta {
  display: flex;
  align-items: center;
  gap: 0.6em;
  font-size: max(0.85vw, 0.8125rem);
  font-weight: 500;
  color: rgba(0, 0, 0, 0.5);
}

.bc__category {
  padding: 0;
  background: none;
  border: 0;
  font-size: inherit;
  font-weight: 500;
  color: var(--color-black);
  cursor: pointer;
}

.bc__category:hover {
  color: var(--color-blue);
}

.bc__date,
.bc__read-time {
  font-variant-numeric: tabular-nums;
}

.bc__title {
  margin: 0;
  font-size: clamp(1.375rem, 1.9vw, 2.125rem);
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: -0.01em;
  color: var(--color-black);
  transition: color 0.3s var(--ease-ui);
}

.bc:hover .bc__title {
  color: var(--color-blue);
}

.bc__excerpt {
  margin: 0;
  max-width: 40em;
  font-size: clamp(0.9375rem, 1.05vw, 1.125rem);
  line-height: 1.6;
  color: rgba(0, 0, 0, 0.65);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.bc__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1em;
  margin-top: 0.4em;
}

.bc__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5em 1.2em;
}

.bc__tag {
  font-size: max(0.85vw, 0.75rem);
  font-weight: 500;
  color: rgba(0, 0, 0, 0.5);
  cursor: pointer;
  transition: color 0.3s var(--ease-ui);
}

.bc__tag:hover {
  color: var(--color-blue);
}

.bc__arrow {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 50%;
  background: var(--color-white);
  color: var(--color-black);
  flex-shrink: 0;
  transition: background 0.3s var(--ease-ui), color 0.3s var(--ease-ui);
}

.bc:hover .bc__arrow {
  background: var(--color-blue);
  color: var(--color-white);
}

/* ===== BLOG FEED (bf) — 编辑式行：分隔线 + 大标题 ===== */
.bf {
  position: relative;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 2em;
  padding: 1.9em 0;
  border-bottom: 1px solid rgba(0, 0, 0, 0.14);
  text-decoration: none;
  color: inherit;
}

.bf:first-child {
  border-top: 1px solid rgba(0, 0, 0, 0.14);
}

.bf:focus-visible {
  outline: 2px solid var(--color-blue);
  outline-offset: 4px;
}

.bf__inner {
  display: flex;
  flex-direction: column;
  gap: 0.45em;
  flex: 1;
  min-width: 0;
}

.bf__title {
  margin: 0;
  font-size: clamp(1.375rem, 2vw, 2.25rem);
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: -0.01em;
  color: var(--color-black);
  transition: color 0.3s var(--ease-ui);
}

.bf:hover .bf__title {
  color: var(--color-blue);
}

.bf__insight {
  margin: 0;
  max-width: 44em;
  font-size: clamp(0.9375rem, 1.05vw, 1.125rem);
  line-height: 1.6;
  color: rgba(0, 0, 0, 0.65);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.bf__meta {
  display: flex;
  align-items: center;
  gap: 0.6em;
  margin-top: 0.3em;
  font-size: max(0.85vw, 0.8125rem);
  font-weight: 500;
  color: rgba(0, 0, 0, 0.5);
}

.bf__category {
  color: var(--color-black);
}

.bf__date,
.bf__read-time {
  font-variant-numeric: tabular-nums;
}

.bf__arrow {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 50%;
  background: var(--color-white);
  color: var(--color-black);
  flex-shrink: 0;
  transition: background 0.3s var(--ease-ui), color 0.3s var(--ease-ui);
}

.bf:hover .bf__arrow {
  background: var(--color-blue);
  color: var(--color-white);
}

/* ===== Responsive ===== */
@media (max-width: 768px) {

  /* Disable surface deformation on mobile — legacy data-surface removed */

  .pc__metrics {
    gap: var(--us-space-3);
  }

  .pc__metric {
    padding: var(--us-space-2) var(--us-space-3);
  }

  .pc__metric-value {
    font-size: var(--text-2xl);
  }

}

@media (max-width: 480px) {
  .pc__metrics {
    gap: var(--us-space-2);
  }

  .pc__metric-value {
    font-size: var(--text-lg);
  }

  .pc__metric-label {
    font-size: var(--text-xs);
  }
}

/* ===== Reduced Motion ===== */
@media (prefers-reduced-motion: reduce) {
  .pc,
  .bc,
  .bf,
  .pc::before,
  .bc::before,
  .bf::before,
  .pc__title,
  .bc__title,
  .bf__title,
  .bc__cover-img,
  .bc__arrow,
  .bf__arrow,
  .pc__tag,
  .bc__tag,
  .pc__link,
  .pc__metric {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }

  .pc:hover {
    transform: none !important;
  }

  .bc:hover {
    transform: none !important;
  }

  .bf:hover {
    transform: none !important;
  }

  .pc:hover::before,
  .bc:hover::before,
  .bf:hover::before {
    width: 2px !important;
    height: 2px !important;
  }
}

/* Touch device — disable hover lift effects */
@media (hover: none) {
  .pc:hover {
    transform: none;
  }

  .bc:hover {
    transform: none;
  }

  .bf:hover {
    transform: none;
  }
}
</style>
