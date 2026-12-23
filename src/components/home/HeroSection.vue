<template>
  <section class="hero-cover">
    <HomeHero3D />
    <!-- v6：12 列贴边栅格、无 max-width 容器，边距 max(5vw,40px)；
         display 大字与雕塑同屏。文案只说真事：白天驻场、晚上做自己的东西。 -->
    <div class="hero-cover__grid">
      <p class="hero-cover__eyebrow">前端开发工程师</p>

      <div class="hero-cover__copy">
        <h1 class="hero-cover__title">
          <span class="hero-cover__title-line">佘杰</span>
        </h1>

        <p class="hero-cover__subtitle">白天写业务系统，<br />晚上做自己的东西。</p>

        <p class="hero-cover__lede">
          这里放我做过的项目、写下的文章，还有一堆能上手玩的交互实验。
        </p>

        <div class="hero-cover__ctas">
          <CTA
            href="/projects"
            variant="lusion"
            label="看项目"
            @click="trackHeroCta('projects', $event)"
          >
            看项目
          </CTA>
          <CTA
            href="/lab?source=home_cta"
            variant="lusion-alt"
            label="逛实验室"
            @click="trackHeroCta('lab', $event)"
          >
            逛实验室
          </CTA>
        </div>

        <ul class="hero-cover__meta" aria-label="基本情况">
          <li>前端 7 年</li>
          <li>Vue · uni-app</li>
          <li>长沙</li>
        </ul>
      </div>

      <!-- 底部滚动指示：黑十字排 ×4 + 居中「向下滚动」（对位 #home-hero-scroll） -->
      <div class="hero-cover__scroll" aria-hidden="true">
        <span class="hero-cross"></span>
        <span class="hero-cross"></span>
        <span class="hero-cross"></span>
        <span class="hero-cross"></span>
        <span class="hero-cover__scroll-text">向下滚动</span>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'

import CTA from '@/components/ui/CTA.vue'
import { trackLabAnalytics } from '@/services/privacyAnalytics'
import HomeHero3D from '@/components/home/HomeHero3D.vue'

const router = useRouter()

const trackHeroCta = (target: 'projects' | 'lab', event: Event) => {
  trackLabAnalytics({
    event: target === 'projects' ? 'projects_cta_click' : 'lab_cta_click',
    placement: 'home_hero'
  })

  if (
    !(event instanceof MouseEvent) ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return
  }

  event.preventDefault()
  void router.push(target === 'projects' ? '/projects' : '/lab?source=home_cta')
}
</script>

<style scoped>
/* Hero 段高按可用视口高度驱动（2026-12-01 追加①，v3 保留）：
   .home 已有 padding-top: var(--us-header-height)（72px 顶栏），段高取
   100dvh − 顶栏即整段恰好满屏；min-height 而非 height，矮窗随内容长，
   不拦腰截断。画布仍 absolute inset-0（HomeHero3D 内），雕塑落点/缩放
   在 homeHero3D.ts layoutHeroGroup 桌面分支（中心 72%/52%、环径 46vw，
   右缘溢出被本段 overflow hidden 裁切）。 */
.hero-cover {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  /* offWhite 平涂（复刻版 Hero 底，首页无蓝底段） */
  background: var(--color-off-white);
  color: var(--color-black);
}

.hero-cover__grid {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-template-rows: auto 1fr auto;
  column-gap: var(--grid-gap);
  padding: var(--base-padding-y) var(--base-padding-x);
  min-height: calc(100vh - var(--us-header-height, 4.5rem));
  min-height: calc(100dvh - var(--us-header-height, 4.5rem));
}

/* 眉题：去徽章盒，纯文字 .9vw 标签（量级极端分化的小极） */
.hero-cover__eyebrow {
  grid-column: 1 / span 6;
  margin: 0;
  font-size: max(.9vw, .75rem);
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: .08em;
  color: rgba(0, 0, 0, .55);
}

.hero-cover__copy {
  grid-column: 1 / span 7;
  align-self: center;
}

/* Display 大字：11vw、weight 500（中文上限）、行盒升起入场 */
.hero-cover__title {
  margin: 0;
  overflow: hidden;
  font-size: clamp(6rem, 11vw, 14rem);
  font-weight: 500;
  line-height: .95;
  letter-spacing: .02em;
}

.hero-cover__title-line {
  display: block;
  margin-left: -.04em;
  transform-origin: left bottom;
  animation: hero-title-rise .9s var(--ease-lusion) both;
}

@keyframes hero-title-rise {
  from {
    transform: translateY(110%) rotate(8deg);
  }

  to {
    transform: translateY(0) rotate(0deg);
  }
}

/* 副题 2.5vw（对位 #home-hero-title 量级），去蓝色、weight 400 */
.hero-cover__subtitle {
  margin: .6em 0 0;
  font-size: max(2.5vw, 1.375rem);
  font-weight: 400;
  line-height: 1.18;
  color: var(--color-black);
}

.hero-cover__lede {
  margin: 1.2em 0 0;
  max-width: 32em;
  font-size: clamp(1rem, 1.25vw, 1.5rem);
  font-weight: 400;
  line-height: 1.4;
  color: rgba(0, 0, 0, .7);
}

.hero-cover__ctas {
  display: flex;
  flex-wrap: wrap;
  /* 间距 1em 相对按钮字号；上距 2.5em 相对正文字号 */
  gap: clamp(.875rem, 1vw, 1.75rem);
  margin-top: calc(clamp(1rem, 1.25vw, 1.5rem) * 2.5);
}

/* 发丝线元信息行：事实压首屏，不抢大字 */
.hero-cover__meta {
  display: flex;
  flex-wrap: wrap;
  gap: .6em 2.2em;
  max-width: 36em;
  margin: clamp(2rem, 4vh, 3.5rem) 0 0;
  padding: 1.1em 0 0;
  border-top: 1px solid rgba(0, 0, 0, .14);
  list-style: none;
  font-size: max(.9vw, .8125rem);
  font-weight: 500;
  letter-spacing: .04em;
  color: rgba(0, 0, 0, .7);
}

/* 底部十字排 + 居中滚动小字（对位 #home-hero-scroll-container） */
.hero-cover__scroll {
  position: relative;
  grid-column: 1 / span 12;
  height: var(--base-padding-y);
}

.hero-cross {
  position: absolute;
  top: 50%;
  width: var(--cross-size);
  height: var(--cross-size);
  transform: translateY(-50%);
}

.hero-cross::before,
.hero-cross::after {
  content: '';
  position: absolute;
  background: var(--color-black);
}

.hero-cross::before {
  left: 50%;
  top: 0;
  width: calc(var(--cross-size) * .125);
  height: 100%;
  transform: translateX(-50%);
}

.hero-cross::after {
  left: 0;
  top: 50%;
  width: 100%;
  height: calc(var(--cross-size) * .125);
  transform: translateY(-50%);
}

.hero-cross:nth-child(1) {
  left: 0;
}

.hero-cross:nth-child(2) {
  left: calc(33.333% - var(--cross-size) / 2);
}

.hero-cross:nth-child(3) {
  left: calc(66.666% - var(--cross-size) / 2);
}

.hero-cross:nth-child(4) {
  right: 0;
}

.hero-cover__scroll-text {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  font-size: var(--cross-size);
  font-weight: 500;
  letter-spacing: .1em;
  color: var(--color-black);
  white-space: nowrap;
}

/* 窄屏边距对位体系 ≤812px 档 */
@media (max-width: 812px) {
  .hero-cover__grid {
    padding-left: 25px;
    padding-right: 25px;
  }
}

/* 窄屏：文案占满 12 列（雕塑窄屏分支保持现状，不返工） */
@media (max-width: 1023px) {
  .hero-cover__eyebrow {
    grid-column: 1 / span 12;
  }

  .hero-cover__copy {
    grid-column: 1 / span 12;
  }
}

/* 矮窗（桌面宽、视口高 ≤800px）：收窄上下留白，整段含滚动提示落入一屏 */
@media (min-width: 1024px) and (max-height: 50rem) {
  .hero-cover__grid {
    padding-top: calc(var(--base-padding-y) * .6);
    padding-bottom: calc(var(--base-padding-y) * .6);
  }
}

@media (prefers-reduced-motion: reduce) {
  .hero-cover__title-line {
    animation: none;
  }
}
</style>
