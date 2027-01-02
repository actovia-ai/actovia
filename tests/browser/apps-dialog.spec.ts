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
    const checkLayout = async (columns: number) => {
      const [phone, health, cli] = await cards.evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect().toJSON())
      )
      expect(phone.left).toBeCloseTo(health.left)
      expect(phone.right).toBeCloseTo(cli.right)
      expect(phone.bottom).toBeLessThan(health.top)
      if (columns === 2) {
        expect(health.top).toBeCloseTo(cli.top)
        expect(health.right).toBeLessThan(cli.left)
        expect(health.width).toBeCloseTo(cli.width)
      } else {
        expect(health.bottom).toBeLessThan(cli.top)
      }
    }
    await checkLayout(2)
    await expect(cards.last()).toBeInViewport({ ratio: 1 })
    await expect(dialog).not.toContainText(/\bMac\b/u)
    await expect(cards.locator('[data-slot="app-illustration"]')).toHaveCount(4)
    const mobile = cards.filter({ hasText: 'Actovia for iPhone & Android' })
    await expect(
      mobile.getByRole('link', { name: 'Android APK' })
    ).toHaveAttribute(
      'href',
      'https://github.com/actovia-ai/android/releases/latest/download/Actovia.apk'
    )
    await expect(
      mobile.getByRole('link', { name: 'Learn more' })
    ).toHaveAttribute(
      'href',
      'https://actovia.yancey.app/docs/installation#mobile-apps'
    )
    await expect(
      mobile.getByRole('button', { name: 'Pair a phone' })
    ).toBeVisible()
    await expect
      .poll(() =>
        mobile
          .locator('img:visible')
          .evaluateAll((badges: HTMLImageElement[]) =>
            badges.every((image) => image.complete && image.naturalWidth > 0)
          )
      )
      .toBe(true)
    await expect(
      mobile.locator('[data-slot="app-illustration"] img:visible')
    ).toHaveCount(1)
    await expect(
      mobile.getByRole('link', { name: 'Get the iOS app' })
    ).toBeVisible()
    await expect(dialog.getByText('npm i -g @actovia-ai/cli')).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath(`apps-${theme}.png`),
      animations: 'disabled'
    })
    for (const [width, columns] of [
      [960, 2],
      [700, 2],
      [420, 1]
    ]) {
      await page.setViewportSize({ width, height: 780 })
      await checkLayout(columns)
      expect(
        await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)
      ).toBeLessThanOrEqual(1)
      await expect(
        dialog.getByRole('link', { name: 'Learn more' })
      ).toHaveCount(3)
    }
    await dialog.getByTestId(TEST_IDS.chatLayout.appsPairPhone).click()
    await expect(dialog).toBeHidden()
  })
}
