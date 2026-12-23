<template>
  <SEOHead
    :title="scene ? scene.title : '效果不存在'"
    :description="scene?.subtitle ?? '没有找到这个效果。'"
    type="website"
    :robots="scene ? 'index,follow' : 'noindex,nofollow'"
  />
  <div class="min-h-screen bg-black text-white" data-bg-class="is-black-bg">
  <MotionSceneStudio v-if="scene" :scene="scene" />
  <section v-else class="px-5 pb-24 pt-[calc(var(--us-header-height)+3rem)] md:px-[2.5vw]">
    <p class="text-sm font-medium text-[#c1ff00]">404</p>
    <h1 class="mt-3 text-[11vw] font-medium leading-[1.02] tracking-tight text-white sm:text-[5.5vw]">没有找到这个效果</h1>
    <p class="mt-5 max-w-xl text-lg leading-8 text-white/70">这个场景不在实验室里，可能已经下线了。回去看看别的吧。</p>
    <RouterLink to="/lab" class="mt-8 inline-flex min-h-11 items-center rounded-full bg-[#1a2ffb] px-6 py-3 font-medium text-white transition hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]">返回交互实验室</RouterLink>
  </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import SEOHead from '@/components/common/SEOHead.vue'
import MotionSceneStudio from '@/components/lab/MotionSceneStudio.vue'
import { findMotionScene } from '@/config/motionSceneRegistry'

const props=defineProps<{id:string}>()
const scene=computed(()=>findMotionScene(props.id))
onMounted(()=>window.scrollTo({top:0}))
</script>
