/**
 * 网站配置文件
 * 集中管理网站的基本信息和联系方式
 */

export const siteConfig = {
  // 基本信息
  name: '佘杰',
  title: '佘杰 - 前端开发工程师',
  description:
    '佘杰的前端作品集：在长沙做了 7 年前端，主要用 Vue 和 uni-app 做企业应用，晚上写自己的游戏和交互实验。',

  // 联系方式（从环境变量读取，如果没有则使用默认值）
  email: import.meta.env.VITE_EMAIL || '912999051@qq.com',
  github: 'https://github.com/CoderSJ418',
  linkedin: '',

  // SEO 信息
  seo: {
    keywords: '佘杰, 前端开发, Vue, uni-app, TypeScript, 个人网站, 作品集',
    author: '佘杰',
    robots: 'index, follow',
    googlebot: 'index, follow'
  },

  // 社交媒体（没有的账号留空，不放占位链接）
  social: {
    twitter: '',
    github: 'CoderSJ418',
    linkedin: ''
  },

  // 网站 URL
  url: 'https://my-personal-website-eta-murex.vercel.app/',

  // 其他配置
  themeColor: '#f0f1fa'
}

export default siteConfig
