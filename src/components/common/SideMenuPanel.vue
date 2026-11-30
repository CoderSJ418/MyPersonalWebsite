<template>
  <Teleport to="body">
    <!-- 遮罩：点按关闭 -->
    <Transition
      enter-active-class="transition-opacity duration-300 ease-out motion-reduce:transition-none"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-300 ease-out motion-reduce:transition-none"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="open"
        class="fixed inset-0 z-[115] bg-slate-900/40"
        aria-hidden="true"
        @click="closePanel"
      />
    </Transition>

    <!-- 右侧面板：宽 19.38rem（Lusion #header-menu 同款尺寸，非全屏菜单） -->
    <Transition
      enter-active-class="transition-transform duration-300 ease-out motion-reduce:transition-none"
      enter-from-class="translate-x-full"
      enter-to-class="translate-x-0"
      leave-active-class="transition-transform duration-300 ease-out motion-reduce:transition-none"
      leave-from-class="translate-x-0"
      leave-to-class="translate-x-full"
    >
      <aside
        v-if="open"
        id="side-menu-panel"
        ref="panelRef"
        role="dialog"
        aria-modal="true"
        aria-label="网站菜单"
        class="fixed inset-y-0 right-0 z-[120] flex w-[19.38rem] max-w-[85vw] flex-col bg-white shadow-2xl"
        @keydown="handlePanelKeydown"
      >
        <div class="flex items-center justify-between border-b border-slate-100 px-6 py-5">
          <p class="text-lg font-bold text-slate-900">菜单</p>
          <button
            type="button"
            class="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            aria-label="关闭菜单"
            @click="closePanel"
          >
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <nav class="flex-1 overflow-y-auto px-6 py-2" aria-label="主导航">
          <RouterLink
            v-for="item in items"
            :key="item.path"
            :to="item.to"
            class="group flex items-center justify-between gap-4 border-b border-slate-100 py-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600"
            :class="isActiveRoute(item.path) ? 'text-blue-600' : 'text-slate-900'"
            @click="closePanel"
          >
            <!-- 文字滚动克隆特效：容器只露一行，悬停时整组文字上移一行，纯 CSS 位移 -->
            <span class="block h-[1.375em] overflow-hidden text-2xl font-bold leading-snug tracking-tight">
              <span class="block transition-transform duration-300 ease-out group-hover:-translate-y-1/2 motion-reduce:transition-none">
                <span class="block">{{ item.name }}</span>
                <span class="block" aria-hidden="true">{{ item.name }}</span>
              </span>
            </span>
            <span aria-hidden="true" class="shrink-0 text-xl transition-transform duration-300 ease-out group-hover:translate-x-1 motion-reduce:transition-none">→</span>
          </RouterLink>
        </nav>

        <div class="border-t border-slate-100 px-6 py-5">
          <section aria-label="订阅">
            <p class="text-xs font-semibold uppercase tracking-widest text-slate-400">订阅</p>
            <button
              type="button"
              class="mt-3 flex w-full items-center justify-between gap-4 rounded-lg bg-blue-600 px-4 py-3 text-left text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              @click="handleSubscribe"
            >
              <span>
                <span class="block text-base font-semibold">订阅更新</span>
                <span class="block text-sm text-blue-100">在页脚订阅最新文章与项目</span>
              </span>
              <span aria-hidden="true" class="shrink-0 text-xl">→</span>
            </button>
          </section>

          <section class="mt-5" aria-label="联系">
            <p class="text-xs font-semibold uppercase tracking-widest text-slate-400">联系</p>
            <a
              :href="`mailto:${contactInfo.email}`"
              class="mt-2 block break-all text-base font-semibold text-slate-900 underline decoration-blue-600 decoration-2 underline-offset-4 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600"
              @click="closePanel"
            >
              {{ contactInfo.email }}
            </a>
            <p class="mt-1 text-sm text-slate-500">{{ contactInfo.responseTime }}</p>
          </section>
        </div>
      </aside>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { nextTick, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import contactInfo from '@/assets/data/contact-info.json'

interface PanelNavItem {
  name: string
  path: string
  to: string
}

const props = defineProps<{
  open: boolean
  items: PanelNavItem[]
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const route = useRoute()
const panelRef = ref<HTMLElement | null>(null)
let subscribeTimer: ReturnType<typeof setTimeout> | undefined

const closePanel = (): void => {
  emit('close')
}

const isActiveRoute = (path: string): boolean => {
  if (route.path === path) return true
  if (path === '/') return false
  return route.path.startsWith(path + '/') || route.path.startsWith(path + '?')
}

// 焦点管理：只从面板容器里取真实 DOM 元素，不用组件 ref
// （移动端抽屉曾把 RouterLink 组件实例当 DOM 调 .focus() 导致报错，此处不复现）
const getFocusableElements = (): HTMLElement[] => {
  const root = panelRef.value
  if (!root) return []
  return Array.from(root.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'))
}

// Tab 键焦点陷阱：首尾循环
const handlePanelKeydown = (e: KeyboardEvent): void => {
  if (e.key !== 'Tab') return
  const focusable = getFocusableElements()
  if (focusable.length === 0) return
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault()
    last?.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first?.focus()
  }
}

// 订阅入口：直接跳到页脚订阅表单（M14 的 #footer-newsletter）
const handleSubscribe = (): void => {
  closePanel()
  subscribeTimer = setTimeout(() => {
    const form = document.getElementById('footer-newsletter')
    if (!form) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    form.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' })
  }, 80)
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
      nextTick(() => {
        getFocusableElements()[0]?.focus()
      })
    } else {
      document.body.style.overflow = ''
    }
  }
)

onUnmounted(() => {
  document.body.style.overflow = ''
  if (subscribeTimer !== undefined) clearTimeout(subscribeTimer)
})
</script>
