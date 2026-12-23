<!--
  EndOfPageTurn — 滚到底转页（DOM 降级版，不接管滚动），全局挂载在
  App.vue 末屏容器内、<Footer/> 之后（页脚在上、蓝块在下合成一屏）；
  哨兵 Teleport 到 App.vue 末尾专用容器 #page-turn-sentinel-target
  （页面最底部）。

  v6 重做（2026-12-22 页尾误触 + 死空白）：提示不再是武装后才
  展开的细条（footer 未及可读就跳页、展开还顶布局），而是常驻的
  整幅“下一页”大块——纯蓝平涂、路由名大字、整块可点。
  v9 重排（2026-12-23 用户反馈）：蓝块原在页脚上方，滚到底只剩
  一条蓝带压屏、文字滚出且可见比不足守卫阈值；改到页脚之下，
  与页脚合成恰好一屏的末屏，蓝块完整露出。
  自动转页须先静置 900ms，再累计 360px 故意 overscroll
  （useEndOfPageTurn 状态机），连续滚动惯性永远攒不满。

  可见性守卫（DEFECT-1 加强）：tryTurn 前实测大块至少 55% 在
  视口内、中心点在视口内且未被宇航员舞台/顶栏盖住，否则
  绝不自动转页；点击链接不受影响。键盘绝不触发；减少动态时
  不监听 wheel/touch，只留静态链接。
-->
<template>
  <section
    v-if="nextRoute !== null"
    ref="promptBarRef"
    data-testid="page-turn-prompt"
    class="page-turn"
    :class="{ 'page-turn--armed': armed }"
    aria-label="下一页"
  >
    <RouterLink :to="nextRoute.path" class="page-turn__link">
      <span class="page-turn__label">下一页 · Next</span>
      <span class="page-turn__name">
        {{ nextRoute.name }}
        <span class="page-turn__arrow" aria-hidden="true">→</span>
      </span>
      <span class="page-turn__hint">
        {{
          prefersReducedMotion
            ? '点这里前往'
            : armed
              ? '停一停，再继续向下滚动，或点这里前往'
              : '滚到底后继续向下滚动，或点这里前往'
        }}
      </span>
    </RouterLink>
  </section>
  <!--
    末段哨兵：必须在页面最底部（全部内容之后）。defer 让 Teleport
    在整树挂载后解析容器；不要直接 Teleport 到 #app（会插到页顶）。
    高 16px 防亚像素布局让可见比跌破 0.9 阈值。
  -->
  <Teleport defer to="#page-turn-sentinel-target" :disabled="!canTeleport">
    <div
      ref="sentinelRef"
      data-testid="page-turn-sentinel"
      aria-hidden="true"
      class="page-turn-sentinel h-4 w-full"
    />
  </Teleport>
</template>

<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, toRef } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import pageTurnData from '@/assets/data/page-turn.json'
import type { PageTurnEntry } from '@/types/pageTurn'
import {
  END_SECTION_ACTIVE_THRESHOLD,
  PAGE_TURN_TOUCH_SWIPE_PX,
  isNearBottom,
  useEndOfPageTurn
} from '@/composables/useEndOfPageTurn'

const props = withDefaults(
  defineProps<{
    /** 转场进行中（App 传入 wipePhase !== 'idle'）；转场中不触发。 */
    wipeActive?: boolean
    /** 预加载器显示中（App 传入 showPreloader）；显示中不触发。 */
    preloaderVisible?: boolean
  }>(),
  {
    wipeActive: false,
    preloaderVisible: false
  }
)

const router = useRouter()
const pages: readonly PageTurnEntry[] = pageTurnData

/**
 * 提示大块是否真的可读：至少 55% 落在视口内（与页脚同屏时
 * 大块顶边可略出屏），且中心点最上层元素是
 * 大块自身或其子元素（未被宇航员 fixed 舞台、顶栏或横幅盖住）。
 * 量不到一律返回 false（fail-closed，v6 起不再 fail-open）。
 */
const promptBarRef = ref<HTMLElement | null>(null)
const isPromptVisible = (): boolean => {
  const el = promptBarRef.value
  if (!el || typeof el.getBoundingClientRect !== 'function') return false
  const rect = el.getBoundingClientRect()
  if (rect.height === 0 || rect.width === 0) return false
  const visibleHeight =
    Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0)
  if (visibleHeight / rect.height < 0.55) return false
  const centerY = rect.top + rect.height / 2
  if (centerY < 0 || centerY > window.innerHeight) return false
  const topElement = document.elementFromPoint(
    rect.left + rect.width / 2,
    centerY
  )
  return topElement !== null && (topElement === el || el.contains(topElement))
}

const { armed, nextRoute, prefersReducedMotion, armFromObserver, noteScrollUp, tryTurn } =
  useEndOfPageTurn(router, {
    pages,
    wipeActive: toRef(props, 'wipeActive'),
    preloaderVisible: toRef(props, 'preloaderVisible'),
    promptVisible: isPromptVisible
  })

const sentinelRef = ref<HTMLDivElement | null>(null)
const canTeleport = ref(false)

let observer: IntersectionObserver | null = null
let touchStartY: number | null = null
let touchStartedAtMs = 0

const checkNearBottom = (): boolean =>
  isNearBottom(window.scrollY, window.innerHeight, document.documentElement.scrollHeight)

const onScroll = (): void => {
  const scrollY = window.scrollY
  noteScrollUp(scrollY)
  // 无 IntersectionObserver 环境的兜底：用滚动位置直接武装。
  if (observer === null && nextRoute.value !== null) {
    armFromObserver(1, checkNearBottom(), scrollY)
  }
}

/** WheelEvent.deltaY 归一化到 px（line=16px，page=一屏）。 */
const wheelMagnitudePx = (event: WheelEvent): number => {
  if (event.deltaMode === 1) return event.deltaY * 16
  if (event.deltaMode === 2) return event.deltaY * window.innerHeight
  return event.deltaY
}

const onWheel = (event: WheelEvent): void => {
  if (event.deltaY > 0) {
    tryTurn('wheel-down', wheelMagnitudePx(event))
  } else if (event.deltaY < 0) {
    noteScrollUp(window.scrollY)
  }
}

const onTouchStart = (event: TouchEvent): void => {
  const touch = event.touches[0]
  touchStartY = touch === undefined ? null : touch.clientY
  touchStartedAtMs = Date.now()
}

const onTouchEnd = (event: TouchEvent): void => {
  if (touchStartY === null) return
  const touch = event.changedTouches[0]
  const startY = touchStartY
  touchStartY = null
  if (touch === undefined) return
  const deltaY = startY - touch.clientY
  if (deltaY > PAGE_TURN_TOUCH_SWIPE_PX) {
    // 上滑 = 向下滚动意图；位移即 overscroll 量，手势起点时刻
    // 用于排除“把页面滚到底的那一滑”本身。
    tryTurn('touch-up', deltaY, touchStartedAtMs)
  } else if (deltaY < -PAGE_TURN_TOUCH_SWIPE_PX) {
    noteScrollUp(window.scrollY)
  }
}

onMounted(async () => {
  canTeleport.value = document.getElementById('page-turn-sentinel-target') !== null
  // 等 Teleport 把哨兵移到 #app 末尾后再监听，否则量到的是旧位置。
  await nextTick()
  if (typeof IntersectionObserver !== 'undefined' && sentinelRef.value !== null) {
    observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (entry === undefined) return
        armFromObserver(entry.intersectionRatio, checkNearBottom(), window.scrollY)
      },
      { threshold: [0, END_SECTION_ACTIVE_THRESHOLD] }
    )
    observer.observe(sentinelRef.value)
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  // 减少动态：不监听滚动意图，只显示静态链接（tryTurn 内部同样守卫）。
  if (!prefersReducedMotion.value) {
    window.addEventListener('wheel', onWheel, { passive: true })
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
  }
})

onUnmounted(() => {
  observer?.disconnect()
  observer = null
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('wheel', onWheel)
  window.removeEventListener('touchstart', onTouchStart)
  window.removeEventListener('touchend', onTouchEnd)
})
</script>

<style scoped>
/* 哨兵叠在页底之上，不占流内高度（容器 height:0，见 App.vue） */
.page-turn-sentinel {
  position: absolute;
  bottom: 0;
  left: 0;
  pointer-events: none;
}

/* 整幅纯蓝平涂（体系内章节色），12 列贴边、vw 量级，不做卡片。 */
.page-turn {
  background: var(--color-blue, #1a2ffb);
  color: #fff;
}

.page-turn__link {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-template-rows: auto 1fr auto;
  column-gap: var(--grid-gap, 2vw);
  align-content: stretch;
  /* 末屏下半预算：与页脚合成为一屏，蓝块文字完整露出 */
  min-height: clamp(15rem, 28dvh, 22rem);
  padding: clamp(1.5rem, 3dvh, 2.5rem) var(--base-padding-x, 5vw);
  color: inherit;
  text-decoration: none;
}

.page-turn__label {
  grid-column: 1 / span 6;
  grid-row: 1;
  font-size: max(0.9vw, 0.8125rem);
  font-weight: 500;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.page-turn__name {
  grid-column: 1 / span 12;
  grid-row: 3;
  align-self: end;
  margin-left: -0.06em;
  font-size: max(6vw, 2.75rem);
  font-weight: 400;
  line-height: 0.95;
  letter-spacing: -0.02em;
}

.page-turn__arrow {
  display: inline-block;
  transition: transform 0.5s cubic-bezier(0.35, 0, 0, 1);
}

.page-turn__link:hover .page-turn__arrow,
.page-turn__link:focus-visible .page-turn__arrow,
.page-turn--armed .page-turn__arrow {
  transform: translateX(0.18em);
}

.page-turn__hint {
  grid-column: 7 / span 6;
  grid-row: 1;
  justify-self: end;
  font-size: max(0.9vw, 0.8125rem);
  font-weight: 400;
  line-height: 1.4;
  color: rgb(255 255 255 / 78%);
  text-align: right;
}

.page-turn__link:focus-visible {
  outline: 2px solid #fff;
  outline-offset: -6px;
}

@media (max-width: 812px) {
  .page-turn__link {
    min-height: 18rem;
    padding-left: 25px;
    padding-right: 25px;
  }

  .page-turn__hint {
    grid-column: 1 / span 12;
    grid-row: 2;
    justify-self: start;
    align-self: start;
    text-align: left;
  }
}

@media (prefers-reduced-motion: reduce) {
  .page-turn__arrow {
    transition: none;
  }
}
</style>
