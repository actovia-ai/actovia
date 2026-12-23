import { expect, test } from '@playwright/test'

import { TEST_IDS } from '../../packages/shared/src/constants/test-ids'

for (const theme of ['light', 'dark'] as const) {
  test(`settings search fields use the same clear button in ${theme} mode`, async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme: theme })
    for (const [tab, testId] of [
      ['general', TEST_IDS.settings.search],
      ['mcp-servers', TEST_IDS.mcpServers.search],
      ['skills-market', TEST_IDS.skillsMarket.searchInput]
    ]) {
      await page.goto(`/__test/settings?settings-search&tab=${tab}&locale=en`)
      const search = page.getByTestId(testId)
      const group = search.locator('..')
      const sidebarGroup = page
        .getByTestId(TEST_IDS.settings.search)
        .locator('..')
      await expect(group).toHaveCSS(
        'background-color',
        await sidebarGroup.evaluate(
          (element) => getComputedStyle(element).backgroundColor
        )
      )
      const clear = group.getByRole('button', { name: 'Clear search' })
      await expect(clear).toHaveCount(0)

      await search.fill('pro')
      await search.blur()
      await expect(clear).toBeVisible()
      expect(
        await clear.evaluate((button) => {
          const icon = button.querySelector('svg')!
          const probe = document.createElement('span')
          probe.style.color = 'var(--muted-foreground)'
          button.parentElement!.append(probe)
          const matches =
            getComputedStyle(icon).color === getComputedStyle(probe).color
          probe.remove()
          return matches
        })
      ).toBe(true)
      await clear.click()
      await expect(search).toHaveValue('')
      await expect(search).toBeFocused()
      await expect(clear).toHaveCount(0)

      await search.fill('other')
      await search.press('Escape')
      await expect(search).toHaveValue('')
      await expect(clear).toHaveCount(0)
    }
  })
}

test('settings search opens a matching row and restores it from the URL', async ({
  page
}, testInfo) => {
  await page.addInitScript(() => {
    const animate = Element.prototype.animate
    Element.prototype.animate = function (keyframes, options) {
      const animation = animate.call(this, keyframes, options)
      if (
        this.hasAttribute('data-setting-label') &&
        typeof options === 'object'
      ) {
        this.setAttribute('data-test-search-flash', 'started')
        animation.addEventListener('finish', () => {
          this.setAttribute('data-test-search-flash', 'finished')
        })
      }
      return animation
    }
  })
  await page.setViewportSize({ width: 1000, height: 550 })
  await page.goto('/__test/settings?settings-search&locale=en')
  const search = page.getByTestId(TEST_IDS.settings.search)
  await search.fill('custom instructions')
  await expect(
    page.getByRole('button', { name: 'Custom instructions Personality' })
  ).toBeVisible()
  await search.press('Enter')

  const target = page.getByRole('group', {
    name: 'Custom instructions',
    exact: true
  })
  await expect(target).toBeFocused()
  await expect(target).toBeInViewport()
  await expect(target).toHaveAttribute('data-test-search-flash', 'finished')
  await expect(page).toHaveURL(
    /tab=personality&setting=personality\.customInstructions\.label/u
  )
  await page.screenshot({
    path: testInfo.outputPath('settings-search.png'),
    animations: 'disabled'
  })

  await page.reload()
  await expect(target).toBeFocused()
  await expect(target).toBeInViewport()
  await expect(target).not.toHaveAttribute('data-test-search-flash')
  await search.fill('no such setting')
  await expect(page.getByRole('status')).toHaveText('No matching settings')
  await search.press('Escape')
  await expect(search).toHaveValue('')
  await page.getByRole('button', { name: 'General', exact: true }).click()
  await expect(page).not.toHaveURL(/setting=/u)
})

test('setting results use the current locale', async ({ page }) => {
  await page.goto(
    '/__test/settings?settings-search&tab=personality&locale=zh-Hans'
  )
  await page.getByTestId(TEST_IDS.settings.search).fill('色调')
  await page.getByRole('button', { name: /色调/u }).click()
  await expect(
    page.getByRole('group', { name: '色调', exact: true })
  ).toBeFocused()
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get('tab') === 'general' &&
      url.searchParams.get('setting') === 'general.colorTone.label'
  )
})

test('desktop settings search finds a single keyboard shortcut', async ({
  page
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'electron', {
      value: {
        ipcRenderer: {
          invoke: () => Promise.resolve(false),
          on: () => {},
          removeListener: () => {}
        }
      }
    })
  })
  await page.route(
    '**/__test/settings?settings-search&locale=en',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({
        response,
        body: (await response.text()).replace(' data-actovia-client="web"', '')
      })
    }
  )
  await page.goto('/__test/settings?settings-search&locale=en')
  const search = page.getByTestId(TEST_IDS.settings.search)
  await search.fill('find in page')
  await page
    .getByRole('button', { name: 'Find in page Keyboard Shortcuts' })
    .click()
  await expect(
    page.getByRole('group', { name: 'Find in page', exact: true })
  ).toBeFocused()
})
