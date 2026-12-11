import { readonly, ref } from 'vue'

/**
 * 右侧菜单面板（SideMenuPanel，桌面端）的开/关共享状态。
 *
 * 用途只有一个：F-2（Phase 3 复核）——面板（z-120）与遮罩（z-115）盖在
 * 隐私横幅（z-100）之上，菜单打开且横幅未决时横幅三按钮全部点不到。
 * 修法是菜单打开时暂隐横幅、关闭后恢复；Header 拥有面板状态，
 * PrivacyPreferences 拥有横幅，两者无父子关系，故用模块级 ref 共享
 * （与 privacyAnalytics.ts 同一模式）。
 *
 * 同意机制与此文件无关：只读写这一个布尔值；横幅的显示/消失仍由
 * analyticsConsent === 'unknown' 决定。
 */
const panelOpen = ref(false)

export const setMenuPanelOpen = (open: boolean): void => {
  panelOpen.value = open
}

export const isMenuPanelOpen = readonly(panelOpen)
