import { describe, expect, it } from 'vitest'
import { isNewsletterConfigured, isValidEmail, subscribeToNewsletter } from '@/services/newsletter'

describe('newsletter service', () => {
  it('accepts valid emails and rejects invalid ones', () => {
    expect(isValidEmail('a@b.com')).toBe(true)
    expect(isValidEmail('  a@b.com  ')).toBe(true)
    expect(isValidEmail('not-an-email')).toBe(false)
    expect(isValidEmail('a@b')).toBe(false)
    expect(isValidEmail('')).toBe(false)
  })

  it('reports not-configured and sends no request when no endpoint is set', async () => {
    expect(isNewsletterConfigured()).toBe(false)
    expect(await subscribeToNewsletter('a@b.com')).toEqual({ status: 'not-configured' })
  })
})
