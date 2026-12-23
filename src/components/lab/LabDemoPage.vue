<template>
  <article class="px-5 pb-20 pt-[calc(var(--us-header-height)+1.5rem)] md:px-[2.5vw]">
    <nav aria-label="面包屑" class="flex items-center gap-2 text-sm text-white/50">
      <RouterLink
        to="/lab"
        class="inline-flex min-h-11 items-center hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]"
      >
        交互实验室
      </RouterLink>
      <span aria-hidden="true">/</span>
      <span aria-current="page" class="text-white">{{ effect.name }}</span>
    </nav>
    <header class="mt-2">
      <p class="text-sm font-medium text-[#c1ff00]">{{ effect.tags.join(' · ') }}</p>
      <h1 class="mt-2 text-[11vw] font-medium leading-[1.02] tracking-tight text-white sm:text-[5.5vw]">
        {{ effect.name }}
      </h1>
      <p class="mt-4 max-w-3xl text-lg leading-8 text-white/70">{{ effect.description }}</p>
    </header>
    <div class="mt-10">
      <LabDemoStage :effect-id="effect.id" :component="effect.component" :params="params" />
    </div>
    <div class="mt-6">
      <LabParamPanel
        :params="effect.params"
        :model-value="params"
        :has-changes="hasChanges"
        @update="updateParam"
        @reset="resetParams"
      />
    </div>
    <div class="mt-6">
      <LabDemoGuidance :effect="effect" />
    </div>
    <div class="mt-6">
      <LabCodePanel
        :key="effect.id"
        :effect-id="effect.id"
        :usage="usage"
        :source-loader="effect.loadSource"
        @interaction="handleInteraction"
      />
    </div>
    <aside class="mt-6 grid gap-6 rounded-[20px] bg-white p-6 text-sm leading-6 text-black/60 sm:grid-cols-2">
      <div>
        <h2 class="mb-2 font-medium text-black">兼容性</h2>
        <p>{{ effect.compatibility.browsers }}</p>
        <p class="mt-1">{{ effect.compatibility.fallback }}</p>
      </div>
      <div>
        <h2 class="mb-2 font-medium text-black">源码</h2>
        <p>{{ effect.license }} · {{ originLabel }}</p>
        <p class="mt-1">依赖：{{ effect.dependencies.join('、') }}</p>
      </div>
    </aside>
  </article>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'

import LabCodePanel from '@/components/lab/LabCodePanel.vue'
import LabDemoGuidance from '@/components/lab/LabDemoGuidance.vue'
import LabDemoStage from '@/components/lab/LabDemoStage.vue'
import LabParamPanel from '@/components/lab/LabParamPanel.vue'
import { analyticsConsent, trackLabAnalytics } from '@/services/privacyAnalytics'
import type { LabEffect, LabParams, LabValue } from '@/types/lab'

interface Props {
  effect: LabEffect
}

const props = defineProps<Props>()
const params = ref<LabParams>({})
const trackedDemoId = ref<LabEffect['id'] | null>(null)

const defaults = (): LabParams =>
  Object.fromEntries(props.effect.params.map((param) => [param.key, param.defaultValue]))
const resetParams = () => {
  params.value = defaults()
}
watch(() => props.effect.id, resetParams, { immediate: true })
watch(
  [analyticsConsent, () => props.effect.id],
  ([decision, effectId]) => {
    if (decision !== 'granted' || trackedDemoId.value === effectId) return
    trackLabAnalytics({
      event: 'demo_open',
      effectId,
      category: props.effect.category
    })
    trackedDemoId.value = effectId
  },
  { immediate: true }
)

const updateParam = (key: string, value: LabValue) => {
  params.value = { ...params.value, [key]: value }
}
const hasChanges = computed(() =>
  props.effect.params.some((param) => params.value[param.key] !== param.defaultValue)
)
const usage = computed(() => props.effect.createUsage(params.value))
const originLabel = computed(
  () =>
    ({
      original: '自己写的',
      'clean-room': '照着效果自己重写的',
      'mit-adaptation': 'MIT 改编'
    })[props.effect.implementationOrigin]
)

const handleInteraction = (name: 'code_expand' | 'code_copy', target?: 'usage' | 'source') => {
  if (name === 'code_expand') {
    trackLabAnalytics({ event: name, effectId: props.effect.id })
    return
  }
  trackLabAnalytics({
    event: name,
    effectId: props.effect.id,
    copyTarget: target === 'source' ? 'full_source' : 'usage'
  })
}
</script>
