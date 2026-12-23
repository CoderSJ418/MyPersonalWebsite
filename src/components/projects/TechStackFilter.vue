<script setup lang="ts">
/**
 * Projects 控件行：六个项目不需要三层筛选。
 * 一排分类胶囊 + 一个搜索框；技术栈筛选只在从详情页带过来时
 * 以可清除的胶囊出现，不常驻占地方。
 */
import { computed } from 'vue'
import { Search, X } from 'lucide-vue-next'
import { useProjectStore } from '@/stores/useProjectStore'

const projectStore = useProjectStore()

const categories = computed(() => projectStore.categories)
const selectedCategory = computed(() => projectStore.selectedCategory)
const selectedTechStacks = computed(() => projectStore.selectedTechStacks)
const searchQuery = computed({
  get: () => projectStore.searchQuery,
  set: (val: string) => projectStore.searchProjects(val)
})
const hasActiveFilter = computed(
  () => selectedCategory.value !== null || selectedTechStacks.value.length > 0 || searchQuery.value !== ''
)

const clearAll = () => {
  projectStore.filterByCategory(null)
  projectStore.filterByTechStack([])
  projectStore.searchProjects('')
}
</script>

<template>
  <div class="project-controls">
    <div class="project-controls__filters" role="group" aria-label="按分类筛选项目">
      <button
        type="button"
        class="project-controls__pill"
        :class="{ 'project-controls__pill--active': selectedCategory === null }"
        @click="projectStore.filterByCategory(null)"
      >
        全部
      </button>
      <button
        v-for="category in categories"
        :key="category"
        type="button"
        class="project-controls__pill"
        :class="{ 'project-controls__pill--active': selectedCategory === category }"
        @click="projectStore.filterByCategory(category)"
      >
        {{ category }}
      </button>

      <button
        v-for="tech in selectedTechStacks"
        :key="tech"
        type="button"
        class="project-controls__pill project-controls__pill--active"
        :aria-label="`清除技术筛选 ${tech}`"
        @click="projectStore.filterByTechStack(selectedTechStacks.filter((t) => t !== tech))"
      >
        {{ tech }}
        <X :size="13" aria-hidden="true" />
      </button>

      <button
        v-if="hasActiveFilter"
        type="button"
        class="project-controls__clear"
        @click="clearAll"
      >
        清除筛选
      </button>
    </div>

    <div class="project-controls__search">
      <Search class="project-controls__search-icon" aria-hidden="true" />
      <input
        v-model="searchQuery"
        type="text"
        class="project-controls__search-input"
        placeholder="搜项目名或技术，比如 uni-app"
        aria-label="搜索项目"
      />
      <button
        v-if="searchQuery"
        type="button"
        class="project-controls__search-clear"
        aria-label="清除搜索"
        @click="projectStore.searchProjects('')"
      >
        <X :size="15" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
/* v6 体系：一排胶囊（darkWhite 底、激活黑底白字、hover 铺蓝）+ 白面搜索胶囊 */
.project-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1em 2em;
  font-size: clamp(0.875rem, 1vw, 2rem);
}

.project-controls__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6em;
}

.project-controls__pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4em;
  padding: 0.8em 1.5em;
  background: var(--color-dark-white);
  color: var(--color-black);
  font-size: max(0.9vw, 0.8125rem);
  font-weight: 500;
  border: 0;
  border-radius: 6.25em;
  cursor: pointer;
  transition: background 0.3s var(--ease-ui), color 0.3s var(--ease-ui);
}

.project-controls__pill:hover {
  background: var(--color-white);
}

.project-controls__pill--active {
  background: var(--color-black);
  color: var(--color-white);
}

.project-controls__pill--active:hover {
  background: var(--color-blue);
  color: var(--color-white);
}

.project-controls__clear {
  padding: 0.8em 0.4em;
  background: transparent;
  border: 0;
  color: rgba(0, 0, 0, 0.6);
  font-size: max(0.9vw, 0.8125rem);
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 0.3em;
  cursor: pointer;
}

.project-controls__clear:hover {
  color: var(--color-blue);
}

.project-controls__search {
  position: relative;
  flex: 0 1 26em;
  min-width: min(100%, 18em);
}

.project-controls__search-icon {
  position: absolute;
  left: 1.3em;
  top: 50%;
  transform: translateY(-50%);
  width: 1.1em;
  height: 1.1em;
  color: rgba(0, 0, 0, 0.45);
  pointer-events: none;
}

.project-controls__search-input {
  width: 100%;
  padding: 1em 3em 1em 3.1em;
  background: var(--color-white);
  border: 0;
  border-radius: 6.25em;
  font-size: max(0.95vw, 0.9375rem);
  font-weight: 400;
  color: var(--color-black);
  outline: none;
}

.project-controls__search-input:focus-visible {
  box-shadow: 0 0 0 2px var(--color-blue);
}

.project-controls__search-input::placeholder {
  color: rgba(0, 0, 0, 0.4);
}

.project-controls__search-clear {
  position: absolute;
  right: 0.6em;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2em;
  height: 2em;
  background: var(--color-off-white);
  border: 0;
  border-radius: 50%;
  color: rgba(0, 0, 0, 0.6);
  cursor: pointer;
}

.project-controls__search-clear:hover {
  color: var(--color-blue);
}

@media (prefers-reduced-motion: reduce) {
  .project-controls__pill {
    transition: none;
  }
}
</style>
