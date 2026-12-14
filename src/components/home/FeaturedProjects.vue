<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useProjectStore } from '@/stores/useProjectStore'
import { useProjectPrefetch } from '@/composables/useProjectPrefetch'
import { useCardZoom } from '@/composables/useCardZoom'
import { useFeaturedCardMotion } from '@/composables/useFeaturedCardMotion'
import CardWallParallax from '@/components/projects/CardWallParallax.vue'
import { ChevronDown } from 'lucide-vue-next'
import NumberTickerDemo from '@/views/Lab/demos/NumberTickerDemo.vue'
import CTA from '@/components/ui/CTA.vue'

interface FeaturedMetric {
  label: string
  value: string
}

interface FeaturedProject {
  id: string
  title: string
  category?: string
  description: string
  /** 封面图（store 的 Project 自带；只有真实栅格图才渲染，见 CardWallParallax）。 */
  coverImage?: string
  techStack: Array<string | { name: string }>
  demoUrl?: string
  liveUrl?: string
  narrative?: {
    challenge: string
    approach: string
    impact: string
    metrics?: FeaturedMetric[]
  } | null
}

const projectStore = useProjectStore()
const { prefetchProjectDetail } = useProjectPrefetch()
const { zoomFromClick } = useCardZoom()
/**
 * 返工第 4 步卡片运动：入场遮罩扩张/内图缩放/横移旋转（无淡入、
 * 无人工错峰、滚出重播）+ 滚动 ripple/内图视差 + 悬停景深抖动 +
 * 页脚乱码打字/标题逐字升起。机制见 useFeaturedCardMotion。
 */
const cardMotion = useFeaturedCardMotion()

const expandedId = ref<string | null>(null)

// Static fallback data (used when store is unavailable)
const fallbackProjects = [
  {
    id: '1',
    title: '澳斯康生物官网重构项目',
    category: '企业官网',
    description:
      'Vue 3 + TypeScript 重构的生物制药企业官网，首屏加载从 3.5s 降至 1.5s，Lighthouse Performance 96 分。',
    techStack: ['Vue', 'TypeScript', 'Vite', 'Element Plus'],
    narrative: {
      challenge: '原官网技术栈老旧，首屏加载超过 3.5 秒',
      approach: 'Vue 3 Composition API + TypeScript + Vite 全量重构',
      impact: '首屏从3.5s降至1.5s，Performance 96、SEO 98',
      metrics: [
        { label: '首屏加载', value: '1.5s' },
        { label: 'Lighthouse', value: '96分' }
      ]
    }
  },
  {
    id: '2',
    title: '企业后台管理系统',
    category: 'SaaS',
    description:
      '基于 Vue 3 + Element Plus 的企业级后台管理系统，支持 20+ 业务模块，权限系统被多个项目复用。',
    techStack: ['Vue', 'TypeScript', 'Pinia', 'Element Plus'],
    narrative: {
      challenge: '多业务线管理混乱，权限系统零散',
      approach: '模块化架构 + RBAC 权限系统',
      impact: '开发效率提升 40%，维护成本降低 60%',
      metrics: [
        { label: '业务模块', value: '20+' },
        { label: '效率提升', value: '40%' }
      ]
    }
  },
  {
    id: '3',
    title: 'Rixoptics 光学品牌官网',
    category: '品牌官网',
    description: '基于 WordPress 主题定制的精密光学产品官网，首屏加载从 4 秒优化到 2 秒以内。',
    techStack: ['WordPress', 'JavaScript', 'jQuery'],
    narrative: null
  }
]

const featuredProjects = computed<FeaturedProject[]>(() => {
  const raw = projectStore.featuredProjects
  if (raw.length > 0) return raw.slice(0, 5)
  return fallbackProjects
})

const getTechName = (tech: string | { name: string }) =>
  typeof tech === 'string' ? tech : tech.name
const getMetrics = (project: FeaturedProject) => project.narrative?.metrics ?? []
const parseMetric = (value: string) => {
  const match = value.match(/^([+-]?)(\d+(?:\.\d+)?)(.*)$/)
  if (!match || /\d/.test(match[3] ?? '')) return null
  return {
    prefix: match[1] ?? '',
    value: Number(match[2]),
    suffix: match[3] ?? '',
    precision: (match[2]?.split('.')[1] ?? '').length
  }
}
const canAnimateMetric = (value: string) => parseMetric(value) !== null
const getMetricNumber = (value: string) => parseMetric(value)?.value ?? 0
const getMetricPrefix = (value: string) => parseMetric(value)?.prefix ?? ''
const getMetricSuffix = (value: string) => parseMetric(value)?.suffix ?? ''
const getMetricPrecision = (value: string) => parseMetric(value)?.precision ?? 0

const toggleExpand = (id: string) => {
  expandedId.value = expandedId.value === id ? null : id
}

/** 悬停精选卡片时预取详情分包（M17）；触摸设备由 composable 内部跳过。 */
const handleCardMouseEnter = (id: string, index: number, event: PointerEvent) => {
  prefetchProjectDetail(id)
  cardMotion.handlePointerEnter(index, event)
}

/**
 * 点“查看详情”：整张卡片 FLIP 放大进详情（M5）。
 * 用普通 <a> 而不用 RouterLink：RouterLink 的 navigate 先于父级 @click
 * 执行，拦不住；这里由 zoomFromClick 统一处理修饰键（新标签页放行）
 * 与 preventDefault，再由 composable 导航。卡片标题区点击仍是展开/收起。
 */
const handleDetailClick = (project: FeaturedProject, event: MouseEvent) => {
  zoomFromClick(
    { name: 'ProjectDetail', params: { id: project.id } },
    event,
    `project-${project.id}`
  )
}

onMounted(async () => {
  try {
    await projectStore.loadProjects()
  } catch {
    /* store handles error */
  }
})
</script>

<template>
  <!-- v4 体系扩展：FEATURED WORK display + 精选项目声明句（同第二屏
       Systems in Motion 的层级机器），两列无盒卡，封面演示面在上、
       标签/标题在图下。 -->
  <section class="fp">
    <div class="fp__container">
      <div class="fp__header">
        <h2 class="fp__display">
          <span class="fp__display-line"><span>Featured</span></span>
          <span class="fp__display-line"><span>Work</span></span>
        </h2>
        <p class="fp__title">精选项目</p>
      </div>

      <div class="fp__field">
        <article
          v-for="(project, index) in featuredProjects"
          :key="project.id"
          :ref="(el) => cardMotion.registerCard(el, index)"
          class="fp__card"
          :style="cardMotion.cardStyle(index)"
          :data-card-zoom-id="`project-${project.id}`"
          @click="toggleExpand(project.id)"
          @pointerenter="handleCardMouseEnter(project.id, index, $event)"
          @pointermove="cardMotion.handlePointerMove(index, $event)"
          @pointerleave="cardMotion.handlePointerLeave(index)"
        >
          <!-- 封面槽位：遮罩扩张/内图缩放/视差变换由 cardMotion 传入 -->
          <CardWallParallax
            mode="cover"
            :project-id="project.id"
            :title="project.title"
            :category="project.category"
            :cover-image="project.coverImage"
            :cover-alt="project.title"
            :band-style="cardMotion.bandClipStyle(index)"
            :inner-style="cardMotion.innerStyle(index)"
            :background-style="cardMotion.backgroundStyle(index)"
          />
          <button
            type="button"
            class="fp__card-header"
            :aria-expanded="expandedId === project.id"
            :aria-controls="`project-details-${project.id}`"
            @click.stop="toggleExpand(project.id)"
          >
            <div class="fp__card-title-group" :style="cardMotion.titleGroupStyle(index)">
              <h3 class="fp__card-title" :aria-label="project.title">
                <span class="fp__card-title-line" aria-hidden="true"><span
                  v-for="(ch, charIndex) in Array.from(project.title)"
                  :key="charIndex"
                  :style="cardMotion.titleCharStyle(index, charIndex)"
                >{{ ch }}</span></span>
              </h3>
              <span v-if="project.category" class="fp__card-category">{{
                cardMotion.categoryText(index, project.category)
              }}</span>
            </div>
            <span
              class="fp__card-arrow"
              :class="{ 'fp__card-arrow--open': expandedId === project.id }"
            >
              <ChevronDown :size="20" />
            </span>
          </button>

          <div
            :id="`project-details-${project.id}`"
            class="fp__expandable"
            :class="{ 'fp__expandable--open': expandedId === project.id }"
          >
            <div class="fp__expandable-inner">
              <p class="fp__card-desc">{{ project.description }}</p>

              <div v-if="project.narrative" class="fp__narrative">
                <div v-if="project.narrative.challenge" class="fp__narrative-item">
                  <span class="fp__narrative-label">挑战</span>
                  <p>{{ project.narrative.challenge }}</p>
                </div>
                <div v-if="project.narrative.approach" class="fp__narrative-item">
                  <span class="fp__narrative-label">方案</span>
                  <p>{{ project.narrative.approach }}</p>
                </div>
                <div v-if="project.narrative.impact" class="fp__narrative-item">
                  <span class="fp__narrative-label">影响</span>
                  <p>{{ project.narrative.impact }}</p>
                </div>
              </div>

              <div
                v-if="getMetrics(project).length > 0"
                class="fp__metrics"
                data-effect-consumer="number-ticker"
              >
                <div v-for="metric in getMetrics(project)" :key="metric.label" class="fp__metric">
                  <NumberTickerDemo
                    v-if="canAnimateMetric(metric.value)"
                    :target-value="getMetricNumber(metric.value)"
                    :prefix="getMetricPrefix(metric.value)"
                    :suffix="getMetricSuffix(metric.value)"
                    :precision="getMetricPrecision(metric.value)"
                    :label="metric.label"
                    :duration="900"
                    supporting-text=""
                    compact
                    animate-on-visible
                  />
                  <template v-else>
                    <span class="fp__metric-value">{{ metric.value }}</span>
                    <span class="fp__metric-label">{{ metric.label }}</span>
                  </template>
                </div>
              </div>

              <div class="fp__card-tags">
                <span
                  v-for="tag in project.techStack.slice(0, 6)"
                  :key="getTechName(tag)"
                  class="fp__card-tag"
                >
                  {{ getTechName(tag) }}
                </span>
              </div>

              <div class="fp__card-actions">
                <a
                  v-if="project.demoUrl || project.liveUrl"
                  :href="project.demoUrl || project.liveUrl"
                  class="fp__card-link fp__card-link--primary"
                  target="_blank"
                  rel="noopener noreferrer"
                  @click.stop
                >
                  查看演示
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                  >
                    <path d="M7 17L17 7M17 7H7M17 7V17" />
                  </svg>
                </a>
                <a
                  :href="`/projects/${project.id}`"
                  class="fp__card-link"
                  @click.stop="handleDetailClick(project, $event)"
                >
                  查看详情
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                  >
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                </a>
              </div>
            </div>
          </div>
        </article>
      </div>

      <div class="fp__cta">
        <CTA href="/projects" variant="lusion" label="查看全部项目">查看全部项目</CTA>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* v4 体系：offWhite 平涂、12 列贴边、display 8vw + 声明句右下、
   两列无盒卡（封面 radius20 → .9vw 标签 → 大标题），无边框无阴影。 */
.fp {
  position: relative;
  background: var(--color-off-white);
  color: var(--color-black);
}

.fp__container {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  column-gap: var(--grid-gap);
  padding: var(--base-padding-y) var(--base-padding-x);
}

.fp__header {
  position: relative;
  grid-column: 1 / span 12;
}

.fp__display {
  margin: 0;
  font-size: max(8vw, 2.75rem);
  font-weight: 400;
  line-height: .9;
  letter-spacing: -.02em;
  text-transform: uppercase;
}

.fp__display-line {
  display: block;
  overflow: hidden;
}

.fp__display-line > span {
  display: block;
  margin-left: -.07em;
}

/* 精选项目：声明句量级，标题区右下与 display 底对齐 */
.fp__title {
  margin: 1em 0 0;
  font-size: clamp(1.25rem, 2.5vw, 3rem);
  font-weight: 500;
  line-height: 1.1;
}

@media (min-width: 1024px) {
  .fp__title {
    position: absolute;
    right: 0;
    bottom: 0;
    margin: 0;
  }
}

.fp__field {
  grid-column: 1 / span 12;
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  column-gap: var(--grid-gap);
  margin-top: 8vh;
  font-size: clamp(.875rem, 1vw, 2rem);
}

.fp__card {
  grid-column: span 6;
  min-width: 0;
  align-self: start;
  cursor: pointer;
}

.fp__card:nth-child(n+3) {
  margin-top: 5em;
}

.fp__card:nth-child(3) {
  grid-column: 4 / span 6;
}

/* 入场/悬停变换由 useFeaturedCardMotion 逐帧驱动（遮罩扩张、横移
   旋转、景深抖动），无 opacity 淡入。标题逐字升起的行裁切： */
.fp__card-title-line {
  display: block;
  overflow: hidden;
  white-space: pre;
  padding-bottom: 0.08em;
  margin-bottom: -0.08em;
}

.fp__card-header {
  position: relative;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1em;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.fp__card-header:focus-visible {
  outline: 2px solid var(--color-blue);
  outline-offset: 4px;
}

.fp__card-title-group {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* 标签行在标题上方（.9vw uppercase 黑字，去蓝） */
.fp__card-category {
  order: -1;
  margin: 1.5em 0 1em;
  font-size: max(.9vw, .75rem);
  font-weight: 400;
  line-height: 1.4;
  text-transform: uppercase;
  white-space: pre;
  color: var(--color-black);
}

.fp__card-title {
  margin: 0;
  margin-left: -.04em;
  font-size: clamp(1.625rem, 2.6vw, 3.25rem);
  font-weight: 500;
  line-height: 1.08;
  letter-spacing: -.01em;
}

.fp__card-arrow {
  flex-shrink: 0;
  margin-top: 1.6em;
  width: 2.25em;
  height: 2.25em;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 100%;
  background: var(--color-dark-white);
  color: var(--color-black);
  transition: transform .4s var(--ease-ui), background .3s var(--ease-ui);
}

.fp__card:hover .fp__card-arrow {
  background: var(--color-white);
}

.fp__card-arrow--open {
  transform: rotate(180deg);
}

.fp__expandable {
  max-height: 0;
  overflow: hidden;
  transition: max-height .5s var(--ease-lusion), opacity .3s var(--ease-ui);
  opacity: 0;
}

.fp__expandable--open {
  max-height: 800px;
  opacity: 1;
}

.fp__expandable-inner {
  padding-top: 1.5em;
}

.fp__card-desc {
  margin: 0;
  max-width: 36em;
  font-size: clamp(.9375rem, 1.1vw, 1.375rem);
  line-height: 1.45;
  color: rgba(0, 0, 0, .7);
}

.fp__narrative {
  margin-top: 1.5em;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1em;
}

.fp__narrative-item {
  padding: 1.25em;
  border-radius: var(--global-border-radius);
  background: var(--color-white);
}

.fp__narrative-label {
  display: block;
  font-size: max(.8vw, .75rem);
  font-weight: 500;
  text-transform: uppercase;
  margin-bottom: .6em;
}

.fp__narrative-item p {
  margin: 0;
  font-size: clamp(.875rem, .95vw, 1.125rem);
  line-height: 1.45;
  color: rgba(0, 0, 0, .7);
}

.fp__metrics {
  margin-top: 1.5em;
  display: flex;
  gap: 2.5em;
}

.fp__metric {
  display: flex;
  flex-direction: column;
}

.fp__metric-value {
  font-size: clamp(1.5rem, 2vw, 2.5rem);
  font-weight: 500;
}

.fp__metric-label {
  font-size: max(.8vw, .75rem);
  color: rgba(0, 0, 0, .55);
  margin-top: .3em;
}

.fp__card-tags {
  display: flex;
  flex-wrap: wrap;
  gap: .5em 1.2em;
  margin-top: 1.5em;
}

.fp__card-tag {
  font-size: max(.85vw, .75rem);
  font-weight: 500;
  text-transform: uppercase;
  color: rgba(0, 0, 0, .55);
}

.fp__card-actions {
  display: flex;
  gap: 1em;
  margin-top: 1.5em;
}

.fp__card-link {
  display: inline-flex;
  align-items: center;
  gap: .5em;
  font-size: max(.9vw, .8125rem);
  font-weight: 500;
  text-transform: uppercase;
  color: var(--color-black);
  text-decoration: none;
  transition: color .3s var(--ease-ui);
}

.fp__card-link:hover {
  color: var(--color-blue);
}

.fp__cta {
  grid-column: 1 / span 12;
  margin-top: 12vh;
}

@media (max-width: 1023px) {
  .fp__card,
  .fp__card:nth-child(3) {
    grid-column: 1 / span 12;
  }

  .fp__card + .fp__card {
    margin-top: 3.5em;
  }

  .fp__narrative {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 812px) {
  .fp__container {
    padding-left: 25px;
    padding-right: 25px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .fp__card-arrow,
  .fp__expandable,
  .fp__card-link {
    transition: none;
  }
}
</style>
