<script setup lang="ts">
/**
 * ProjectNarrative — 项目详情头
 * 大标题 + 一句说明 + 「难在哪 / 我怎么做的 / 结果」三列，
 * 有核对过的数字才显示 metrics 大数字行。纯渲染，不读 store。
 */
import type { RecruitView, ReaderView, NarrativeDensity } from '@/types/view-contract'

interface Props {
  data: RecruitView | ReaderView
  density: NarrativeDensity
}

defineProps<Props>()
</script>

<template>
  <div class="pn" :class="`pn--${density}`">
    <h1 class="pn__title">{{ data.title }}</h1>
    <p class="pn__desc">{{ data.description }}</p>

    <div v-if="data.narrative" class="pn__story">
      <div class="pn__story-item">
        <span class="pn__story-label">
          <span class="pn__story-dot" aria-hidden="true"></span>
          难在哪
        </span>
        <p class="pn__story-text">{{ data.narrative.challenge }}</p>
      </div>
      <div class="pn__story-item">
        <span class="pn__story-label">
          <span class="pn__story-dot" aria-hidden="true"></span>
          我怎么做的
        </span>
        <p class="pn__story-text">{{ data.narrative.approach }}</p>
      </div>
      <div class="pn__story-item">
        <span class="pn__story-label">
          <span class="pn__story-dot" aria-hidden="true"></span>
          结果
        </span>
        <p class="pn__story-text">{{ data.narrative.impact }}</p>
      </div>
    </div>

    <!-- 数字只放核对过的；没有就不显示这一行 -->
    <div v-if="data.narrative?.metrics?.length" class="pn__metrics">
      <div v-for="metric in data.narrative.metrics" :key="metric.label" class="pn__metric">
        <span class="pn__metric-value">{{ metric.value }}</span>
        <span class="pn__metric-label">{{ metric.label }}</span>
      </div>
    </div>

    <div class="pn__foot">
      <div v-if="data.techStack.length" class="pn__tech">
        <span v-for="tech in data.techStack" :key="tech.name" class="pn__tech-tag">
          {{ tech.displayLabel }}
        </span>
      </div>

      <div v-if="data.demoUrl || data.githubUrl" class="pn__links">
        <a
          v-if="data.demoUrl"
          :href="data.demoUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="pn__link"
        >
          <span class="pn__link-dot" aria-hidden="true"></span>
          打开站点 ↗
        </a>
        <a
          v-if="data.githubUrl"
          :href="data.githubUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="pn__link"
        >
          <span class="pn__link-dot" aria-hidden="true"></span>
          看源码 ↗
        </a>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pn {
  margin-bottom: 4em;
}

.pn__title {
  margin: 0 0 0.35em;
  margin-left: -0.03em;
  max-width: 14em;
  font-size: clamp(2.25rem, 6.5vw, 6rem);
  font-weight: 500;
  line-height: 1.08;
  letter-spacing: -0.015em;
  color: var(--us-text-primary);
}

.pn__desc {
  margin: 0 0 2.5em;
  max-width: 40em;
  font-size: clamp(1.0625rem, 1.35vw, 1.5rem);
  font-weight: 400;
  line-height: 1.6;
  color: var(--us-text-secondary);
}

/* ── 三列叙事 ── */
.pn__story {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 2em var(--grid-gap);
  margin-bottom: 3em;
  padding-top: 2em;
  border-top: 1px solid var(--us-border);
}

.pn__story-item {
  display: flex;
  flex-direction: column;
  gap: 0.8em;
}

.pn__story-label {
  display: inline-flex;
  align-items: center;
  gap: 0.5em;
  font-size: max(0.9vw, 0.875rem);
  font-weight: 500;
  color: var(--us-text-tertiary);
}

.pn__story-dot {
  width: 0.45em;
  height: 0.45em;
  border-radius: 50%;
  background: currentColor;
}

.pn__story-text {
  margin: 0;
  font-size: clamp(1rem, 1.1vw, 1.1875rem);
  font-weight: 400;
  line-height: 1.65;
  color: var(--us-text-primary);
}

/* ── Metrics：去盒大数字 ── */
.pn__metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 2em 5em;
  margin-bottom: 3em;
}

.pn__metric {
  display: flex;
  flex-direction: column;
  gap: 0.25em;
}

.pn__metric-value {
  font-size: clamp(2.25rem, 3.8vw, 3.75rem);
  font-weight: 500;
  line-height: 1;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: var(--us-text-primary);
}

.pn__metric-label {
  font-size: max(0.9vw, 0.8125rem);
  font-weight: 500;
  color: var(--us-text-tertiary);
}

/* ── 技术栈 + 链接 ── */
.pn__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1.25em 2em;
}

.pn__tech {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6em;
}

.pn__tech-tag {
  padding: 0.55em 1.15em;
  font-size: max(0.85vw, 0.8125rem);
  font-weight: 500;
  color: var(--us-text-primary);
  background: var(--us-surface);
  border-radius: 6.25em;
  white-space: nowrap;
}

.pn__links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75em;
}

.pn__link {
  display: inline-flex;
  align-items: center;
  gap: 0.55em;
  padding: 0.9em 1.6em;
  border-radius: 6.25em;
  background: var(--color-white);
  color: var(--color-black);
  font-size: 0.9375rem;
  font-weight: 500;
  text-decoration: none;
  transition: background 0.3s var(--ease-ui), color 0.3s var(--ease-ui);
}

.pn__link-dot {
  width: 0.5em;
  height: 0.5em;
  border-radius: 50%;
  background: var(--color-black);
  transition: background 0.3s var(--ease-ui);
}

.pn__link:hover,
.pn__link:focus-visible {
  background: var(--color-blue);
  color: var(--color-white);
}

.pn__link:hover .pn__link-dot,
.pn__link:focus-visible .pn__link-dot {
  background: var(--color-white);
}

@media (max-width: 812px) {
  .pn__story {
    grid-template-columns: 1fr;
    gap: 1.75em;
  }

  .pn__metrics {
    gap: 1.5em 3em;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pn__link,
  .pn__link-dot {
    transition: none;
  }
}
</style>
