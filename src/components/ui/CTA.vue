<template>
  <component
:is="isLink ? 'a' : 'button'" :class="ctaClasses" :href="isLink ? href : undefined" :target="target"
    :rel="target === '_blank' ? 'noopener noreferrer' : undefined" :disabled="disabled || loading"
    :aria-label="label || (isLink ? `访问 ${label}` : undefined)" :aria-busy="loading" @click="handleClick">
    <!-- 加载动画 -->
    <span v-if="loading" class="cta__spinner" aria-hidden="true">
      <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
        <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" fill="none" opacity="0.25"></circle>
        <path d="M12 2A10 10 0 0 1 22 12" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round">
          <animateTransform
attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="1s"
            repeatCount="indefinite" />
        </path>
      </svg>
    </span>

    <!-- 图标（前置） -->
    <span v-if="icon && iconPosition === 'left'" class="cta__icon cta__icon--left" aria-hidden="true">
      <component :is="icon" />
    </span>

    <!-- Lusion 胶囊前置黑圆点（hover 时右移放大铺满成蓝底） -->
    <span v-if="isLusion" class="cta__dot" aria-hidden="true"></span>

    <!-- 内容 -->
    <span class="cta__content">
      <slot />
    </span>

    <!-- 图标（后置） -->
    <span v-if="icon && iconPosition === 'right'" class="cta__icon cta__icon--right" aria-hidden="true">
      <component :is="icon" />
    </span>

    <!-- 箭头图标（size="large" 常显；lusion 变体 hover 才滑入） -->
    <span v-if="(size === 'large' || isLusion) && !icon" class="cta__arrow" aria-hidden="true">
      <svg
viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
        stroke-linejoin="round">
        <line x1="5" y1="12" x2="19" y2="12"></line>
        <polyline points="12 5 19 12 12 19"></polyline>
      </svg>
    </span>
  </component>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Component } from 'vue'

interface Props {
  variant?: 'primary' | 'secondary' | 'accent' | 'outline' | 'ghost' | 'lusion' | 'lusion-alt'
  size?: 'small' | 'medium' | 'large'
  icon?: Component
  iconPosition?: 'left' | 'right'
  href?: string
  target?: '_blank' | '_self' | '_parent' | '_top'
  disabled?: boolean
  loading?: boolean
  fullWidth?: boolean
  label?: string
}

const props = withDefaults(defineProps<Props>(), {
  variant: 'primary',
  size: 'medium',
  iconPosition: 'left',
  target: '_self',
  disabled: false,
  loading: false,
  fullWidth: false,
})

const emit = defineEmits<{
  click: [event: Event]
}>()

const isLink = computed(() => !!props.href)

/** Lusion 胶囊变体：lusion=白底（主钮）、lusion-alt=darkWhite 底（次钮） */
const isLusion = computed(() => props.variant === 'lusion' || props.variant === 'lusion-alt')

const ctaClasses = computed(() => [
  'cta',
  `cta--${props.variant}`,
  `cta--${props.size}`,
  {
    'cta--lusion-base': isLusion.value,
    'cta--link': isLink.value,
    'cta--disabled': props.disabled || props.loading,
    'cta--loading': props.loading,
    'cta--full-width': props.fullWidth,
    'cta--has-icon': !!props.icon,
  },
])

function handleClick(event: Event) {
  if (props.disabled || props.loading) {
    event.preventDefault()
    return
  }
  emit('click', event)
}
</script>

<style scoped>
.cta {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--us-space-2);
  padding: var(--us-space-4) var(--us-space-8);
  font-family: inherit;
  font-size: 1rem;
  font-weight: 600;
  line-height: var(--leading-normal);
  text-align: center;
  text-decoration: none;
  white-space: nowrap;
  border: 2px solid transparent;
  border-radius: var(--radius-xl);
  transition: transform, box-shadow, opacity, color, background-color, border-color var(--us-duration-normal) var(--us-easing);
}

/* 尺寸变体 */
.cta--small {
  padding: var(--us-space-2) var(--us-space-4);
  font-size: 0.875rem;
}

.cta--medium {
  padding: var(--us-space-3) var(--us-space-6);
  font-size: 0.9375rem;
}

.cta--large {
  padding: var(--us-space-4) var(--us-space-8);
  font-size: 1.125rem;
}

/* 宽度 */
.cta--full-width {
  width: 100%;
}

/* Primary 变体 — Solid blue-600
   Semantic: Primary action on page (e.g., "Submit", "Confirm") */
.cta--primary {
  background: var(--us-accent);
  color: var(--text-on-accent);
  box-shadow: var(--us-depth-1);
}

.cta--primary:hover:not(.cta--disabled):not(.cta--loading) {
  background: var(--us-accent-dark);
  transform: translateY(var(--us-lift-xs));
  box-shadow: var(--us-depth-2-hover);
}

.cta--primary:active:not(.cta--disabled):not(.cta--loading) {
  transform: scale(var(--us-press-scale));
  box-shadow: var(--us-depth-1);
}

/* Secondary 变体 — Solid zinc-700 */
.cta--secondary {
  background: var(--secondary-600);
  color: var(--text-on-accent);
  box-shadow: var(--us-depth-1);
}

.cta--secondary:hover:not(.cta--disabled):not(.cta--loading) {
  background: var(--secondary-700);
  transform: translateY(var(--us-lift-xs));
  box-shadow: var(--us-depth-2-hover);
}

.cta--secondary:active:not(.cta--disabled):not(.cta--loading) {
  transform: scale(var(--us-press-scale));
  box-shadow: var(--us-depth-1);
}

/* Accent 变体 — Solid accent
   Semantic: Secondary emphasis action (e.g., "Learn More", "Explore")
   Visual same as primary — differentiated by usage context, not color */
.cta--accent {
  background: var(--us-accent);
  color: var(--text-on-accent);
  box-shadow: var(--us-depth-1);
}

.cta--accent:hover:not(.cta--disabled):not(.cta--loading) {
  background: var(--us-accent-dark);
  transform: translateY(var(--us-lift-xs));
  box-shadow: var(--us-depth-2-hover);
}

.cta--accent:active:not(.cta--disabled):not(.cta--loading) {
  transform: scale(var(--us-press-scale));
  box-shadow: var(--us-depth-1);
}

/* Outline 变体 */
.cta--outline {
  background: transparent;
  color: var(--us-accent);
  border-color: var(--us-accent);
}

.cta--outline:hover:not(.cta--disabled):not(.cta--loading) {
  background: var(--us-accent-subtle);
  border-color: var(--us-accent);
  color: var(--us-accent);
  transform: translateY(var(--us-lift-xs));
  box-shadow: var(--us-depth-2-hover);
}

.cta--outline:active:not(.cta--disabled):not(.cta--loading) {
  transform: scale(var(--us-press-scale));
  box-shadow: var(--us-depth-1);
}

/* Ghost 变体 */
.cta--ghost {
  background: transparent;
  color: var(--us-text-primary);
}

.cta--ghost:hover:not(.cta--disabled):not(.cta--loading) {
  background: var(--us-surface-hover);
  transform: translateY(var(--us-lift-xs));
}

.cta--ghost:active:not(.cta--disabled):not(.cta--loading) {
  transform: scale(var(--us-press-scale));
}

/* 禁用状态 */
.cta--disabled,
.cta--loading {
  opacity: 0.5;
  cursor: not-allowed;
  transform: none !important;
  box-shadow: none !important;
}

/* 加载状态 */
.cta--loading {
  pointer-events: none;
}

.cta__spinner {
  position: absolute;
  width: 1.25em;
  height: 1.25em;
  color: currentColor;
}

.cta__spinner svg {
  width: 100%;
  height: 100%;
  animation: spin 1s linear infinite;
}



/* 图标 */
.cta__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.25em;
  height: 1.25em;
}

.cta__icon--left {
  margin-right: var(--us-space-2);
}

.cta__icon--right {
  margin-left: var(--us-space-2);
}

.cta__icon svg {
  width: 100%;
  height: 100%;
}

/* 内容 */
.cta__content {
  position: relative;
  z-index: var(--z-local);
}

/* 箭头 */
.cta__arrow {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.25em;
  height: 1.25em;
  margin-left: var(--us-space-2);
  transition: transform var(--us-duration-normal) var(--us-easing);
}

.cta:hover:not(.cta--disabled):not(.cta--loading) .cta__arrow {
  transform: translateX(4px);
}

.cta__arrow svg {
  width: 100%;
  height: 100%;
}

/* Lusion 胶囊变体（v3 设计体系 §1.7，对位 #home-featured-cta）：
   全圆 radius 5.3125em、高 3.375em、字 clamp(.875rem,1vw,1.75rem)
   weight 500、无描边；静止白/darkWhite 底黑字 + 前置黑圆点，
   hover 圆点右移 scale(32) 铺满成蓝底、文字左移 1.5em 转白、
   白箭头自右侧滑入。阴影仅体系唯一一处极淡 CTA 影。
   蓝色只在 hover 填充出现，静止态 DOM 零蓝色。 */
.cta--lusion-base {
  height: 3.375em;
  padding: 1em 1.5em 1em 1.625em;
  gap: 1em;
  overflow: hidden;
  border: none;
  border-radius: 5.3125em;
  font-size: clamp(.875rem, 1vw, 1.75rem);
  font-weight: 500;
  letter-spacing: .05em;
  color: var(--color-black);
  box-shadow: 0 6px 10px rgba(0, 0, 0, .04), 0 2px 4px rgba(0, 0, 0, .04);
  transition: color .4s var(--ease-lusion), background-color .2s var(--ease-lusion) .3s;
}

.cta--lusion {
  background: var(--color-white);
}

.cta--lusion-alt {
  background: var(--color-dark-white);
}

.cta--lusion-base .cta__dot {
  flex: none;
  width: .5em;
  height: .5em;
  border-radius: 100px;
  background: var(--color-black);
  transition: transform .5s var(--ease-lusion), background-color .2s var(--ease-lusion);
}

.cta--lusion-base .cta__content {
  transition: transform .4s var(--ease-lusion);
}

.cta--lusion-base .cta__arrow {
  position: absolute;
  right: 1.5em;
  width: 1.1em;
  height: 1.1em;
  margin-left: 0;
  opacity: 0;
  transform: translateX(1em);
  transition: opacity .3s var(--ease-lusion) .1s, transform .4s var(--ease-lusion) .1s;
}

.cta--lusion-base:hover:not(.cta--disabled):not(.cta--loading),
.cta--lusion-base:focus-visible:not(.cta--disabled):not(.cta--loading) {
  background: var(--color-blue);
  color: var(--color-white);
}

.cta--lusion-base:hover:not(.cta--disabled):not(.cta--loading) .cta__dot,
.cta--lusion-base:focus-visible:not(.cta--disabled):not(.cta--loading) .cta__dot {
  background: var(--color-blue);
  transform: translateX(4em) scale(32);
}

.cta--lusion-base:hover:not(.cta--disabled):not(.cta--loading) .cta__content,
.cta--lusion-base:focus-visible:not(.cta--disabled):not(.cta--loading) .cta__content {
  transform: translateX(-1.5em);
}

.cta--lusion-base:hover:not(.cta--disabled):not(.cta--loading) .cta__arrow,
.cta--lusion-base:focus-visible:not(.cta--disabled):not(.cta--loading) .cta__arrow {
  opacity: 1;
  transform: translateX(0);
}

.cta--lusion-base:active:not(.cta--disabled):not(.cta--loading) {
  transform: none;
}

/* 胶囊不做旧变体的点击涟漪 */
.cta--lusion-base::before {
  display: none;
}

.cta--lusion-base:focus-visible {
  outline: 3px solid var(--color-blue);
  outline-offset: 2px;
}

/* 高对比度模式 */
@media (prefers-contrast: more) {
  .cta {
    border-width: 3px;
  }

  .cta--primary,
  .cta--secondary,
  .cta--accent {
    background: var(--us-accent);
  }

  .cta--outline {
    background: var(--us-surface);
    border-width: 3px;
  }
}

/* 动画效果 */
.cta::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 0;
  height: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.3);
  transform: translate(-50%, -50%);
  transition: width var(--duration-slower) var(--us-easing), height var(--duration-slower) var(--us-easing);
  pointer-events: none;
}

.cta:active:not(.cta--disabled):not(.cta--loading)::before {
  width: 300px;
  height: 300px;
}

/* 无障碍焦点样式 */
.cta:focus-visible {
  outline: 3px solid var(--us-accent);
  outline-offset: 2px;
}

/* Primary/Accent变体：蓝色背景上蓝色outline不可见，使用白色outline */
.cta--primary:focus-visible,
.cta--accent:focus-visible {
  outline: 3px solid #ffffff;
  outline-offset: 2px;
}

/* 减少动画（用户偏好） */
@media (prefers-reduced-motion: reduce) {
  .cta {
    transition: none;
  }

  .cta__arrow {
    transition: none;
  }

  .cta:hover:not(.cta--disabled):not(.cta--loading) {
    transform: none;
  }

  .cta:active:not(.cta--disabled):not(.cta--loading) {
    transform: none;
  }

  .cta:hover:not(.cta--disabled):not(.cta--loading) .cta__arrow {
    transform: none;
  }

  /* Lusion 胶囊：无位移缩放，hover 直接终态（蓝底白字+箭头显） */
  .cta--lusion-base,
  .cta--lusion-base .cta__dot,
  .cta--lusion-base .cta__content,
  .cta--lusion-base .cta__arrow {
    transition: none;
  }

  .cta--lusion-base:hover:not(.cta--disabled):not(.cta--loading) .cta__dot,
  .cta--lusion-base:focus-visible:not(.cta--disabled):not(.cta--loading) .cta__dot {
    transform: none;
    opacity: 0;
  }

  .cta--lusion-base:hover:not(.cta--disabled):not(.cta--loading) .cta__content,
  .cta--lusion-base:focus-visible:not(.cta--disabled):not(.cta--loading) .cta__content {
    transform: none;
  }

  .cta--lusion-base .cta__arrow {
    display: none;
  }
}
</style>
