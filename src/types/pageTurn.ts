/**
 * 滚到底转页（8.8）的页序条目。
 * 静态数据见 src/assets/data/page-turn.json；类型放 src/types/（project-rules §7.4）。
 */
export interface PageTurnEntry {
  /** 顶层页路由 path，如 "/"、"/projects" */
  path: string
  /** 中文名，显示在“下一页”提示里，如“项目展示” */
  name: string
}
