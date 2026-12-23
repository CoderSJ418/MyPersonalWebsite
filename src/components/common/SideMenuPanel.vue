<template>
  <Teleport to="body">
    <!-- v3 菜单（Lusion 设计体系 §3.3）：废弃全高抽屉，改右上悬浮卡片栈。
         遮罩只是右侧 50vw 渐变暗角（桌面 opacity .2），页面仍可见；
         关闭靠页眉胶囊钮（菜单↔关闭滚动切换）、Esc 与点遮罩。
         功能件不变：4 导航项、订阅入口、联系邮箱、焦点陷阱、reduced-motion。 -->
    <div
      v-if="visible"
      class="menu-mask"
      :class="{ 'is-open': entered }"
      aria-hidden="true"
      @click="closePanel"
    />

    <aside
      v-if="visible"
      id="side-menu-panel"
      ref="panelRef"
      role="dialog"
      aria-modal="true"
      aria-label="网站菜单"
      :aria-hidden="!open"
      class="menu-stack"
      :class="{ 'is-open': entered }"
      @keydown="handlePanelKeydown"
    >
      <!-- 卡 1：链接白卡（无标题行、无分隔线、无关闭 X） -->
      <nav class="menu-card menu-card--links" aria-label="主导航">
        <RouterLink
          v-for="item in items"
          :key="item.path"
          :to="item.to"
          class="menu-link"
          :class="{ 'menu-link--active': isActiveRoute(item.path) }"
          @click="closePanel"
        >
          <span class="menu-link__bg" aria-hidden="true"></span>
          <!-- 文字克隆滚动：容器只露一行，悬停整组上移一行 -->
          <span class="menu-link__text">
            <span class="menu-link__roll">
              <span>{{ item.name }}</span>
              <span aria-hidden="true">{{ item.name }}</span>
            </span>
          </span>
          <span
            v-if="isActiveRoute(item.path)"
            class="menu-link__dot"
            aria-hidden="true"
          ></span>
          <span class="menu-link__arrow" aria-hidden="true">→</span>
        </RouterLink>
      </nav>

      <!-- 卡 2：订阅白卡（对位 newsletter 卡；「订阅」小标签与标题重复已删） -->
      <section class="menu-card menu-card--subscribe" aria-label="订阅">
        <p class="menu-subscribe__title">邮件订阅</p>
        <button type="button" class="menu-subscribe__face" @click="handleSubscribe">
          <span>订阅还没开通，先去博客看看</span>
          <span aria-hidden="true">→</span>
        </button>
      </section>

      <!-- 卡 3：联系黑卡（对位 labs 黑卡，整栈的重音） -->
      <section class="menu-card menu-card--contact" aria-label="联系">
        <p class="menu-contact__label">联系</p>
        <a
          :href="`mailto:${contactInfo.email}`"
          class="menu-contact__email"
          @click="closePanel"
        >
          {{ contactInfo.email }}
        </a>
        <p class="menu-contact__time">{{ contactInfo.responseTime }}</p>
      </section>
    </aside>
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
let closeTimer: ReturnType<typeof setTimeout> | undefined
let enterFrame = 0

// 卡片栈入场/退场：visible 管挂载（退场动画播完才卸载），
// entered 管 is-open 类（translateY+rotate 归位，错开 20ms）。
const visible = ref(false)
const entered = ref(false)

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
    if (closeTimer !== undefined) {
      clearTimeout(closeTimer)
      closeTimer = undefined
    }
    if (isOpen) {
      document.body.style.overflow = 'hidden'
      visible.value = true
      // 先挂载初始态（下移+旋转+透明），下一帧加 is-open 触发归位过渡
      nextTick(() => {
        enterFrame = requestAnimationFrame(() => {
          entered.value = true
        })
        getFocusableElements()[0]?.focus()
      })
    } else {
      document.body.style.overflow = ''
      entered.value = false
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (reduced) {
        visible.value = false
      } else {
        // 退场 .5s + 最大错开 .06s 后再卸载
        closeTimer = setTimeout(() => {
          visible.value = false
        }, 600)
      }
    }
  }
)

onUnmounted(() => {
  document.body.style.overflow = ''
  if (subscribeTimer !== undefined) clearTimeout(subscribeTimer)
  if (closeTimer !== undefined) clearTimeout(closeTimer)
  if (enterFrame) cancelAnimationFrame(enterFrame)
})
</script>

<style scoped>
/* 遮罩：右侧 50vw 渐变暗角，桌面 opacity .2（非全屏黑幕）。
   渐变是原版唯一例外（#header-background），不扩散到 section。 */
.menu-mask {
  position: fixed;
  top: 0;
  right: 0;
  z-index: 115;
  width: 50vw;
  height: 100dvh;
  background: linear-gradient(270deg, rgba(11, 11, 18, .5), rgba(11, 11, 18, 0));
  opacity: 0;
  transition: opacity .4s var(--ease-ui);
}

.menu-mask.is-open {
  opacity: .2;
}

/* 卡片栈：右上悬浮、不贴边不全高，宽 19.38em 相对页眉字号随视口缩放 */
.menu-stack {
  position: fixed;
  top: calc(var(--base-padding-y) + var(--header-font-size) * 3.1 + .5em);
  right: var(--base-padding-x);
  z-index: 120;
  display: flex;
  flex-direction: column;
  gap: .625em;
  /* 卡宽 19.38em；+1em 抵消下方防裁切 padding，卡面净宽即规格值 */
  width: calc(19.38em + 1em);
  max-height: calc(100dvh - var(--base-padding-y) * 2 - var(--header-font-size) * 3.1);
  overflow-y: auto;
  font-size: var(--header-font-size);
  /* 旋转入场不被 overflow 裁切：给栈留呼吸边并负边距抵消 */
  padding: .5em;
  margin: -.5em;
  scrollbar-width: none;
}

.menu-stack::-webkit-scrollbar {
  display: none;
}

.menu-card {
  border-radius: .625em;
  opacity: 0;
  transition:
    opacity .5s var(--ease-ui),
    transform .5s var(--ease-ui);
}

/* 入场初始态：链接卡下移 5.5em 顺时针 3.5°，其余卡 7.75em 逆时针 */
.menu-card--links {
  transform: translate3d(0, 5.5em, 0) rotate(3.5deg);
  transition-delay: .06s;
}

.menu-card--subscribe,
.menu-card--contact {
  transform: translate3d(0, 7.75em, 0) rotate(-3.5deg);
}

.menu-card--subscribe {
  transition-delay: .04s;
}

.menu-card--contact {
  transition-delay: .02s;
}

/* 打开归位，错开 20ms（对位 index/50）；关闭反向错开（上列 delay） */
.menu-stack.is-open .menu-card {
  opacity: 1;
  transform: translate3d(0, 0, 0) rotate(0deg);
}

.menu-stack.is-open .menu-card--links {
  transition-delay: 0s;
}

.menu-stack.is-open .menu-card--subscribe {
  transition-delay: .02s;
}

.menu-stack.is-open .menu-card--contact {
  transition-delay: .04s;
}

/* 卡 1 链接白卡：纯白浮起面，无边框无阴影 */
.menu-card--links {
  display: flex;
  flex-direction: column;
  padding: 1em .3125em;
  background: var(--color-white);
}

.menu-link {
  position: relative;
  display: block;
  padding: 1em 1.625em;
  border-radius: 6.25em;
  line-height: 1;
  color: var(--color-black);
  text-decoration: none;
}

/* hover 胶囊底：header-color 10% 透明，scale .85→1 */
.menu-link__bg {
  position: absolute;
  inset: 0;
  border-radius: 6.25em;
  background: var(--header-color);
  opacity: 0;
  transform: scale(.85);
  transition:
    opacity .3s var(--ease-ui),
    transform .4s var(--ease-ui);
}

.menu-link:hover .menu-link__bg,
.menu-link:focus-visible .menu-link__bg {
  opacity: .1;
  transform: scale(1);
}

/* 当前页 hover 胶囊底不出现（黑圆点已标示） */
.menu-link--active:hover .menu-link__bg {
  opacity: 0;
}

.menu-link:focus-visible {
  outline: 2px solid var(--color-blue);
  outline-offset: -2px;
}

.menu-link__text {
  position: relative;
  display: block;
  height: 1.2em;
  overflow: hidden;
  font-size: 1.625em;
  font-weight: 400;
  line-height: 1.2;
}

.menu-link__roll {
  display: block;
  transition: transform .4s var(--ease-ui);
}

.menu-link__roll > span {
  display: block;
}

.menu-link:hover .menu-link__roll,
.menu-link:focus-visible .menu-link__roll {
  transform: translateY(-50%);
}

/* 当前页右侧黑圆点（非蓝字） */
.menu-link__dot {
  position: absolute;
  right: 2em;
  top: 50%;
  width: .5em;
  height: .5em;
  border-radius: 100%;
  background: var(--color-black);
  transform: translateY(-50%);
}

/* 箭头 hover 才 scale 出现，延迟 .2s */
.menu-link__arrow {
  position: absolute;
  right: .8em;
  top: 50%;
  font-size: 1.25em;
  line-height: 1;
  transform: translateY(-50%) scale(0);
  transition: transform .2s var(--ease-ui) .2s;
}

.menu-link:hover .menu-link__arrow,
.menu-link:focus-visible .menu-link__arrow {
  transform: translateY(-50%) scale(1);
}

.menu-link--active .menu-link__arrow {
  display: none;
}

/* 卡 2 订阅白卡 */
.menu-card--subscribe {
  padding: 1.875em;
  background: var(--color-white);
}

.menu-subscribe__title {
  margin: 0;
  font-size: 2.375em;
  font-weight: 400;
  line-height: 1.1;
  color: var(--color-black);
}

/* 按钮面（对位 newsletter 输入面）：offWhite 面、radius 1.125rem、无蓝底 */
.menu-subscribe__face {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1em;
  width: 100%;
  height: 3.5em;
  margin-top: 1.4em;
  padding: 0 1.25em;
  border: 0;
  border-radius: 1.125rem;
  background: var(--color-off-white);
  font-family: inherit;
  font-size: 1em;
  text-align: left;
  cursor: pointer;
  transition: background-color .3s var(--ease-ui);
}

.menu-subscribe__face > span:first-child {
  font-size: .875em;
  line-height: 1.3;
  color: rgba(0, 0, 0, .55);
}

.menu-subscribe__face:hover,
.menu-subscribe__face:focus-visible {
  background: var(--color-dark-white);
}

.menu-subscribe__face:focus-visible {
  outline: 2px solid var(--color-blue);
  outline-offset: 2px;
}

/* 卡 3 联系黑卡 */
.menu-card--contact {
  padding: 1.25em 1.875em;
  background: var(--color-black);
  color: var(--color-white);
}

.menu-contact__label {
  margin: 0;
  font-size: .75em;
  font-weight: 500;
  text-transform: uppercase;
  color: rgba(255, 255, 255, .55);
}

.menu-contact__email {
  display: block;
  margin-top: .4em;
  font-size: 1.25em;
  font-weight: 500;
  line-height: 1.2;
  color: var(--color-white);
  text-decoration: none;
  word-break: break-all;
  transition: color .3s var(--ease-ui);
}

.menu-contact__email:hover,
.menu-contact__email:focus-visible {
  color: var(--color-blue);
}

.menu-contact__email:focus-visible {
  outline: 2px solid var(--color-white);
  outline-offset: 4px;
}

.menu-contact__time {
  margin: .5em 0 0;
  font-size: .875em;
  color: rgba(255, 255, 255, .55);
}

/* 移动端（≤812px）：卡片栈满宽贴边距，遮罩改全屏蓝（对位原版媒体查询） */
@media (max-width: 812px) {
  .menu-mask {
    width: 100vw;
    background: var(--header-color);
  }

  .menu-mask.is-open {
    opacity: 1;
  }

  .menu-stack {
    right: 25px;
    width: calc(100% - 50px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .menu-mask,
  .menu-card,
  .menu-link__bg,
  .menu-link__roll,
  .menu-link__arrow,
  .menu-subscribe__face,
  .menu-contact__email {
    transition: none;
  }

  .menu-card {
    transform: none;
  }

  .menu-link:hover .menu-link__roll,
  .menu-link:focus-visible .menu-link__roll {
    transform: none;
  }

  .menu-link__arrow {
    transform: translateY(-50%);
  }
}
</style>
