<script setup lang="ts">
/**
 * AboutRoleSwitcher — About 角色切换器（M9，DOM 档）
 *
 * Lusion About 页的团队切换器是编号 001 + 姓名 + 职位 + 3D 人物
 * （交接单 §4.5/§8.4，团队 7 人）。本站没有团队：切换的是佘杰自己的
 * 三面角色（数据在 `@/assets/data/about-roles.json`，描述只用已核实事实，
 * 不编奖项、人数、客户）。切换缓动用 ease.lusion
 * cubic-bezier(0.35, 0, 0, 1)（交接单 §3.2），时长 0.7s。
 *
 * 无障碍：role=tablist / role=tab（圆点即 tab，含编号）+ role=tabpanel，
 * aria-selected / aria-controls / aria-labelledby；支持 Tab + 方向键
 * （←/→ 切换，Home/End 跳首尾）+ Enter/Space（原生 button 行为）。
 * 空数据时不渲染切换器（守卫）。
 */
import { computed, ref } from 'vue'

import rolesData from '@/assets/data/about-roles.json'
import type { AboutRole } from '@/types/project'

interface Props {
  roles?: AboutRole[]
}

const props = withDefaults(defineProps<Props>(), {
  roles: () => rolesData as AboutRole[]
})

const activeIndex = ref(0)

const roles = computed(() => props.roles ?? [])
const activeRole = computed<AboutRole | undefined>(() => roles.value[activeIndex.value])

const wrapIndex = (index: number): number => {
  const len = roles.value.length
  if (len === 0) return 0
  return ((index % len) + len) % len
}

const select = (index: number): void => {
  activeIndex.value = wrapIndex(index)
}

const selectNext = (): void => select(activeIndex.value + 1)
const selectPrev = (): void => select(activeIndex.value - 1)

const onTablistKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    selectNext()
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    selectPrev()
  } else if (event.key === 'Home') {
    event.preventDefault()
    select(0)
  } else if (event.key === 'End') {
    event.preventDefault()
    select(roles.value.length - 1)
  }
}
</script>

<template>
  <div v-if="roles.length > 0 && activeRole" class="ars" data-about-role-switcher>
    <div class="flex items-center gap-4">
      <button
        type="button"
        class="ars__arrow"
        aria-label="上一个角色"
        @click="selectPrev"
      >
        ←
      </button>

      <div
        role="tablist"
        aria-label="关于我的不同角色"
        class="flex items-center gap-2"
        @keydown="onTablistKeydown"
      >
        <button
          v-for="(role, index) in roles"
          :id="`about-role-tab-${role.number}`"
          :key="role.id"
          type="button"
          role="tab"
          :aria-selected="index === activeIndex"
          :aria-controls="`about-role-panel`"
          :aria-label="`切换到：${role.role}`"
          :class="['ars__dot', { 'ars__dot--active': index === activeIndex }]"
          @click="select(index)"
        >
          {{ role.number }}
        </button>
      </div>

      <button
        type="button"
        class="ars__arrow"
        aria-label="下一个角色"
        @click="selectNext"
      >
        →
      </button>

      <span class="ars__count" aria-hidden="true">
        {{ activeRole.number }} / {{ String(roles.length).padStart(3, '0') }}
      </span>
    </div>

    <div
      id="about-role-panel"
      :key="activeRole.id"
      role="tabpanel"
      :aria-labelledby="`about-role-tab-${activeRole.number}`"
      class="ars__panel"
    >
      <p class="ars__name">{{ activeRole.name }}</p>
      <p class="ars__role">{{ activeRole.role }}</p>
      <p class="ars__desc">{{ activeRole.description }}</p>
      <div class="ars__tags">
        <span v-for="skill in activeRole.skills" :key="`skill-${skill}`" class="ars__tag">
          {{ skill }}
        </span>
        <span v-for="project in activeRole.projects" :key="`project-${project}`" class="ars__tag ars__tag--project">
          {{ project }}
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 切换入场：ease.lusion（交接单 §3.2），0.7s */
@keyframes ars-fade-up {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.ars__panel {
  margin-top: var(--us-space-4);
  animation: ars-fade-up 0.7s cubic-bezier(0.35, 0, 0, 1);
}

.ars__dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 9999px;
  border: 1px solid var(--us-border);
  background: transparent;
  color: var(--us-text-tertiary);
  font-size: var(--text-xs);
  font-weight: 500;
  cursor: pointer;
  transition:
    color 0.7s cubic-bezier(0.35, 0, 0, 1),
    border-color 0.7s cubic-bezier(0.35, 0, 0, 1),
    background 0.7s cubic-bezier(0.35, 0, 0, 1);
}

.ars__dot:hover {
  border-color: var(--us-accent-border);
  color: var(--us-accent);
}

.ars__dot:focus-visible {
  outline: 2px solid var(--us-accent);
  outline-offset: 2px;
}

.ars__dot--active {
  background: var(--us-accent);
  border-color: var(--us-accent);
  color: #fff;
}

/* P4-I5：.ars__dot:hover 特异度高于 .ars__dot--active（scoped 下均为 0,3,0
   对 0,2,0），悬停时蓝字压蓝底、编号隐形；同特异度后写胜出，编号全程白字。 */
.ars__dot--active:hover {
  color: #fff;
}

.ars__arrow {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 9999px;
  border: 1px solid var(--us-border);
  background: transparent;
  color: var(--us-text-secondary);
  font-size: var(--text-base);
  cursor: pointer;
  transition:
    border-color 0.7s cubic-bezier(0.35, 0, 0, 1),
    color 0.7s cubic-bezier(0.35, 0, 0, 1);
}

.ars__arrow:hover {
  border-color: var(--us-accent-border);
  color: var(--us-accent);
}

.ars__arrow:focus-visible {
  outline: 2px solid var(--us-accent);
  outline-offset: 2px;
}

.ars__count {
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--us-text-tertiary);
  letter-spacing: 0.05em;
}

.ars__name {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--us-text-primary);
}

.ars__role {
  margin: var(--us-space-1) 0 0 0;
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--us-accent);
}

.ars__desc {
  margin: var(--us-space-2) 0 0 0;
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
  color: var(--us-text-secondary);
  max-width: 640px;
}

.ars__tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--us-space-2);
  margin-top: var(--us-space-3);
}

.ars__tag {
  display: inline-flex;
  align-items: center;
  padding: var(--us-space-1) var(--us-space-3);
  min-height: 28px;
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--us-text-tertiary);
  background: var(--us-glass-bg);
  border: 1px solid var(--us-glass-border);
  border-radius: 9999px;
}

.ars__tag--project {
  color: var(--us-accent);
  border-color: var(--us-accent-border);
  background: var(--us-accent-subtle);
}

@media (prefers-reduced-motion: reduce) {
  .ars__panel {
    animation: none;
  }

  .ars__dot,
  .ars__arrow {
    transition: none;
  }
}
</style>
