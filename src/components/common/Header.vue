<template>
  <header
    class="header"
    :class="{ 'header--scrolled': isScrolled, 'header--panel-open': isPanelOpen }"
  >
    <nav class="header__bar">
      <div class="header__content">
        <!-- Logo -->
        <RouterLink to="/" class="header__logo">
          <div class="logo-text">佘杰</div>
          <div class="logo-dot"></div>
        </RouterLink>

        <!-- 桌面端导航 -->
        <div class="header__nav">
          <RouterLink
v-for="item in navItems" :key="item.path" :to="item.to" class="header__nav-link"
            :class="{ 'header__nav-link--active': isActiveRoute(item.path) }" @click="trackNavItem(item)">
            {{ item.name }}
          </RouterLink>
        </div>

        <!-- 右侧操作按钮 -->
        <div class="header__actions">
          <!-- 搜索按钮 -->
          <button class="header__search-btn" aria-label="搜索文章" @click="openSearch">
            <span class="header__search-dot" aria-hidden="true"></span>
            <svg class="header__search-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path
stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <span>搜索</span>
          </button>

          <!-- 菜单面板 - 桌面端：胶囊钮，菜单↔关闭文字滚动切换（对位 Menu↔Close） -->
          <button
            ref="panelButtonRef" class="header__action-btn header__panel-btn" :aria-expanded="isPanelOpen"
            aria-controls="side-menu-panel" aria-haspopup="dialog" :aria-label="isPanelOpen ? '关闭菜单面板' : '打开菜单面板'"
            @click="togglePanel">
            <span class="header__panel-btn-window" aria-hidden="true">
              <span class="header__panel-btn-roll" :class="{ 'is-open': isPanelOpen }">
                <span>菜单</span>
                <span>关闭</span>
              </span>
            </span>
          </button>

          <!-- 汉堡菜单 - 移动端 -->
          <button
ref="menuButtonRef" class="header__action-btn header__menu-btn" :aria-expanded="isMenuOpen"
            aria-controls="mobile-menu" aria-haspopup="true" :aria-label="isMenuOpen ? '关闭菜单' : '打开菜单'"
            @click="toggleMenu">
            <svg v-if="!isMenuOpen" class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
            <svg v-else class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
    </nav>

    <!-- 移动端菜单遮罩层 -->
    <div v-if="isMenuOpen" class="header__backdrop" aria-hidden="true" @click="closeMenu"></div>

    <!-- 移动端菜单 -->
    <div
id="mobile-menu" ref="mobileMenuRef" class="header__mobile-menu"
      :class="{ 'header__mobile-menu--open': isMenuOpen }" role="menu" :aria-hidden="!isMenuOpen">
      <div class="mobile-menu__content">
        <RouterLink
v-for="(item, index) in navItems" :key="item.path" :ref="el => setNavLinkRef(el, index)"
          :to="item.to" class="mobile-menu__link" :class="{ 'mobile-menu__link--active': isActiveRoute(item.path) }"
          role="menuitem" :tabindex="isMenuOpen ? 0 : -1" @click="handleMobileNavClick(item)" @keydown="handleMenuKeydown">
          {{ item.name }}
        </RouterLink>

        <div class="mobile-menu__actions">
          <button
ref="searchBtnRef" class="mobile-menu__btn" aria-label="搜索" :tabindex="isMenuOpen ? 0 : -1"
            @click="handleSearchClick" @keydown="handleMenuKeydown">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            搜索
          </button>

        </div>
      </div>
    </div>

    <!-- 右侧菜单面板（桌面端；移动端仍用上方抽屉菜单） -->
    <SideMenuPanel :open="isPanelOpen" :items="navItems" @close="closePanel" />

    <!-- 搜索模态框 -->
    <SearchModal v-if="searchStore.isOpen" />
  </header>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch, nextTick, defineAsyncComponent } from 'vue'
import { useRoute } from 'vue-router'
import { trackLabAnalytics } from '@/services/privacyAnalytics'
import { useSearchStore } from '@/stores/useSearchStore'
import { setMenuPanelOpen } from '@/services/menuPanelState'
import SideMenuPanel from '@/components/common/SideMenuPanel.vue'
// SearchModal 懒加载 — 仅在用户触发搜索时加载，避免引入 useBlogStore→blogLoader→yaml-parser 依赖链阻塞首屏
const SearchModal = defineAsyncComponent(() => import('@/components/common/SearchModal.vue'))

const route = useRoute()
const searchStore = useSearchStore()
const isScrolled = ref(false)
const isMenuOpen = ref(false)
const isPanelOpen = ref(false)

// Refs for focus management
const menuButtonRef = ref<HTMLButtonElement | null>(null)
const panelButtonRef = ref<HTMLButtonElement | null>(null)
const mobileMenuRef = ref<HTMLElement | null>(null)
const searchBtnRef = ref<HTMLButtonElement | null>(null)
const navLinkRefs = ref<(HTMLAnchorElement | null)[]>([])

// Helper to collect nav link refs
// :ref on RouterLink resolves to the component instance, not the <a> element.
// Unwrap $el so the focus trap gets real DOM nodes; otherwise .focus() throws
// and the Tab-trap comparisons against document.activeElement never match.
const setNavLinkRef = (el: unknown, index: number) => {
  if (!el) return
  const node = (el as { $el?: unknown }).$el ?? el
  if (node instanceof HTMLAnchorElement) {
    navLinkRefs.value[index] = node
  }
}

// Get all focusable elements in mobile menu
const getFocusableElements = (): HTMLElement[] => {
  const elements: HTMLElement[] = []

  // Add nav links
  navLinkRefs.value.forEach(el => {
    if (el) elements.push(el)
  })

  // Add action buttons
  if (searchBtnRef.value) elements.push(searchBtnRef.value)

  return elements
}

interface NavItem {
  name: string
  path: string
  to: string
}

const navItems: NavItem[] = [
  { name: '首页', path: '/', to: '/' },
  { name: '项目', path: '/projects', to: '/projects' },
  { name: '博客', path: '/blog', to: '/blog' },
  { name: '实验室', path: '/lab', to: '/lab?source=nav' }
]

const trackNavItem = (item: NavItem) => {
  if (item.path !== '/lab') return
  trackLabAnalytics({ event: 'lab_cta_click', placement: 'header' })
}

const handleMobileNavClick = (item: NavItem) => {
  trackNavItem(item)
  closeMenu()
}

const isActiveRoute = (path: string) => {
  if (route.path === path) return true
  if (path === '/') return false
  return route.path.startsWith(path + '/') || route.path.startsWith(path + '?')
}

// 打开搜索
const openSearch = () => {
  searchStore.openSearch()
}

// 处理搜索按钮点击
const handleSearchClick = () => {
  closeMenu()
  nextTick(() => {
    openSearch()
  })
}

// 切换菜单
const toggleMenu = () => {
  if (isMenuOpen.value) {
    closeMenu()
  } else {
    openMenu()
  }
}

// 打开菜单
const openMenu = () => {
  isMenuOpen.value = true
  // Focus first menu item after menu opens
  nextTick(() => {
    const focusableElements = getFocusableElements()
    if (focusableElements.length > 0) {
      focusableElements[0].focus()
    }
  })
}

// 关闭菜单
const closeMenu = (restoreFocus = true) => {
  isMenuOpen.value = false
  // Return focus to menu button
  if (restoreFocus) {
    nextTick(() => {
      menuButtonRef.value?.focus()
    })
  }
}

// 页眉胶囊钮开关右侧菜单卡片栈（关闭靠此钮的「关闭」态，另有 Esc/点遮罩）
const togglePanel = () => {
  if (isPanelOpen.value) {
    closePanel()
  } else {
    openPanel()
  }
}

// 打开右侧菜单面板（仅桌面端；移动端仍用抽屉菜单，不与面板并存）
const openPanel = () => {
  if (!window.matchMedia('(min-width: 769px)').matches) return
  if (isMenuOpen.value) closeMenu(false)
  isPanelOpen.value = true
  // F-2：面板（z-120）与遮罩（z-115）盖在隐私横幅（z-100）之上，菜单打开时
  // 暂隐横幅，关闭后恢复；同意状态不变（见 PrivacyPreferences）。
  setMenuPanelOpen(true)
}

// 关闭右侧菜单面板
const closePanel = () => {
  isPanelOpen.value = false
  setMenuPanelOpen(false)
  // Return focus to panel button
  nextTick(() => {
    panelButtonRef.value?.focus()
  })
}

// Handle Tab key for focus trap
const handleMenuKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Tab') {
    const focusableElements = getFocusableElements()
    const firstElement = focusableElements[0]
    const lastElement = focusableElements[focusableElements.length - 1]

    if (e.shiftKey) {
      // Shift+Tab: if on first element, go to last
      if (document.activeElement === firstElement) {
        e.preventDefault()
        lastElement?.focus()
      }
    } else {
      // Tab: if on last element, go to first
      if (document.activeElement === lastElement) {
        e.preventDefault()
        firstElement?.focus()
      }
    }
  }
}

// 处理滚动
const handleScroll = () => {
  isScrolled.value = window.scrollY > 20
}

// 处理全局快捷键
const handleGlobalKeydown = (e: KeyboardEvent) => {
  // Ctrl+K 或 Cmd+K 打开搜索
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault()
    searchStore.openSearch()
  }

  // ESC 关闭菜单
  if (e.key === 'Escape' && isMenuOpen.value) {
    e.preventDefault()
    closeMenu()
  }

  // ESC 关闭右侧菜单面板
  if (e.key === 'Escape' && isPanelOpen.value) {
    e.preventDefault()
    closePanel()
  }
}

// Prevent body scroll when menu is open
watch(isMenuOpen, (isOpen) => {
  if (isOpen) {
    document.body.style.overflow = 'hidden'
  } else {
    document.body.style.overflow = ''
  }
})

onMounted(() => {
  window.addEventListener('scroll', handleScroll, { passive: true })
  window.addEventListener('keydown', handleGlobalKeydown)
})

onUnmounted(() => {
  window.removeEventListener('scroll', handleScroll)
  window.removeEventListener('keydown', handleGlobalKeydown)
  document.body.style.overflow = ''
  // 面板卸载时复位共享状态，避免残留 true 让横幅一直隐藏。
  setMenuPanelOpen(false)
})
</script>

<style scoped>
/* ============================================
   Header — 透明页眉 + 底色类翻色（复刻版）
   ============================================ */

/* 页眉透明、黑字（复刻版 #header）；黑/蓝底时经 html 底色类翻白字，
   transition color .25s（复刻版原值）。翻色规则在 design-system.css
   全局层（scoped :global 会丢后段选择器）。
   v4（图一/图八）：滚动后加 offWhite 半透明毛玻璃底——本站内容是 DOM
   卡片/搜索框，会滚到页眉带下与 logo/导航叠字（复刻版内容在 canvas
   底色上无此问题）；毛玻璃把页眉带与下滚内容隔开，静止首屏仍透明。
   黑/蓝底段的深色毛玻璃在 design-system.css 全局层覆盖。 */
.header {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: var(--z-header);
  background: transparent;
  color: var(--color-black);
  transition: color 0.25s ease, background-color 0.3s var(--ease-ui);
}

.header--scrolled {
  /* v6：去毛玻璃，offWhite 平涂（深底段的半透明平涂在 design-system.css 全局层） */
  background: var(--color-off-white);
}


/* 菜单打开时页眉浮于遮罩（z-115）/卡片栈（z-120）之上，
   「关闭」胶囊钮可点（对位原版页眉恒在菜单之上） */
.header--panel-open {
  z-index: 130;
}

/* 页眉横向贴边：边距与 Hero/菜单卡片栈同一 --base-padding-x，
   菜单钮右缘与卡片栈右缘对齐（v3 栅格骨架） */
.header__bar {
  padding: 0 var(--base-padding-x);
}

@media (max-width: 812px) {
  .header__bar {
    padding: 0 25px;
  }
}

.header__content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: var(--us-header-height);
}

/* Logo */
.header__logo {
  display: flex;
  align-items: center;
  gap: var(--us-space-2);
  text-decoration: none;
  transition: transform var(--us-duration-normal) var(--us-easing);
}

.header__logo:hover {
  transform: translateY(var(--us-lift-xs));
}

.logo-text {
  font-size: 1.5rem;
  font-weight: 500;
  color: inherit;
  letter-spacing: -0.02em;
}

.logo-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-black);
}

/* 桌面端导航 */
.header__nav {
  display: flex;
  align-items: center;
  gap: var(--us-space-2);
}

.header__nav-link {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  padding: var(--us-space-3) var(--us-space-4);
  font-size: 0.9375rem;
  font-weight: 500;
  color: inherit;
  opacity: 0.65;
  text-decoration: none;
  border-radius: 6.25em;
  transition: color 0.25s ease, opacity 0.25s ease, background 300ms cubic-bezier(0.16, 1, 0.3, 1);
}

/* 激活态黑圆点：占位恒在，激活时才显形，链接不跳动 */
.header__nav-link::before {
  content: '';
  width: 0.42em;
  height: 0.42em;
  border-radius: 50%;
  background: currentColor;
  opacity: 0;
  transform: scale(0.4);
  transition: opacity 0.25s ease, transform 0.25s ease;
}

.header__nav-link:hover {
  opacity: 1;
  background: rgba(0, 0, 0, 0.06);
}

.header__nav-link--active {
  opacity: 1;
}

.header__nav-link--active::before {
  opacity: 1;
  transform: scale(1);
}

/* 深底段：全局层给激活链接的半透明底与黑圆点重复，去掉底 */
:global(html.is-black-bg .header__nav-link--active),
:global(html.is-blue-bg .header__nav-link--active) {
  background: transparent;
}


/* 操作按钮 */
.header__actions {
  display: flex;
  align-items: center;
  gap: var(--us-space-2);
}

.header__action-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  padding: 0;
  background: var(--color-dark-white);
  border: 0;
  border-radius: 6.25em;
  color: var(--color-black);
  transition: color 300ms cubic-bezier(0.16, 1, 0.3, 1),
    background 300ms cubic-bezier(0.16, 1, 0.3, 1),
    border-color 300ms cubic-bezier(0.16, 1, 0.3, 1),
    transform 300ms cubic-bezier(0.16, 1, 0.3, 1);
}

.header__action-btn:hover {
  color: var(--color-white);
  background: var(--color-blue);
  border-color: var(--color-blue);
  transform: translateY(var(--us-lift-xs));
}

.header__action-btn:active {
  transform: scale(0.95);
}

.header__menu-btn {
  display: none;
}

/* 搜索胶囊：darkWhite 底 + 黑圆点，hover 铺蓝（与全站胶囊钮同一形态） */
.header__search-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.5em;
  height: calc(var(--header-font-size) * .875 * 3.2);
  padding: 0 calc(var(--header-font-size) * .875 * 1.4);
  border: 0;
  border-radius: 6.25em;
  background: var(--color-dark-white);
  color: var(--color-black);
  font-size: calc(var(--header-font-size) * .875);
  font-weight: 500;
  letter-spacing: .05em;
  cursor: pointer;
  transition: background 300ms cubic-bezier(0.16, 1, 0.3, 1), color 300ms cubic-bezier(0.16, 1, 0.3, 1);
}

.header__search-dot {
  width: 0.5em;
  height: 0.5em;
  border-radius: 50%;
  background: var(--color-black);
  transition: background 300ms cubic-bezier(0.16, 1, 0.3, 1);
}

.header__search-icon {
  width: 1.05em;
  height: 1.05em;
}

.header__search-btn:hover,
.header__search-btn:focus-visible {
  background: var(--color-blue);
  color: var(--color-white);
}

.header__search-btn:hover .header__search-dot,
.header__search-btn:focus-visible .header__search-dot {
  background: var(--color-white);
}

@media (max-width: 768px) {
  .header__search-btn {
    display: none;
  }
}

/* 菜单面板入口 — 仅桌面端显示（与横排导航同一断点，移动端用抽屉菜单）。
   胶囊形态（对位 #header-right-menu-btn）：高 3.2em、全圆、darkWhite 底
   hover 变纯白、weight 500；em 相对页眉字号 .875em 基准。 */
.header__action-btn.header__panel-btn {
  display: none;
  width: auto;
  height: calc(var(--header-font-size) * .875 * 3.2);
  padding: 0 calc(var(--header-font-size) * .875 * 1.625);
  border: none;
  border-radius: 6.25em;
  background: var(--color-dark-white);
  color: var(--color-black);
  font-size: calc(var(--header-font-size) * .875);
  font-weight: 500;
  letter-spacing: .05em;
  overflow: hidden;
}

.header__action-btn.header__panel-btn:hover {
  background: var(--color-white);
  color: var(--color-black);
  transform: none;
}

.header__action-btn.header__panel-btn:active {
  transform: none;
}

/* 菜单↔关闭文字滚动：一行高窗口裁切，打开时内组上移一行 */
.header__panel-btn-window {
  display: block;
  height: 1.2em;
  line-height: 1.2;
  overflow: hidden;
}

.header__panel-btn-roll {
  display: flex;
  flex-direction: column;
  transition: transform .4s var(--ease-ui);
}

.header__panel-btn-roll > span {
  display: block;
}

.header__panel-btn-roll.is-open {
  transform: translateY(-50%);
}

@media (min-width: 769px) {
  .header__action-btn.header__panel-btn {
    display: flex;
  }
}

/* 遮罩层 */
.header__backdrop {
  position: fixed;
  top: var(--us-header-height);
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.4);
  z-index: calc(var(--z-header) - 1);
  opacity: 1;
  transition: opacity var(--us-duration-fast) var(--us-easing);
}

/* 移动端菜单 — Solid background */
.header__mobile-menu {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  max-height: 0;
  overflow: hidden;
  background: var(--color-white);
  color: var(--color-black);
  /* 关闭态不留边框/阴影线（透明页眉下会露一条细线） */
  border-bottom: 1px solid transparent;
  box-shadow: none;
  visibility: hidden;
  z-index: var(--z-header-elevated);
  transition: max-height var(--us-duration-normal) var(--us-easing);
}

.header__mobile-menu--open {
  max-height: 500px;
  padding: var(--us-space-4);
  border-bottom-color: rgba(0, 0, 0, 0.1);
  box-shadow: 0 16px 32px rgba(0, 0, 0, 0.12);
  visibility: visible;
}

.mobile-menu__content {
  display: flex;
  flex-direction: column;
  gap: var(--us-space-2);
}

.mobile-menu__link {
  display: block;
  padding: var(--us-space-4) var(--us-space-4);
  font-size: 1rem;
  font-weight: 500;
  color: rgba(0, 0, 0, 0.75);
  text-decoration: none;
  border-radius: var(--radius-md);
  transition: color var(--us-duration-fast) var(--us-easing),
    background var(--us-duration-fast) var(--us-easing);
}

.mobile-menu__link:hover,
.mobile-menu__link:focus-visible {
  color: var(--color-black);
  background: var(--color-off-white);
  outline: none;
}

.mobile-menu__link:active {
  transform: scale(0.95);
}

.mobile-menu__link--active {
  color: var(--color-black);
  font-weight: 500;
}

.mobile-menu__link--active::before {
  content: '';
  display: inline-block;
  width: 0.42em;
  height: 0.42em;
  margin-right: 0.5em;
  border-radius: 50%;
  background: var(--color-black);
  vertical-align: 0.08em;
}

.mobile-menu__actions {
  display: flex;
  flex-direction: column;
  gap: var(--us-space-2);
  padding-top: var(--us-space-4);
  border-top: 1px solid rgba(0, 0, 0, 0.1);
}

.mobile-menu__btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--us-space-2);
  padding: var(--us-space-3) var(--us-space-4);
  font-size: 0.9375rem;
  font-weight: 500;
  color: rgba(0, 0, 0, 0.75);
  background: var(--color-off-white);
  border: 0;
  border-radius: 6.25em;
  transition: color var(--us-duration-fast) var(--us-easing),
    background var(--us-duration-fast) var(--us-easing),
    border-color var(--us-duration-fast) var(--us-easing);
}

.mobile-menu__btn:hover,
.mobile-menu__btn:focus-visible {
  color: var(--color-blue);
  background: var(--color-off-white);
  border-color: var(--us-accent-border);
  outline: none;
}

.mobile-menu__btn:active {
  transform: scale(0.95);
}

/* 响应式 */
@media (max-width: 768px) {
  .header__nav {
    display: none;
  }

  .header__menu-btn {
    display: flex;
  }
}

/* GPU加速 */
.header {
  will-change: transform;
  transform: translateZ(0);
}

/* 减少动画 */
@media (prefers-reduced-motion: reduce) {

  .header,
  .header__logo,
  .header__nav-link,
  .header__action-btn,
  .mobile-menu__link,
  .mobile-menu__btn,
  .header__backdrop,
  .header__panel-btn-roll {
    transition-duration: 0.01ms !important;
  }
}
</style>
