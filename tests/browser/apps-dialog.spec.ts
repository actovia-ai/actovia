import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  test(`Apps showcase illustrations and actions fit in ${theme} mode`, async ({
    page
  }, testInfo) => {
    await page.addInitScript(
      (value) => localStorage.setItem('vite-ui-theme', value),
      theme
    )
    await page.setViewportSize({ width: 1280, height: 820 })
    await page.goto('/__test/settings?apps-dialog&locale=en')
    const dialog = page.getByTestId(TEST_IDS.chatLayout.appsDialog)
    await expect(dialog).toBeVisible()
    const cards = dialog.locator('article')
    await expect(cards).toHaveCount(3)
    const grid = cards.first().locator('..')
    expect(
      await grid.evaluate(
        (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length
      )
    ).toBe(3)
    await expect(cards.last()).toBeInViewport()
    await expect
      .poll(() =>
        cards
          .locator('img[alt=""]')
          .evaluateAll(
            (images) =>
              images.length === 3 &&
              images.every(
                (image) =>
                  image instanceof HTMLImageElement &&
                  image.complete &&
                  image.naturalWidth === 960
              )
          )
      )
      .toBe(true)
    await expect(
      dialog.getByRole('link', { name: 'Get the iOS app' })
    ).toBeVisible()
    await expect(dialog.getByText('npm i -g @actovia-ai/cli')).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath(`apps-${theme}.png`),
      animations: 'disabled'
    })
    for (const [width, columns] of [
      [960, 3],
      [700, 2],
      [420, 1]
    ]) {
      await page.setViewportSize({ width, height: 780 })
      expect(
        await grid.evaluate(
          (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length
        )
      ).toBe(columns)
      expect(
        await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)
      ).toBeLessThanOrEqual(1)
      await expect(
        dialog.getByRole('link', { name: 'Learn more' })
      ).toHaveCount(3)
    }
    await dialog.getByTestId(TEST_IDS.chatLayout.appsPairIphone).click()
    await expect(dialog).toBeHidden()
  })
}
