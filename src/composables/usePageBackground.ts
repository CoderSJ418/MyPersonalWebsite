/**
 * usePageBackground — 全站底色类驱动（对位复刻版 is-white/black/blue-bg）
 *
 * 复刻版机制：底色是全局单值（canvas clear color），随滚动在
 * offWhite #f0f1fa / 纯黑 #000 / 纯蓝 #1a2ffb 间硬切，DOM 只用
 * html.is-white-bg / is-black-bg / is-blue-bg 三个类翻转文字与页眉
 * （Home Goal 占满屏切黑、About 末段切蓝、页脚进入强制白底）。
 *
 * 本站无全屏 canvas 底，等价实现：以页眉中心线（header 高的一半）
 * 为探针，判定当前压在页眉下的底色，写 html 类。判定优先级：
 *   1. 带 data-bg-class 的段（联系段 offWhite 纸片、Lab 黑壳、项目详情
 *      每项目色、页脚白面）：探针落入其矩形即取其类。v4 起联系段/页脚
 *      是层叠在 fixed 舞台之上的实底纸片，压住探针时画面就是纸片色，
 *      必须优先于舞台判（否则隧道已淡入、联系段还在屏上时页眉先翻白字
 *      压 offWhite）。页脚进入探针即强制白底，对位复刻版 footer
 *      ratio > -.1 强制白底类。
 *   2. fixed 舞台（隧道/宇航员）：不透明度 ≥ 0.5 且宇航员白条裁切
 *      尚未越过探针线时，舞台色即底色（宇航员黑→白→黑随
 *      stageBackground，隧道恒黑）。两舞台重叠时宇航员在上（DOM 靠后）。
 *      例外：宇航员入框窗口段舞台底虽黑、框外遮罩是 offWhite，
 *      画面以浅底为主——黑色覆盖率（data-stage-black-ratio）低于
 *      阈值时按白底类判（页眉黑字），钻框涨过页眉带再翻白。阈值
 *      0.25 由实帧标定：1440×900 下钻框 e=0.35 时框已盖满页眉带
 *      （verify-fix2/02），0.5 阈值会留一段黑字压黑框。
 *   3. 路由默认：/lab* 黑，其余 offWhite（is-white-bg）。
 *
 * 舞台状态经 data 属性发布（TunnelSection / AstronautFall 模板绑定），
 * 本 composable 只读 DOM，不碰两段的滚动/渲染逻辑。滚动、resize、
 * 路由变化时重算；舞台不透明度本身由滚动驱动，故 scroll 监听足够。
 */

import { nextTick, onMounted, onUnmounted, watch } from 'vue'
import { useRoute } from 'vue-router'

export type PageBgClass = 'is-white-bg' | 'is-black-bg' | 'is-blue-bg'

/** 黑色覆盖率翻色阈值：低于它画面以 offWhite 为主（页眉/% 深字），达到它框已涨过页眉带（浅字）。 */
export const STAGE_BLACK_RATIO_THRESHOLD = 0.25

export const PAGE_BG_CLASSES: readonly PageBgClass[] = [
  'is-white-bg',
  'is-black-bg',
  'is-blue-bg'
]

export interface StageBgState {
  /** 舞台不透明度 0..1 */
  opacity: number
  /** 舞台底色（#000000 / #ffffff 等） */
  background: string
  /** 上下裁切百分比 0..50（宇航员白条压缩；隧道恒 0） */
  clipPercent: number
  /**
   * 黑色画面覆盖率 0..1（宇航员入框窗口段随钻框进度涨，框外为
   * offWhite 遮罩）；缺省 1（隧道恒黑、无 WebGL 纯黑平涂）。
   */
  blackRatio?: number
}

export interface BgSectionRect {
  bgClass: PageBgClass
  top: number
  bottom: number
}

export interface PageBgInput {
  routePath: string
  /** 探针线 y（页眉中心，px） */
  probeY: number
  viewportHeight: number
  tunnel: StageBgState | null
  astronaut: StageBgState | null
  /** data-bg-class 段矩形（DOM 顺序） */
  sections: readonly BgSectionRect[]
}

/** 舞台底色 → 底色类：纯白/近白为白底类，其余深色为黑底类。 */
export function stageBgClass(background: string): PageBgClass {
  const normalized = background.trim().toLowerCase()
  return normalized === '#ffffff' || normalized === '#fff' || normalized === 'rgb(255, 255, 255)'
    ? 'is-white-bg'
    : 'is-black-bg'
}

/**
 * 纯函数：由探针几何算当前底色类。同一输入恒得同一输出，
 * 反滚/跳滚/路由直达都落在同一函数值上。
 */
export function resolvePageBgClass(input: PageBgInput): PageBgClass {
  const { probeY, viewportHeight } = input
  // data-bg-class 纸片段优先：探针落入其矩形者胜（DOM 靠后者优先，
  // 页脚在最后）。纸片层叠在舞台之上，压住探针即画面色。
  let matched: PageBgClass | null = null
  for (const section of input.sections) {
    if (probeY >= section.top && probeY < section.bottom) matched = section.bgClass
  }
  if (matched) return matched
  // fixed 舞台；宇航员在隧道之上，先判宇航员。
  for (const stage of [input.astronaut, input.tunnel]) {
    if (!stage || stage.opacity < 0.5) continue
    // 白条裁切越过探针线后，页眉下露出的是页面底（白），不再是舞台色。
    const clipPx = (stage.clipPercent / 100) * viewportHeight
    if (clipPx > probeY) return 'is-white-bg'
    // 入框窗口段：舞台底黑但框外遮罩 offWhite 占主导，黑色覆盖率
    // 低于阈值时页眉下是浅底，须黑字；达到阈值框已涨过页眉带，翻白字。
    if (
      stageBgClass(stage.background) === 'is-black-bg' &&
      (stage.blackRatio ?? 1) < STAGE_BLACK_RATIO_THRESHOLD
    ) {
      return 'is-white-bg'
    }
    return stageBgClass(stage.background)
  }
  // 路由默认：Lab 壳纯黑（对位 Playground），其余 offWhite。
  if (input.routePath === '/lab' || input.routePath.startsWith('/lab/')) return 'is-black-bg'
  return 'is-white-bg'
}

function readStage(selector: string): StageBgState | null {
  const el = document.querySelector<HTMLElement>(selector)
  if (!el) return null
  const opacity = Number.parseFloat(el.dataset.stageOpacity ?? '')
  if (Number.isNaN(opacity)) return null
  const clipPercent = Number.parseFloat(el.dataset.stageClip ?? '0')
  const blackRatio = Number.parseFloat(el.dataset.stageBlackRatio ?? '')
  return {
    opacity,
    background: el.dataset.stageBackground ?? '#000000',
    clipPercent: Number.isNaN(clipPercent) ? 0 : clipPercent,
    blackRatio: Number.isNaN(blackRatio) ? undefined : blackRatio
  }
}

function readSections(): BgSectionRect[] {
  const sections: BgSectionRect[] = []
  document.querySelectorAll<HTMLElement>('[data-bg-class]').forEach((el) => {
    const bgClass = el.dataset.bgClass as PageBgClass | undefined
    if (!bgClass || !PAGE_BG_CLASSES.includes(bgClass)) return
    const rect = el.getBoundingClientRect()
    sections.push({ bgClass, top: rect.top, bottom: rect.bottom })
  })
  return sections
}

export function usePageBackground(): { sync: () => void } {
  const route = useRoute()
  let ticking = false
  let current: PageBgClass | null = null

  const sync = (): void => {
    if (typeof document === 'undefined') return
    const header = document.querySelector<HTMLElement>('.header')
    const probeY = header ? header.getBoundingClientRect().height / 2 : 36
    const next = resolvePageBgClass({
      routePath: route.path,
      probeY,
      viewportHeight: window.innerHeight,
      tunnel: readStage('[data-testid="tunnel-stage"]'),
      astronaut: readStage('[data-testid="astronaut-stage"]'),
      sections: readSections()
    })
    if (next === current) return
    current = next
    document.documentElement.classList.remove(...PAGE_BG_CLASSES)
    document.documentElement.classList.add(next)
  }

  const queueSync = (): void => {
    if (ticking) return
    ticking = true
    requestAnimationFrame(() => {
      ticking = false
      sync()
    })
  }

  onMounted(() => {
    sync()
    window.addEventListener('scroll', queueSync, { passive: true })
    window.addEventListener('resize', queueSync)
  })

  onUnmounted(() => {
    window.removeEventListener('scroll', queueSync)
    window.removeEventListener('resize', queueSync)
    document.documentElement.classList.remove(...PAGE_BG_CLASSES)
    current = null
  })

  // 路由变化后新页 DOM 异步挂载（懒加载分包 + Suspense），
  // nextTick 后再补两帧同步，保证探针读到新段矩形。
  watch(
    () => route.path,
    () => {
      void nextTick(() => {
        sync()
        requestAnimationFrame(() => requestAnimationFrame(sync))
      })
    }
  )

  return { sync }
}
