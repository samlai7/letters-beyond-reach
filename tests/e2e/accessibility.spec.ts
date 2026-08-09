import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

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

test('home and settings have no serious or critical axe violations', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', {
    level: 1,
    name: 'Some letters cannot arrive, but are still worth writing.',
  })).toBeVisible()
  await expectNoHighImpactViolations(page, 'Home')

  await page.getByRole('button', { name: 'Open settings' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await expectNoHighImpactViolations(page, 'Settings')
})
