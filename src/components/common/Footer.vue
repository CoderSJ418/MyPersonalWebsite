<template>
  <!-- 页脚收尾屏：纯白面贴边，大字邮箱 + 小字链接行。
       data-bg-class 供页眉探针在页脚进入时强制白底类。 -->
  <footer id="site-footer" class="sf" data-bg-class="is-white-bg">
    <div class="sf__grid">
      <p class="sf__kicker">
        <span class="sf__dot" aria-hidden="true"></span>
        佘杰 · {{ city }} · 前端开发
      </p>

      <p class="sf__lead">有项目想聊，或者只是打个招呼——</p>

      <a class="sf__email" :href="'mailto:' + contact.email">
        <span class="sf__email-text">{{ contact.email }}</span>
        <span class="sf__email-arrow" aria-hidden="true">↗</span>
      </a>

      <!-- 订阅服务未配置时不摆表单：一句实话，锚点保留给菜单卡片跳转。
           配了 VITE_NEWSLETTER_ENDPOINT 后自动换回订阅表单。 -->
      <NewsletterSubscribe v-if="newsletterConfigured" />
      <p v-else id="footer-newsletter" class="sf__newsletter-note">
        邮件订阅还没开通，就不先收你邮箱了。新文章都在
        <RouterLink class="sf__inline-link" to="/blog">博客</RouterLink>
        里，或者直接发邮件给我。
      </p>

      <div class="sf__row">
        <nav class="sf__links" aria-label="页脚导航">
          <RouterLink class="sf__link" to="/projects">项目</RouterLink>
          <RouterLink class="sf__link" to="/blog">博客</RouterLink>
          <RouterLink class="sf__link" to="/lab?source=footer">实验室</RouterLink>
          <a
            v-if="contact.social.github"
            class="sf__link"
            :href="contact.social.github"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub ↗
          </a>
          <a
            v-if="contact.social.linkedin"
            class="sf__link"
            :href="contact.social.linkedin"
            target="_blank"
            rel="noopener noreferrer"
          >
            LinkedIn ↗
          </a>
        </nav>

        <div class="sf__meta">
          <button type="button" class="sf__link sf__link--button" @click="openAnalyticsPreferences">
            统计偏好
          </button>
          <AudioToggle />
          <span class="sf__copy">© {{ currentYear }} 佘杰 · {{ city }}</span>
        </div>
      </div>
    </div>
  </footer>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import contactInfo from '@/assets/data/contact-info.json'
import { openAnalyticsPreferences } from '@/services/privacyAnalytics'
import { isNewsletterConfigured } from '@/services/newsletter'
import NewsletterSubscribe from '@/components/common/NewsletterSubscribe.vue'
import AudioToggle from '@/components/common/AudioToggle.vue'

const contact = contactInfo
const currentYear = computed(() => new Date().getFullYear())
const newsletterConfigured = isNewsletterConfigured()
/** 数据里是「中国，长沙」，页脚只显示城市。 */
const city = computed(() => contact.location.replace(/^中国[，,]\s*/, ''))
</script>

<style scoped>
/* Footer — 纯白收尾屏，12 列贴边，无盒无徽章 */

.sf {
  /* 末屏上半：撑满蓝块之外的剩余高度，顶距避开固定页眉 */
  flex: 1;
  display: flex;
  flex-direction: column;
  background: var(--color-white);
  color: var(--color-black);
  padding: calc(var(--us-header-height, 4.5rem) + var(--base-padding-y))
    var(--base-padding-x) var(--base-padding-y);
}

.sf__grid {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-template-rows: auto auto auto auto 1fr;
  column-gap: var(--grid-gap);
}

.sf__kicker {
  grid-column: 1 / span 12;
  display: flex;
  align-items: center;
  gap: 0.6em;
  margin: 0 0 3em;
  font-size: max(0.9vw, 0.8125rem);
  font-weight: 500;
  color: rgba(0, 0, 0, 0.55);
}

.sf__dot {
  width: 0.55em;
  height: 0.55em;
  border-radius: 50%;
  background: var(--color-black);
  flex-shrink: 0;
}

.sf__lead {
  grid-column: 1 / span 8;
  margin: 0 0 0.4em;
  font-size: clamp(1.25rem, 2vw, 2rem);
  font-weight: 400;
  line-height: 1.3;
}

.sf__email {
  grid-column: 1 / span 12;
  display: inline-flex;
  align-items: baseline;
  gap: 0.15em;
  width: fit-content;
  max-width: 100%;
  margin-left: -0.04em;
  font-size: clamp(1.75rem, 6vw, 7rem);
  font-weight: 500;
  line-height: 1.05;
  letter-spacing: -0.02em;
  color: var(--color-black);
  text-decoration: none;
  white-space: nowrap;
  transition: color 0.3s var(--ease-ui);
}

.sf__email:hover,
.sf__email:focus-visible {
  color: var(--color-blue);
}

.sf__email-arrow {
  font-size: 0.55em;
  font-weight: 400;
  transition: transform 0.3s var(--ease-ui);
}

.sf__email:hover .sf__email-arrow {
  transform: translate(0.12em, -0.12em);
}

.sf__newsletter-note {
  grid-column: 1 / span 6;
  margin: 2.5em 0 0;
  font-size: clamp(0.9375rem, 1vw, 1.125rem);
  line-height: 1.6;
  color: rgba(0, 0, 0, 0.65);
}

.sf__inline-link {
  color: var(--color-black);
  text-decoration: underline;
  text-underline-offset: 0.25em;
}

.sf__inline-link:hover {
  color: var(--color-blue);
}

/* 订阅表单（配置后端后出现）：落在栅格右半，不占整行 */
.sf__grid :deep(section#footer-newsletter) {
  grid-column: 7 / span 6;
  margin-top: 2.5em;
}

.sf__row {
  grid-column: 1 / span 12;
  align-self: end;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1em 3em;
  margin-top: 5em;
  padding-top: 1.5em;
  border-top: 1px solid rgba(0, 0, 0, 0.1);
}

.sf__links,
.sf__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5em 1.75em;
}

.sf__link {
  font-size: max(0.9vw, 0.875rem);
  font-weight: 500;
  color: rgba(0, 0, 0, 0.65);
  text-decoration: none;
  transition: color 0.3s var(--ease-ui);
}

.sf__link:hover,
.sf__link:focus-visible {
  color: var(--color-blue);
}

.sf__link--button {
  min-height: 44px;
  padding: 0;
  background: none;
  border: 0;
  cursor: pointer;
  font-family: inherit;
}

.sf__copy {
  font-size: max(0.9vw, 0.875rem);
  color: rgba(0, 0, 0, 0.45);
}

@media (max-width: 812px) {
  .sf {
    padding-left: 25px;
    padding-right: 25px;
  }

  .sf__lead,
  .sf__newsletter-note {
    grid-column: 1 / span 12;
  }

  .sf__email {
    font-size: clamp(1.375rem, 7.4vw, 2.5rem);
  }

  .sf__grid :deep(section#footer-newsletter) {
    grid-column: 1 / span 12;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sf__email,
  .sf__email-arrow,
  .sf__link {
    transition: none;
  }
}
</style>
