<!--
  EndOfPageTurn — 8.8 滚到底转页（DOM 降级版），全局挂载在 App.vue，
  位置在 </main> 与 <Footer/> 之间（提示条在页脚上方），哨兵用
  Teleport 移到 App.vue 末尾的专用空容器 #page-turn-sentinel-target
  （页面最底部、全部内容之后），不碰宇航员段与任何视图文件。
  注意：不要把哨兵直接 Teleport 到 #app——2026-11-30 统一验收实测，
  Vue 会把它插到 #app 第一个子节点（落在页顶、offsetTop 0），哨兵永
  不可见、转页永不武装；专用容器内只有哨兵一个子节点，插前插后都在
  页底（见 page-turn LOG §8）。

  提示条平时收起（max-h-0 / opacity-0，不占位）；武装后 500ms
  ease.lusion 淡入展开。淡出类比原版 flipAnimation 的 hideRatio
  0→0.3 透明度 1→0（交接单 §3.4），但用 DOM 的 opacity + max-h
  收起实现，不做翻转——这是 DOM 降级版有意的简化。

  武装是“闩锁式”的：IntersectionObserver 只负责武装，解除武装只靠
  向上滚动（noteScrollUp）/ 路由变化 / 触发转页。提示条出现时会把
  页脚向下顶约 3.5rem、哨兵随之移出视口，若用“哨兵不可见即解除武装”
  会来回震荡，所以不那样做；代价是一次约 3.5rem 的平滑位移（500ms
  过渡，不是跳变），见 LOG。

  触摸说明：触摸上滑（touch-up）是向下滚动意图；键盘（ArrowDown /
  PageDown / End / Space）绝不触发转页，键盘用户用 Tab 到链接自己点。
  减少动态：不监听 wheel / touch，自动转页永不触发，只留静态链接。

  DEFECT-1 回归（2026-12-01 最小修复）：手机 390×844 滚到底时提示条
  在文档流中落在视口上方（rect y=-27.4~17.6），被 73px 固定顶栏盖住，
  用户看不到警告、再上滑就直接跳页；375×812 下更严重（y=-46~-26，
  完全出视口）。修法两层：① 窄屏（<768px）提示条改 fixed 贴底，
  武装即在视口内可见，桌面仍走文档流、行为不变；② 结构守卫——
  tryTurn 前实测提示条纵向中点是否在视口内，不可见时绝不触发。
-->
<template>
  <div
    v-if="nextRoute !== null"
    ref="promptBarRef"
    data-testid="page-turn-prompt"
    class="page-turn overflow-hidden transition-[max-height,opacity,transform] duration-500 ease-[cubic-bezier(0.35,0,0,1)] motion-reduce:transition-none max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-40"
    :class="
      armed
        ? 'max-h-24 translate-y-0 opacity-100'
        : 'pointer-events-none max-h-0 translate-y-2 opacity-0'
    "
    :aria-hidden="!armed"
  >
    <div
      class="flex items-center justify-between gap-4 border-t border-slate-200 bg-white px-4 py-3 sm:px-6"
    >
      <RouterLink
        :to="nextRoute.path"
        :tabindex="armed ? 0 : -1"
        class="text-sm font-medium text-blue-600 hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        下一页：{{ nextRoute.name }}
        <span aria-hidden="true">→</span>
      </RouterLink>
      <span class="hidden text-xs text-slate-400 sm:inline">
        {{ prefersReducedMotion ? '点击前往' : '再向下滚动一次，或点击前往' }}
      </span>
    </div>
  </div>
  <!--
    末段哨兵：必须在页面最底部（全部内容之后）。组件本身挂在 Footer 之前，
    所以用 Teleport 把哨兵移到 App.vue 末尾的专用空容器
    #page-turn-sentinel-target；容器不存在时（如单测挂载）就地渲染，
    降级为“页脚上方哨兵 + 接近底部判定”的组合，功能不变。

    defer 是必需的：容器由 App.vue 同一棵树渲染，挂载时整棵子树还是
    脱离文档的（Vue 先建好子树再一次性插入），挂载瞬间
    querySelector 找不到容器，target 会被记成 null，之后切 enabled
    时 moveTeleport 拿 null 当容器抛错（vitest 全量曾报 1 个未处理错）。
    defer 把目标解析推迟到整树挂载后，容器已入文档，能正确解析。
    （另：不要直接 Teleport 到 #app——Vue 会把锚点先插进当时还是空的
    #app，哨兵最终落在 #app 第一个子节点、页顶，永不武装。）
  -->
  <Teleport defer to="#page-turn-sentinel-target" :disabled="!canTeleport">
    <!--
      哨兵高 16px（h-4），不是 1px：1px 哨兵在文档底缘会受亚像素布局影响，
      实测滚到底时可见比只有 0.859（< 0.9 阈值），永不武装——末段内容高度
      之和是带小数的，哨兵顶边落在 9701.14 之类的位置，1px 盒子只有
      0.86px 露在视口内。16px 时最坏可见比 (16-1)/16 = 0.9375 ≥ 0.9，
      0.9 阈值本身（交接单确证值）不用动。哨兵无背景、aria-hidden，
      只在页底多占 16px 空白。
    -->
    <div
      ref="sentinelRef"
      data-testid="page-turn-sentinel"
      aria-hidden="true"
      class="h-4 w-full"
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
 * DEFECT-1 回归：提示条是否真的在用户视野内。用提示条纵向中点判定——
 * 手机武装时它曾落在视口上方（rect y=-27.4~17.6，中点 -4.9），被
 * 73px 固定顶栏盖住；中点在视口内即算可见。量不到（无布局 / 未挂载 /
 * 高度为 0）时返回 true，不拦截。
 */
const promptBarRef = ref<HTMLDivElement | null>(null)
const isPromptVisible = (): boolean => {
  const el = promptBarRef.value
  if (!el || typeof el.getBoundingClientRect !== 'function') return true
  const rect = el.getBoundingClientRect()
  if (rect.height === 0) return true
  const centerY = rect.top + rect.height / 2
  return centerY >= 0 && centerY <= window.innerHeight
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

const onWheel = (event: WheelEvent): void => {
  if (event.deltaY > 0) {
    tryTurn('wheel-down')
  } else if (event.deltaY < 0) {
    noteScrollUp(window.scrollY)
  }
}

const onTouchStart = (event: TouchEvent): void => {
  const touch = event.touches[0]
  touchStartY = touch === undefined ? null : touch.clientY
}

const onTouchEnd = (event: TouchEvent): void => {
  if (touchStartY === null) return
  const touch = event.changedTouches[0]
  const startY = touchStartY
  touchStartY = null
  if (touch === undefined) return
  const deltaY = startY - touch.clientY
  if (deltaY > PAGE_TURN_TOUCH_SWIPE_PX) {
    // 上滑 = 向下滚动意图。
    tryTurn('touch-up')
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
      // 阈值 0.9 对应 endSectionActiveThreshold 默认值（交接单 §3.4）；
      // projectPage 的 2.5 是原版项目页特殊值，本站统一用 0.9，见 LOG。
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
