<template>
  <div ref="shellRef" class="flow-shell">
    <div class="flow-grid" aria-label="AI 干活的流程">
      <div
        v-for="(step, index) in steps"
        :key="step.label"
        class="flow-step"
        :class="{ 'flow-step--active': index === activeStep, 'flow-step--done': index < activeStep }"
      >
        <div class="flow-icon">{{ step.icon }}</div>
        <span>{{ step.label }}</span>
        <small>{{ step.detail }}</small>
      </div>
      <div class="flow-line" aria-hidden="true">
        <span :style="{ width: progressWidth }"></span>
      </div>
    </div>

    <div class="flow-evidence">
      <span class="flow-dot"></span>
      <strong>{{ evidenceTitle }}</strong>
      <small>{{ evidenceDetail }}</small>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
interface Props {
  interval?: number
}
const props = withDefaults(defineProps<Props>(), { interval: 1050 })
const steps = [
  { icon: '01', label: '看需求', detail: '先弄清要什么' },
  { icon: '02', label: '读代码', detail: '看现有代码怎么写的' },
  { icon: '03', label: '改代码', detail: '只改需要改的' },
  { icon: '04', label: '跑起来验', detail: '真跑一遍看看' },
  { icon: '05', label: '确认没问题', detail: '没问题再交付' }
]
const shellRef = ref<HTMLElement | null>(null)
const activeStep = ref(0)
const prefersReducedMotion = ref(false)
let timer = 0
let observer: IntersectionObserver | null = null
/** 是否在视口内：离屏时停掉定时器，别在后台空转。 */
let inView = false
const progressWidth = computed(() => {
  const maxIndex = steps.length - 1
  return maxIndex <= 0 ? '0%' : String((activeStep.value / maxIndex) * 100) + '%'
})
const evidenceTitle = computed(() =>
  activeStep.value === steps.length - 1 ? '都验过了' : '正在做'
)
const evidenceDetail = computed(() =>
  activeStep.value === steps.length - 1
    ? '类型检查 · 浏览器实测 · 改动清单'
    : steps[activeStep.value]?.detail ?? ''
)

const stopTimer = () => {
  window.clearInterval(timer)
  timer = 0
}
const startTimer = () => {
  if (timer !== 0 || prefersReducedMotion.value || !inView) return
  timer = window.setInterval(() => {
    activeStep.value = (activeStep.value + 1) % steps.length
  }, props.interval)
}

onMounted(() => {
  prefersReducedMotion.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (prefersReducedMotion.value) {
    activeStep.value = steps.length - 1
    return
  }
  if (!shellRef.value || !('IntersectionObserver' in window)) {
    inView = true
    startTimer()
    return
  }
  observer = new IntersectionObserver((entries) => {
    inView = entries.some((entry) => entry.isIntersecting)
    if (inView) {
      startTimer()
    } else {
      stopTimer()
    }
  })
  observer.observe(shellRef.value)
})

watch(
  () => props.interval,
  () => {
    stopTimer()
    startTimer()
  }
)

onUnmounted(() => {
  stopTimer()
  observer?.disconnect()
})
</script>

<style scoped>
.flow-shell {
  display: grid;
  height: 100%;
  min-height: 20rem;
  align-content: space-evenly;
  gap: 1.5rem;
  /* 字号随视口放大，步骤块不再小而居中留大片空置 */
  font-size: clamp(0.875rem, 1vw, 1.25rem);
  overflow: hidden;
  border-radius: 20px;
  background:
    radial-gradient(circle at 50% 20%, rgb(26 47 251 / 10%), transparent 42%),
    #f0f1fa;
  padding: 2rem;
}
.flow-grid {
  position: relative;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.65rem;
}
.flow-step {
  position: relative;
  z-index: 2;
  display: grid;
  gap: 0.35rem;
  min-width: 0;
  border-radius: 20px;
  background: #fff;
  min-height: 9.5em;
  padding: 2em 0.4em;
  align-content: center;
  text-align: center;
  transition:
    transform 240ms ease,
    background-color 240ms ease,
    color 240ms ease;
}
.flow-step--active {
  transform: translateY(-0.35rem);
  background: #1a2ffb;
}
.flow-step--active .flow-icon,
.flow-step--active span,
.flow-step--active small {
  color: #fff;
}
.flow-icon {
  font-size: 0.9em;
  font-weight: 500;
  letter-spacing: 0.08em;
  color: #1a2ffb;
}
.flow-step span {
  overflow: hidden;
  font-size: 0.95em;
  letter-spacing: -0.01em;
  font-weight: 500;
  color: #000;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.flow-step small {
  color: rgb(0 0 0 / 50%);
  font-size: 0.82em;
}
.flow-line {
  position: absolute;
  z-index: 1;
  left: 8%;
  right: 8%;
  top: 50%;
  height: 2px;
  overflow: hidden;
  background: rgb(0 0 0 / 10%);
}
.flow-line span {
  display: block;
  height: 100%;
  background: #1a2ffb;
  transition: width 500ms cubic-bezier(0.16, 1, 0.3, 1);
}
.flow-evidence {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  justify-self: center;
  border-radius: 999px;
  background: #fff;
  padding: 0.85rem 1.2rem;
}
.flow-dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: #1a2ffb;
}
.flow-evidence strong {
  font-size: 1em;
  font-weight: 500;
  color: #000;
}
.flow-evidence small {
  font-size: 0.75em;
  color: rgb(0 0 0 / 50%);
}

.flow-step--active .flow-icon,
.flow-step--active span,
.flow-step--active small { color: #fff; }
@media (max-width: 640px) {
  .flow-shell {
    padding: 1.25rem;
  }
  .flow-grid {
    grid-template-columns: 1fr;
  }
  .flow-line {
    display: none;
  }
}
</style>
