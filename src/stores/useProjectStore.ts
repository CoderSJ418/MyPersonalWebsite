import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Project, ProjectDetail } from '@/types/project'
import projectsData from '@/assets/data/projects.json'

const byDisplayOrder = (left: Project, right: Project) =>
  (left.order ?? Number.MAX_SAFE_INTEGER) - (right.order ?? Number.MAX_SAFE_INTEGER)

export const useProjectStore = defineStore('project', () => {
  const projects = ref<Project[]>(projectsData)
  const selectedCategory = ref<string | null>(null)
  const selectedTechStacks = ref<string[]>([])
  const searchQuery = ref('')
  const loading = ref(false)
  const error = ref<string | null>(null)
  const currentProjectDetail = ref<ProjectDetail | null>(null)

  const filteredProjects = computed(() => {
    let filtered = [...projects.value].sort(byDisplayOrder)

    if (selectedCategory.value) {
      filtered = filtered.filter((project) => project.category === selectedCategory.value)
    }

    if (selectedTechStacks.value.length > 0) {
      filtered = filtered.filter((project) =>
        project.techStack.some((tech) => selectedTechStacks.value.includes(tech.name))
      )
    }

    if (searchQuery.value) {
      const query = searchQuery.value.toLowerCase()
      filtered = filtered.filter(
        (project) =>
          project.title.toLowerCase().includes(query) ||
          project.description.toLowerCase().includes(query) ||
          project.techStack.some((tech) => tech.name.toLowerCase().includes(query))
      )
    }

    return filtered
  })

  // 首页精选取 4 个成 2×2（v6）；顺序由 projects.json 的 order 决定。
  const featuredProjects = computed(() => {
    return projects.value
      .filter((project) => project.featured)
      .sort(byDisplayOrder)
      .slice(0, 4)
  })

  const categories = computed(() => {
    const allCategories = projects.value.map((project) => project.category)
    return [...new Set(allCategories)]
  })

  const allTechStacks = computed(() => {
    const allTechs = projects.value.flatMap((project) => project.techStack)
    return [...new Set(allTechs.map((tech) => tech.name))]
  })

  const loadProjects = async () => {
    try {
      loading.value = true
      error.value = null
      projects.value = projectsData
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Failed to load projects'
      console.error('Error loading projects:', err)
    } finally {
      loading.value = false
    }
  }

  const loadProjectDetail = async (id: string) => {
    try {
      loading.value = true
      error.value = null
      const project = projects.value.find((p) => p.id === id)
      if (project) {
        currentProjectDetail.value = project as ProjectDetail
      } else {
        error.value = 'Project not found'
      }
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Failed to load project detail'
      console.error('Error loading project detail:', err)
    } finally {
      loading.value = false
    }
  }

  const filterByCategory = (category: string | null) => {
    selectedCategory.value = category
  }

  const filterByTechStack = (techStacks: string[]) => {
    selectedTechStacks.value = techStacks
  }

  const searchProjects = (query: string) => {
    searchQuery.value = query
  }

  const getProjectById = (id: string) => {
    return projects.value.find((p) => p.id === id)
  }

  const getProjectDetail = (id: string) => {
    if (currentProjectDetail.value && currentProjectDetail.value.id === id) {
      return currentProjectDetail.value
    }
    return (projects.value.find((p) => p.id === id) as ProjectDetail) ?? null
  }

  /**
   * 下一篇项目：按展示顺序（order 升序，未设 order 的排最后）取当前项目的
   * 下一个，末尾循环回第一个。供详情页初始化时预取下一篇（M17）。
   */
  const getNextProject = (id: string): Project | null => {
    const ordered = [...projects.value].sort(byDisplayOrder)
    if (ordered.length <= 1) return null
    const index = ordered.findIndex((p) => p.id === id)
    if (index === -1) return null
    return ordered[(index + 1) % ordered.length] ?? null
  }

  const getRelatedProjects = (id: string) => {
    const currentProject = projects.value.find((p) => p.id === id)
    if (!currentProject) return []

    const relatedByCategory = projects.value.filter(
      (p) => p.id !== id && p.category === currentProject.category
    )
    const relatedByTechStack = projects.value.filter(
      (p) =>
        p.id !== id &&
        p.techStack.some((tech) =>
          currentProject.techStack.some((currentTech) => currentTech.name === tech.name)
        )
    )

    const relatedProjectsMap = new Map<string, Project>()
    relatedByCategory.forEach((p) => relatedProjectsMap.set(p.id, p))
    relatedByTechStack.forEach((p) => relatedProjectsMap.set(p.id, p))

    return Array.from(relatedProjectsMap.values()).slice(0, 5)
  }

  return {
    projects,
    selectedCategory,
    selectedTechStacks,
    searchQuery,
    loading,
    error,
    filteredProjects,
    featuredProjects,
    categories,
    allTechStacks,
    currentProjectDetail,
    loadProjects,
    loadProjectDetail,
    getProjectById,
    getProjectDetail,
    getNextProject,
    getRelatedProjects,
    filterByCategory,
    filterByTechStack,
    searchProjects
  }
})
