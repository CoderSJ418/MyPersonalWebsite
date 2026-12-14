<script setup lang="ts">
import { computed } from 'vue'
import { useProjectStore } from '@/stores/useProjectStore'

const projectStore = useProjectStore()

const categories = computed(() => projectStore.categories)
const allTechStacks = computed(() => projectStore.allTechStacks)
const selectedCategory = computed(() => projectStore.selectedCategory)
const selectedTechStacks = computed(() => projectStore.selectedTechStacks)

const handleCategoryClick = (category: string | null) => {
  projectStore.filterByCategory(category)
}

const handleTechStackToggle = (techStack: string) => {
  const currentIndex = selectedTechStacks.value.indexOf(techStack)
  if (currentIndex === -1) {
    // 添加技术栈
    projectStore.filterByTechStack([...selectedTechStacks.value, techStack])
  } else {
    // 移除技术栈
    projectStore.filterByTechStack(
      selectedTechStacks.value.filter((_, index) => index !== currentIndex)
    )
  }
}

const clearFilters = () => {
  projectStore.filterByCategory(null)
  projectStore.filterByTechStack([])
}
</script>

<template>
  <div class="tech-stack-filter">
    <div class="tech-stack-filter__section">
      <h3 class="tech-stack-filter__title">分类</h3>
      <div class="tech-stack-filter__categories">
        <button
class="tech-stack-filter__category-btn"
          :class="{ 'tech-stack-filter__category-btn--active': selectedCategory === null }"
          @click="handleCategoryClick(null)">
          全部
        </button>
        <button
v-for="category in categories" :key="category" class="tech-stack-filter__category-btn"
          :class="{ 'tech-stack-filter__category-btn--active': selectedCategory === category }"
          @click="handleCategoryClick(category)">
          {{ category }}
        </button>
      </div>
    </div>

    <div class="tech-stack-filter__section">
      <h3 class="tech-stack-filter__title">技术栈</h3>
      <div class="tech-stack-filter__tech-stacks">
        <button
v-for="techStack in allTechStacks" :key="techStack" class="tech-stack-filter__tech-btn"
          :class="{ 'tech-stack-filter__tech-btn--active': selectedTechStacks.includes(techStack) }"
          @click="handleTechStackToggle(techStack)">
          {{ techStack }}
        </button>
      </div>
    </div>

    <button
v-if="selectedCategory || selectedTechStacks.length > 0" class="tech-stack-filter__clear"
      @click="clearFilters">
      清除筛选
    </button>
  </div>
</template>

<style scoped>
/* v4 体系：标签 .9vw uppercase + 全圆胶囊（darkWhite 底、激活黑底白字，
   蓝只做 hover），无描边矩形钮。 */
.tech-stack-filter {
  display: flex;
  flex-direction: column;
  gap: 2em;
  font-size: clamp(.875rem, 1vw, 2rem);
}

.tech-stack-filter__title {
  margin: 0 0 1em;
  font-size: max(.9vw, .75rem);
  font-weight: 500;
  text-transform: uppercase;
  color: rgba(0, 0, 0, .55);
}

.tech-stack-filter__categories,
.tech-stack-filter__tech-stacks {
  display: flex;
  flex-wrap: wrap;
  gap: .6em;
}

.tech-stack-filter__category-btn,
.tech-stack-filter__tech-btn,
.tech-stack-filter__clear {
  padding: .8em 1.5em;
  background: var(--color-dark-white);
  color: var(--color-black);
  font-size: max(.9vw, .8125rem);
  font-weight: 500;
  border: 0;
  border-radius: 6.25em;
  cursor: pointer;
  transition: background .3s var(--ease-ui), color .3s var(--ease-ui);
}

.tech-stack-filter__category-btn:hover,
.tech-stack-filter__tech-btn:hover,
.tech-stack-filter__clear:hover {
  background: var(--color-white);
}

.tech-stack-filter__category-btn--active,
.tech-stack-filter__tech-btn--active {
  background: var(--color-black);
  color: var(--color-white);
}

.tech-stack-filter__category-btn--active:hover,
.tech-stack-filter__tech-btn--active:hover {
  background: var(--color-blue);
  color: var(--color-white);
}

.tech-stack-filter__clear {
  align-self: flex-start;
  background: transparent;
  text-decoration: underline;
  text-underline-offset: .3em;
}

@media (prefers-reduced-motion: reduce) {
  .tech-stack-filter__category-btn,
  .tech-stack-filter__tech-btn,
  .tech-stack-filter__clear {
    transition: none;
  }
}
</style>
