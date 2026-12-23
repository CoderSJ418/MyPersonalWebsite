<template>
  <div class="mode-bar" aria-label="项目详情详略">
    <button
      type="button"
      class="mode-bar__btn"
      :class="{ 'mode-bar__btn--active': isRecruit }"
      :aria-pressed="isRecruit"
      @click="emit('select-recruit')"
    >
      简版
    </button>
    <button
      type="button"
      class="mode-bar__btn"
      :class="{ 'mode-bar__btn--active': isReader }"
      :aria-pressed="isReader"
      @click="emit('select-reader')"
    >
      详细
    </button>
  </div>
</template>

<script setup lang="ts">
interface Props {
  isRecruit: boolean
  isReader: boolean
}

interface Emits {
  (event: 'select-recruit'): void
  (event: 'select-reader'): void
}

defineProps<Props>()
const emit = defineEmits<Emits>()
</script>

<style scoped>
.mode-bar {
  display: inline-flex;
  gap: 0.5em;
  width: fit-content;
  margin-bottom: var(--us-space-4);
}

.mode-bar__btn {
  min-height: 44px;
  padding: 0.7em 1.5em;
  color: var(--color-black);
  background: var(--color-dark-white);
  border: 0;
  border-radius: 6.25em;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.3s var(--ease-ui), color 0.3s var(--ease-ui);
}

.mode-bar__btn:focus-visible {
  outline: 2px solid var(--us-accent);
  outline-offset: -2px;
}

.mode-bar__btn--active {
  color: var(--color-white);
  background: var(--color-black);
}

.mode-bar__btn:not(.mode-bar__btn--active):hover {
  background: var(--color-white);
}

.mode-bar__btn--active:hover {
  background: var(--color-blue);
}

@media (min-width: 768px) {
  .mode-bar {
    align-self: auto;
  }
}
</style>
