<template>
  <!-- v3 版式（Lusion 设计体系 §3.2）：首页无蓝底段——offWhite 平涂 +
       8vw display 标题 + 无盒项目卡（演示面 → .9vw 标签 → 3vw 标题），
       对位 Featured 形态而非 About capability 蓝段。data-bg-class 已移除，
       页眉在此段恢复黑字。文案不删不改字，只调层级：
       「Systems in Motion」由眉题小字升为 display，小字行去重删除
       （⚠️ 眉题去重：用户否决时恢复小字行并改 display 即可，见回报）。 -->
  <section class="showcase" aria-labelledby="motion-showcase-title">
    <div class="showcase__grid">
      <div ref="headRef" class="showcase__head">
        <h2 id="motion-showcase-title" class="showcase__display">
          <span class="showcase__display-line"><span>Systems in</span></span>
          <span class="showcase__display-line"><span>Motion</span></span>
        </h2>
        <p class="showcase__statement">不用抽象图标代替能力，直接让系统运行。</p>
        <p class="showcase__note">
          真实业务语义、AI 工程链路与 WebGL Shader 都在页面里运行；动画只负责解释状态、流程与空间关系。
        </p>
      </div>

      <div class="showcase__cards">
        <article class="showcase__card">
          <div class="showcase__demo">
            <AgricultureProjectVisual />
          </div>
          <p class="showcase__label">Enterprise GIS / Product</p>
          <div class="showcase__title-row">
            <h3 class="showcase__card-title">农业机械 App · 二期</h3>
            <RouterLink to="/projects/6" class="showcase__link">
              查看案例 <span aria-hidden="true">→</span>
            </RouterLink>
          </div>
          <p class="showcase__desc">
            地块、设备、作业轨迹、实时监控与 BottomSheet 的脱敏产品级重构。
          </p>
        </article>

        <article class="showcase__card">
          <div class="showcase__demo">
            <AgentFlowDemo />
          </div>
          <p class="showcase__label">AI Native Engineering</p>
          <div class="showcase__title-row">
            <h3 class="showcase__card-title">AI 工程工作流</h3>
            <RouterLink to="/lab/agent-flow" class="showcase__link">
              Open Lab <span aria-hidden="true">↗</span>
            </RouterLink>
          </div>
          <p class="showcase__desc">
            Requirement → Inspect → Implement → Browser → Verified，不再用终端文字冒充流程。
          </p>
        </article>

        <article class="showcase__card showcase__card--offset">
          <div class="showcase__demo">
            <ShaderRibbonDemo />
          </div>
          <p class="showcase__label">Interaction Systems</p>
          <div class="showcase__title-row">
            <h3 class="showcase__card-title">
              Motion / Shader / Responsive Interaction
            </h3>
            <RouterLink to="/lab/shader-ribbon" class="showcase__link">
              Open Lab <span aria-hidden="true">↗</span>
            </RouterLink>
          </div>
          <p class="showcase__desc">
            真实 WebGL fragment shader，鼠标改变局部曲率；移动与减少动态环境自动降级。
          </p>
        </article>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import AgricultureProjectVisual from '@/components/home/AgricultureProjectVisual.vue'
import AgentFlowDemo from '@/views/Lab/demos/AgentFlowDemo.vue'
import ShaderRibbonDemo from '@/views/Lab/demos/ShaderRibbonDemo.vue'

// Display 标题逐行行盒升起：进入视口时触发一次。
// 默认可见（无 JS / IO 不可用时不藏字）；挂载后先 armed 藏入行盒，
// IO 命中再升起。reduced-motion 直接终态，不 armed。
const headRef = ref<HTMLElement | null>(null)
let headObserver: IntersectionObserver | null = null

onMounted(() => {
  const head = headRef.value
  if (!head) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  if (typeof IntersectionObserver === 'undefined') return
  head.classList.add('is-armed')
  headObserver = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        head.classList.add('is-inview')
        headObserver?.disconnect()
        headObserver = null
      }
    },
    { threshold: 0.2 }
  )
  headObserver.observe(head)
})

onUnmounted(() => {
  headObserver?.disconnect()
  headObserver = null
})
</script>

<style scoped>
/* offWhite 平涂与 Hero 同底，靠标题量级分段（体系内同底连续） */
.showcase {
  background: var(--color-off-white);
  color: var(--color-black);
}

.showcase__grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  column-gap: var(--grid-gap);
  padding: var(--base-padding-y) var(--base-padding-x);
}

.showcase__head {
  position: relative;
  grid-column: 1 / span 12;
}

/* 章节 display：8vw、weight 400、uppercase、光学贴边 */
.showcase__display {
  margin: 0;
  font-size: max(8vw, 2.75rem);
  font-weight: 400;
  line-height: .9;
  letter-spacing: -.02em;
  text-transform: uppercase;
}

.showcase__display-line {
  display: block;
  overflow: hidden;
}

.showcase__display-line > span {
  display: block;
  margin-left: -.07em;
  transform-origin: left bottom;
}

.showcase__head.is-armed .showcase__display-line > span {
  transform: translateY(110%) rotate(6deg);
}

.showcase__head.is-inview .showcase__display-line > span {
  animation: showcase-display-rise .9s var(--ease-lusion) both;
}

.showcase__head.is-inview .showcase__display-line:nth-child(2) > span {
  animation-delay: .08s;
}

@keyframes showcase-display-rise {
  from {
    transform: translateY(110%) rotate(6deg);
  }

  to {
    transform: translateY(0) rotate(0deg);
  }
}

/* 中文声明句：标题区右下、4 列宽、与 display 底对齐（量级对撞） */
.showcase__statement {
  margin: 0;
  font-size: clamp(1rem, 1.5vw, 2rem);
  font-weight: 400;
  line-height: 1.4;
}

@media (min-width: 1024px) {
  .showcase__statement {
    position: absolute;
    right: 0;
    bottom: 0;
    width: calc((100% - 11 * var(--grid-gap)) / 12 * 4 + var(--grid-gap) * 3);
  }
}

/* 说明句降为 .9vw 标签层，置于标题区左下，不删不改字 */
.showcase__note {
  margin: 2em 0 0;
  max-width: 36em;
  font-size: max(.9vw, .8125rem);
  font-weight: 400;
  line-height: 1.4;
  color: rgba(0, 0, 0, .7);
}

/* 卡区：12 列、列距 2vw、距标题 8vh（对位 .project-list） */
.showcase__cards {
  grid-column: 1 / span 12;
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  column-gap: var(--grid-gap);
  margin-top: 8vh;
  font-size: clamp(.875rem, 1vw, 2rem);
}

.showcase__card {
  grid-column: span 6;
  min-width: 0;
}

/* 第 3 卡错位半列 + 行距 5em（编辑式错位） */
.showcase__card--offset {
  grid-column: 4 / span 6;
  margin-top: 5em;
}

@media (min-aspect-ratio: 21/9) {
  .showcase__card--offset {
    margin-top: 10em;
  }
}

/* 演示面：图即卡面——radius 20px、无边框无阴影。
   v4（图一构图散乱）：三卡演示面统一固定高且内部撑满，两卡标题行
   严格对齐、密度一致，不再一密一空。 */
.showcase__demo {
  display: flex;
  height: clamp(24rem, 28vw, 35rem);
  overflow: hidden;
  border-radius: var(--global-border-radius);
  background: var(--color-white);
}

.showcase__demo > * {
  flex: 1 1 auto;
  min-width: 0;
}

/* 标签行：.9vw uppercase 黑字（去蓝、去 tracking-widest） */
.showcase__label {
  margin: 1.5em 0 1em;
  font-size: max(.9vw, .75rem);
  font-weight: 400;
  line-height: 1.4;
  text-transform: uppercase;
  color: var(--color-black);
}

.showcase__title-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1em;
}

/* 卡标题：3vw weight 400（中文站允许自然换行，量级不变） */
.showcase__card-title {
  margin: 0;
  margin-left: -.06em;
  font-size: max(3vw, 1.5rem);
  font-weight: 400;
  line-height: 1.05;
  letter-spacing: -.01em;
}

.showcase__link {
  flex: none;
  font-size: max(.9vw, .75rem);
  font-weight: 500;
  line-height: 1.4;
  text-transform: uppercase;
  color: var(--color-black);
  text-decoration: none;
  transition: color .3s var(--ease-ui);
}

.showcase__link span {
  display: inline-block;
  transition: transform .3s var(--ease-ui);
}

.showcase__link:hover,
.showcase__link:focus-visible {
  color: var(--color-blue);
}

.showcase__link:hover span,
.showcase__link:focus-visible span {
  transform: translateX(.3em);
}

.showcase__link:focus-visible {
  outline: 2px solid var(--color-blue);
  outline-offset: 4px;
}

.showcase__desc {
  margin: .8em 0 0;
  max-width: 34em;
  font-size: clamp(.875rem, 1vw, 1.25rem);
  font-weight: 400;
  line-height: 1.4;
  color: rgba(0, 0, 0, .7);
}

/* 窄屏边距对位体系 ≤812px 档 */
@media (max-width: 812px) {
  .showcase__grid {
    padding-left: 25px;
    padding-right: 25px;
  }
}

/* 窄屏：卡占满 12 列纵排，声明句回落流内 */
@media (max-width: 1023px) {
  .showcase__statement {
    margin-top: 1.5em;
  }

  .showcase__card,
  .showcase__card--offset {
    grid-column: 1 / span 12;
  }

  .showcase__card + .showcase__card {
    margin-top: 3em;
  }
}

@media (prefers-reduced-motion: reduce) {
  .showcase__head.is-armed .showcase__display-line > span {
    transform: none;
  }

  .showcase__head.is-inview .showcase__display-line > span {
    animation: none;
  }

  .showcase__link,
  .showcase__link span {
    transition: none;
  }

  .showcase__link:hover span,
  .showcase__link:focus-visible span {
    transform: none;
  }
}
</style>
