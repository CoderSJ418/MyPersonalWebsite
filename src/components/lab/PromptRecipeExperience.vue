<template>
  <article class="px-5 pb-20 pt-[calc(var(--us-header-height)+1.5rem)] md:px-[2.5vw]">
    <nav aria-label="面包屑" class="flex flex-wrap items-center gap-2 text-sm text-white/50">
      <RouterLink to="/lab" class="inline-flex min-h-11 items-center hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]">交互实验室</RouterLink>
      <span aria-hidden="true">/</span>
      <RouterLink :to="`/lab/scenes/${scene.id}`" class="inline-flex min-h-11 items-center hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]">
        {{ scene.title }}
      </RouterLink>
      <span aria-hidden="true">/</span>
      <span aria-current="page" class="text-white">{{ recipe.title }}</span>
    </nav>

    <header class="mt-2 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <p class="text-sm font-medium text-[#c1ff00]">{{ recipe.category }}</p>
        <h1 class="mt-2 text-[11vw] font-medium leading-[1.02] tracking-tight text-white sm:text-[5.5vw]">{{ recipe.title }}</h1>
        <p class="mt-4 max-w-3xl text-lg leading-8 text-white/70">{{ recipe.summary }}</p>
      </div>
      <RouterLink
        :to="`/lab/scenes/${scene.id}`"
        class="inline-flex min-h-11 shrink-0 items-center self-start rounded-full bg-white px-5 text-sm font-medium text-black transition hover:bg-[#1a2ffb] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb] lg:self-auto"
      >
        回到 {{ scene.title }}
      </RouterLink>
    </header>

    <section class="mt-10">
      <div class="mb-3 flex items-center justify-between gap-3">
        <h2 class="text-lg font-medium text-white">预览</h2>
        <button
          type="button"
          class="inline-flex min-h-11 items-center rounded-full bg-white px-5 text-sm font-medium text-black transition hover:bg-[#1a2ffb] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]"
          @click="enterImmersive"
        >
          放大看
        </button>
      </div>

      <div ref="stageRef" :class="stageClass" tabindex="-1" @keydown.esc="exitImmersive" @fullscreenchange="handleFullscreenChange">
        <MotionScenePreview :scene="scene" :params="params" />
        <span class="pointer-events-none absolute bottom-4 left-4 z-10 rounded-full bg-black/45 px-3 py-1.5 text-xs font-medium text-white backdrop-blur">
          {{ presentation.interactionHint }}
        </span>
        <button
          v-if="isImmersive"
          type="button"
          class="absolute right-4 top-4 z-20 inline-flex min-h-11 items-center rounded-full bg-black/60 px-5 text-sm font-medium text-white backdrop-blur transition hover:bg-[#1a2ffb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          @click="exitImmersive"
        >
          退出全屏
        </button>
      </div>
    </section>

    <section class="mt-6" aria-label="参数、提示词和源码">
      <div class="flex flex-wrap gap-2">
        <button
          v-for="item in panelItems"
          :key="item.id"
          type="button"
          class="min-h-11 rounded-full px-5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]"
          :class="activePanel === item.id ? 'bg-[#1a2ffb] text-white' : 'bg-white text-black hover:bg-[#1a2ffb] hover:text-white'"
          :aria-pressed="activePanel === item.id"
          @click="togglePanel(item.id)"
        >
          {{ item.label }}
        </button>
      </div>

      <div v-if="activePanel" class="mt-5">
        <LabParamPanel
          v-if="activePanel === 'params'"
          :params="scene.params"
          :model-value="params"
          :has-changes="hasChanges"
          @update="updateParam"
          @reset="resetParams"
        />
        <PromptRecipePromptPanel v-else-if="activePanel === 'prompt'" :prompt="promptText" />
        <div v-else-if="activePanel === 'design'" class="grid gap-4 md:grid-cols-2">
          <div class="rounded-[20px] bg-white p-6">
            <h3 class="font-medium text-black">长什么样</h3>
            <p class="mt-3 text-sm leading-7 text-black/60">{{ recipe.visualDirection }}</p>
          </div>
          <div class="rounded-[20px] bg-white p-6">
            <h3 class="font-medium text-black">怎么动</h3>
            <p class="mt-3 text-sm leading-7 text-black/60">{{ recipe.motionDirection }}</p>
          </div>
        </div>
        <LabCodePanel
          v-else
          :key="scene.id"
          :effect-id="recipe.effectId"
          :usage="usage"
          :source-loader="scene.loadSource"
          @interaction="handleInteraction"
        />
      </div>
    </section>
  </article>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'

import LabCodePanel from '@/components/lab/LabCodePanel.vue'
import LabParamPanel from '@/components/lab/LabParamPanel.vue'
import MotionScenePreview from '@/components/lab/MotionScenePreview.vue'
import PromptRecipePromptPanel from '@/components/lab/PromptRecipePromptPanel.vue'
import { getScenePresentation } from '@/config/motionSceneExperience'
import { buildPromptRecipeSceneText, createPromptRecipeSceneParams } from '@/config/promptRecipeRegistry'
import { trackLabAnalytics } from '@/services/privacyAnalytics'
import type { LabParams, LabValue } from '@/types/lab'
import type { MotionSceneRuntime } from '@/types/motionScene'
import type { PromptRecipe } from '@/types/promptRecipe'

type PanelId = 'params' | 'prompt' | 'design' | 'source'
const panelItems: { id: PanelId; label: string }[] = [
  { id: 'params', label: '参数' },
  { id: 'prompt', label: '提示词' },
  { id: 'design', label: '设计想法' },
  { id: 'source', label: '源码' }
]

const props = defineProps<{ recipe: PromptRecipe; scene: MotionSceneRuntime }>()
const params = ref<LabParams>({})
const activePanel = ref<PanelId | null>(null)
const stageRef = ref<HTMLElement | null>(null)
const isImmersive = ref(false)
let previousBodyOverflow = ''

const resetParams = () => { params.value = createPromptRecipeSceneParams(props.recipe, props.scene) }
watch([() => props.recipe.id, () => props.scene.id], resetParams, { immediate: true })
const defaults = computed(() => createPromptRecipeSceneParams(props.recipe, props.scene))
const hasChanges = computed(() => props.scene.params.some((param) => params.value[param.key] !== defaults.value[param.key]))
const updateParam = (key: string, value: LabValue) => { params.value = { ...params.value, [key]: value } }
const promptText = computed(() => buildPromptRecipeSceneText(props.recipe, props.scene, params.value))
const usage = computed(() => props.scene.createUsage(params.value))
const presentation = computed(() => getScenePresentation(props.scene.id))
const stageClass = computed(() => isImmersive.value
  ? 'fixed inset-0 z-[100] h-[100dvh] w-[100dvw] overflow-hidden bg-black'
  : 'relative h-[clamp(22rem,52vh,30rem)] overflow-hidden rounded-[20px] bg-white md:h-[clamp(32rem,68vh,44rem)] xl:h-[clamp(37.5rem,68vh,46rem)]'
)
const togglePanel = (id: PanelId) => { activePanel.value = activePanel.value === id ? null : id }

const enterImmersive = async () => {
  const stage = stageRef.value
  previousBodyOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  isImmersive.value = true
  stage?.focus({ preventScroll: true })
  if (!stage || !document.fullscreenEnabled || document.fullscreenElement) return
  try { await stage.requestFullscreen() } catch { /* fixed viewport remains available */ }
}
const restorePageScroll = () => { document.body.style.overflow = previousBodyOverflow }
const exitImmersive = async () => {
  if (document.fullscreenElement) {
    try { await document.exitFullscreen() } catch { /* local state still exits */ }
  }
  isImmersive.value = false
  restorePageScroll()
}
const handleFullscreenChange = () => {
  if (document.fullscreenElement) return
  isImmersive.value = false
  restorePageScroll()
}
const handleInteraction = (name: 'code_expand' | 'code_copy', target?: 'usage' | 'source') => {
  trackLabAnalytics({ event: name, effectId: props.recipe.effectId, copyTarget: name === 'code_copy' ? (target === 'source' ? 'full_source' : 'usage') : undefined })
}
onUnmounted(restorePageScroll)
</script>
