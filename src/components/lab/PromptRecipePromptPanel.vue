<template>
  <section class="rounded-[20px] bg-white p-6" aria-labelledby="recipe-prompt-title">
    <div class="flex flex-wrap items-center justify-between gap-3">
<h2 id="recipe-prompt-title" class="font-medium text-black">提示词</h2>
      <button
        type="button"
        class="min-h-11 rounded-full bg-[#1a2ffb] px-5 py-2 text-sm font-medium text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]"
        @click="copyPrompt"
      >
        {{ copied ? '已复制 ✓' : '复制提示词' }}
      </button>
    </div>

    <pre class="mt-4 max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-[20px] bg-black p-5 text-xs leading-6 text-white">{{ prompt }}</pre>

    <p class="mt-3 text-xs leading-5 text-black/50">
      参数改了，这里会跟着变。参考了 MotionSites 的公开预览，提示词是自己写的。
    </p>
  </section>
</template>

<script setup lang="ts">
import { onUnmounted, ref } from 'vue'

interface Props {
  prompt: string
}

const props = defineProps<Props>()
const copied = ref(false)
let timer = 0

const copyPrompt = async () => {
  if (!navigator.clipboard) return
  await navigator.clipboard.writeText(props.prompt)
  copied.value = true
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    copied.value = false
  }, 1800)
}

onUnmounted(() => window.clearTimeout(timer))
</script>
