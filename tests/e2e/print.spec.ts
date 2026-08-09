import { stat, unlink } from 'node:fs/promises'
import { expect, test } from './support/runtime'

const syntheticRecipient = 'Synthetic Print Recipient'
const syntheticBody = '[Synthetic Print E2E] This fictional typed page verifies the printable letter layout.'
const syntheticTitle = '[Synthetic] Vector print check'

test('a mixed typed and handwritten letter prints as paginated vector ink', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'PDF and print-layout coverage runs once in desktop Chromium.')

  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Write a letter' })).toBeVisible()
  await page.getByRole('button', { name: 'Write a letter' }).click()

  const recipientDialog = page.getByRole('dialog', { name: 'Who is this letter for?' })
  await recipientDialog.getByRole('textbox', { name: 'Name' }).fill(syntheticRecipient)
  await recipientDialog.getByRole('button', { name: 'Start writing' }).click()

  await page.getByRole('textbox', { name: 'Letter' }).fill(syntheticBody)
  await page.getByRole('button', { name: 'Write by hand' }).click()

  const canvas = page.locator('canvas.handwriting-canvas:not(.handwriting-canvas--readonly)')
  await expect(canvas).toBeVisible()
  const box = await canvas.boundingBox()
  expect(box, 'The interactive handwriting canvas must have a drawable area.').not.toBeNull()
  if (!box) return

  await page.mouse.move(box.x + box.width * 0.18, box.y + box.height * 0.30)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.46, { steps: 8 })
  await page.mouse.up()

  await expect(page.getByRole('button', { name: 'Undo stroke' })).toBeEnabled()

  await page.mouse.move(box.x + box.width * 0.42, box.y + box.height * 0.68)
  await page.mouse.down()
  await page.mouse.up()

  await expect(page.getByRole('status')).toContainText('Draft saved', { timeout: 10_000 })
  await page.getByRole('button', { name: 'Seal this letter' }).click()

  const sealDialog = page.getByRole('dialog', { name: 'Seal this letter?' })
  await expect(sealDialog.getByText('The typed letter and handwritten page will be kept together.')).toBeVisible()
  await sealDialog.getByRole('textbox', { name: 'Give this letter a title' }).fill(syntheticTitle)
  await sealDialog.getByRole('button', { name: 'Send into the distance' }).click()

  await page.getByRole('button', { name: 'Open the faraway mailbox' }).click()
  await page.getByRole('button', {
    name: new RegExp(`^Open letter: \\[Synthetic\\] Vector print check,`),
  }).click()

  const screenCanvas = page.locator('canvas.handwriting-canvas--readonly')
  const printableInk = page.locator('svg.printable-handwriting')
  await expect(screenCanvas).toBeVisible()
  await expect(printableInk).toBeHidden()

  await page.emulateMedia({ media: 'print' })

  await expect(screenCanvas).toBeHidden()
  await expect(printableInk).toBeVisible()
  expect(await printableInk.locator('line').count(), 'Multi-point ink must remain vector lines in print.').toBeGreaterThan(0)
  expect(await printableInk.locator('circle').count(), 'Single-point ink must remain a vector circle in print.').toBeGreaterThan(0)

  const handwrittenPage = page.locator('.reading-handwritten-page--after-typed')
  await expect(handwrittenPage).toBeVisible()
  await expect.poll(async () => handwrittenPage.evaluate((element) => getComputedStyle(element).breakBefore)).toBe('page')

  const pdfPath = testInfo.outputPath('synthetic-vector-print.pdf')
  try {
    await page.pdf({
      path: pdfPath,
      format: 'A4',
      preferCSSPageSize: true,
      printBackground: true,
    })
    const pdf = await stat(pdfPath)
    expect(pdf.size, 'The generated synthetic PDF must not be empty.').toBeGreaterThan(1_000)
  } finally {
    await unlink(pdfPath).catch(() => undefined)
  }
})
