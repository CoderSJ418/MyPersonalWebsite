import type { Skill } from '@/types/project'

/**
 * StackMarquee（M16 跑马灯）纯函数层。
 *
 * 原型：Lusion About 页 `#about-clients-carousel` 横向跑马灯
 * （交接单 §8.7）。只借“DOM 横向跑马灯 CSS 动画”这一技术：
 * 15 个客户品牌 Logo 一件不用，奖项数字不编；内容换成
 * `src/assets/data/skills.json` 里本站自己的 10 个技术栈名文字。
 */

/** 无缝循环的复制份数：轨道内容 = 原列表恰好重复该次数，平移 -50% 即一圈。 */
export const MARQUEE_DUPLICATE_COUNT = 2

/** 一圈时长：桌面约 30s（交接单未给本站值，取 Lusion 跑马灯常规量级）。 */
export const MARQUEE_DURATION_SECONDS_DESKTOP = 30

/** 窄屏放慢到 45s：单屏可读时间更长，且窄屏一圈内容更长、速度不至于过快。 */
export const MARQUEE_DURATION_SECONDS_NARROW = 45

/**
 * 窄屏/桌面分界（px）。取 Lusion `MOBILE_WIDTH = 812`（交接单 §2.1）+ 1：
 * 视口宽 < 813px 走窄屏时长，>= 813px 走桌面时长。
 */
export const MARQUEE_NARROW_BREAKPOINT_PX = 813

/** 从 skills.json 的 Skill 列表取跑马灯要显示的栈名，按 JSON 原顺序，不重排、不编造。 */
export function marqueeNames(skills: readonly Skill[]): string[] {
  return skills.map((skill) => skill.name)
}

/**
 * 为无缝循环复制列表：返回恰好 `MARQUEE_DUPLICATE_COUNT` 份首尾相接的内容，
 * 轨道 `translateX(0 → -50%)` 时第二份开头与第一份开头完全重合，无跳变。
 */
export function duplicateForSeamlessLoop(names: readonly string[]): string[] {
  return Array.from({ length: MARQUEE_DUPLICATE_COUNT }, () => names).flat()
}

/** 减少动态守卫：用户偏好减少动态时跑马灯不做动画（组件另以 CSS 媒体查询兜底）。 */
export function shouldAnimateMarquee(prefersReducedMotion: boolean): boolean {
  return !prefersReducedMotion
}

/** 按视口宽窄取一圈时长（秒）。 */
export function marqueeDurationSeconds(isNarrowViewport: boolean): number {
  return isNarrowViewport ? MARQUEE_DURATION_SECONDS_NARROW : MARQUEE_DURATION_SECONDS_DESKTOP
}

/** 视口宽是否属于窄屏（< 813px）。 */
export function isNarrowViewport(viewportWidthPx: number): boolean {
  return viewportWidthPx < MARQUEE_NARROW_BREAKPOINT_PX
}
