import { expect, test } from './support/runtime'

const syntheticRecipient = 'Synthetic Midnight Recipient'
const syntheticBody = '[Synthetic Date E2E] This fictional draft verifies the local calendar day without contacting anyone.'
const syntheticTitle = '[Synthetic] Midnight boundary'

test.use({
  locale: 'en-US',
  timezoneId: 'Asia/Singapore',
})

test('the draft date follows local midnight and freezes when the letter is sealed', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-08-09T15:59:50.000Z') })
  await page.goto('/')

  await expect(page.getByRole('heading', {
    level: 1,
    name: 'Some letters cannot arrive, but are still worth writing.',
  })).toBeVisible()

  await page.clock.pauseAt(new Date('2026-08-09T15:59:55.000Z'))
  await page.getByRole('button', { name: 'Write a letter' }).click()

  const recipientDialog = page.getByRole('dialog', { name: 'Who is this letter for?' })
  await recipientDialog.getByRole('textbox', { name: 'Name' }).fill(syntheticRecipient)
  await recipientDialog.getByRole('button', { name: 'Start writing' }).click()

  const letter = page.getByRole('textbox', { name: 'Letter' })
  const editorDate = page.locator('.letter-sheet > time')
  await expect(letter).toBeVisible()
  await expect(editorDate).toHaveText('August 9, 2026')
  await expect(editorDate).toHaveAttribute('datetime', '2026-08-09')

  await letter.fill(syntheticBody)
  await page.clock.runFor(1_000)
  await expect(page.getByRole('status')).toContainText('Draft saved')
  await expect(letter).toHaveValue(syntheticBody)

  await page.clock.runFor(5_000)
  await expect(editorDate).toHaveText('August 10, 2026')
  await expect(editorDate).toHaveAttribute('datetime', '2026-08-10')
  await expect(letter).toHaveValue(syntheticBody)

  await page.getByRole('button', { name: 'Seal this letter' }).click()
  const sealDialog = page.getByRole('dialog', { name: 'Seal this letter?' })
  await sealDialog.getByRole('textbox', { name: 'Give this letter a title' }).fill(syntheticTitle)
  await sealDialog.getByRole('button', { name: 'Seal and put away' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'This letter is sealed and stored in your faraway mailbox.' })).toBeVisible()
  await page.getByRole('button', { name: 'Open the faraway mailbox' }).click()
  await page.getByRole('button', {
    name: new RegExp(`^Open letter: \\[Synthetic\\] Midnight boundary,`),
  }).click()

  const readerDate = page.locator('.reading-date')
  await expect(page.getByRole('heading', { level: 1, name: syntheticTitle })).toBeVisible()
  await expect(page.getByText(syntheticBody, { exact: true })).toBeVisible()
  await expect(readerDate).toHaveText('August 10, 2026')

  await page.clock.fastForward(86_400_000)
  await expect(readerDate).toHaveText('August 10, 2026')
  await expect(page.getByText(syntheticBody, { exact: true })).toBeVisible()
})
