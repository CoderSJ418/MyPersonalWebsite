/**
 * 项目相关类型定义
 */

/**
 * 技术栈项
 */
export interface TechStack {
  name: string
  version: string
  icon?: string
}

/**
 * 项目画廊媒体项（M8 横向画廊的真实媒体接入点）。
 * 等他补了项目截图/录屏，直接往 projects.json 的项目里加 `gallery` 数组就能用，
 * 每项 type 为 image（图片）或 video（视频），src 用站内路径；video 可另配 poster。
 * 未配 gallery 的项目，画廊显示渐变 + 项目名占位，不伪造截图。
 */
export interface ProjectGalleryItem {
  type: 'image' | 'video'
  src: string
  alt: string
  poster?: string
}

/**
 * 项目信息
 */
export interface Project {
  id: string
  title: string
  slug?: string
  description: string
  coverImage: string
  techStack: TechStack[]
  technologies?: string[]
  images?: string[]
  category: string
  featured: boolean
  demoUrl?: string
  liveUrl?: string
  githubUrl?: string
  gallery?: ProjectGalleryItem[]
  order?: number
  createdAt: string
  updatedAt: string
  narrative?: ProjectNarrative
}

/**
 * 项目过滤器
 */
export interface ProjectFilter {
  category?: string
  searchQuery?: string
  techStacks?: string[]
}

/**
 * 项目叙事（MVP Schema）
 */
export interface ProjectNarrative {
  challenge: string
  approach: string
  impact: string
  metrics?: Array<{ label: string; value: string }>
}

/**
 * 真实项目中的职责与协作边界
 */
export interface ProjectCaseContext {
  role?: string
  teamContext?: string
  platforms?: string[]
  responsibilities?: string[]
  teamResults?: string[]
  constraints?: string[]
}

/**
 * 项目详情（扩展项目信息）
 */
export interface ProjectDetail extends Project, ProjectCaseContext {
  background: string
  goals: string[]
  features: string[]
  techHighlights: {
    architecture?: string
    keyImplementations?: string[]
    performanceOptimizations?: string[]
    solution?: string
  }
  results: {
    performance?: string
    business?: string
    feedback?: string
    highlights?: string[]
  }
  screenshots: string[]
  resources?: {
    docs?: string[]
    articles?: string[]
  }
  narrative?: ProjectNarrative
}

/**
 * 联系信息
 */
export interface ContactInfo {
  name: string
  email: string
  phone: string
  location: string
  social: {
    github?: string
    linkedin?: string
    twitter?: string
    email?: string
  }
  availability: string
  responseTime: string
}

/**
 * 联系表单数据
 */
export interface ContactFormData {
  name: string
  email: string
  subject: string
  message: string
}

/**
 * 社交链接
 */
export interface SocialLink {
  platform: string
  url: string
  icon: string
  label: string
}

/**
 * 个人信息
 */
export interface PersonalInfo {
  name: string
  title: string
  avatar: string
  bio: string
  location: string
  email: string
  phone?: string
  website?: string
  github?: string
  linkedin?: string
  twitter?: string
  yearsOfExperience: number
  languages: string[]
  interests: string[]
}

/**
 * 工作经历
 */
export interface WorkExperience {
  id: string
  company: string
  logo?: string
  position: string
  location?: string
  startDate: string
  endDate?: string
  duration?: string
  current?: boolean
  description: string
  achievements: Array<{ title: string; description: string }>
  techStack: string[]
  responsibilities?: string[]
  projects?: string[]
}

/**
 * 教育背景
 */
export interface Education {
  id: string
  school: string
  institution?: string
  degree: string
  major: string
  field?: string
  startDate: string
  endDate: string
  gpa?: string
  description?: string
  achievements?: string[]
}

/**
 * 技能信息（统一版本）
 */
export interface Skill {
  id: string
  name: string
  category: string
  level: number
  years?: number
  yearsOfExperience?: number
  description?: string
  projects?: string[]
}

/**
 * 技能分类
 */
export interface SkillCategory {
  name: string
  skills: Skill[]
}

/**
 * 技能雷达数据
 */
export interface SkillRadarData {
  name: string
  value: number
}

/**
 * About 角色切换器的一面（M9）
 * 独立开发者的三面角色，不是团队成员；数据在 `about-roles.json`，
 * 描述只用已核实事实（personal-info / skills / projects / 项目记录）。
 */
export interface AboutRole {
  id: string
  number: string
  name: string
  role: string
  description: string
  skills: string[]
  projects: string[]
}
