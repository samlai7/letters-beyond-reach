import { resolve } from 'node:path'
import { expect, test } from './support/runtime'

test('an unreadable vault can recover from the public encrypted fixture', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'The recovery transaction is covered in the vault suite; run one real browser recovery journey.')

  await page.goto('/')
  await expect(page.getByRole('heading', {
    level: 1,
    name: 'Some letters cannot arrive, but are still worth writing.',
  })).toBeVisible()

  await page.evaluate(() => new Promise<void>((resolvePromise, rejectPromise) => {
    const request = indexedDB.open('letters-to-faraway-vault', 1)
    request.onerror = () => rejectPromise(request.error)
    request.onsuccess = () => {
      const database = request.result
      const transaction = database.transaction('meta', 'readwrite')
      const store = transaction.objectStore('meta')
      const get = store.get('config')
      get.onerror = () => rejectPromise(get.error)
      get.onsuccess = () => store.put({ ...get.result, wrappedDek: 'AAAA' })
      transaction.oncomplete = () => { database.close(); resolvePromise() }
      transaction.onerror = () => { database.close(); rejectPromise(transaction.error) }
    }
  }))

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'This local mailbox cannot be decrypted' })).toBeVisible()

  await page.locator('input[type="file"]').setInputFiles(resolve('tests/fixtures/v1-synthetic.jiyuan'))
  const password = page.getByLabel('Backup password')
  await password.fill('wrong synthetic password')
  await page.getByRole('button', { name: 'Verify backup and restore' }).click()
  await expect(page.getByRole('alert')).toContainText('could not be restored')
  await expect(page.getByRole('heading', { level: 1, name: 'This local mailbox cannot be decrypted' })).toBeVisible()

  await password.fill('synthetic-fixture-password-v1')
  await page.getByRole('button', { name: 'Verify backup and restore' }).click()
  await expect(page.getByRole('heading', {
    level: 1,
    name: 'Some letters cannot arrive, but are still worth writing.',
  })).toBeVisible()

  await page.getByRole('button', { name: 'Open the faraway mailbox' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Letters to Synthetic Fixture Recipient' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Open letter: \[Synthetic\] v1 fixture,/ })).toBeVisible()
})
