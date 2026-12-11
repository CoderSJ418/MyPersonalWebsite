<script setup lang="ts">
/**
 * CardWallParallax — M4 卡片墙视差视觉层（DOM 版）
 *
 * 两种模式，共用一套视差 composable：
 * - `cover`：封面槽位（首页精选项目用，返工第 4 步）。真实栅格封面图
 *   （webp/png/jpg）时用 SafeImage；SVG 占位图时用项目色平涂 + 项目名
 *   大字占位（`isRealCoverImage` 判定）。入场遮罩扩张 / 内图缩放 /
 *   滚动视差 / 悬停景深分层的变换由 `useFeaturedCardMotion` 经 props
 *   传入（bandStyle=遮罩 clip、innerStyle=前景、backgroundStyle=背景
 *   层差速）；旧整图刚性平移 + scale(1.08) 已删（原版没有）。
 *   内层上下过扫描 28px，滚动视差位移时不露边、比例不变无缩放。
 * - `wrap`：整卡 wrapper（/projects 目录页用）。ContentCard 的封面与根节点
 *   都归 ContentCard 自己管、不能改，所以视差作用在外层 wrapper div 上
 *   （整卡微移 6px + 顶部项目色条 + 项目色阴影）；M5 FLIP 在点击时才量
 *   根节点 rect，wrapper 位移不影响测量，克隆时还会被强制 transform none。
 *
 * 配色：每项目一套 `data-color-bg/text/shadow`（学 Lusion 机制），从
 * `project-card-colors.json` 按项目 id 取，无条目时回退品牌蓝。
 * 颜色是本站自有替代配色，不是各项目的真实品牌色（见 types 文件头注释）。
 */
import { computed, ref, type CSSProperties } from 'vue'
import SafeImage from '@/components/common/SafeImage.vue'
import {
  CARD_PARALLAX_MAX_PX,
  cardShadowAlpha,
  isRealCoverImage,
  useCardParallax
} from '@/composables/useCardParallax'
import projectCardColorsData from '@/assets/data/project-card-colors.json'
import {
  FALLBACK_CARD_COLORS,
  type ProjectCardColorMap,
  type ProjectCardColors
} from '@/types/projectCardColors'

const COLOR_MAP: ProjectCardColorMap =
  projectCardColorsData as unknown as ProjectCardColorMap

interface Props {
  /** `cover` 封面槽位 / `wrap` 整卡 wrapper。 */
  mode?: 'cover' | 'wrap'
  /** 项目 id（`projects.json` 的 id），用于取配色与 `data-project-id`。 */
  projectId: string
  /** 项目标题（占位大字 / 图片 alt 用）。 */
  title: string
  /** 项目分类（占位区小标签用）。 */
  category?: string
  /** 封面图地址（cover 模式用；只有真实栅格图才会渲染 SafeImage）。 */
  coverImage?: string
  /** 封面图 alt（默认取标题）。 */
  coverAlt?: string
  /** cover 遮罩扩张 clip-path（useFeaturedCardMotion.bandClipStyle）。 */
  bandStyle?: CSSProperties
  /** cover 前景层变换（入场缩放/视差/悬停景深）。 */
  innerStyle?: CSSProperties
  /** cover 背景层变换（与前景差速，深度分层近似）。 */
  backgroundStyle?: CSSProperties
}

const props = withDefaults(defineProps<Props>(), {
  mode: 'cover',
  category: '',
  coverImage: '',
  coverAlt: '',
  bandStyle: undefined,
  innerStyle: undefined,
  backgroundStyle: undefined
})

const colors = computed<ProjectCardColors>(
  () => COLOR_MAP[props.projectId] ?? FALLBACK_CARD_COLORS
)

/** 真实封面图才走 SafeImage；SVG 占位图走项目色平涂占位。 */
const showRealCover = computed<boolean>(() => isRealCoverImage(props.coverImage))

const placeholderStyle = computed<CSSProperties>(() => ({
  background: colors.value.bg,
  color: colors.value.text
}))

/** wrap 模式：整卡视差（上限 6px，不缩放）。cover 模式变换由 props 传入。 */
const wrapParallax = useCardParallax({
  maxOffset: CARD_PARALLAX_MAX_PX,
  overscan: false
})

const wrapRef = ref<HTMLElement | null>(null)

const wrapStyle = computed<CSSProperties>(() => ({
  ...wrapParallax.parallaxStyle.value,
  '--card-color-bg': colors.value.bg,
  '--card-color-text': colors.value.text,
  '--card-shadow-alpha': String(cardShadowAlpha(colors.value.shadow))
}) as CSSProperties)
</script>

<template>
  <!-- ===== cover 模式：封面槽位（纯视觉层，aria-hidden：标题/分类在卡片正文里已有）===== -->
  <div
    v-if="mode === 'cover'"
    class="cwp-band h-40 md:h-48"
    :style="bandStyle"
    :data-project-id="projectId"
    :data-color-bg="colors.bg"
    :data-color-text="colors.text"
    :data-color-shadow="colors.shadow"
    aria-hidden="true"
  >
    <!-- 背景层：项目色平涂 + 装饰环（悬停时与前景差速，深度分层近似） -->
    <div
      v-if="!showRealCover"
      class="cwp-band__bg"
      :style="{ ...placeholderStyle, ...backgroundStyle }"
    />
    <!-- 前景层：真封面图 / 占位大字；上下过扫描防视差露边 -->
    <div class="cwp-band__inner" :style="innerStyle">
      <SafeImage
        v-if="showRealCover"
        :src="coverImage"
        :alt="coverAlt || title"
        image-class="cwp-band__img"
        width="100%"
        height="100%"
        object-fit="cover"
      />
      <div v-else class="cwp-band__placeholder" :style="{ color: colors.text }">
        <span class="cwp-band__ghost">{{ title }}</span>
        <span v-if="category" class="cwp-band__category">{{ category }}</span>
      </div>
    </div>
  </div>

  <!-- ===== wrap 模式：整卡 wrapper（slot 里是 ContentCard，根节点不动）===== -->
  <div
    v-else
    ref="wrapRef"
    class="cwp-wrap"
    :data-project-id="projectId"
    :data-color-bg="colors.bg"
    :data-color-text="colors.text"
    :data-color-shadow="colors.shadow"
    :style="wrapStyle"
    @pointermove="wrapParallax.handlePointerMove($event, wrapRef)"
    @pointerleave="wrapParallax.handlePointerLeave()"
  >
    <slot />
  </div>
</template>

<style scoped>
/* ===== cover 模式 ===== */
.cwp-band {
  position: relative;
  overflow: hidden;
  /* 与 MagicCardDemo 内容区顶部圆角对齐（1rem - 1px 边框） */
  border-radius: calc(1rem - 1px) calc(1rem - 1px) 0 0;
  background: var(--us-bg-subtle);
}

.cwp-band__bg {
  position: absolute;
  left: 0;
  right: 0;
  top: -28px;
  bottom: -28px;
}

/* 装饰细环：取文字色 currentColor，低透明度，不抢标题 */
.cwp-band__bg::after {
  content: '';
  position: absolute;
  right: -2.5rem;
  top: 0.5rem;
  width: 9rem;
  height: 9rem;
  border: 1px solid currentColor;
  border-radius: 9999px;
  opacity: 0.25;
  pointer-events: none;
}

.cwp-band__inner {
  position: absolute;
  left: 0;
  right: 0;
  top: -28px;
  bottom: -28px;
}

.cwp-band__inner :deep(.image-wrapper),
.cwp-band__inner :deep(.cwp-band__img) {
  width: 100%;
  height: 100%;
}

.cwp-band__inner :deep(.cwp-band__img) {
  object-fit: cover;
}

.cwp-band__placeholder {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  width: 100%;
  height: 100%;
  /* 内层上下过扫描 28px：底部内边距补回，保持文字落点与旧版一致 */
  padding: var(--us-space-5) var(--us-space-6) calc(var(--us-space-5) + 28px);
  overflow: hidden;
}

.cwp-band__ghost {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: var(--text-2xl);
  font-weight: 700;
  line-height: var(--leading-tight);
  letter-spacing: -0.02em;
}

.cwp-band__category {
  margin-top: var(--us-space-1);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  opacity: 0.85;
}

/* ===== wrap 模式 ===== */
.cwp-wrap {
  position: relative;
  display: flex;
  border-radius: var(--us-card-radius);
}

/* 网格拉伸时让内层卡片等高（原来 ContentCard 自己就是网格项） */
.cwp-wrap > :first-child {
  flex: 1 1 auto;
  min-width: 0;
}

/* 顶部项目色条：Lusion data-color-bg 的 DOM 落点 */
.cwp-wrap::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: var(--card-color-bg);
  border-radius: var(--us-card-radius) var(--us-card-radius) 0 0;
  z-index: 2;
  pointer-events: none;
}

/* 悬停时用项目色阴影加深（alpha 由 data-color-shadow 换算） */
.cwp-wrap:hover {
  box-shadow: 0 16px 40px rgba(15, 23, 42, var(--card-shadow-alpha, 0.18));
}

/* 减少动态：关掉 wrapper 阴影过渡，视差本身由 composable 守卫关闭 */
@media (prefers-reduced-motion: reduce) {
  .cwp-wrap {
    transition: none;
  }
}

/* 触摸设备：无悬停阴影（无指针可悬停） */
@media (hover: none) {
  .cwp-wrap:hover {
    box-shadow: none;
  }
}
</style>
