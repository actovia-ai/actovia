import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  test(`iteration menus and concurrency controls work in ${theme}`, async ({
    page
  }, testInfo) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(
      (value) => localStorage.setItem('vite-ui-theme', value),
      theme
    )
    await page.goto('/__test/settings?iteration')
    const odyImages = page
      .getByRole('button', { name: /^Ody · / })
      .locator('img')
    await expect(odyImages).toHaveCount(8)
    await expect
      .poll(() =>
        odyImages.evaluateAll((images) =>
          images.every(
            (image) =>
              image instanceof HTMLImageElement &&
              image.complete &&
              image.naturalWidth === 160
          )
        )
      )
      .toBe(true)
    expect(
      new Set(
        await odyImages.evaluateAll((images) =>
          images.map((image) => image.getAttribute('src'))
        )
      ).size
    ).toBe(8)
    const groupInput = page.getByTestId(TEST_IDS.philharmonicControls.input)
    await groupInput.fill('/sta')
    await expect(page.getByRole('option', { name: /\/status/ })).toBeVisible()
    await groupInput.press('Escape')
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await groupInput.fill('@Av')
    await groupInput.press('Tab')
    await expect(
      page.getByTestId(TEST_IDS.philharmonicControls.mention)
    ).toContainText('Avery')
    const chat = page.getByTestId(TEST_IDS.composer.textarea)
    await chat.fill('/new')
    await expect(page.getByRole('option', { name: /\/new/ })).toBeVisible()
    await chat.press('Enter')
    await expect(chat).toHaveValue('')
    const unlimited = page.getByRole('switch', {
      name: 'Maximum concurrent staff: Unlimited',
      exact: true
    })
    await unlimited.click()
    await expect(unlimited).toBeChecked()
    await expect(
      page.getByTestId(TEST_IDS.philharmonicSettings.maxRunning)
    ).toHaveCount(0)
    await expect(
      page.getByText('PM tool calls per round', { exact: true })
    ).toHaveCount(0)
    await expect(
      page.getByText('Staff tool calls per task', { exact: true })
    ).toHaveCount(0)
    await page.setViewportSize({ width: 1100, height: 1100 })
    await page.screenshot({
      path: testInfo.outputPath(`iteration-${theme}.png`),
      animations: 'disabled',
      fullPage: true
    })
    expect(errors).toEqual([])
  })
}

test('Computer and Browser Use settings expose availability and visibility without action counts', async ({
  page
}) => {
  await page.goto('/__test/settings?computer-use')
  await expect(
    page.getByTestId(TEST_IDS.computerUse.enableToggle)
  ).toBeVisible()
  await expect(
    page.getByTestId(TEST_IDS.computerUse.browserEnabled)
  ).toBeVisible()
  await expect(
    page.getByTestId(TEST_IDS.computerUse.browserHeaded)
  ).toBeVisible()
  await expect(page.getByText('Max steps', { exact: true })).toHaveCount(0)
  await expect(
    page.getByText('Browser actions per run', { exact: true })
  ).toHaveCount(0)
})
