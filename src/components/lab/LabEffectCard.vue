<template>
  <article class="group relative flex flex-col">
    <div class="overflow-hidden rounded-[20px]">
      <LabLivePreview :effect="effect" />
    </div>
    <div class="pt-4">
      <p class="text-xs text-white/50">{{ categoryLabels[effect.category] }}</p>
      <div class="mt-1.5 flex items-baseline justify-between gap-4">
        <h3 class="text-lg font-medium tracking-tight text-white">{{ effect.name }}</h3>
        <span class="shrink-0 text-sm font-medium text-white">
          打开
          <span class="inline-block transition-transform group-hover:translate-x-1">→</span>
        </span>
      </div>
      <p class="mt-1.5 line-clamp-2 text-sm leading-6 text-white/60">{{ effect.description }}</p>
      <p class="mt-2 truncate text-xs text-white/40">{{ effect.tags.slice(0, 3).join(' · ') }}</p>
    </div>
    <RouterLink
      :to="`/lab/${effect.id}`"
      class="absolute inset-0 z-20 rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb] focus-visible:ring-offset-2 focus-visible:ring-offset-black"
      :aria-label="`打开 ${effect.name}`"
    >
      <span class="sr-only">打开</span>
    </RouterLink>
  </article>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'

import LabLivePreview from '@/components/lab/LabLivePreview.vue'
import type { LabCategory, LabEffect } from '@/types/lab'

interface Props {
  effect: LabEffect
}

defineProps<Props>()

const categoryLabels: Record<LabCategory, string> = {
  background: '背景',
  card: '卡片',
  button: '按钮',
  data: '数据',
  layout: '布局'
}
</script>
