<template>
  <article class="px-5 pb-20 pt-[calc(var(--us-header-height)+1.5rem)] md:px-[2.5vw]">
    <nav aria-label="面包屑" class="flex flex-wrap items-center gap-2 text-sm text-white/50">
      <RouterLink to="/lab" class="inline-flex min-h-11 items-center hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]">交互实验室</RouterLink>
      <span aria-hidden="true">/</span>
      <span aria-current="page" class="text-white">{{ scene.title }}</span>
    </nav>

    <header class="mt-2">
      <p class="text-sm font-medium text-[#c1ff00]">{{ scene.referenceCategory }}</p>
      <h1 class="mt-2 text-[11vw] font-medium leading-[1.02] tracking-tight text-white sm:text-[5.5vw]">
        {{ scene.title }}
      </h1>
      <p class="mt-4 max-w-3xl text-lg leading-8 text-white/70">{{ scene.subtitle }}</p>
    </header>

    <section class="mt-10 grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div class="min-w-0">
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
          <span class="pointer-events-none absolute bottom-4 left-4 z-10 rounded-full bg-black/45 px-3 py-1.5 text-xs font-medium text-white backdrop-blur">{{ presentation.interactionHint }}</span>
          <button
            v-if="isImmersive"
            type="button"
            class="absolute right-4 top-4 z-20 inline-flex min-h-11 items-center rounded-full bg-black/60 px-5 text-sm font-medium text-white backdrop-blur transition hover:bg-[#1a2ffb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            @click="exitImmersive"
          >
            退出全屏
          </button>
        </div>
        <p class="mt-4 text-xs leading-5 text-white/50">
          参考：MotionSites 公开预览里的 {{ scene.referenceName }}，代码自己写的。
          <a :href="scene.referenceUrl" target="_blank" rel="noopener noreferrer" class="text-white underline underline-offset-4 hover:text-[#c1ff00] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]">去看看原作 ↗</a>
        </p>
      </div>

      <aside class="xl:sticky xl:top-[calc(var(--us-header-height)+1.5rem)] xl:self-start">
        <LabParamPanel :params="scene.params" :model-value="params" :has-changes="hasChanges" @update="updateParam" @reset="resetParams" />
        <details v-if="recipes.length" class="group mt-4 rounded-[20px] bg-white p-5">
          <summary class="cursor-pointer list-none font-medium text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb] [&::-webkit-details-marker]:hidden">
            配套提示词 · {{ recipes.length }}
            <span class="float-right text-black/40 group-open:hidden">展开 ↓</span>
            <span class="float-right hidden text-black/40 group-open:inline">收起 ↑</span>
          </summary>
          <p class="mt-2 text-xs leading-5 text-black/50">想换个方向做？这些提示词可以直接拿去用。</p>
          <div class="mt-3 flex flex-wrap gap-2">
            <RouterLink
              v-for="recipe in recipes"
              :key="recipe.id"
              :to="`/lab/prompts/${recipe.id}`"
              class="rounded-full bg-off-white px-3 py-1.5 text-xs font-medium text-black transition hover:bg-[#1a2ffb] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]"
            >
              {{ recipe.title }}
            </RouterLink>
          </div>
        </details>
      </aside>
    </section>

    <div class="mt-6">
      <LabCodePanel :key="scene.id" :effect-id="analyticsEffectId" :usage="usage" :source-loader="scene.loadSource" />
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import LabCodePanel from '@/components/lab/LabCodePanel.vue'
import LabParamPanel from '@/components/lab/LabParamPanel.vue'
import MotionScenePreview from '@/components/lab/MotionScenePreview.vue'
import { getScenePresentation } from '@/config/motionSceneExperience'
import { createMotionSceneParams } from '@/config/motionSceneRegistry'
import { findPromptRecipe, promptRecipeRegistry } from '@/config/promptRecipeRegistry'
import type { LabEffectId, LabParams, LabValue } from '@/types/lab'
import type { MotionSceneRuntime } from '@/types/motionScene'

interface Props {
  scene: MotionSceneRuntime
}

const props = defineProps<Props>()
const params = ref<LabParams>({})
const stageRef = ref<HTMLElement | null>(null)
const isImmersive = ref(false)
let previousBodyOverflow = ''
const resetParams=()=>{params.value=createMotionSceneParams(props.scene)}
watch(()=>props.scene.id,resetParams,{immediate:true})
const defaults=computed(()=>createMotionSceneParams(props.scene))
const hasChanges=computed(()=>props.scene.params.some(param=>params.value[param.key]!==defaults.value[param.key]))
const updateParam=(key:string,value:LabValue)=>{params.value={...params.value,[key]:value}}
const usage = computed(() => props.scene.createUsage(params.value))
const presentation = computed(() => getScenePresentation(props.scene.id))
const recipes = computed(() => promptRecipeRegistry.filter((recipe) => props.scene.recipeIds.includes(recipe.id)))
const analyticsEffectId = computed<LabEffectId>(
  () => findPromptRecipe(props.scene.recipeIds[0] ?? '')?.effectId ?? 'aurora'
)
const stageClass = computed(() =>
  isImmersive.value
    ? 'fixed inset-0 z-[100] h-[100dvh] w-[100dvw] overflow-hidden bg-black'
    : 'relative h-[clamp(22rem,52vh,30rem)] overflow-hidden rounded-[20px] bg-white md:h-[clamp(32rem,68vh,44rem)] xl:h-[clamp(37.5rem,68vh,46rem)]'
)

const enterImmersive = async () => {
  const stage = stageRef.value
  previousBodyOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  isImmersive.value = true
  stage?.focus({ preventScroll: true })
  if (!stage || !document.fullscreenEnabled || document.fullscreenElement) return
  try {
    await stage.requestFullscreen()
  } catch {
    // Fullscreen may be unavailable; the fixed viewport mode remains as fallback.
  }
}

const restorePageScroll = () => {
  document.body.style.overflow = previousBodyOverflow
}

const exitImmersive = async () => {
  if (document.fullscreenElement) {
    try {
      await document.exitFullscreen()
    } catch {
      // The local immersive state still exits even if the browser API rejects.
    }
  }
  isImmersive.value = false
  restorePageScroll()
}

const handleFullscreenChange = () => {
  if (document.fullscreenElement) return
  isImmersive.value = false
  restorePageScroll()
}

onUnmounted(restorePageScroll)
</script>
