<template>
  <main
    class="project-detail-page pt-20"
    :data-bg-class="bgClass"
    :data-color-bg="colors.bg"
    :data-color-text="colors.text"
    :style="detailStyle"
  >
    <SEOHead
      :title="project?.title || '项目详情'"
      :description="project?.description || '项目详细信息'"
      :structured-data="project ? projectStructuredData(project) : undefined"
    />
    <ProjectDetail />
  </main>
</template>

<script setup lang="ts">
/**
 * ProjectDetail 视图 — 每项目一色（对位复刻版 data-color-bg/text）：
 * 颜色取自 src/assets/data/project-card-colors.json（与卡片墙同一色板，
 * 本站自有替代配色，非项目真实品牌色），写入 --project-details-*
 * CSS 变量；无条目时回退复刻版蓝 #1a2ffb + 白字。整页底即项目色
 * 平涂，子树 --us-* token 在 scoped 样式里按 colorText 反转，
 * 页眉经 data-bg-class 探针翻色（深底白字，对位复刻版 forceWhite）。
 */
import { computed, onMounted, type CSSProperties } from 'vue'
import { useRoute } from 'vue-router'
import { useProjectStore } from '@/stores/useProjectStore'
import { projectStructuredData } from '@/utils/structuredData'
import ProjectDetail from '@/components/projects/ProjectDetail.vue'
import SEOHead from '@/components/common/SEOHead.vue'
import projectCardColorsData from '@/assets/data/project-card-colors.json'
import {
  FALLBACK_CARD_COLORS,
  type ProjectCardColorMap,
  type ProjectCardColors
} from '@/types/projectCardColors'

const route = useRoute()
const projectStore = useProjectStore()
const project = projectStore.projects.find((p) => p.id === route.params.id)

const COLOR_MAP: ProjectCardColorMap =
  projectCardColorsData as unknown as ProjectCardColorMap

const colors = computed<ProjectCardColors>(
  () => COLOR_MAP[String(route.params.id)] ?? FALLBACK_CARD_COLORS
)

/** 相对亮度（sRGB 近似）：深底翻白页眉，浅底黑页眉。 */
const isDarkBg = computed<boolean>(() => {
  const hex = colors.value.bg.replace('#', '')
  if (hex.length !== 6) return true
  const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
  const luminance = 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)
  return luminance < 0.5
})

const bgClass = computed<'is-black-bg' | 'is-white-bg'>(() =>
  isDarkBg.value ? 'is-black-bg' : 'is-white-bg'
)

const detailStyle = computed<CSSProperties>(
  () =>
    ({
      '--project-details-bg': colors.value.bg,
      '--project-details-text': colors.value.text,
      '--project-details-highlight': colors.value.text,
      '--project-details-btn-bg': colors.value.text,
      '--project-details-btn-text': colors.value.bg,
      '--project-details-btn-bg-hover': colors.value.bg,
      '--project-details-btn-text-hover': colors.value.text
    }) as CSSProperties
)

onMounted(() => {
  window.scrollTo(0, 0)
})
</script>

<style scoped>
.project-detail-page {
  min-height: 100vh; /* fallback for older browsers */
  min-height: 100dvh; /* dynamic viewport height for mobile */
  /* 每项目一色平涂（无渐变兜底） */
  background: var(--project-details-bg);
  color: var(--project-details-text);

  /* 子树 token 按 colorText 反转：次级字为 colorText 的 opacity 档，
     卡面/边框为 colorText 的低透明档，accent 即 colorText 本身
     （项目色底上蓝 accent 对比不足）。白卡（画廊文字项）自带黑字，不受影响。 */
  --us-text-primary: var(--project-details-text);
  --us-text-secondary: color-mix(in srgb, var(--project-details-text) 80%, transparent);
  --us-text-tertiary: color-mix(in srgb, var(--project-details-text) 65%, transparent);
  --us-surface: color-mix(in srgb, var(--project-details-text) 10%, transparent);
  --us-surface-hover: color-mix(in srgb, var(--project-details-text) 16%, transparent);
  --us-bg-subtle: color-mix(in srgb, var(--project-details-text) 10%, transparent);
  --us-border: color-mix(in srgb, var(--project-details-text) 24%, transparent);
  --us-border-hover: color-mix(in srgb, var(--project-details-text) 38%, transparent);
  --us-glass-bg: color-mix(in srgb, var(--project-details-text) 10%, transparent);
  --us-glass-border: color-mix(in srgb, var(--project-details-text) 24%, transparent);
  --us-material-solid-bg: color-mix(in srgb, var(--project-details-text) 10%, transparent);
  --us-material-solid-border: color-mix(in srgb, var(--project-details-text) 24%, transparent);
  --us-material-elevated-bg: color-mix(in srgb, var(--project-details-text) 10%, transparent);
  --us-material-elevated-border: color-mix(in srgb, var(--project-details-text) 24%, transparent);
  --us-accent: var(--project-details-text);
  --us-accent-subtle: color-mix(in srgb, var(--project-details-text) 14%, transparent);
  --us-accent-border: color-mix(in srgb, var(--project-details-text) 42%, transparent);
}
</style>
