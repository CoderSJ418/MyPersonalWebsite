<template>
  <!-- 2026-12-01 slim 横条（Phase 2 补修，替代 dot 问题 ④ 的窄屏收紧）：
       旧横幅 177px 高（fixed inset-x-4 bottom-4 + 说明文字），1440×700
       盖住第二颗 CTA 大半、1440×900 盖住画廊「下一篇」与模式切换条。
       新横幅改为贴底单行 slim 条（约 65px：py-2.5 + 按钮 min-h-11），
       说明文字不再在横幅上显示（完整文案在“了解详情”对话框里，沿用
       窄屏修复同一模式），标题与三颗按钮同行；另在文档流末尾补一个
       同条件 spacer，让页尾最底部元素也能滚到横幅上方。
       同意机制一行未动：三个动作、存储键、未决定常显、已决定消失。 -->
  <!-- F-2（Phase 3 后续修复）：菜单面板（z-120）与遮罩（z-115）盖在横幅
       （z-100）之上，菜单打开且横幅未决时三按钮全部点不到。修法是菜单
       打开时暂隐横幅、关闭后恢复（同意状态不变）；面板状态来自
       menuPanelState.ts 的共享 ref，由 Header 的 openPanel/closePanel
       同步。v-if 让横幅在面板打开时彻底不在 DOM 里，遮罩点不到它；
       spacer 仍保留（见下），恢复时页面不跳动。 -->
  <aside
    v-if="analyticsConsent === 'unknown' && !isMenuPanelOpen"
    class="fixed inset-x-0 bottom-0 z-[100] border-t border-black/10 bg-white px-4 py-2.5 shadow-[0_-4px_24px_rgba(0,0,0,0.08)]"
    aria-labelledby="analytics-consent-title"
  >
    <div
      class="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:flex-nowrap sm:justify-between"
    >
      <h2
        id="analytics-consent-title"
        class="whitespace-nowrap text-sm font-medium text-black"
      >
        是否允许匿名使用统计？
      </h2>
      <div class="flex shrink-0 items-center gap-3">
        <button type="button" class="primary-action" @click="grantAnalyticsConsent">
          允许统计
        </button>
        <button type="button" class="secondary-action" @click="denyAnalyticsConsent">拒绝</button>
        <button type="button" class="text-action" @click="openAnalyticsPreferences">
          了解详情
        </button>
      </div>
    </div>
  </aside>
  <!-- 与横幅同条件：未决定时在文档流末尾留出横幅高度，页尾元素可滚到
       横幅上方；已决定后与横幅一起消失。窄屏横幅换行约 93px，留 116px；
       ≥640px 单行约 65px，留 76px。
       F-2：菜单打开时 spacer 刻意保留——横幅只是暂隐，spacer 留着文档
       高度不变，关闭菜单横幅恢复时 scrollY 不跳动（实测见 F2-FIX.md）；
       若 spacer 随横幅一起消失，页面底部会在开关菜单时反复伸缩。 -->
  <div v-if="analyticsConsent === 'unknown'" aria-hidden="true" class="h-[116px] sm:h-[76px]" />

  <div
    v-if="analyticsPreferencesOpen"
    class="fixed inset-0 z-[110] grid place-items-center bg-black/40 p-4"
  >
    <section
      ref="dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-title"
      tabindex="-1"
      class="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-2xl bg-white p-6 shadow-2xl"
    >
      <div class="flex items-start justify-between gap-4">
        <div>
          <p class="text-sm font-medium text-black/55">当前状态：{{ statusLabel }}</p>
          <h2 id="privacy-title" class="mt-1 text-2xl font-medium text-black">统计与隐私偏好</h2>
        </div>
        <button
          type="button"
          class="secondary-action"
          aria-label="关闭统计偏好"
          @click="closeAnalyticsPreferences"
        >
          关闭
        </button>
      </div>
      <div class="mt-5 space-y-4 text-sm leading-6 text-black/70">
        <p>用途：评估交互实验室是否帮助访问者找到并复制可运行源码。</p>
        <p>
          事件：Lab 浏览、Demo 打开、源码展开/复制及首页 CTA 点击；仅允许来源、效果 ID、分类、
          复制目标与固定位置枚举，不包含搜索原文、参数值、代码、URL 或 user_id。
        </p>
        <p>你的选择只保存在这台设备的浏览器里，最多保存 180 天，之后会重新问你。</p>
        <p>启用 Do Not Track 时统计始终停用。撤回后停止后续事件，并清除本站可控的 GA 标识。</p>
        <a
          class="font-medium text-black underline"
          href="https://policies.google.com/technologies/partner-sites"
          target="_blank"
          rel="noopener noreferrer"
          >Google 合作伙伴网站数据说明</a
        >
      </div>
      <div class="mt-6 flex flex-wrap gap-3">
        <button
          v-if="analyticsConsent !== 'dnt'"
          type="button"
          class="primary-action"
          @click="grantAnalyticsConsent"
        >
          允许统计
        </button>
        <button
          v-if="analyticsConsent !== 'dnt'"
          type="button"
          class="secondary-action"
          @click="denyAnalyticsConsent"
        >
          拒绝或撤回
        </button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'

import {
  analyticsConsent,
  analyticsPreferencesOpen,
  closeAnalyticsPreferences,
  denyAnalyticsConsent,
  grantAnalyticsConsent,
  openAnalyticsPreferences
} from '@/services/privacyAnalytics'
import { isMenuPanelOpen } from '@/services/menuPanelState'

const dialog = ref<HTMLElement | null>(null)
const statusLabel = computed(
  () =>
    ({
      unknown: '尚未选择',
      granted: '已允许',
      denied: '已拒绝',
      dnt: 'Do Not Track 已启用'
    })[analyticsConsent.value]
)

/**
 * 横幅显示时在 <html> 上挂 data-consent-banner="shown"，让全局
 * scroll-padding-bottom（design-system.css，65px，与 slim 横幅同高）
 * 生效：scrollIntoView / 锚点滚动把横幅当作已占用的视口带，画廊
 * “下一篇”pill 与大卡的最小滚动落点不再停在横幅后。同意机制本身
 * 不动——只读写这一个 data 属性；决定后（granted/denied/dnt）立即
 * 移除，恢复为 0。
 */
const syncBannerScrollPadding = (): void => {
  if (typeof document === 'undefined') return
  if (analyticsConsent.value === 'unknown') {
    document.documentElement.dataset.consentBanner = 'shown'
  } else {
    delete document.documentElement.dataset.consentBanner
  }
}
watch(analyticsConsent, syncBannerScrollPadding, { immediate: true })

// 组件卸载时横幅也不在，顺手清掉属性，不给全局样式留残留。
onUnmounted(() => {
  if (typeof document !== 'undefined') delete document.documentElement.dataset.consentBanner
})

watch(analyticsPreferencesOpen, async (open) => {
  if (open) {
    await nextTick()
    dialog.value?.focus()
  }
})
</script>

<style scoped>
/* v6 体系胶囊：黑底白字、hover 铺蓝；次按钮纯白面无边框。同意机制不动。 */
.primary-action {
  @apply min-h-11 rounded-full bg-black px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1a2ffb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb] focus-visible:ring-offset-2;
}
.secondary-action {
  @apply min-h-11 rounded-full bg-[#f0f1fa] px-5 py-2 text-sm font-medium text-black transition-colors hover:bg-white hover:text-[#1a2ffb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb];
}
.text-action {
  @apply min-h-11 px-2 py-2 text-sm font-medium text-black underline-offset-4 hover:text-[#1a2ffb] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb];
}
</style>
