import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { expect, test } from '@playwright/test'

test('Coding runs show one report with reviewable files, patches and tool activity', async ({
  page
}) => {
  await page.goto('/__test/settings?coding-run')
  const report = page.getByText('Updated checkout and verified the change.', {
    exact: true
  })
  await expect(report).toHaveCount(1)
  await expect(page.getByText('Codex', { exact: true })).toBeVisible()
  await expect(page.getByText('Storefront · fix/checkout-total')).toBeVisible()

  const files = page.getByTestId(TEST_IDS.philharmonic.codingChanges)
  await expect(files).toHaveAttribute('aria-expanded', 'false')
  await files.focus()
  await files.press('Enter')
  await expect(
    page.getByText('tests/checkout.test.ts', { exact: true })
  ).toBeVisible()
  await expect(page.getByText('src/denied.ts', { exact: true })).toHaveCount(0)
  await page.getByTestId(TEST_IDS.philharmonic.codingPatch).click()
  const patch = page.getByRole('region', { name: 'src/checkout.ts' })
  await expect(patch).toBeVisible()
  await expect(patch.locator('[data-diff-line="added"]')).toContainText(
    'return subtotal + tax'
  )

  const activity = page.getByTestId(TEST_IDS.philharmonic.codingActivity)
  await activity.click()
  await expect(page.getByText('README.md', { exact: true })).toBeVisible()
  await expect(
    page.getByText('bun test checkout', { exact: true })
  ).toBeVisible()
  await expect(page.getByText('Exit 0', { exact: true })).toBeVisible()
  await expect(report).toHaveCount(1)

  await page.setViewportSize({ width: 420, height: 810 })
  await expect(activity).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    420
  )
})
