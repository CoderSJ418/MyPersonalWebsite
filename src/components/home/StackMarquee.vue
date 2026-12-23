<script setup lang="ts">
/**
 * StackMarquee — M16 技术栈跑马灯。
 *
 * Lusion M16（About 页 #about-clients-carousel）只借技术：DOM 横向跑马灯
 * CSS 动画。内容是本站自己的技术栈名文字（skills.json），无任何品牌 Logo
 * 图片、无奖项数字（本站无奖项可晒，不编）。
 *
 * 实现要点：
 * - 两份完全相同的列表拼成轨道，`translateX(0 → -50%)` 无缝循环；
 *   份数由 `MARQUEE_DUPLICATE_COUNT` 唯一决定。
 * - 零 JS 定时器：动画纯 CSS keyframes；悬停暂停只在可悬停设备上生效。
 * - 减少动态：JS 首屏即不渲染复制份（并监听偏好变化），CSS
 *   `prefers-reduced-motion` 媒体查询同时关动画、改静态横排 wrap，
 *   是运行中切换偏好与 JS 未执行时的兜底。
 * - 无障碍：复制份 `aria-hidden`，整体 `aria-label` 说明。
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import skillsData from '@/assets/data/skills.json'
import type { Skill } from '@/types/project'
import {
  MARQUEE_DUPLICATE_COUNT,
  marqueeNames,
  shouldAnimateMarquee
} from '@/utils/stackMarquee'

const skills = computed<Skill[]>(() => skillsData as Skill[])
const names = computed<string[]>(() => marqueeNames(skills.value))
const copies = computed<number[]>(() =>
  Array.from({ length: MARQUEE_DUPLICATE_COUNT }, (_, index) => index)
)

const prefersReducedMotion = ref(false)
let mediaQuery: MediaQueryList | null = null

const handleReducedMotionChange = (event: MediaQueryListEvent): void => {
  prefersReducedMotion.value = event.matches
}

onMounted(() => {
  if (typeof window.matchMedia !== 'function') return
  mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  prefersReducedMotion.value = mediaQuery.matches
  mediaQuery.addEventListener('change', handleReducedMotionChange)
})

onUnmounted(() => {
  mediaQuery?.removeEventListener('change', handleReducedMotionChange)
  mediaQuery = null
})

const showCopy = (copyIndex: number): boolean =>
  shouldAnimateMarquee(prefersReducedMotion.value) || copyIndex === 0
</script>

<template>
  <section class="sm" aria-label="技术栈跑马灯">
    <div class="sm__viewport overflow-hidden">
      <div class="sm__track">
        <ul
          v-for="copyIndex in copies"
          v-show="showCopy(copyIndex)"
          :key="copyIndex"
          class="sm__list"
          :class="{ 'sm__list--duplicate': copyIndex > 0 }"
          :aria-hidden="copyIndex > 0 ? 'true' : undefined"
        >
          <li v-for="name in names" :key="`${copyIndex}-${name}`" class="sm__item">
            <span class="sm__name whitespace-nowrap">{{ name }}</span>
            <span class="sm__dot" aria-hidden="true" />
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* v6 体系：offWhite 平涂 + 上下发丝线，与关于我白面板、联系段同底衔接；
   技能只在这里出现一次（关于我已删技能药丸）。 */
.sm {
  background: var(--color-off-white);
  border-top: 1px solid rgba(0, 0, 0, .14);
  border-bottom: 1px solid rgba(0, 0, 0, .14);
  padding-top: 1.6rem;
  padding-bottom: 1.6rem;
}

.sm__track {
  display: flex;
  width: max-content;
  will-change: transform;
  animation: stack-marquee-scroll var(--sm-duration, 45s) linear infinite;
}

/* 移动优先：基准（窄屏）45s 一圈；>= 813px（Lusion MOBILE_WIDTH 812 + 1）30s。 */
@media (min-width: 813px) {
  .sm__track {
    --sm-duration: 30s;
  }
}

@keyframes stack-marquee-scroll {
  from {
    transform: translateX(0);
  }

  to {
    transform: translateX(-50%);
  }
}

/* 悬停暂停：只在可悬停设备上生效，触屏点按不冻结跑马灯。 */
@media (hover: hover) {
  .sm:hover .sm__track {
    animation-play-state: paused;
  }
}

.sm__list {
  display: flex;
  align-items: center;
  list-style: none;
  margin: 0;
  padding: 0;
  padding-right: var(--us-space-8);
  gap: var(--us-space-8);
}

.sm__item {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--us-space-8);
}

.sm__name {
  font-size: clamp(1.125rem, 1.6vw, 1.75rem);
  font-weight: 400;
  letter-spacing: -.01em;
  color: var(--color-black);
}

/* 分隔点用体系蓝，与胶囊按钮黑圆点同语言 */
.sm__dot {
  flex-shrink: 0;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--color-blue);
}

/* 减少动态：动画全关，改静态横排 wrap；复制份隐藏（JS 的 v-show 是首选，CSS 是兜底）。
   注意 wrap 必须落在 .sm__list 上：轨道里只有一条列表，轨道自身 wrap 不会让列表内换行。 */
@media (prefers-reduced-motion: reduce) {
  .sm__track {
    width: 100%;
    flex-wrap: wrap;
    justify-content: center;
    animation: none;
  }

  .sm__list {
    width: 100%;
    flex-wrap: wrap;
    justify-content: center;
    padding-right: 0;
  }

  .sm__list--duplicate {
    display: none;
  }
}
</style>
