<script setup lang="ts">
/**
 * BlogCopyright — 博客版权声明组件
 *
 * 职责：
 * - CC BY-NC-SA 4.0 版权声明
 * - BEM `bc` 前缀，Unified Visual System v6.0
 */
</script>

<template>
  <footer class="bc">
    <p>本文采用 <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener">CC BY-NC-SA
        4.0</a> 协议发布，转载请注明出处。</p>
  </footer>
</template>

<style scoped>
/* ===== 版权声明 ===== */
.bc {
  margin: 3em 0 0;
  padding-top: 1.5em;
  border-top: 1px solid rgba(0, 0, 0, 0.14);
  font-size: 0.875rem;
  color: rgba(0, 0, 0, 0.55);
  line-height: 1.7;
}

.bc a {
  color: var(--color-black);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.bc a:hover {
  color: var(--color-black);
}
</style>