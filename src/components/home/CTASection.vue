<template>
  <!-- v6 联系段：offWhite 实底纸片层叠在宇航员舞台之上，滚走直接
       进入左框入场。只留一个主要动作（写邮件）；邮箱与 GitHub 在
       页脚有完整入口，这里不重复堆叠。无简历下载（站内没有该文件）。 -->
  <section class="cta-section" data-bg-class="is-white-bg">
    <div class="cta-section__grid">
      <h2 class="cta-section__title">
        想聊聊？<br />
        写封邮件给我
      </h2>
      <p class="cta-section__desc">
        不管是项目合作，还是聊聊前端、游戏和 AI 工具，都可以。
        我在长沙，白天驻场，邮件看到会回。
      </p>

      <div class="cta-section__actions">
        <CTA :href="`mailto:${contact.email}`" variant="lusion" label="写封邮件给我">
          写封邮件给我
        </CTA>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import contactInfo from '@/assets/data/contact-info.json'
import CTA from '@/components/ui/CTA.vue'

const contact = contactInfo
</script>

<style scoped>
/* 实底纸片：z-index 高于宇航员 fixed 舞台，滚动时整段覆盖舞台上滑，
   揭开即左框入场构图。上距只取一档段间距，不叠死空白。 */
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
  padding: var(--base-padding-y) var(--base-padding-x) calc(var(--base-padding-y) * 2);
  font-size: clamp(.875rem, 1vw, 2rem);
}

/* 中文大标题 6.5vw、weight 500、左贴边 */
.cta-section__title {
  grid-column: 1 / span 9;
  margin: 0;
  margin-left: -.04em;
  font-size: clamp(2.75rem, 6.5vw, 8rem);
  font-weight: 500;
  line-height: 1.08;
  letter-spacing: -.01em;
}

.cta-section__desc {
  grid-column: 1 / span 6;
  margin: 1.6em 0 0;
  max-width: 34em;
  font-size: clamp(1rem, 1.25vw, 1.5rem);
  line-height: 1.55;
  color: rgba(0, 0, 0, .7);
}

.cta-section__actions {
  grid-column: 1 / span 12;
  display: flex;
  flex-wrap: wrap;
  gap: clamp(.875rem, 1vw, 1.75rem);
  margin-top: 2.6em;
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
</style>
