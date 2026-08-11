import { expect, test } from './support/runtime'

const firstRecipient = 'Aster Synthetic'
const secondRecipient = 'Birch Synthetic'
const firstBody = '[Synthetic v0.2] This fictional unfinished letter must remain addressed to Aster.'
const longBody = `[Synthetic v0.2 long letter]\n${'This sentence is fictional and exists only to test a naturally growing letter page. '.repeat(145)}`

test('draft intent stays attached to the right recipient across conflicts and settings', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Write a letter' }).click()
  const recipientDialog = page.getByRole('dialog', { name: 'Who is this letter for?' })
  await recipientDialog.getByRole('textbox', { name: 'Name' }).fill(firstRecipient)
  await recipientDialog.getByRole('button', { name: 'Start writing' }).click()

  const letter = page.getByRole('textbox', { name: 'Letter' })
  await letter.fill(firstBody)
  await expect(page.getByRole('status')).toContainText('Draft saved', { timeout: 10_000 })

  await page.getByRole('button', { name: 'Write to someone else' }).click()
  await recipientDialog.getByRole('textbox', { name: 'Name' }).fill(secondRecipient)
  await recipientDialog.getByRole('button', { name: 'Write to them' }).click()

  const firstConflict = page.getByRole('dialog', { name: 'Another letter is unfinished' })
  await expect(firstConflict).toContainText(`You are writing to “${firstRecipient}”`)
  await expect(firstConflict.getByRole('button', { name: `Continue writing to ${firstRecipient}` })).toBeFocused()
  await firstConflict.getByRole('button', { name: `Continue writing to ${firstRecipient}` }).click()
  await expect(letter).toHaveValue(firstBody)

  await page.getByRole('combobox', { name: 'Recipient' }).selectOption({ label: secondRecipient })
  const secondConflict = page.getByRole('dialog', { name: 'Another letter is unfinished' })
  await secondConflict.getByRole('button', { name: `Discard old draft and write to ${secondRecipient}` }).click()

  const permanentConfirmation = page.getByRole('dialog', { name: 'Permanently discard the old draft?' })
  await expect(permanentConfirmation).toContainText(firstRecipient)
  await expect(permanentConfirmation).toContainText(secondRecipient)
  await expect(permanentConfirmation.getByRole('button', { name: 'Keep old draft' })).toBeFocused()
  await permanentConfirmation.getByRole('button', { name: 'Permanently discard and start new' }).click()

  await expect(page.getByRole('combobox', { name: 'Recipient' })).toHaveValue(/.+/)
  await expect(page.getByRole('combobox', { name: 'Recipient' }).locator('option:checked')).toHaveText(secondRecipient)
  await expect(letter).toHaveValue('')

  await letter.fill(longBody)
  await expect(page.getByRole('status')).toContainText('Draft saved', { timeout: 10_000 })
  const textareaLayout = await letter.evaluate((element) => {
    const textarea = element as HTMLTextAreaElement
    return {
      clientHeight: textarea.clientHeight,
      scrollHeight: textarea.scrollHeight,
      overflowY: getComputedStyle(textarea).overflowY,
    }
  })
  expect(textareaLayout.overflowY).toBe('hidden')
  expect(textareaLayout.clientHeight + 2).toBeGreaterThanOrEqual(textareaLayout.scrollHeight)

  const startingViewport = page.viewportSize()
  await page.setViewportSize({
    width: (startingViewport?.width ?? 1440) > 767 ? 390 : 320,
    height: (startingViewport?.width ?? 1440) > 767 ? 844 : 720,
  })
  await expect.poll(async () => letter.evaluate((element) => {
    const textarea = element as HTMLTextAreaElement
    return textarea.clientHeight + 2 >= textarea.scrollHeight
  })).toBe(true)
  await expect(letter).toHaveValue(longBody)

  await page.getByRole('button', { name: 'Open settings' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(letter).toHaveValue(longBody)
  await expect(page.getByRole('combobox', { name: 'Recipient' }).locator('option:checked')).toHaveText(secondRecipient)

  await page.getByRole('button', { name: 'Pause here' }).click()
  await expect(page.getByRole('button', { name: 'Continue unfinished letter' })).toBeVisible()
  await expect(page.getByText(secondRecipient, { exact: true })).toHaveCount(0)
  await expect(page.getByText(longBody, { exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Start another letter' }).click()
  const homeConflict = page.getByRole('dialog', { name: 'Another letter is unfinished' })
  await expect(homeConflict).toContainText(`You are writing to “${secondRecipient}”`)
  await homeConflict.getByRole('button', { name: 'Do not start a new one' }).click()
  await expect(page.getByRole('button', { name: 'Continue unfinished letter' })).toBeVisible()

  await page.getByRole('button', { name: 'Continue unfinished letter' }).click()
  await expect(letter).toHaveValue(longBody)
})
