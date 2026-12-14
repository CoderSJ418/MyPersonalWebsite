<template>
  <!-- v4 体系 end 段（图四）：offWhite 实底「纸片」层叠在隧道 fixed
       舞台之上——联系段滚走才露出隧道，不再半透明灰底青环叠加。
       data-bg-class 让页眉探针在联系段压住页眉时恒判白底黑字。
       文案沿用现有，只改层级与形态：左贴边大标题 + 声明句 +
       胶囊双钮（黑圆点 hover 铺蓝）+ 发丝线联系行。 -->
  <section class="cta-section" data-bg-class="is-white-bg">
    <div class="cta-section__grid">
      <h2 class="cta-section__title">
        有项目想法？<br />
        让我们聊聊
      </h2>
      <p class="cta-section__desc">
        从企业官网到 SaaS 平台，从微信小程序到数据可视化，我都能提供专业的技术方案。
        如果您有项目想法，或者想了解更多，欢迎随时联系。
      </p>

      <div class="cta-section__actions">
        <CTA :href="`mailto:${contact.email}`" variant="lusion" label="联系我">联系我</CTA>
        <CTA href="/resume.pdf" variant="lusion-alt" label="下载简历" download>下载简历</CTA>
      </div>

      <div class="cta-section__contacts">
        <a :href="'mailto:' + contact.email" class="cta-section__contact">
          <Mail class="cta-section__contact-icon" />
          {{ contact.email }}
        </a>
        <a :href="'tel:' + contact.phone.replace(/\D/g, '')" class="cta-section__contact">
          <Phone class="cta-section__contact-icon" />
          {{ contact.phone }}
        </a>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import contactInfo from '@/assets/data/contact-info.json'
import { Mail, Phone } from 'lucide-vue-next'
import CTA from '@/components/ui/CTA.vue'

const contact = contactInfo
</script>

<style scoped>
/* 实底纸片：z-index 高于隧道/宇航员 fixed 舞台（z-auto），
   滚动时整段覆盖舞台上滑，揭开即隧道全黑入场。 */
.cta-section {
  position: relative;
  z-index: 3;
  background: var(--color-off-white);
  color: var(--color-black);
}

.cta-section__grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  column-gap: var(--grid-gap);
  padding: calc(var(--base-padding-y) * 2) var(--base-padding-x);
  font-size: clamp(.875rem, 1vw, 2rem);
}

/* end 段 display：中文大标题 6.5vw、weight 500、左贴边 */
.cta-section__title {
  grid-column: 1 / span 9;
  margin: 0;
  margin-left: -.04em;
  font-size: clamp(2.75rem, 6.5vw, 8rem);
  font-weight: 500;
  line-height: 1.05;
  letter-spacing: -.01em;
}

.cta-section__desc {
  grid-column: 1 / span 6;
  margin: 2em 0 0;
  max-width: 36em;
  font-size: clamp(1rem, 1.25vw, 1.5rem);
  line-height: 1.5;
  color: rgba(0, 0, 0, .7);
}

.cta-section__actions {
  grid-column: 1 / span 12;
  display: flex;
  flex-wrap: wrap;
  gap: clamp(.875rem, 1vw, 1.75rem);
  margin-top: 3em;
}

.cta-section__contacts {
  grid-column: 1 / span 12;
  display: flex;
  flex-wrap: wrap;
  gap: 1em 3em;
  margin-top: 4em;
  padding-top: 1.8em;
  border-top: 1px solid rgba(0, 0, 0, .14);
}

.cta-section__contact {
  display: inline-flex;
  align-items: center;
  gap: .6em;
  font-size: clamp(1rem, 1.25vw, 1.5rem);
  font-weight: 500;
  color: var(--color-black);
  text-decoration: none;
  transition: color .3s var(--ease-ui);
}

.cta-section__contact:hover {
  color: var(--color-blue);
}

.cta-section__contact-icon {
  width: 1.1em;
  height: 1.1em;
}

@media (max-width: 1023px) {
  .cta-section__title,
  .cta-section__desc {
    grid-column: 1 / span 12;
  }
}

@media (max-width: 812px) {
  .cta-section__grid {
    padding-left: 25px;
    padding-right: 25px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .cta-section__contact {
    transition: none;
  }
}
</style>
