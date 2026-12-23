<template>
  <section class="mt-16" aria-labelledby="motion-scenes-title">
    <div class="flex flex-wrap items-baseline justify-between gap-4">
      <h2 id="motion-scenes-title" class="text-2xl font-medium tracking-tight text-white">
        24 个动效场景，点开可以调参数、看源码。
      </h2>
      <p class="text-sm text-white/50">Three.js · Canvas · Shader · DOM，都有</p>
    </div>

    <div class="mt-10 grid gap-x-5 gap-y-12 md:grid-cols-2 xl:grid-cols-6">
      <MotionSceneCard
        v-for="(scene, index) in featuredMotionScenes"
        :key="scene.id"
        :scene="scene"
        :class="cardClass(index)"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
import MotionSceneCard from '@/components/lab/MotionSceneCard.vue'
import { featuredMotionScenes } from '@/config/motionSceneRegistry'

const cardClass = (index: number) => {
  if ([0, 5, 12, 17].includes(index)) return 'md:col-span-2 xl:col-span-4'
  return 'xl:col-span-2'
}
</script>
