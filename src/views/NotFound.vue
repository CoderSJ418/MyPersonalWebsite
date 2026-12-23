<template>
  <div class="not-found">
    <SEOHead title="404" description="这个页面不存在，可能已经搬走了。" />
    <div class="not-found__grid">
      <h1 class="not-found__code">404</h1>
      <p class="not-found__message">这个页面不存在，可能已经搬走了。</p>
      <div class="not-found__actions">
        <RouterLink to="/" class="not-found__link">
          <span class="not-found__dot" aria-hidden="true"></span>
          回首页
        </RouterLink>
        <RouterLink to="/projects" class="not-found__link not-found__link--ghost">
          看项目
        </RouterLink>
        <RouterLink to="/blog" class="not-found__link not-found__link--ghost">
          看博客
        </RouterLink>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import SEOHead from '@/components/common/SEOHead.vue'
</script>

<style scoped>
.not-found {
  min-height: 100vh;
  min-height: 100dvh;
  padding-top: var(--us-header-height);
  background: var(--color-off-white);
  color: var(--color-black);
}

.not-found__grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  column-gap: var(--grid-gap);
  padding: calc(var(--base-padding-y) * 2) var(--base-padding-x) 12vh;
}

.not-found__code {
  grid-column: 1 / span 12;
  margin: 0 0 0.1em;
  margin-left: -0.05em;
  font-size: max(17vw, 5rem);
  font-weight: 400;
  line-height: 0.9;
  letter-spacing: -0.02em;
}

.not-found__message {
  grid-column: 1 / span 8;
  margin: 0 0 1.8em;
  font-size: clamp(1.25rem, 2vw, 2rem);
  font-weight: 400;
  line-height: 1.4;
  color: rgba(0, 0, 0, 0.7);
}

.not-found__actions {
  grid-column: 1 / span 12;
  display: flex;
  flex-wrap: wrap;
  gap: 0.75em;
}

.not-found__link {
  display: inline-flex;
  align-items: center;
  gap: 0.55em;
  padding: 0.95em 1.7em;
  border-radius: 6.25em;
  background: var(--color-white);
  color: var(--color-black);
  font-size: 0.9375rem;
  font-weight: 500;
  text-decoration: none;
  transition: background 0.3s var(--ease-ui), color 0.3s var(--ease-ui);
}

.not-found__dot {
  width: 0.5em;
  height: 0.5em;
  border-radius: 50%;
  background: var(--color-black);
  transition: background 0.3s var(--ease-ui);
}

.not-found__link:hover,
.not-found__link:focus-visible {
  background: var(--color-blue);
  color: var(--color-white);
}

.not-found__link:hover .not-found__dot,
.not-found__link:focus-visible .not-found__dot {
  background: var(--color-white);
}

.not-found__link--ghost {
  background: var(--color-dark-white);
}

@media (max-width: 812px) {
  .not-found__grid {
    padding-left: 25px;
    padding-right: 25px;
  }

  .not-found__message {
    grid-column: 1 / span 12;
  }
}

@media (prefers-reduced-motion: reduce) {
  .not-found__link,
  .not-found__dot {
    transition: none;
  }
}
</style>
