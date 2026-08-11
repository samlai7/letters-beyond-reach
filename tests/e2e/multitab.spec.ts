import { resolve } from 'node:path'
import { expect, test } from './support/runtime'

const syntheticPassphrase = 'synthetic multi tab passphrase'

test('a key change immediately locks another open tab', async ({ context, page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'The vault-generation contract is browser-independent; run one real two-tab journey.')

  await page.goto('/')
  await expect(page.getByRole('heading', {
    level: 1,
    name: 'Some letters cannot arrive, but are still worth writing.',
  })).toBeVisible()

  const otherPage = await context.newPage()
  const otherErrors: string[] = []
  otherPage.on('console', (message) => { if (message.type() === 'error') otherErrors.push(message.text()) })
  await otherPage.goto('/')
  await expect(otherPage.getByRole('heading', {
    level: 1,
    name: 'Some letters cannot arrive, but are still worth writing.',
  })).toBeVisible()

  await expect(page.getByRole('alert')).toContainText('also open in another tab')
  await page.getByRole('button', { name: 'Open settings' }).click()
  await page.getByRole('button', { name: /Private lock/ }).click()

  const dialog = page.getByRole('dialog', { name: 'Set a private passphrase' })
  await dialog.getByLabel('New passphrase').fill(syntheticPassphrase)
  await dialog.getByLabel('Enter it again').fill(syntheticPassphrase)
  await dialog.getByRole('button', { name: 'Save passphrase' }).click()

  await expect(otherPage.getByRole('heading', { level: 1, name: 'Open your faraway mailbox' })).toBeVisible()
  await expect(otherPage.getByRole('textbox', { name: 'Private passphrase' })).toBeVisible()

  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
  })
  await expect(page.getByRole('heading', { level: 1, name: 'Open your faraway mailbox' })).toBeVisible()
  expect(otherErrors).toEqual([])
  await otherPage.close()
})

test('a full restore revokes a peer tab without leaving it in recovery', async ({ context, page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'Run the real cross-tab restore once in desktop Chromium.')

  await page.goto('/')
  const otherPage = await context.newPage()
  const otherErrors: string[] = []
  otherPage.on('console', (message) => { if (message.type() === 'error') otherErrors.push(message.text()) })
  await otherPage.goto('/')
  await expect(page.getByRole('alert')).toContainText('also open in another tab')

  await page.getByRole('button', { name: 'Open settings' }).click()
  await page.getByRole('button', { name: /Restore from backup/ }).click()
  const restore = page.getByRole('dialog', { name: 'Restore from backup' })
  await restore.locator('input[type="file"]').setInputFiles(resolve('tests/fixtures/v1-synthetic.jiyuan'))
  await restore.getByLabel('Backup password').fill('synthetic-fixture-password-v1')
  await restore.getByRole('button', { name: 'Verify backup' }).click()
  await expect(restore.getByRole('heading', { name: 'Before replacing this mailbox' })).toBeVisible()
  await restore.getByRole('button', { name: 'Replace current mailbox' }).click()
  await expect(page.getByRole('status')).toContainText('verified and restored')

  await expect(otherPage.getByRole('heading', {
    level: 1,
    name: 'Some letters cannot arrive, but are still worth writing.',
  })).toBeVisible({ timeout: 15_000 })
  await otherPage.getByRole('button', { name: 'Open the faraway mailbox' }).click()
  await expect(otherPage.getByRole('heading', { level: 1, name: 'Letters to Synthetic Fixture Recipient' })).toBeVisible()
  expect(otherErrors).toEqual([])
  await otherPage.close()
})

test('enabling the private lock while hidden requires a fresh unlock', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'The hidden-state race is covered once in desktop Chromium.')

  await page.goto('/')
  await page.getByRole('button', { name: 'Open settings' }).click()
  await page.getByRole('button', { name: /Private lock/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Set a private passphrase' })
  await dialog.getByLabel('New passphrase').fill(syntheticPassphrase)
  await dialog.getByLabel('Enter it again').fill(syntheticPassphrase)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => true,
    })
  })
  await dialog.getByRole('button', { name: 'Save passphrase' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Open your faraway mailbox' })).toBeVisible()
  const unlockPassword = page.getByRole('textbox', { name: 'Private passphrase' })
  await unlockPassword.fill(syntheticPassphrase)
  await page.getByRole('button', { name: 'Open mailbox' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Open your faraway mailbox' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open mailbox' })).toBeEnabled()

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => false,
    })
  })
  await page.getByRole('button', { name: 'Open mailbox' }).click()
  await expect(page.getByRole('heading', {
    level: 1,
    name: 'Some letters cannot arrive, but are still worth writing.',
  })).toBeVisible()
})
