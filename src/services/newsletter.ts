/**
 * 订阅服务（M14 页脚订阅）。
 *
 * 后端接入点（唯一）：`getEndpoint()` 读环境变量 `VITE_NEWSLETTER_ENDPOINT`。
 * 接入后端时只改这一个地方——把订阅接口地址配到该变量即可，
 * 不要在组件或其他文件里再写提交地址。
 * 未配置时 `subscribeToNewsletter` 不发任何网络请求，
 * 返回 `not-configured`，由 UI 如实告知用户服务尚未开通。
 */

export type SubscribeStatus = 'success' | 'not-configured' | 'error'

export interface SubscribeResult {
  status: SubscribeStatus
}

const getEndpoint = (): string => import.meta.env.VITE_NEWSLETTER_ENDPOINT?.trim() ?? ''

export const isNewsletterConfigured = (): boolean => getEndpoint() !== ''

export const isValidEmail = (email: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())

export const subscribeToNewsletter = async (email: string): Promise<SubscribeResult> => {
  const endpoint = getEndpoint()
  if (!endpoint) return { status: 'not-configured' }
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim() })
    })
    return { status: response.ok ? 'success' : 'error' }
  } catch {
    return { status: 'error' }
  }
}
