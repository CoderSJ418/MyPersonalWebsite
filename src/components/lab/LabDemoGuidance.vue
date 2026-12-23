<template>
  <section aria-labelledby="lab-guidance-title">
    <h2 id="lab-guidance-title" class="text-lg font-medium text-white">用之前先看看</h2>

    <div class="mt-4 grid gap-4 md:grid-cols-2">
      <article class="rounded-[20px] bg-white p-6">
        <h3 class="font-medium text-black">用在哪</h3>
        <ul class="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-black/60">
          <li v-for="item in effect.useCases" :key="item">{{ item }}</li>
        </ul>
      </article>
      <article class="rounded-[20px] bg-white p-6">
        <h3 class="font-medium text-black">别用在哪</h3>
        <ul class="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-black/60">
          <li v-for="item in effect.avoidWhen" :key="item">{{ item }}</li>
        </ul>
      </article>
      <article class="rounded-[20px] bg-white p-6">
        <h3 class="font-medium text-black">实现要点</h3>
        <div class="mt-3 flex flex-wrap gap-2">
          <span
            v-for="item in effect.stack"
            :key="item"
            class="rounded-full bg-off-white px-3 py-1 text-xs font-medium text-black"
          >
            {{ item }}
          </span>
        </div>
        <ul class="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-black/60">
          <li v-for="item in effect.implementationNotes" :key="item">{{ item }}</li>
        </ul>
      </article>
      <article class="rounded-[20px] bg-white p-6">
        <h3 class="font-medium text-black">性能和无障碍</h3>
        <ul class="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-black/60">
          <li v-for="item in effect.performanceNotes" :key="item">性能：{{ item }}</li>
          <li v-for="item in effect.accessibilityNotes" :key="item">无障碍：{{ item }}</li>
        </ul>
      </article>
    </div>

    <div class="mt-4 rounded-[20px] bg-white p-6 text-sm text-black/60">
      <h3 class="font-medium text-black">可以一起用</h3>
      <div class="mt-3 flex flex-wrap gap-2">
        <RouterLink
          v-for="id in effect.pairings"
          :key="id"
          :to="`/lab/${id}`"
          class="rounded-full bg-off-white px-4 py-2 font-medium text-black transition hover:bg-[#1a2ffb] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]"
        >
          {{ pairingName(id) }}
        </RouterLink>
      </div>
      <div v-if="effect.usedIn.length" class="mt-5">
        <h3 class="font-medium text-black">这个站里用在哪</h3>
        <div class="mt-2 flex flex-wrap gap-4">
          <RouterLink
            v-for="location in effect.usedIn"
            :key="location.path"
            :to="location.path"
            class="font-medium text-[#1a2ffb] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]"
          >
            {{ location.label }}
          </RouterLink>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'

import { findLabEffect } from '@/config/labRegistry'
import type { LabEffect, LabEffectId } from '@/types/lab'

interface Props {
  effect: LabEffect
}

defineProps<Props>()

const pairingName = (id: LabEffectId) => findLabEffect(id)?.name ?? id
</script>
