import { expect, test } from '@playwright/test'

test('long itineraries keep the days, vertical map controls and place details clear of each other', async ({
  page
}) => {
  await page.route('**/api/v1/settings', (route) =>
    route.fulfill({
      json: {
        language: 'en',
        colorTone: 'emerald',
        googleCloud: { googleApiKey: 'fixture-key' }
      }
    })
  )
  await page.route('https://maps.googleapis.com/**', (route) => route.abort())
  await page.setViewportSize({ width: 960, height: 900 })
  await page.goto('/__test/settings?map-itinerary')
  const tabs = page.getByRole('tablist', { name: 'Itinerary days' })
  const detail = page
    .locator('.bg-popover')
    .filter({ hasText: 'Stop 1' })
    .first()
  const fullscreen = page.getByRole('button', { name: 'Open full screen' })
  const route = page.getByRole('link', { name: 'Open route in Google Maps' })
  const copy = page.getByRole('button', { name: 'Copy day as markdown' })
  const recenter = page.getByRole('button', { name: 'Center map on itinerary' })
  const zoomIn = page.getByRole('button', { name: 'Zoom in' })
  const zoomOut = page.getByRole('button', { name: 'Zoom out' })
  const view3D = page.getByRole('button', { name: 'Switch to 3D map' })
  const play = page.getByRole('button', { name: 'Play itinerary tour' })
  await expect(tabs).toBeVisible()
  expect(await tabs.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    true
  )
  const wideTabs = (await tabs.boundingBox())!
  const wideDetail = (await detail.boundingBox())!
  expect(wideTabs.x + wideTabs.width).toBeLessThan(wideDetail.x)
  const controls = await Promise.all(
    [fullscreen, recenter, zoomIn, zoomOut, view3D, play].map((control) =>
      control.boundingBox()
    )
  )
  for (let i = 0; i < controls.length; i++) {
    const control = controls[i]!
    expect(control.x + control.width).toBeLessThan(wideDetail.x)
    expect(control.y).toBeGreaterThan(wideTabs.y + wideTabs.height)
    if (i > 0) {
      expect(control.x).toBeCloseTo(controls[0]!.x, 1)
      expect(control.y).toBeGreaterThanOrEqual(
        controls[i - 1]!.y + controls[i - 1]!.height - 1
      )
    }
  }
  const routeBounds = (await route.boundingBox())!
  const copyBounds = (await copy.boundingBox())!
  expect(routeBounds.x).toBeLessThan(copyBounds.x)
  expect(copyBounds.x + copyBounds.width).toBeLessThan(controls[0]!.x)
  expect(routeBounds.y).toBeCloseTo(copyBounds.y, 1)
  await expect(
    page.getByRole('button', { name: 'Change map tilt' })
  ).toHaveCount(0)
  // Keyboard focus is indicated by the surface, even under an accent theme.
  const restingBackground = await play.evaluate(
    (element) => getComputedStyle(element).backgroundColor
  )
  await view3D.focus()
  await page.keyboard.press('Tab')
  await expect(play).toBeFocused()
  await expect(play).toHaveCSS('outline-style', 'none')
  await expect(play).not.toHaveCSS('background-color', restingBackground)
  await play.click()
  const tourDialog = page.getByRole('dialog')
  await expect(tourDialog).toBeVisible()
  await tourDialog.getByRole('button', { name: 'Close full screen' }).click()
  await expect(tourDialog).toBeHidden()
  await expect(play).toHaveCSS('outline-style', 'none')
  await expect(zoomIn).toHaveCSS('outline-style', 'none')
  await expect(zoomOut).toHaveCSS('outline-style', 'none')
  await tabs.getByRole('tab', { name: 'Day 15', exact: true }).click()
  await expect(page.getByText('Stop 15', { exact: true })).toBeVisible()
  await fullscreen.click()
  const dialog = page.getByRole('dialog')
  await expect(
    dialog.getByRole('button', { name: 'Center map on itinerary' })
  ).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Zoom in' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Zoom out' })).toBeVisible()
  await expect(
    dialog.getByRole('button', { name: 'Switch to 3D map' })
  ).toBeVisible()
  await expect(
    dialog.getByRole('button', { name: 'Play itinerary tour' })
  ).toBeVisible()
  const activeTab = dialog.getByRole('tab', { name: 'Day 15' })
  await expect(activeTab).toHaveAttribute('aria-selected', 'true')
  await expect(activeTab).toBeInViewport()
  await dialog.getByRole('button', { name: 'Close full screen' }).click()
  await expect(dialog).toBeHidden()
  await page.setViewportSize({ width: 540, height: 900 })
  const narrowDetail = page
    .locator('.bg-popover')
    .filter({ hasText: 'Stop 15' })
    .first()
  await expect(narrowDetail).toBeVisible()
  expect((await narrowDetail.boundingBox())!.y).toBeGreaterThan(
    (await play.boundingBox())!.y + (await play.boundingBox())!.height
  )
  await fullscreen.click()
  await expect(dialog).toBeVisible()
})
