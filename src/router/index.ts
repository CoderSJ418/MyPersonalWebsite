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
      title: '项目',
      description: '六个真实项目：企业官网、后台、跨端商城和农业机械 App，写清我负责什么、难在哪。'
    }
  },
  {
    path: '/projects/:id',
    name: 'ProjectDetail',
    component: loadProjectDetailView,
    meta: {
      title: '项目详情',
      description: '这个项目难在哪、我怎么做的、结果是什么。',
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
      title: '博客',
      description: '做项目时踩过的坑和想清楚的事，写下来备查。'
    }
  },
  {
    path: '/blog/:id',
    name: 'BlogDetail',
    component: () => import('@/views/BlogDetail.vue'),
    meta: {
      title: '文章',
      description: '佘杰的技术笔记。'
    },
    props: true
  },
  {
    path: '/lab',
    name: 'Lab',
    component: () => import('@/views/Lab/LabIndex.vue'),
    meta: {
      title: '实验室',
      description: '我做的交互实验。每个都能调参数，源码可以直接复制走。'
    }
  },
  {
    path: '/lab/prompts/:id',
    name: 'PromptRecipe',
    component: () => import('@/views/Lab/PromptRecipeLayout.vue'),
    props: true,
    meta: {
      title: '动效提示词',
      description: '把想要的动效写成提示词，旁边就是能跑的效果，参数可以自己调。'
    }
  },
  {
    path: '/lab/scenes/:id',
    name: 'MotionScene',
    component: () => import('@/views/Lab/MotionSceneLayout.vue'),
    props: true,
    meta: {
      title: '动效实验',
      description: '照着公开案例自己重做一遍的动效实验，能调参数，源码能复制。',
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
      title: '实验室',
      description: '一个交互实验。参数能调，源码可以直接复制走。'
    }
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'NotFound',
    component: () => import('@/views/NotFound.vue'),
    meta: {
      title: '404',
      description: '这个页面不存在，可能已经搬走了。'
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
