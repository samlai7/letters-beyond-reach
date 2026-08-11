import type { Page } from '@playwright/test'
import { expect, test } from './support/runtime'

const syntheticRecipient = 'Synthetic Sidebar Recipient'
const syntheticBody = '[Synthetic Sidebar Test] This fictional draft verifies that changing the writing layout keeps local content intact.'

async function openFreshSyntheticDraft(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', {
    level: 1,
    name: 'Some letters cannot arrive, but are still worth writing.',
  })).toBeVisible()

  await page.getByRole('button', { name: 'Write a letter' }).click()
  const recipientDialog = page.getByRole('dialog', { name: 'Who is this letter for?' })
  await recipientDialog.getByRole('textbox', { name: 'Name' }).fill(syntheticRecipient)
  await recipientDialog.getByRole('button', { name: 'Start writing' }).click()
  await expect(page.getByRole('textbox', { name: 'Letter' })).toBeVisible()
}

async function reopenExistingDraft(page: Page) {
  await expect(page.getByRole('heading', {
    level: 1,
    name: 'Some letters cannot arrive, but are still worth writing.',
  })).toBeVisible()
  await page.getByRole('button', { name: 'Continue unfinished letter' }).click()
  await expect(page.getByRole('textbox', { name: 'Letter' })).toBeVisible()
}

test('the writing sidebar adapts without changing the draft', async ({ page }) => {
  await openFreshSyntheticDraft(page)

  const letter = page.getByRole('textbox', { name: 'Letter' })

  if ((page.viewportSize()?.width ?? 1440) <= 767) {
    await expect(page.getByRole('button', {
      name: /^(Collapse|Expand) writing sidebar$/,
      includeHidden: true,
    })).toBeHidden()
    await expect(page.locator('.editor-rail')).toBeHidden()
    await expect(page.getByRole('combobox', { name: 'Recipient' })).toBeVisible()

    const mobilePrompts = page.getByRole('button', { name: 'Not sure where to begin?' })
    await expect(mobilePrompts).toBeVisible()
    await expect(mobilePrompts).toHaveAttribute('aria-expanded', 'false')

    await letter.fill(syntheticBody)
    await mobilePrompts.click()
    await expect(mobilePrompts).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('button', { name: 'Lately, I…' })).toBeVisible()
    await expect(letter).toHaveValue(syntheticBody)

    await page.setViewportSize({ width: 320, height: 720 })
    await expect.poll(async () => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await expect(page.getByRole('combobox', { name: 'Recipient' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Pause here' })).toBeAttached()
    await expect(page.getByRole('button', { name: 'Seal this letter' })).toBeAttached()
    await expect(letter).toHaveValue(syntheticBody)
    return
  }

  const rail = page.locator('.editor-rail')
  const collapse = page.getByRole('button', { name: 'Collapse writing sidebar' })
  await expect(collapse).toBeVisible()
  await expect(collapse).toHaveAttribute('aria-expanded', 'true')

  const controlledId = await collapse.getAttribute('aria-controls')
  expect(controlledId).toMatch(/^[A-Za-z][\w:.-]*$/)
  const controlledContent = page.locator(`#${controlledId as string}`)
  await expect(controlledContent).toBeVisible()
  await expect.poll(async () => Math.round((await rail.boundingBox())?.width ?? 0)).toBeGreaterThan(200)

  // Exercise the layout change before the normal draft-save debounce settles.
  await letter.fill(syntheticBody)
  await collapse.click()

  const expand = page.getByRole('button', { name: 'Expand writing sidebar' })
  await expect(expand).toBeVisible()
  await expect(expand).toHaveAttribute('aria-expanded', 'false')
  await expect(expand).toHaveAttribute('aria-controls', controlledId as string)
  await expect(controlledContent).toBeHidden()
  await expect.poll(async () => Math.round((await rail.boundingBox())?.width ?? 0)).toBe(56)
  await expect(letter).toHaveValue(syntheticBody)

  const hiddenControlsCanTakeFocus = await controlledContent.evaluate((content) => {
    const candidates = content.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )
    for (const candidate of candidates) {
      candidate.focus()
      if (document.activeElement === candidate) return true
    }
    return false
  })
  expect(hiddenControlsCanTakeFocus).toBe(false)

  await expect(page.getByRole('status')).toContainText('Draft saved', { timeout: 10_000 })
  await page.getByRole('button', { name: 'Pause here' }).click()
  await reopenExistingDraft(page)

  await expect(page.getByRole('button', { name: 'Expand writing sidebar' })).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(async () => Math.round((await rail.boundingBox())?.width ?? 0)).toBe(56)
  await expect(letter).toHaveValue(syntheticBody)

  await page.reload()
  await reopenExistingDraft(page)
  await expect(page.getByRole('button', { name: 'Expand writing sidebar' })).toHaveAttribute('aria-expanded', 'false')
  await expect(letter).toHaveValue(syntheticBody)

  await page.getByRole('button', { name: 'Expand writing sidebar' }).click()
  await expect(page.getByRole('button', { name: 'Collapse writing sidebar' })).toHaveAttribute('aria-expanded', 'true')
  await expect(controlledContent).toBeVisible()
  await expect.poll(async () => Math.round((await rail.boundingBox())?.width ?? 0)).toBeGreaterThan(200)
  await expect(page.getByRole('combobox', { name: 'Recipient' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'If you are unsure where to begin' })).toBeVisible()
  await expect(letter).toHaveValue(syntheticBody)

  // A 720 CSS-pixel viewport represents the reflow pressure of a 1440-pixel
  // desktop window at approximately 200% browser zoom.
  await page.setViewportSize({ width: 720, height: 450 })
  await expect.poll(async () => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(720)
  await expect(page.locator('.editor-rail')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Not sure where to begin?' })).toBeVisible()
  await expect(letter).toHaveValue(syntheticBody)
})
