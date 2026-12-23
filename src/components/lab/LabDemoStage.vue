<template>
  <div
    data-lab-preview
    class="relative min-h-64 overflow-hidden rounded-[20px] bg-white p-4 sm:p-6"
  >
    <div
      v-if="runtimeError"
      class="flex min-h-64 flex-col items-center justify-center gap-3 text-center"
      role="alert"
    >
      <p class="font-medium text-black">这个效果刚才出错了</p>
      <button type="button" class="min-h-11 rounded-full bg-[#1a2ffb] px-5 py-2 font-medium text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]" @click="retry">
        重新加载
      </button>
    </div>
    <component :is="component" v-else :key="renderKey" v-bind="params" />
  </div>
</template>

<script setup lang="ts">
import { onErrorCaptured, ref, watch, type Component } from 'vue'

import type { LabEffectId, LabParams } from '@/types/lab'

interface Props {
  effectId: LabEffectId
  component: Component
  params: LabParams
}

const props = defineProps<Props>()
const runtimeError = ref(false)
const renderKey = ref(0)

onErrorCaptured(() => {
  runtimeError.value = true
  return false
})

watch(
  () => props.effectId,
  () => {
    runtimeError.value = false
    renderKey.value += 1
  }
)

const retry = () => {
  runtimeError.value = false
  renderKey.value += 1
}
</script>
