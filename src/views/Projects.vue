<template>
  <main class="page-container">
    <SEOHead
      title="项目"
      description="六个做过的项目：企业官网、后台、跨端商城和农业机械 App。每个都写了难在哪、我负责什么。"
    />
    <!-- v4 体系扩展（图八）：PROJECTS display + 项目作品声明句，
         12 列贴边；筛选/搜索/卡片全部按体系形态（胶囊、无盒卡）。 -->
    <section class="projects-hero">
      <div class="projects-hero__grid">
        <h1 class="projects-hero__display">Projects</h1>
        <p class="projects-hero__title">项目</p>
        <p class="projects-hero__subtitle">
          六个做过的项目。每个都写了难在哪、我负责什么，数字只写核对过的。
        </p>
      </div>
    </section>

    <section class="page-section">
      <div class="page-section__inner">
        <TechStackFilter />
      </div>
    </section>

    <section class="page-section page-section--last">
      <div class="page-section__inner">
        <ProjectList />
      </div>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useProjectStore } from '@/stores/useProjectStore'
import SEOHead from '@/components/common/SEOHead.vue'
import TechStackFilter from '@/components/projects/TechStackFilter.vue'
import ProjectList from '@/components/projects/ProjectList.vue'

const projectStore = useProjectStore()

onMounted(() => {
  projectStore.loadProjects()
  window.scrollTo({ top: 0, behavior: 'smooth' })
})
</script>

<style scoped>
.page-container {
  min-height: 100vh;
  min-height: 100dvh;
  padding-top: var(--us-header-height);
  /* offWhite 平涂（复刻版 Projects 页恒 offWhite） */
  background: var(--color-off-white);
  color: var(--color-black);
}

.projects-hero__grid {
  position: relative;
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  column-gap: var(--grid-gap);
  padding: var(--base-padding-y) var(--base-padding-x);
}

/* 页面级 display：12vw（中文站收一档于复刻版 17vw，避免单行溢出） */
.projects-hero__display {
  grid-column: 1 / span 12;
  margin: 0;
  margin-left: -.07em;
  font-size: max(12vw, 3.5rem);
  font-weight: 400;
  line-height: .9;
  letter-spacing: -.02em;
  text-transform: uppercase;
}

.projects-hero__title {
  grid-column: 1 / span 6;
  margin: 1em 0 0;
  font-size: clamp(1.25rem, 2.5vw, 3rem);
  font-weight: 500;
  line-height: 1.1;
}

.projects-hero__subtitle {
  grid-column: 8 / span 5;
  align-self: end;
  margin: 1em 0 0;
  max-width: 30em;
  font-size: clamp(1rem, 1.25vw, 1.5rem);
  line-height: 1.5;
  color: rgba(0, 0, 0, .7);
}

.page-section {
  padding: var(--base-padding-y) 0;
}

.page-section--last {
  padding-bottom: calc(var(--base-padding-y) * 2);
}

.page-section__inner {
  padding: 0 var(--base-padding-x);
}

@media (max-width: 812px) {
  .projects-hero__grid,
  .page-section__inner {
    padding-left: 25px;
    padding-right: 25px;
  }

  .projects-hero__title,
  .projects-hero__subtitle {
    grid-column: 1 / span 12;
  }
}
</style>
