<script setup lang="ts">
/**
 * AboutSnapshot — v6 按全站体系重做：贴边 12 列、纯白浮起面
 * （无边框/无阴影/无光晕）、大标题 + 大字 bio + 发丝线事实行。
 * 技能药丸删除（与下方 StackMarquee 重复）；粒子地形保留在面板
 * 背后，角色切换器保留。入场不再用 GSAP 预设 opacity:0。
 */
import AboutParticles from '@/components/home/AboutParticles.vue'
import AboutRoleSwitcher from '@/components/home/AboutRoleSwitcher.vue'
</script>

<template>
  <section id="about" class="as" aria-labelledby="about-title">
    <div class="as__panel">
      <AboutParticles />
      <div class="as__content">
        <div class="as__left">
          <p class="as__label">About · 关于我</p>
          <h2 id="about-title" class="as__title">佘杰，<br />在长沙写前端。</h2>
          <p class="as__bio">
            做了 7 年前端，主要用 Vue 做企业应用，白天驻场写业务系统。
            晚上写自己的东西：一个原创 3D 田园游戏、一堆交互实验，
            还有这个站本身。做不出来的，我就不往这儿放。
          </p>
        </div>
        <dl class="as__facts">
          <div class="as__fact">
            <dt>白天</dt>
            <dd>企业项目驻场，Vue / uni-app / GIS</dd>
          </div>
          <div class="as__fact">
            <dt>晚上</dt>
            <dd>Project Peach Grove 与造境实验室</dd>
          </div>
          <div class="as__fact">
            <dt>习惯</dt>
            <dd>先跑起来验一遍，再说做完了</dd>
          </div>
          <div class="as__fact">
            <dt>坐标</dt>
            <dd>中国 · 长沙</dd>
          </div>
        </dl>
      </div>
      <div class="as__roles">
        <AboutRoleSwitcher />
      </div>
    </div>
  </section>
</template>

<style scoped>
.as {
  padding: 0 var(--base-padding-x) clamp(4rem, 8vw, 8rem);
  background: var(--color-off-white);
}

.as__panel {
  position: relative;
  overflow: hidden;
  border-radius: var(--global-border-radius);
  background: var(--color-white);
}

.as__content {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  column-gap: var(--grid-gap);
  padding: clamp(2.5rem, 5vw, 6rem);
}

.as__left {
  grid-column: 1 / span 7;
}

.as__label {
  margin: 0 0 2em;
  font-size: max(0.9vw, 0.75rem);
  font-weight: 400;
  text-transform: uppercase;
  color: rgba(0, 0, 0, 0.55);
}

.as__title {
  margin: 0;
  margin-left: -0.05em;
  font-size: max(4.5vw, 2.25rem);
  font-weight: 400;
  line-height: 1.08;
  letter-spacing: -0.01em;
}

.as__bio {
  margin: 2em 0 0;
  max-width: 30em;
  font-size: clamp(1rem, 1.35vw, 1.5rem);
  font-weight: 400;
  line-height: 1.65;
  color: rgba(0, 0, 0, 0.78);
}

.as__facts {
  grid-column: 9 / span 4;
  margin: 0;
  align-self: end;
}

.as__fact {
  display: flex;
  justify-content: space-between;
  gap: 2em;
  padding: 1.1em 0;
  border-top: 1px solid rgba(0, 0, 0, 0.14);
  font-size: clamp(0.875rem, 1vw, 1.125rem);
  line-height: 1.5;
}

.as__fact:last-child {
  border-bottom: 1px solid rgba(0, 0, 0, 0.14);
}

.as__fact dt {
  flex: none;
  color: rgba(0, 0, 0, 0.55);
}

.as__fact dd {
  margin: 0;
  text-align: right;
}

.as__roles {
  position: relative;
  z-index: 1;
  padding: 0 clamp(2.5rem, 5vw, 6rem) clamp(2.5rem, 5vw, 6rem);
}

@media (max-width: 1023px) {
  .as__left,
  .as__facts {
    grid-column: 1 / span 12;
  }

  .as__facts {
    margin-top: 3rem;
  }
}

@media (max-width: 812px) {
  .as {
    padding-left: 25px;
    padding-right: 25px;
  }
}
</style>
