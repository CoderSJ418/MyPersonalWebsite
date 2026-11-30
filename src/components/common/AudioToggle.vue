<template>
  <!-- M12 音频开关：页脚里的按钮。默认关闭，用户手动开启才出声；
       无 WebAudio 环境时禁用（happy-dom / 旧浏览器），绝不静默建 context。 -->
  <button
    type="button"
    class="sf__audio-toggle"
    data-testid="audio-toggle"
    :aria-pressed="enabled"
    :aria-label="enabled ? '关闭环境音效' : '开启环境音效'"
    :disabled="!audioSupported"
    :title="audioSupported ? '环境音效：程序化合成，无音频文件' : '当前浏览器不支持 WebAudio'"
    @click="toggle"
  >
    音效 {{ enabled ? '开' : '关' }}
  </button>
</template>

<script setup lang="ts">
import { useAmbientAudio } from '@/composables/useAmbientAudio'

const { enabled, audioSupported, toggle } = useAmbientAudio()
</script>

<style scoped>
.sf__audio-toggle {
  min-height: 44px;
  padding: var(--us-space-2) var(--us-space-3);
  border-radius: var(--radius-md);
  color: var(--us-text-secondary);
  font-size: var(--text-xs);
  border: 1px solid transparent;
  background: transparent;
  cursor: pointer;
}

.sf__audio-toggle:hover,
.sf__audio-toggle:focus-visible {
  color: var(--us-accent);
  outline: 2px solid var(--us-accent);
  outline-offset: 2px;
}

.sf__audio-toggle[aria-pressed='true'] {
  color: var(--us-accent);
  border-color: var(--us-accent-border);
  background: var(--us-accent-subtle);
}

.sf__audio-toggle:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.sf__audio-toggle:disabled:hover {
  color: var(--us-text-secondary);
  outline: none;
}

@media (prefers-reduced-motion: reduce) {
  .sf__audio-toggle {
    transition-duration: 0.01ms !important;
  }
}
</style>
