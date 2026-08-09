import { expect, test } from '@playwright/test'

test('production preview sends the reviewed security headers', async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'One production response is sufficient for this header contract.')

  const response = await request.get('/')
  expect(response.ok()).toBe(true)
  const headers = response.headers()
  expect(headers['content-security-policy']).toContain("script-src 'self'")
  expect(headers['content-security-policy']).toContain("style-src 'self'")
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'")
  expect(headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=(), payment=()')
  expect(headers['referrer-policy']).toBe('no-referrer')
  expect(headers['x-content-type-options']).toBe('nosniff')
  expect(headers['x-frame-options']).toBe('DENY')

  const html = await response.text()
  expect(html).toContain("connect-src 'none'")
  expect(html).not.toContain("'unsafe-inline'")
})
