<script setup lang="ts">
/**
 * AstronautFall — 首页末尾滚动掉落宇航员（复刻版 Goal 段移植）
 *
 * 落点：首页最底部、页脚之前（Home.vue 里 DeferredHomeSections 之后）。
 * 不新建 /about 路由：About 内容本就住在首页 AboutSnapshot 里，首页
 * 底部即等价于 Lusion About 页底部；零路由改动、零 SEO 补件。
 *
 * 手法（复刻版 GoalTunnelAstronauts / GoalTunnels 的行为重实现，模型为
 * 复刻版宇航员资产——2026-12-11 佘杰已知情确认使用，仅针对该资产）：
 * 4200vh 跑道上的 9 段 ranges 时间轴驱动 in/out 根动画 + 288 帧骨骼
 * 循环 + Z 向接近/远离 + baked 四元数翻转 + 二阶弹簧 + 布朗抖动 +
 * 4 克隆 + 胸前 LED 卡片；远相机 + 动态 FOV + dollyZoom + 视口偏移
 * + 鼠标视差。原生滚动，不做滚动劫持（M3 明确不搬）。
 * 2026-12-11 用户要求删除本段全部自编叙事文案，不放替代文案：段内只留
 * canvas、左下 % 读数、功能性提示（减少动态 / 无 WebGL / 程序化替身）
 * 与署名行（src/assets/data/astronaut.json 只保留 source.credit）。
 * 三维场景逻辑在 useAstronautFall。
 * 第 2 步窗口/隧道：段顶放复刻版 grid 几何的 DOM 帧占位（入帧
 * grid 1/7、tablet 1496/1080、孔 inset 3.9%/5.4%/92.5%×89.5%；
 * 出帧 grid 2/12、desktop 2000/1537、孔 2.2%/2.8%/95.7%×70.2%；
 * padding-x max(6vw,60px)、grid-gap 2vw），只提供量测矩形，
 * 设备外观由 frameBg 遮罩 shader 画；占位本身透明无文案。
 */
import { computed, ref } from 'vue'

import astronautData from '@/assets/data/astronaut.json'
import { useAstronautFall } from '@/composables/useAstronautFall'
import { STAGE_BLACK_RATIO_THRESHOLD } from '@/composables/usePageBackground'
import { GOAL_RUNWAY_VH } from '@/utils/astronautFall'

const sectionRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const progressRef = ref<HTMLSpanElement | null>(null)
const frameInRef = ref<HTMLElement | null>(null)
const frameInInnerRef = ref<HTMLElement | null>(null)
const frameOutRef = ref<HTMLElement | null>(null)
const frameOutInnerRef = ref<HTMLElement | null>(null)
const contextRef = ref<HTMLElement | null>(null)
const {
  reducedMotion,
  usedProcedural,
  loadError,
  stageOpacity,
  stageClip,
  stageBackground,
  stageBlackRatio,
  webglUnavailable
} = useAstronautFall({ sectionRef, canvasRef, progressRef, frameInRef, frameInInnerRef, frameOutRef, frameOutInnerRef, contextRef })

/**
 * % 读数配色：入框窗口段（黑底舞台但框外 offWhite 遮罩占主导，
 * 黑色覆盖率低于页眉翻色阈值）与退出白条压缩段（% 落在白条上）
 * 用复刻蓝深字；黑标题/黑隧道/白隧道蓝画面上用 sky-300 浅字。
 */
const progressDarkText = computed(
  () =>
    stageClip.value > 4 ||
    (stageBackground.value !== '#ffffff' &&
      stageBlackRatio.value < STAGE_BLACK_RATIO_THRESHOLD)
)
</script>

<template>
  <section
    ref="sectionRef"
    data-testid="astronaut-section"
    class="astronaut-section relative"
    :style="{ height: `${GOAL_RUNWAY_VH}vh` }"
    aria-label="宇航员滚动效果"
  >
    <!-- section 纯白底：退出白条裁切（stageClip）露出的即此白面，
         与白页脚无缝衔接（对位复刻版白条压缩 + 白页脚）；舞台本身
         黑→白→黑硬切不变。data-stage-* 供 usePageBackground 翻页眉。 -->
    <!-- DOM 帧占位（量测矩形，透明无文案；几何见文件头与 scoped 样式）。 -->
    <div class="goal-frame-grid" aria-hidden="true">
      <div class="goal-frame-in-outer">
        <div ref="frameInInnerRef" class="goal-frame-in-inner">
          <div ref="frameInRef" class="goal-frame-in"></div>
        </div>
      </div>
      <div class="goal-frame-out-outer">
        <div ref="frameOutInnerRef" class="goal-frame-out-inner">
          <div ref="frameOutRef" class="goal-frame-out"></div>
        </div>
      </div>
    </div>

    <!-- 入场 context（原版 home-goal-context 构图）：大标题在上，
         左框（平板窗口）在下左，右侧两段文案与框同高居中；滚动时
         框放大，整组文字同步 scale/rotate 退场（useAstronautFall
         applyContextTransform）。文案全部站内已有：标题为 Hero 副题，
         右段为 bio 与 Hero 描述，不新编、不搬 Lusion 文案。 -->
    <div ref="contextRef" class="goal-context" aria-hidden="true">
      <div class="goal-context__inner">
        <p class="goal-context__title">Vue Expert · Frontend Architect</p>
        <div class="goal-context__texts">
          <p>7年前端开发经验，Vue 专家，专注于构建高性能、可维护的前端应用。擅长 Vue 3、TypeScript、Vite 等现代化技术栈，有丰富的企业级项目开发经验。</p>
          <p>专注高性能前端架构，从 0 到 1 构建可规模化工程体系，并以可验证的产品结果展示技术深度。</p>
        </div>
      </div>
    </div>

    <div
      data-testid="astronaut-stage"
      :data-stage-opacity="stageOpacity"
      :data-stage-background="stageBackground"
      :data-stage-clip="stageClip"
      :data-stage-black-ratio="stageBlackRatio"
      class="pointer-events-none fixed inset-x-0 top-0 h-screen overflow-hidden"
      :style="{
        opacity: stageOpacity,
        backgroundColor: stageBackground,
        clipPath: `inset(${stageClip}% 0 ${stageClip}% 0)`
      }"
    >
      <canvas ref="canvasRef" class="absolute inset-0 block h-full w-full" aria-hidden="true"></canvas>

      <!-- 功能性提示（非叙事文案）：减少动态 / 无 WebGL / 程序化替身时才出现。
           顶部偏移 pt-24 避开页眉带（旧 sm:p-10 把 pt-20 覆盖成 40px，
           提示压住左上 Logo）；深色胶囊底保证 offWhite 窗口段与黑段都可读。 -->
      <div
        v-if="reducedMotion || webglUnavailable || usedProcedural"
        class="pointer-events-none absolute inset-x-0 top-0 px-6 pt-24 sm:px-10"
      >
        <p
          v-if="reducedMotion"
          class="mb-2 w-fit rounded-full bg-black/55 px-3 py-1.5 text-sm text-white/90"
        >
          已按减少动态偏好静止显示。
        </p>
        <p
          v-if="webglUnavailable"
          class="mb-2 w-fit rounded-full bg-black/55 px-3 py-1.5 text-sm text-white/90"
        >
          当前环境不支持 WebGL，宇航员效果未显示。
        </p>
        <p
          v-if="usedProcedural"
          class="mb-2 w-fit rounded-full bg-black/55 px-3 py-1.5 text-sm text-white/90"
        >
          当前为程序化替身宇航员（宇航员模型未能加载{{ loadError ? `：${loadError}` : '' }}）。
        </p>
      </div>

      <p class="pointer-events-auto absolute bottom-1 left-1/2 w-full -translate-x-1/2 px-6 text-center text-[11px] leading-4 text-slate-500">
        {{ astronautData.source.credit }}
      </p>
    </div>

    <!-- % 读数左下（P4-I2 同类：不被联系气泡盖住；G14 有意偏差要求 % 全程可见）。
         独立 fixed 层、不在舞台容器内：退出白条压缩的 stageClip 只裁舞台，
         % 常显到 100%；不透明度随舞台进/出，颜色随阶段深/浅切换
         （progressDarkText：窗口 offWhite 与白条上用复刻蓝）。
         z-40 盖过白页脚（DOM 靠后、z-auto 会盖住 z-auto 的 % 层），
         低于页眉 z-100。 -->
    <div
      class="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex items-end px-6 pb-12 sm:p-10"
      :style="{ opacity: stageOpacity }"
      aria-hidden="true"
    >
      <p
        data-testid="astronaut-progress"
        class="font-mono text-sm transition-colors duration-300"
        :class="progressDarkText ? 'text-[#1a2ffb]' : 'text-sky-300'"
      >
        <span ref="progressRef">0</span>%
      </p>
    </div>
  </section>
</template>

<style scoped>
/* 实底纸片：段顶上滑，窗口在 offWhite 上干净入场。
   % 读数 z-40 不变。
   段底 offWhite 与入框窗口遮罩同色；退出白条露出的仍是此底 +
   白页脚（原 bg-white 改 offWhite，白条上沿与页眉带同色更顺）。 */
.astronaut-section {
  z-index: 3;
  background: var(--color-off-white);
}

/* 复刻版 #home-goal grid 几何（port CSS）：12 列、gap 2vw、padding-x max(6vw, 60px)。 */
.goal-frame-grid {
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  column-gap: 2vw;
  /* 顶部留出入场大标题的高度（原版 context 在框上方排布） */
  padding: 25vw max(6vw, 60px) 0;
  pointer-events: none;
}
.goal-frame-in-outer {
  grid-column: 1 / 7;
  position: relative;
}
.goal-frame-in-inner {
  position: relative;
  height: 0;
  width: calc(100% + 2vw);
  padding-top: calc((100% + 2vw) * 1080 / 1496);
}
.goal-frame-in {
  position: absolute;
  left: 3.9%;
  top: 5.4%;
  width: 92.5%;
  height: 89.5%;
}
.goal-frame-out-outer {
  grid-column: 2 / 12;
  position: relative;
}
.goal-frame-out-inner {
  position: relative;
  width: calc(100% + 4vw);
  left: -2vw;
  height: 0;
  padding-top: calc((100% + 4vw) * 1537 / 2000);
}
.goal-frame-out {
  position: absolute;
  left: 2.2%;
  top: 2.8%;
  width: 95.7%;
  height: 70.2%;
}
@media (max-width: 812px) {
  .goal-frame-grid {
    grid-template-columns: repeat(6, 1fr);
    column-gap: 4vw;
    padding: 0 25px;
  }
  .goal-frame-in-outer,
  .goal-frame-out-outer {
    grid-column: 1 / span 6;
  }
  .goal-frame-in-inner {
    width: 100%;
    padding-top: calc(100% * 1080 / 1496);
  }
  .goal-frame-out-inner {
    width: 100%;
    left: 0;
    padding-top: calc(100% * 1537 / 2000);
  }
}
/* 入场 context：原版 #home-goal-context 几何——12 列贴边栅格，
   标题 5.3vw 级 display、宽 11em 级；右侧文案 grid 8/12、
   与左框同高居中（top 对齐框中心 42vw）。 */
.goal-context {
  position: absolute;
  inset: 0 0 auto 0;
  z-index: 10;
  pointer-events: none;
  color: var(--color-black);
  will-change: transform;
}
.goal-context__inner {
  position: relative;
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  column-gap: 2vw;
  padding: 0 max(6vw, 60px);
  font-size: clamp(.875rem, 1vw, 2rem);
}
.goal-context__title {
  grid-column: 1 / span 10;
  margin: 8vw 0 0 -.04em;
  font-size: clamp(2.5rem, 5.3vw, 7rem);
  font-weight: 500;
  line-height: 1.02;
  letter-spacing: -.01em;
  max-width: 11em;
}
.goal-context__texts {
  position: absolute;
  left: calc(max(6vw, 60px) + (100% - max(12vw, 120px)) * 7 / 12 + 2vw * 7 / 12);
  right: max(6vw, 60px);
  top: 42vw;
  transform: translateY(-50%);
  font-size: clamp(1rem, 1.25vw, 1.5rem);
  line-height: 1.5;
  color: rgba(0, 0, 0, .72);
}
.goal-context__texts p { margin: 0; }
.goal-context__texts p + p { margin-top: 1em; }
@media (max-width: 812px) {
  .goal-context__title { grid-column: 1 / span 12; font-size: 10vw; }
  .goal-context__texts { display: none; }
  .goal-frame-grid { padding-top: 52vw; }
}
</style>
