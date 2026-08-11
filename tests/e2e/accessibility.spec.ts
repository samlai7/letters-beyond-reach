import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'

test.use({ bypassCSP: true })

async function expectNoHighImpactViolations(page: Page, surface: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  const highImpactViolations = results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({
      help: violation.help,
      id: violation.id,
      impact: violation.impact,
      targets: violation.nodes.map((node) => node.target.join(' > ')),
    }))

  expect(highImpactViolations, `${surface} has serious or critical axe violations.`).toEqual([])
}

test('v0.2 core surfaces have no serious or critical axe violations', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', {
    level: 1,
    name: 'Some letters cannot arrive, but are still worth writing.',
  })).toBeVisible()
  await expectNoHighImpactViolations(page, 'Home')

  await page.getByRole('button', { name: 'Open settings' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await expectNoHighImpactViolations(page, 'Settings')

  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Write a letter' }).click()
  const recipientDialog = page.getByRole('dialog', { name: 'Who is this letter for?' })
  await recipientDialog.getByRole('textbox', { name: 'Name' }).fill('Aster Accessibility Synthetic')
  await recipientDialog.getByRole('button', { name: 'Start writing' }).click()
  await page.getByRole('textbox', { name: 'Letter' }).fill('[Synthetic accessibility] This is fictional test content.')
  await expect(page.getByRole('status')).toContainText('Draft saved', { timeout: 10_000 })
  await page.getByRole('button', { name: 'Write to someone else' }).first().click()
  await recipientDialog.getByRole('textbox', { name: 'Name' }).fill('Birch Accessibility Synthetic')
  await recipientDialog.getByRole('button', { name: 'Write to them' }).click()
  const conflict = page.getByRole('dialog', { name: 'Another letter is unfinished' })
  await expect(conflict).toBeVisible()
  await expectNoHighImpactViolations(page, 'Draft conflict')
  await conflict.getByRole('button', { name: /Continue writing to Aster Accessibility Synthetic/ }).click()

  await page.getByRole('button', { name: 'Open settings' }).click()
  await page.getByRole('button', { name: /Restore from backup/ }).click()
  const restore = page.getByRole('dialog', { name: 'Restore from backup' })
  await restore.locator('input[type="file"]').setInputFiles(resolve('tests/fixtures/v1-synthetic.jiyuan'))
  await restore.getByLabel('Backup password').fill('synthetic-fixture-password-v1')
  await restore.getByRole('button', { name: 'Verify backup' }).click()
  await expect(restore.getByRole('heading', { name: 'Before replacing this mailbox' })).toBeFocused()
  await expectNoHighImpactViolations(page, 'Backup restore preview')
})
