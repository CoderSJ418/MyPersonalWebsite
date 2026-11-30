import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import NProgress from 'nprogress'
import '@/assets/styles/nprogress.css'
import { useAppStore } from '@/stores/useAppStore'

NProgress.configure({
  showSpinner: false,
  trickleSpeed: 200,
  minimum: 0.1,
  easing: 'ease',
  speed: 500,
  barSelector: '[role="progressbar"]',
  spinnerSelector: '[role="status"]',
  template:
    '<div class="bar" role="progressbar" aria-label="页面加载进度"><div class="peg"></div></div><div class="spinner" role="status"><div class="spinner-icon"></div></div>'
})

/**
 * 项目详情页懒加载入口。路由记录与项目预取（M17，useProjectPrefetch）
 * 共用同一个 import，预取命中的就是路由分包，不另起加载方式。
 */
export const loadProjectDetailView = () => import('@/views/ProjectDetail.vue')

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'Home',
    component: () => import('@/views/Home.vue'),
    meta: {
      title: '首页',
      description: '佘杰 - 前端开发工程师个人网站'
    }
  },
  {
    path: '/projects',
    name: 'Projects',
    component: () => import('@/views/Projects.vue'),
    meta: {
      title: '项目展示',
      description: '真实商业项目中的跨端开发、状态建模、性能优化与组件化实践'
    }
  },
  {
    path: '/projects/:id',
    name: 'ProjectDetail',
    component: loadProjectDetailView,
    meta: {
      title: '项目详情',
      description: '项目职责、工程挑战、技术方案与可验证成果',
      // 卡片放大进详情（M5）时 wipe 走 1.5s；其余导航仍走默认 1.0s。
      wipeDuration: 1500
    },
    props: true
  },
  {
    path: '/blog',
    name: 'Blog',
    component: () => import('@/views/Blog.vue'),
    meta: {
      title: '技术博客',
      description: '我的技术文章'
    }
  },
  {
    path: '/blog/:id',
    name: 'BlogDetail',
    component: () => import('@/views/BlogDetail.vue'),
    meta: {
      title: '文章详情',
      description: '技术文章详情'
    },
    props: true
  },
  {
    path: '/lab',
    name: 'Lab',
    component: () => import('@/views/Lab/LabIndex.vue'),
    meta: {
      title: '交互实验室',
      description: 'Vue 交互实验室：24 个基于 MotionSites 公开案例原创复刻的 Three.js、Canvas、GLSL Shader 与 DOM Motion 场景，以及中文提示词配方'
    }
  },
  {
    path: '/lab/prompts/:id',
    name: 'PromptRecipe',
    component: () => import('@/views/Lab/PromptRecipeLayout.vue'),
    props: true,
    meta: {
      title: '动效设计提示词配方',
      description: '中文 Motion Design Prompt、Renderer Scene 实时预览、场景参数调节与 Three.js/Canvas/Shader/DOM 真实实现源码'
    }
  },
  {
    path: '/lab/scenes/:id',
    name: 'MotionScene',
    component: () => import('@/views/Lab/MotionSceneLayout.vue'),
    props: true,
    meta: {
      title: 'MotionSites 效果复刻',
      description: '基于 MotionSites 公开预览原创实现的可运行 Three.js、Canvas、Shader 与 DOM Motion 实验',
      // 卡片放大进工作台（M5）时 wipe 走 1.5s；其余导航仍走默认 1.0s。
      wipeDuration: 1500
    }
  },
  {
    path: '/lab/:id',
    name: 'LabDemo',
    component: () => import('@/views/Lab/LabLayout.vue'),
    props: true,
    meta: {
      title: '交互实验室',
      description: '可调参数并复制完整 Vue SFC 源码'
    }
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'NotFound',
    component: () => import('@/views/NotFound.vue'),
    meta: {
      title: '404',
      description: '页面未找到'
    }
  }
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) {
      return savedPosition
    } else {
      return { top: 0, behavior: 'smooth' }
    }
  }
})

router.beforeEach((to, from, next) => {
  NProgress.start()
  const appStore = useAppStore()
  appStore.closeMenu()
  next()
})

router.afterEach(() => {
  NProgress.done()
})

export default router
