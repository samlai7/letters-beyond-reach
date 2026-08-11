import { expect, test } from './support/runtime'

const syntheticRecipient = 'Synthetic Test Recipient'
const syntheticBody = '[Synthetic E2E] This fictional letter exists only to verify local draft recovery.'
const syntheticTitle = '[Synthetic] Recovery check'

test('language placement and the complete local letter journey', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', {
    level: 1,
    name: 'Some letters cannot arrive, but are still worth writing.',
  })).toBeVisible()

  const initialLanguage = page.getByRole('combobox', { name: 'Interface language' })
  await expect(initialLanguage).toBeVisible()
  await expect(initialLanguage).toHaveValue('system')

  await initialLanguage.selectOption('zh-CN')
  const chineseLanguage = page.getByRole('combobox', { name: '界面语言' })
  await expect(chineseLanguage).toHaveValue('zh-CN')
  await expect(page.getByRole('heading', { level: 1, name: /有些信无法抵达，\s*但仍值得写下。/ })).toBeVisible()

  await chineseLanguage.selectOption('en')
  await expect(page.getByRole('combobox', { name: 'Interface language' })).toHaveValue('en')

  await page.getByRole('button', { name: 'Open settings' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Interface language' })).toHaveCount(0)
  await expect(page.locator('select option[value="system"]')).toHaveCount(0)

  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Write a letter' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Interface language' })).toHaveValue('en')

  await page.getByRole('button', { name: 'Write a letter' }).click()
  const recipientDialog = page.getByRole('dialog', { name: 'Who is this letter for?' })
  await expect(recipientDialog).toBeVisible()
  await recipientDialog.getByRole('textbox', { name: 'Name' }).fill(syntheticRecipient)
  await recipientDialog.getByRole('button', { name: 'Start writing' }).click()

  const letter = page.getByRole('textbox', { name: 'Letter' })
  await expect(letter).toBeVisible()
  await letter.fill(syntheticBody)
  await expect(page.getByRole('status')).toContainText('Saving…')
  await expect(page.getByRole('status')).toContainText('Draft saved', { timeout: 10_000 })

  await page.reload()
  await expect(page.getByRole('heading', {
    level: 1,
    name: 'Some letters cannot arrive, but are still worth writing.',
  })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Interface language' })).toHaveValue('en')

  await page.getByRole('button', { name: 'Continue unfinished letter' }).click()
  await expect(page.getByRole('textbox', { name: 'Letter' })).toHaveValue(syntheticBody)

  await page.getByRole('button', { name: 'Seal this letter' }).click()
  const sealDialog = page.getByRole('dialog', { name: 'Seal this letter?' })
  await expect(sealDialog).toBeVisible()
  await sealDialog.getByRole('textbox', { name: 'Give this letter a title' }).fill(syntheticTitle)
  await sealDialog.getByRole('button', { name: 'Seal and put away' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'This letter is sealed and stored in your faraway mailbox.' })).toBeVisible()
  await page.getByRole('button', { name: 'Open the faraway mailbox' }).click()

  await expect(page.getByRole('heading', { level: 1, name: `Letters to ${syntheticRecipient}` })).toBeVisible()
  await page.getByRole('button', {
    name: new RegExp(`^Open letter: \\[Synthetic\\] Recovery check,`),
  }).click()

  await expect(page.getByRole('heading', { level: 1, name: syntheticTitle })).toBeVisible()
  await expect(page.getByText(syntheticBody, { exact: true })).toBeVisible()
  await expect(page.getByText('This letter is sealed and cannot be edited.', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Print or save PDF' })).toBeVisible()
})
