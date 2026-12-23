<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useProjectStore } from '@/stores/useProjectStore'
import { useProjectPrefetch } from '@/composables/useProjectPrefetch'
import type { ProjectDetail as ProjectDetailType } from '@/types/project'
import { getReaderView } from '@/composables/useProjectProjection'
import DetailLayout from '@/components/common/DetailLayout.vue'
import DetailNav from '@/components/common/DetailNav.vue'
import Breadcrumb from '@/components/common/Breadcrumb.vue'
import type { BreadcrumbItem } from '@/components/common/Breadcrumb.vue'
import ReadingProgress from '@/components/blog/ReadingProgress.vue'
import ProjectDetailHeader from './ProjectDetailHeader.vue'
import ProjectDetailContent from './ProjectDetailContent.vue'
import ProjectDetailRelated from './ProjectDetailRelated.vue'
import ProjectGallery from './ProjectGallery.vue'
import ProjectNarrative from './ProjectNarrative.vue'
import ProjectCaseContext from './ProjectCaseContext.vue'

const route = useRoute()
const router = useRouter()
const projectStore = useProjectStore()
const { prefetchProjectDetail } = useProjectPrefetch()

const project = computed<ProjectDetailType | null>(() =>
  projectStore.getProjectDetail(route.params.id as string)
)
const loading = computed(() => projectStore.loading)
const error = computed(() => projectStore.error)
const relatedProjects = computed(() => projectStore.getRelatedProjects(route.params.id as string))
/** 下一篇项目：复用 M17 预取的同一顺序（order 升序，末尾循环回第一个）。 */
const nextProject = computed(() =>
  project.value ? projectStore.getNextProject(project.value.id) : null
)

/** 一页讲完：不再分简版/详细，完整内容直接展示。 */
const readerView = computed(() => (project.value ? getReaderView(project.value) : null))
const hasNarrative = computed(() => Boolean(project.value?.narrative))

/** 面包屑导航 */
const breadcrumbItems = computed<BreadcrumbItem[]>(() => {
  if (!project.value) return []
  return [
    { text: '首页', path: '/' },
    { text: '项目', path: '/projects' },
    { text: project.value.title, path: `/projects/${project.value.id}`, disabled: true }
  ]
})

/** 详情页初始化时预取下一篇（M17）；与当前页共用同一路由分包时命中模块缓存。 */
const prefetchNextProject = () => {
  const next = projectStore.getNextProject(route.params.id as string)
  if (next) prefetchProjectDetail(next.id)
}

watch(
  () => route.params.id,
  () => {
    prefetchNextProject()
  }
)

const handleBack = () => {
  router.push('/projects')
}

const handleRetry = () => {
  if (route.params.id) {
    projectStore.loadProjectDetail(route.params.id as string)
  }
}

const handleTechStackClick = (techName: string) => {
  projectStore.filterByTechStack([techName])
  router.push('/projects')
}

const handleRelatedNavigate = (projectId: string) => {
  router.push(`/projects/${projectId}`)
}

/** 画廊“下一篇”：普通路由跳转，走 M6 wipe 转场。 */
const handleGalleryNext = (projectId: string) => {
  router.push(`/projects/${projectId}`)
}

onMounted(() => {
  if (route.params.id) {
    projectStore.loadProjectDetail(route.params.id as string)
  }
  prefetchNextProject()
})
</script>

<template>
  <DetailLayout
    :loading="loading"
    :error="error"
    :not-found="!project && !loading && !error"
    not-found-text="这个项目不存在，可能已经下线了。"
    @back="handleBack"
    @retry="handleRetry"
  >
    <template #progress>
      <ReadingProgress />
    </template>

    <!-- 面包屑导航 -->
    <Breadcrumb v-if="project" :items="breadcrumbItems" />

    <!-- 一页讲完：标题叙事 → 画面 → 职责边界 → 细节 -->
    <ProjectNarrative v-if="hasNarrative && readerView" :data="readerView" density="reader" />

    <!-- 无 narrative 的旧项目回退传统头部 -->
    <ProjectDetailHeader
      v-if="!hasNarrative && project"
      :project="project"
      @tech-stack-click="handleTechStackClick"
    />

    <!-- 横向画廊：没有真实画面时组件自己不渲染，不摆占位 -->
    <ProjectGallery
      v-if="project"
      :key="project.id"
      :project="project"
      :next-project="nextProject"
      @navigate-next="handleGalleryNext"
    />

    <template v-if="readerView">
      <ProjectCaseContext :data="readerView" density="reader" />
      <ProjectDetailContent :data="readerView" />
    </template>

    <ProjectDetailRelated
      v-if="relatedProjects.length > 0"
      :projects="relatedProjects"
      @navigate="handleRelatedNavigate"
    />

    <div class="pn-demoted">
      <DetailNav back-label="返回项目列表" back-aria-label="返回项目列表" @back="handleBack" />
    </div>
  </DetailLayout>
</template>

<style scoped>
/* ═══════════════════════════════════════════════════════
   Project Detail Container — Unified System v3.0
   us-* tokens + component-level private tokens
   ═══════════════════════════════════════════════════════ */

/* ─── Demoted Area — 行为控制不抢占决策注意力 ─────────── */
.pn-demoted {
  margin-top: var(--us-space-6);
  padding-top: var(--us-space-2);
  border-top: 1px solid var(--us-border);
  display: flex;
  flex-direction: column;
  gap: var(--us-space-2);
}
</style>
