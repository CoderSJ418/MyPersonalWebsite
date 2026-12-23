<template>
  <section
    class="px-5 pb-24 pt-[calc(var(--us-header-height)+2rem)] md:px-[2.5vw]"
    aria-labelledby="lab-title"
  >
    <header>
      <p class="text-sm font-medium text-[#c1ff00]">24 个动效场景 · 14 个底层组件</p>
      <h1
        id="lab-title"
        class="mt-2 text-[12vw] font-medium leading-[0.95] tracking-tight text-white"
      >
        交互实验室
      </h1>
      <p class="mt-6 max-w-2xl text-lg leading-8 text-white/70">
        我做的交互实验。每个都能调参数，源码可以直接复制走。
      </p>
    </header>

    <MotionSceneGallery />

    <details class="group mt-24 border-t border-white/15">
      <summary
        class="flex cursor-pointer list-none items-center justify-between gap-6 py-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb] [&::-webkit-details-marker]:hidden"
      >
        <div>
          <h2 class="text-3xl font-medium tracking-tight text-white">14 个底层组件</h2>
          <p class="mt-2 text-white/60">背景、卡片、按钮这些小件，拆开看是怎么做出来的。</p>
        </div>
        <span
          class="shrink-0 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-black transition group-hover:bg-[#1a2ffb] group-hover:text-white"
        >
          <span class="group-open:hidden">展开 ↓</span>
          <span class="hidden group-open:inline">收起 ↑</span>
        </span>
      </summary>

      <div class="pb-4 pt-2">
        <div class="flex flex-wrap items-center gap-3">
          <label class="min-w-64 flex-1 sm:max-w-sm">
            <span class="sr-only">搜索交互效果</span>
            <input
              v-model.trim="query"
              type="search"
              placeholder="搜名称、说明或标签"
              class="w-full rounded-full bg-white/10 px-5 py-3 text-white outline-none placeholder:text-white/40 focus-visible:ring-2 focus-visible:ring-[#1a2ffb]"
            />
          </label>
          <div class="flex flex-wrap gap-2" aria-label="效果分类">
            <button
              v-for="category in categories"
              :key="category.value"
              type="button"
              :aria-pressed="selectedCategory === category.value"
              class="rounded-full px-4 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]"
              :class="
                selectedCategory === category.value
                  ? 'bg-[#1a2ffb] text-white'
                  : 'bg-white/10 text-white hover:bg-white/20'
              "
              @click="selectedCategory = category.value"
            >
              {{ category.label }}
            </button>
          </div>
          <label class="flex items-center gap-3 text-sm text-white/60">
            <span class="shrink-0">技术标签</span>
            <select
              v-model="selectedTag"
              class="min-h-11 rounded-full bg-white/10 px-4 py-2.5 text-white outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb] [&>option]:text-black"
            >
              <option value="all">全部标签</option>
              <option v-for="tag in tags" :key="tag" :value="tag">{{ tag }}</option>
            </select>
          </label>
        </div>

        <p class="sr-only" aria-live="polite">找到 {{ filteredEffects.length }} 个效果</p>
        <div
          v-if="filteredEffects.length"
          class="mt-10 grid gap-x-5 gap-y-12 sm:grid-cols-2 xl:grid-cols-3"
        >
          <LabEffectCard v-for="effect in filteredEffects" :key="effect.id" :effect="effect" />
        </div>
        <div v-else class="py-20 text-center">
          <p class="text-lg font-medium text-white">没找到这样的效果</p>
          <button
            type="button"
            class="mt-5 rounded-full bg-[#1a2ffb] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]"
            @click="clearFilters"
          >
            清空搜索和筛选
          </button>
        </div>
      </div>
    </details>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import LabEffectCard from '@/components/lab/LabEffectCard.vue'
import MotionSceneGallery from '@/components/lab/MotionSceneGallery.vue'
import { labRegistry } from '@/config/labRegistry'
import { analyticsConsent, trackLabAnalytics } from '@/services/privacyAnalytics'
import type { LabCategory } from '@/types/lab'

interface CategoryOption {
  label: string
  value: LabCategory | 'all'
}

const categories: CategoryOption[] = [
  { label: '全部', value: 'all' },
  { label: '背景', value: 'background' },
  { label: '卡片', value: 'card' },
  { label: '按钮', value: 'button' },
  { label: '数据', value: 'data' },
  { label: '布局', value: 'layout' }
]
const query = ref('')
const selectedCategory = ref<LabCategory | 'all'>('all')
const selectedTag = ref('all')
const tags = [...new Set(labRegistry.flatMap((effect) => effect.tags))].sort((left, right) =>
  left.localeCompare(right, 'en', { sensitivity: 'base' })
)
const route = useRoute()
const trackedView = ref(false)
const analyticsSources = ['home_cta', 'nav', 'direct', 'internal_link'] as const
const analyticsSource = () => {
  const source = route.query.source
  return typeof source === 'string' && analyticsSources.some((item) => item === source)
    ? source
    : 'direct'
}
watch(
  analyticsConsent,
  (decision) => {
    if (decision !== 'granted' || trackedView.value) return
    trackLabAnalytics({ event: 'lab_view', source: analyticsSource() })
    trackedView.value = true
  },
  { immediate: true }
)
const filteredEffects = computed(() => {
  const term = query.value.toLocaleLowerCase('zh-CN')
  return labRegistry.filter((effect) => {
    const matchesCategory =
      selectedCategory.value === 'all' || effect.category === selectedCategory.value
    const matchesTag = selectedTag.value === 'all' || effect.tags.includes(selectedTag.value)
    const searchable = [
      effect.name,
      effect.description,
      ...effect.tags,
      ...effect.useCases,
      ...effect.stack,
      ...effect.implementationNotes
    ]
      .join(' ')
      .toLocaleLowerCase('zh-CN')
    return matchesCategory && matchesTag && searchable.includes(term)
  })
})
const clearFilters = () => {
  query.value = ''
  selectedCategory.value = 'all'
  selectedTag.value = 'all'
}
</script>
