import { loadProjectDetailView } from '@/router'
import { isTouch } from '@/utils/deviceDetection'

/**
 * 项目详情页预取（Lusion M17 手法移植）。
 *
 * - 与路由懒加载共用同一个 import（`loadProjectDetailView`），预取命中的
 *   就是路由分包；浏览器模块缓存保证重复 import 不产生重复请求。
 * - 触摸设备不预取（没有悬停；移动端也不做详情页“下一篇”预取）。
 * - 同一项目只预取一次；预取失败静默忽略，真实导航时路由会重新加载。
 * - 本模块不含动画，不引入 prefers-reduced-motion 分支。
 */
const prefetchedProjectIds = new Set<string>()

export function useProjectPrefetch() {
  const prefetchProjectDetail = (projectId: string): void => {
    if (!projectId || isTouch() || prefetchedProjectIds.has(projectId)) return
    prefetchedProjectIds.add(projectId)
    void loadProjectDetailView().catch(() => {
      // 预取失败静默忽略：不影响当前页面，导航时路由会重新发起加载。
    })
  }

  return { prefetchProjectDetail }
}
