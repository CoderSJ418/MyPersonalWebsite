/**
 * useHomeScrollSections — M3 首页四段滚动编排
 *
 * 本站四段映射（定稿，对照 Lusion 首页 homePage 四段 homeHeroSection /
 * homeReelSection / homeFeaturedSection / homeGoalSection，交接单 §4.2）：
 *   Hero（HeroSection + M2 的 3D 主视觉）→ Reel（HomeReel）
 *   → Featured（FeaturedProjects）→ Goal（AstronautFall 收尾 + 页脚 CTA）。
 * HomeMotionShowcase 与 DeferredHomeSections 是既有内容段，不在四段编排内。
 *
 * 手法：原生滚动 + GSAP ScrollTrigger（站内已有模式，见
 * useScrollAnimations / useStripeScrollAnimation），不搬原版 ScrollManager
 * 滚动接管，也不搬滚到底自动转页（交接单 §8.2 / §8.8）。
 *
 * 只动标题区：每段只对段首标题区（eyebrow + h2/h1 + 副文案）与段尾 CTA
 * 做入场；项目卡片、Reel 视频、宇航员、MagicCard / NumberTicker 等交互
 * 元素一律不动——卡片缩放（M5）与数字滚动依赖点击时测量的几何状态。
 * Goal 段例外：AstronautFall 用自己的滚动逻辑（fixed stage + 260vh 跑道），
 * 本 composable 不对它及其祖先加任何 transform / opacity，因此 Goal 段
 * 不做标题入场 tween，只做色调切换（去掉浅色 tint，深色段归它自己）。
 *
 * 减少动态：prefers-reduced-motion 时不创建任何 ScrollTrigger / tween，
 * 各段内容直接可见；GSAP 运行时失败时同样清掉已写入的初始态，保证可见。
 * 清理：onUnmounted 里 kill 全部 ScrollTrigger 实例与 tween，并去掉 tint class。
 * 另见 setup 内注释：DeferredHomeSections 异步载入会撑高页面，.home 高度
 * 变化时用 ResizeObserver 触发 ScrollTrigger.refresh() 重测触发点。
 */

import { onMounted, onUnmounted } from 'vue'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

export type HomeScrollSectionId = 'hero' | 'reel' | 'featured' | 'goal'

export interface HomeScrollSectionConfig {
  id: HomeScrollSectionId
  /** 段根元素选择器：全部取各段已有的稳定 class / data 属性，不改子组件 */
  rootSelector: string
  /** 段首标题区内要入场的元素（相对 root）；Goal 段为 null（见文件头注释） */
  headerSelector: string | null
  /** 段尾 CTA（相对 root）；无段尾 CTA 的段为 null */
  ctaSelector: string | null
  /** 该段激活时 .home 上挂的浅色 tint class；Goal 段为 null（深色段归宇航员） */
  tintClass: string | null
  /** 是否做标题入场 tween；Goal 段为 false */
  animateTitle: boolean
}

/** 主缓动 ease.lusion，确证：交接单 §3.2，cubic-bezier(0.35, 0, 0, 1) */
export const HOME_SCROLL_EASE = 'cubic-bezier(0.35, 0, 0, 1)'
/** 触发点，替代：交接单未给本站触发点，取段顶进入视口 75% 时激活 */
export const HOME_SCROLL_TRIGGER_START = 'top 75%'
/** 入场时长约 0.7s，替代：交接单未给段入场时长 */
export const HOME_SCROLL_ENTRANCE_DURATION = 0.7
/** 同段内多元素 stagger 0.1s，确证：交接单 §3.2 */
export const HOME_SCROLL_STAGGER = 0.1
/** 入场位移 y 24→0（px） */
export const HOME_SCROLL_Y_OFFSET = 24

/** 四段映射表（顺序即页面顺序） */
export const HOME_SCROLL_SECTIONS: readonly HomeScrollSectionConfig[] = [
  {
    id: 'hero',
    rootSelector: '[data-effect-consumer="shader-ribbon"]',
    headerSelector: '.max-w-3xl > p, .max-w-3xl > h1',
    ctaSelector: '.max-w-3xl > .mt-10',
    tintClass: 'home--tint-hero',
    animateTitle: true
  },
  {
    id: 'reel',
    rootSelector: '[data-testid="reel-section"]',
    headerSelector: '.max-w-3xl > p, .max-w-3xl > h2',
    // Reel 没有段尾 CTA 链接：播放按钮驱动视频浮层（交互元素，不动），
    // 底部只有片源署名链接，不算段尾 CTA。
    ctaSelector: null,
    tintClass: 'home--tint-reel',
    animateTitle: true
  },
  {
    id: 'featured',
    rootSelector: '.stripe-section--projects',
    headerSelector: '.fp__header > *',
    ctaSelector: '.fp__cta-link',
    tintClass: 'home--tint-featured',
    animateTitle: true
  },
  {
    id: 'goal',
    rootSelector: '[data-testid="astronaut-section"]',
    headerSelector: null,
    ctaSelector: null,
    tintClass: null,
    animateTitle: false
  }
]

/** 入场触发配置（纯数据，供单测与实现共用） */
export const HOME_SCROLL_ENTRANCE = {
  start: HOME_SCROLL_TRIGGER_START,
  duration: HOME_SCROLL_ENTRANCE_DURATION,
  stagger: HOME_SCROLL_STAGGER,
  ease: HOME_SCROLL_EASE,
  yOffset: HOME_SCROLL_Y_OFFSET
} as const

/** 段色调映射表：只含浅色 tint class，无深色；Goal 段为 null */
export const HOME_SCROLL_TINTS: Readonly<Record<HomeScrollSectionId, string | null>> = {
  hero: 'home--tint-hero',
  reel: 'home--tint-reel',
  featured: 'home--tint-featured',
  goal: null
}

/**
 * 纯函数：按“段顶进入视口 75%”的线，挑当前应激活的段。
 * 取页面顺序里最后一道已越过该线的段顶——滚到底/反滚/瞬间大跳
 * （End 键、历史恢复、锚点）都算得对，不依赖逐段经过触发点。
 * @param sectionTops 各段根元素顶边相对视口的位置（页面顺序，与映射表一致）
 */
export function pickActiveSectionId(
  sectionTops: readonly number[],
  viewportHeight: number
): HomeScrollSectionId | null {
  const line = viewportHeight * 0.75
  let active: HomeScrollSectionId | null = null
  HOME_SCROLL_SECTIONS.forEach((section, index) => {
    const top = sectionTops[index]
    if (top !== undefined && top <= line) active = section.id
  })
  return active
}
export function resolveHomeScrollSections(prefersReducedMotion: boolean): HomeScrollSectionConfig[] {
  return prefersReducedMotion ? [] : [...HOME_SCROLL_SECTIONS]
}

export function useHomeScrollSections() {
  const triggers: ScrollTrigger[] = []
  const tweens: gsap.core.Tween[] = []
  const animatedTargets: Element[] = []
  let homeEl: HTMLElement | null = null
  let activeTintClass: string | null = null
  let homeResizeObserver: ResizeObserver | null = null
  let refreshQueued = false

  /**
   * DeferredHomeSections 是异步分包：首屏只占 min-h-[40rem] 占位，
   * 内容载入后把页高撑大约 1.4k px，Goal 段随之下移。入场 tween 的
   * 触发点与色调判定都依赖段位置，因此 .home 高度变化时要重测
   * ScrollTrigger 并重算一次当前色调。
   */
  const queueRefresh = (): void => {
    if (refreshQueued) return
    refreshQueued = true
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        refreshQueued = false
        ScrollTrigger.refresh()
        syncTint()
      })
    } else {
      refreshQueued = false
      ScrollTrigger.refresh()
      syncTint()
    }
  }

  const prefersReducedMotion = (): boolean => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  const applyTint = (tintClass: string | null): void => {
    if (!homeEl) return
    if (activeTintClass) homeEl.classList.remove(activeTintClass)
    activeTintClass = tintClass
    if (tintClass) homeEl.classList.add(tintClass)
  }

  /**
   * 色调切换：只在 .home 根上切换 class，不碰任何段内元素，更不对
   * AstronautFall 及其祖先加 transform / opacity。
   * 不用 ScrollTrigger onToggle：实测单次滚动跳过多段时（End 键、历史
   * 恢复），被整段越过的触发器不回调，tint 会滞后两段；这里每帧按
   * 实时段顶位置重算，跳得多远都算得对。
   */
  const syncTint = (): void => {
    if (!homeEl) return
    const tops = HOME_SCROLL_SECTIONS.map((section) => {
      const root = document.querySelector(section.rootSelector)
      return root ? root.getBoundingClientRect().top : Number.POSITIVE_INFINITY
    })
    const activeId = pickActiveSectionId(tops, window.innerHeight)
    if (activeId === null) return
    const active = HOME_SCROLL_SECTIONS.find((section) => section.id === activeId)
    if (active && active.tintClass !== activeTintClass) applyTint(active.tintClass)
  }

  let tintTicking = false
  const onScrollSyncTint = (): void => {
    if (tintTicking) return
    tintTicking = true
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        tintTicking = false
        syncTint()
      })
    } else {
      tintTicking = false
      syncTint()
    }
  }

  const setup = (): void => {
    // 减少动态：不创建任何动画，各段内容保持直接可见。
    if (prefersReducedMotion()) return
    homeEl = document.querySelector('.home')
    if (!homeEl) return
    try {
      for (const section of resolveHomeScrollSections(false)) {
        const root = document.querySelector(section.rootSelector)
        if (!root) continue

        // 标题入场：只动标题区 + 段尾 CTA。Goal 段跳过（见文件头注释）。
        if (!section.animateTitle) continue
        const headerTargets = section.headerSelector
          ? Array.from(root.querySelectorAll(section.headerSelector))
          : []
        const ctaTargets = section.ctaSelector
          ? Array.from(root.querySelectorAll(section.ctaSelector))
          : []
        const targets = [...headerTargets, ...ctaTargets]
        if (targets.length === 0) continue
        animatedTargets.push(...targets)
        const tween = gsap.fromTo(
          targets,
          { opacity: 0, y: HOME_SCROLL_Y_OFFSET },
          {
            opacity: 1,
            y: 0,
            duration: HOME_SCROLL_ENTRANCE_DURATION,
            ease: HOME_SCROLL_EASE,
            stagger: HOME_SCROLL_STAGGER,
            scrollTrigger: {
              trigger: root,
              start: HOME_SCROLL_TRIGGER_START,
              toggleActions: 'play none none none',
              once: true
            }
          }
        )
        tweens.push(tween)
        if (tween.scrollTrigger) triggers.push(tween.scrollTrigger)
      }
      ScrollTrigger.refresh()
      syncTint()
      window.addEventListener('scroll', onScrollSyncTint, { passive: true })
      if (typeof ResizeObserver !== 'undefined') {
        homeResizeObserver = new ResizeObserver(queueRefresh)
        homeResizeObserver.observe(homeEl)
      }
    } catch {
      // GSAP / ScrollTrigger 运行时失败：杀掉已建实例，清掉已写入的
      // opacity / transform 初始态，保证内容可见；不留半截动画。
      destroy()
      if (animatedTargets.length > 0) {
        gsap.set(animatedTargets, { clearProps: 'opacity,transform' })
      }
    }
  }

  const destroy = (): void => {
    homeResizeObserver?.disconnect()
    homeResizeObserver = null
    window.removeEventListener('scroll', onScrollSyncTint)
    triggers.forEach((trigger) => trigger.kill())
    tweens.forEach((tween) => tween.kill())
    triggers.length = 0
    tweens.length = 0
    if (homeEl) {
      if (activeTintClass) homeEl.classList.remove(activeTintClass)
      activeTintClass = null
    }
  }

  onMounted(setup)
  onUnmounted(destroy)

  return { setup, destroy, prefersReducedMotion }
}
