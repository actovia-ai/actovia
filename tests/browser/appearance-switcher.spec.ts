import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { AiProviders } from '@actovia/shared/types/ai'
import { expect, test } from '@playwright/test'

test('appearance previews select, persist, follow the OS and support the keyboard', async ({
  page
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  const reveals: string[] = []
  await page.exposeFunction('recordThemeReveal', (name: string) => {
    reveals.push(name)
  })
  await page.addInitScript(() => {
    if (!localStorage.getItem('vite-ui-theme'))
      localStorage.setItem('vite-ui-theme', 'light')
    document.addEventListener('animationstart', (event) => {
      if (event.pseudoElement !== '::view-transition-new(root)') return
      const { recordThemeReveal } = window as Window &
        typeof globalThis & { recordThemeReveal: (name: string) => void }
      recordThemeReveal(event.animationName)
    })
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/__test/settings?color-tone')
  await page.getByTestId(`${TEST_IDS.settings.colorTone}-blue`).click()

  const light = page.getByRole('radio', { name: 'Light', exact: true })
  const dark = page.getByRole('radio', { name: 'Dark', exact: true })
  const system = page.getByRole('radio', { name: 'System', exact: true })
  await expect(light).toBeChecked()
  await page.getByTestId(`${TEST_IDS.settings.themeMode}-dark`).click()
  await expect(dark).toBeChecked()
  await expect(page.locator('html')).toHaveClass('dark')
  await expect.poll(() => reveals).toEqual(['theme-reveal-dark'])
  expect(await page.evaluate(() => localStorage.getItem('vite-ui-theme'))).toBe(
    'dark'
  )
  await page.mouse.move(0, 0)
  await page.screenshot({
    path: testInfo.outputPath('appearance-dark.png'),
    animations: 'disabled'
  })

  await page.emulateMedia({ colorScheme: 'dark' })
  await page.getByTestId(`${TEST_IDS.settings.themeMode}-system`).click()
  await expect(system).toBeChecked()
  await expect(page.locator('html')).toHaveClass('dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveClass('light')

  await system.focus()
  await system.press('ArrowRight')
  await expect(light).toBeChecked()
  await light.press('ArrowRight')
  await expect(dark).toBeChecked()
  await expect(page.locator('html')).toHaveClass('dark')

  // A fresh mount must adopt the saved mode rather than just changing the picture.
  await page.reload()
  await expect(dark).toBeChecked()
  await expect(page.locator('html')).toHaveClass('dark')
  await page.getByTestId(`${TEST_IDS.settings.themeMode}-light`).click()
  await expect
    .poll(() => reveals)
    .toEqual(['theme-reveal-dark', 'theme-reveal-light'])
  await page.getByTestId(`${TEST_IDS.settings.colorTone}-emerald`).click()
  await expect(page.locator('html')).toHaveClass('light')
  await page.mouse.move(0, 0)
  await page.screenshot({
    path: testInfo.outputPath('appearance-light.png'),
    animations: 'disabled'
  })
  await page.setViewportSize({ width: 980, height: 800 })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
  await expect(
    page.getByTestId(`${TEST_IDS.settings.themeMode}-dark`)
  ).toBeInViewport()
  expect(errors).toEqual([])
})

test('keyboard selection interrupts the current reveal', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('vite-ui-theme', 'light'))
  await page.goto('/__test/settings?color-tone')
  await page.addStyleTag({
    content:
      ':root[data-theme-transition]::view-transition-new(root) { animation-play-state: paused; }'
  })

  const root = page.locator('html')
  await page.getByTestId(`${TEST_IDS.settings.themeMode}-dark`).click()
  await expect(root).toHaveClass('dark')
  await expect(root).toHaveAttribute('data-theme-transition', 'dark')

  await page.getByRole('radio', { name: 'Dark' }).press('ArrowLeft')
  await expect(root).toHaveClass('light')
  await expect(root).not.toHaveAttribute('data-theme-transition')
  expect(await page.evaluate(() => localStorage.getItem('vite-ui-theme'))).toBe(
    'light'
  )
})

for (const reason of [
  'system reduced motion',
  'app reduced motion',
  'unsupported browser'
] as const) {
  test(`appearance switches immediately with ${reason}`, async ({ page }) => {
    if (reason === 'system reduced motion') {
      await page.emulateMedia({ reducedMotion: 'reduce' })
    }
    await page.addInitScript((fallback) => {
      localStorage.setItem('vite-ui-theme', 'light')
      if (fallback === 'app reduced motion') {
        localStorage.setItem('actovia-reduce-motion', 'true')
      }
      // Fail if this path tries to start a transition at all.
      Object.defineProperty(document, 'startViewTransition', {
        value:
          fallback === 'unsupported browser'
            ? undefined
            : () => {
                throw new Error('Unexpected theme transition')
              }
      })
    }, reason)
    await page.goto('/__test/settings?color-tone')
    await page.getByTestId(`${TEST_IDS.settings.themeMode}-dark`).click()
    await expect(page.locator('html')).toHaveClass('dark')
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked()
  })
}

test('settings uses compact macOS control dimensions and unfilled sidebar icons', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 1280, height: 820 })
  await page.goto('/__test/settings?settings-search&tab=general&locale=en')
  const toggle = page.getByRole('switch').first()
  await expect(toggle).toHaveCSS('width', '36px')
  await expect(toggle).toHaveCSS('height', '16px')
  await expect(toggle.locator('[data-slot="switch-thumb"]')).toHaveCSS(
    'width',
    '21px'
  )
  await expect(
    page.getByTestId(TEST_IDS.settings.navItem).first().locator(':scope > svg')
  ).toBeVisible()

  await page.goto('/__test/settings?settings-search&tab=ai-providers&locale=en')
  await expect(page.locator('[data-slot="select-trigger"]').first()).toHaveCSS(
    'height',
    '24px'
  )
  await expect(page.locator('[data-slot="tabs-list"]')).toHaveCSS(
    'height',
    '24px'
  )
  const keyInput = page.getByTestId(TEST_IDS.secrets.keyInput).first()
  const keyGroup = keyInput.locator('..')
  await expect(keyGroup).toHaveCSS('height', '28px')
  await expect(keyGroup).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(keyGroup).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
  await expect(keyInput).toHaveCSS('text-align', 'right')
  await keyInput.focus()
  await expect(keyInput).toBeFocused()
  await expect(keyGroup).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await keyInput.blur()
  const baseUrl = page.locator('input[name="providers.openaiBaseUrl"]')
  await expect(baseUrl).toHaveCSS('height', '28px')
  await expect(baseUrl).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(baseUrl).toHaveCSS('text-align', 'right')
  await baseUrl.focus()
  await expect(baseUrl).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await baseUrl.blur()
  await expect(
    page.getByTestId(TEST_IDS.providerModels.refreshButton)
  ).toHaveCSS('height', '28px')

  await page.setViewportSize({ width: 800, height: 820 })
  await expect(keyInput).toHaveCSS('text-align', 'start')
  await page.getByRole('tab', { name: 'Azure', exact: true }).click()
  await expect(
    page.getByTestId(TEST_IDS.secrets.keyInput).first()
  ).toHaveAttribute('placeholder', 'No key saved')
})

for (const theme of ['light', 'dark'] as const) {
  test(`settings single-line values use inline fields in ${theme} mode`, async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme: theme })
    await page.setViewportSize({ width: 1280, height: 820 })
    const fieldFill =
      theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(25, 25, 26)'
    for (const [tab, fields] of [
      [
        's3',
        [
          's3-endpoint-input',
          's3-region-input',
          's3-bucket-input',
          's3-accessKeyId-input',
          's3-secretAccessKey-input'
        ]
      ],
      ['knowledge-base', ['knowledge-base-url', 'knowledge-base-api-key']],
      ['personality', ['personality-nickname', 'personality-occupation']],
      ['builtin-tools', ['brave-search-api-key', 'google-search-api-key-input']]
    ] as const) {
      await page.goto(`/__test/settings?settings-search&tab=${tab}&locale=en`)
      if (tab === 's3') {
        await expect(page.locator('main')).toHaveCSS(
          'background-color',
          theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(30, 30, 32)'
        )
        await expect(page.locator('main [data-slot="card"]').first()).toHaveCSS(
          'background-color',
          theme === 'light' ? 'rgb(245, 245, 245)' : 'rgb(39, 39, 41)'
        )
      }
      for (const id of fields) {
        const input = page.locator(`#${id}`)
        const row = input.locator('xpath=ancestor::*[@data-settings-row][1]')
        const field = row
          .locator('[data-slot="input-group"], [data-slot="input"]')
          .first()
        await expect(input).toBeVisible()
        await expect(row).toHaveCSS('flex-direction', 'row')
        await expect(input).toHaveCSS('text-align', 'right')
        await expect(field).toHaveCSS('background-color', fieldFill)
        await expect(field).not.toHaveCSS(
          'border-top-color',
          'rgba(0, 0, 0, 0)'
        )
        const restingBorder = await field.evaluate(
          (element) => getComputedStyle(element).borderTopColor
        )
        const restingShadow = await field.evaluate(
          (element) => getComputedStyle(element).boxShadow
        )
        await input.hover()
        await expect(field).toHaveCSS('border-top-color', restingBorder)
        await input.click()
        await page.mouse.move(0, 0)
        await expect(input).toBeFocused()
        await expect(field).toHaveCSS('background-color', fieldFill)
        await expect(field).not.toHaveCSS('box-shadow', restingShadow)
        await expect(field).not.toHaveCSS('border-top-color', restingBorder)
        await input.blur()
        await expect(field).toHaveCSS('border-top-color', restingBorder)
        await expect(field).toHaveCSS('box-shadow', restingShadow)
        await expect(field).toHaveCSS('background-color', fieldFill)
      }
    }
    await page.setViewportSize({ width: 800, height: 820 })
    await page.goto('/__test/settings?settings-search&tab=s3&locale=en')
    const endpoint = page.locator('#s3-endpoint-input')
    await expect(endpoint).toHaveCSS('text-align', 'start')
    await expect(endpoint).toHaveCSS('background-color', fieldFill)
  })
}

for (const theme of ['light', 'dark']) {
  test(`provider in-use dot follows tab contrast in ${theme} mode`, async ({
    page
  }) => {
    await page.addInitScript(
      (value) => localStorage.setItem('vite-ui-theme', value),
      theme
    )
    await page.route('**/api/v1/settings', (route) =>
      route.fulfill({
        json: {
          language: 'en',
          colorTone: 'blue',
          providerConfig: { provider: AiProviders.OpenAiGpt, model: 'gpt-4o' }
        }
      })
    )
    await page.goto(
      '/__test/settings?settings-search&tab=ai-providers&locale=en'
    )
    const openai = page.getByRole('tab', { name: 'OpenAI In use' })
    const dot = openai.locator('[title="In use"]')
    await expect(openai).toHaveAttribute('aria-selected', 'true')
    await page.evaluate(() => {
      document.documentElement.dataset.tone = 'blue'
    })
    await expect(dot).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await page.getByRole('tab', { name: 'Azure', exact: true }).click()
    await expect(openai).toHaveAttribute('aria-selected', 'false')
    await expect(dot).toHaveCSS(
      'background-color',
      theme === 'light' ? 'rgb(0, 88, 189)' : 'rgb(130, 188, 255)'
    )
    await openai.click()
    await expect(dot).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  })
}
