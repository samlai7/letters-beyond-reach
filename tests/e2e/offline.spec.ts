import { expect, test } from './support/runtime'

test('the app shell reloads offline after its first online visit', async ({ context, page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'One Chromium context is sufficient for the service-worker contract.')

  await page.goto('/')
  const homeHeading = page.getByRole('heading', {
    level: 1,
    name: 'Some letters cannot arrive, but are still worth writing.',
  })
  await expect(homeHeading).toBeVisible()

  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })

  if (!await page.evaluate(() => Boolean(navigator.serviceWorker.controller))) {
    await page.reload()
    await expect(homeHeading).toBeVisible()
  }

  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  const cacheNames = await page.evaluate(() => window.caches.keys())
  expect(cacheNames.some((name) => name.startsWith('letters-to-faraway-shell-'))).toBe(true)

  await context.setOffline(true)
  try {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(homeHeading).toBeVisible()
    await expect(page.getByRole('button', { name: 'Write a letter' })).toBeVisible()
  } finally {
    await context.setOffline(false)
  }
})
