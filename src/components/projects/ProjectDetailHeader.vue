<script setup lang="ts">
/**
 * ProjectDetailHeader — 项目详情头部
 *
 * 重构：使用 DetailHeader + DetailMeta 通用组件
 * - side-by-side 布局（封面图 + 信息区）
 * - 技术栈标签通过 DetailHeader tags 渲染
 * - 链接按钮通过 links 插槽渲染
 */

import { computed } from 'vue'
import type { ProjectDetail as ProjectDetailType } from '@/types/project'
import DetailHeader from '@/components/common/DetailHeader.vue'
import type { MetaItem } from '@/components/common/DetailMeta.vue'
import { formatDate } from '@/utils/format'

interface Props {
  project: ProjectDetailType
}

const props = defineProps<Props>()

const emit = defineEmits<{
  techStackClick: [techName: string]
}>()

/** 元数据项 */
const metaItems = computed<MetaItem[]>(() => {
  const items: MetaItem[] = [
    { icon: 'layers', value: props.project.category }
  ]
  if (props.project.createdAt) {
    items.push({
      icon: 'calendar',
      value: formatDate(props.project.createdAt),
      datetime: props.project.createdAt
    })
  }
  return items
})

/** 技术栈标签 */
const techTags = computed(() =>
  props.project.techStack.map(t => t.version ? `${t.name} ${t.version}` : t.name)
)

const handleTagClick = (tag: string) => {
  // 从 "Vue 3.4" 格式中提取技术名
  const techName = tag.split(' ')[0]
  emit('techStackClick', techName)
}
</script>

<template>
  <DetailHeader
layout="side-by-side" :category="project.category" :title="project.title"
    :description="project.description" :cover-image="project.coverImage" :cover-alt="project.title"
    :featured="project.featured" :meta-items="metaItems" :tags="techTags" @tag-click="handleTagClick">
    <template #links>
      <a
v-if="project.demoUrl" :href="project.demoUrl" target="_blank" rel="noopener noreferrer"
        class="pdh__link pdh__link--primary">
        打开站点 ↗
      </a>
      <a
v-if="project.githubUrl" :href="project.githubUrl" target="_blank" rel="noopener noreferrer"
        class="pdh__link pdh__link--secondary">
        看源码 ↗
      </a>
    </template>
  </DetailHeader>
</template>

<style scoped>
/* ===== 链接按钮 ===== */
.pdh__link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.9em 1.6em;
  font-size: 0.9375rem;
  font-weight: 500;
  text-decoration: none;
  border-radius: 6.25em;
  background: var(--color-white);
  color: var(--color-black);
  transition: background 0.3s var(--ease-ui), color 0.3s var(--ease-ui);
}

.pdh__link:hover {
  background: var(--color-blue);
  color: var(--color-white);
}

/* ===== 响应式 ===== */
</style>