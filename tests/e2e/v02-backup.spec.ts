import { resolve } from 'node:path'
import { expect, test } from './support/runtime'

const recipient = 'Cedar Synthetic'
const password = 'synthetic-backup-password-v02'

async function createAndSeal(page: import('@playwright/test').Page, body: string, title: string) {
  await page.getByRole('button', { name: 'Write a letter' }).click()
  const recipientDialog = page.getByRole('dialog', { name: 'Who is this letter for?' })
  if (await recipientDialog.isVisible()) {
    await recipientDialog.getByRole('textbox', { name: 'Name' }).fill(recipient)
    await recipientDialog.getByRole('button', { name: 'Start writing' }).click()
  }
  await page.getByRole('textbox', { name: 'Letter' }).fill(body)
  await expect(page.getByRole('status')).toContainText('Draft saved', { timeout: 10_000 })
  await page.getByRole('button', { name: 'Seal this letter' }).click()
  const seal = page.getByRole('dialog', { name: 'Seal this letter?' })
  await seal.getByRole('textbox', { name: 'Give this letter a title' }).fill(title)
  await seal.getByRole('button', { name: 'Seal and put away' }).click()
  await page.getByRole('button', { name: 'Open the faraway mailbox' }).click()
}

test('backup reminder is quiet, session-scoped, and becomes stale after a new sealed letter', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'Download and freshness are verified once in desktop Chromium.')
  await page.goto('/')
  await createAndSeal(page, '[Synthetic backup] First fictional sealed letter.', '[Synthetic] First backup letter')

  const firstLetter = page.getByRole('button', { name: /^Open letter: \[Synthetic\] First backup letter,/ })
  const reminder = page.getByRole('complementary', { name: 'Backup reminder' })
  await expect(firstLetter).toBeVisible()
  await expect(reminder).toBeVisible()
  expect(await page.locator('.mailbox-main').evaluate((main) => {
    const letter = main.querySelector('.letter-list')
    const notice = main.querySelector('.backup-notice')
    return Boolean(letter && notice && (letter.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING))
  })).toBe(true)

  await reminder.getByRole('button', { name: 'Remind me next time' }).click()
  await expect(reminder).toBeHidden()
  await page.getByRole('button', { name: 'Back home', exact: true }).click()
  await page.getByRole('button', { name: 'Open the faraway mailbox' }).click()
  await expect(reminder).toBeHidden()

  await page.reload()
  await page.getByRole('button', { name: 'Open the faraway mailbox' }).click()
  await expect(reminder).toBeVisible()
  await reminder.getByRole('button', { name: 'Save encrypted backup' }).click()
  const backup = page.getByRole('dialog', { name: 'Save encrypted backup' })
  await backup.getByRole('textbox', { name: 'Backup password', exact: true }).fill(password)
  await backup.getByRole('textbox', { name: 'Enter the backup password again', exact: true }).fill(password)
  const download = page.waitForEvent('download')
  await backup.getByRole('button', { name: 'Create backup file' }).click()
  await download
  await expect(page.getByRole('status')).toContainText('Encrypted backup file created')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(reminder).toBeHidden()

  await page.getByRole('button', { name: 'Write a letter' }).click()
  await page.getByRole('textbox', { name: 'Letter' }).fill('[Synthetic backup] A newer fictional sealed letter.')
  await expect(page.getByRole('status')).toContainText('Draft saved', { timeout: 10_000 })
  await page.getByRole('button', { name: 'Seal this letter' }).click()
  const seal = page.getByRole('dialog', { name: 'Seal this letter?' })
  await seal.getByRole('textbox', { name: 'Give this letter a title' }).fill('[Synthetic] Newer backup letter')
  await seal.getByRole('button', { name: 'Seal and put away' }).click()
  await page.getByRole('button', { name: 'Open the faraway mailbox' }).click()
  await expect(reminder).toBeVisible()
})

test('backup inspection is non-destructive until the second confirmation', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open settings' }).click()
  await page.getByRole('button', { name: /Restore from backup/ }).click()
  const restore = page.getByRole('dialog', { name: 'Restore from backup' })
  await restore.locator('input[type="file"]').setInputFiles(resolve('tests/fixtures/v1-synthetic.jiyuan'))
  await restore.getByLabel('Backup password').fill('synthetic-fixture-password-v1')
  await restore.getByRole('button', { name: 'Verify backup' }).click()

  const previewTitle = restore.getByRole('heading', { name: 'Before replacing this mailbox' })
  await expect(previewTitle).toBeFocused()
  await expect(restore.getByRole('heading', { name: 'Current mailbox' })).toBeVisible()
  await expect(restore.getByRole('heading', { name: 'This backup' })).toBeVisible()
  await expect(restore).toContainText('The current mailbox has not changed')
  await expect(restore.getByRole('button', { name: 'Replace current mailbox' })).toBeVisible()

  await restore.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Open the faraway mailbox' }).click()
  await expect(page.getByText('Synthetic Fixture Recipient', { exact: true })).toHaveCount(0)
})
