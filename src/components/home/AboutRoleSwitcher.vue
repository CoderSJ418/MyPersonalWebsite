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
/* v6：编号行式切换——黑圆点激活、无描边药丸、标签改纯文字行。 */
@keyframes ars-fade-up {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: translateY(0); }
}
.ars { border-top: 1px solid rgba(0,0,0,.14); padding-top: 2rem; }
.ars__panel { margin-top: 1.5rem; animation: ars-fade-up .7s cubic-bezier(.35,0,0,1); }
.ars__dot,.ars__arrow {
  display:inline-flex;align-items:center;justify-content:center;
  width:2.5rem;height:2.5rem;border-radius:9999px;border:0;
  background:transparent;color:rgba(0,0,0,.55);
  font-size:.8rem;font-weight:500;cursor:pointer;
  transition:background .3s var(--ease-ui),color .3s var(--ease-ui);
}
.ars__dot:hover,.ars__arrow:hover{color:#000;background:var(--color-off-white)}
.ars__dot:focus-visible,.ars__arrow:focus-visible{outline:2px solid var(--color-blue);outline-offset:2px}
.ars__dot--active { background: #000; color: #fff; }
.ars__dot--active:hover { background: var(--color-blue); color: #fff; }
.ars__count{font-size:.8rem;color:rgba(0,0,0,.45);letter-spacing:.05em}
.ars__name{margin:0;font-size:max(2vw,1.5rem);font-weight:400;line-height:1.1}
.ars__role{margin:.4em 0 0;font-size:clamp(.9rem,1vw,1.1rem);font-weight:500;color:var(--color-blue)}
.ars__desc{margin:1em 0 0;max-width:42em;font-size:clamp(1rem,1.15vw,1.25rem);line-height:1.65;color:rgba(0,0,0,.72)}
.ars__tags{display:flex;flex-wrap:wrap;gap:.4em 1.2em;margin-top:1.2em;font-size:.9rem;color:rgba(0,0,0,.55)}
.ars__tag--project{color:#000;font-weight:500}
@media (prefers-reduced-motion: reduce){
  .ars__panel{animation:none}
  .ars__dot,.ars__arrow{transition:none}
}
</style>
