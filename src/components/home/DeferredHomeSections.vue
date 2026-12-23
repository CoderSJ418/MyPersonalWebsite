<template>
  <div ref="triggerRef" class="min-h-[40rem]" data-home-deferred>
    <template v-if="shouldRender">
      <FeaturedBlog />

      <!-- v6：文章段与关于我之间的死空白换成整幅墨水流体带，
           底色与纸面同色，墨在纸上洇开；不再叠三层间距。 -->
      <InkFluidBand variant="band" />

      <AboutSnapshot />

      <StackMarquee />

      <CTASection />
    </template>
  </div>
</template>

<script setup lang="ts">
import { defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue'

const FeaturedBlog = defineAsyncComponent(() => import('@/components/home/FeaturedBlog.vue'))
const InkFluidBand = defineAsyncComponent(() => import('@/components/home/InkFluidBand.vue'))
const AboutSnapshot = defineAsyncComponent(() => import('@/components/home/AboutSnapshot.vue'))
const StackMarquee = defineAsyncComponent(() => import('@/components/home/StackMarquee.vue'))
const CTASection = defineAsyncComponent(() => import('@/components/home/CTASection.vue'))

const triggerRef = ref<HTMLElement | null>(null)
const shouldRender = ref(false)
let observer: IntersectionObserver | null = null

onMounted(() => {
  if (!('IntersectionObserver' in window) || !triggerRef.value) {
    shouldRender.value = true
    return
  }
  observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return
    shouldRender.value = true
    observer?.disconnect()
    observer = null
  }, { rootMargin: '600px 0px', threshold: 0.01 })
  observer.observe(triggerRef.value)
})

onUnmounted(() => observer?.disconnect())
</script>
