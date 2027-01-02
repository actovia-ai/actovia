import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import type { Settings } from '@actovia/shared/schemas/settings-schema'
import {
  CircleIcon,
  GitBranchIcon,
  Rocket01Icon
} from '@hugeicons/core-free-icons'
import { expect, test } from '@playwright/test'

test('invalid markup stays behind an expandable unavailable notice', async ({
  page
}) => {
  await page.goto('/__test/settings?interactive-ui-invalid')
  const fallback = page.getByTestId(TEST_IDS.chat.interactiveUi.fallback)
  const toggle = page.getByTestId(TEST_IDS.chat.interactiveUi.fallbackToggle)

  await expect(fallback).toBeVisible()
  await expect(fallback).toContainText('Interactive card unavailable')
  await expect(toggle).toContainText('Show code')
  await expect(fallback.locator('pre')).toBeHidden()

  await toggle.click()
  await expect(toggle).toContainText('Hide code')
  await expect(fallback.locator('pre')).toContainText('tone="urgent"')

  await toggle.click()
  await expect(toggle).toContainText('Show code')
  await expect(fallback.locator('pre')).toBeHidden()
})

test('diagram label tones render with the semantic color', async ({ page }) => {
  await page.goto('/__test/settings?interactive-ui-label-tone')
  const diagram = page.getByRole('img', { name: 'Timeline' })
  const label = diagram.getByText('12:00')

  await expect(label).toBeVisible()
  await expect(label).toHaveClass(/text-emerald-700/u)
  await expect(
    page.getByTestId(TEST_IDS.chat.interactiveUi.fallback)
  ).toHaveCount(0)
})

test('a freely drawn SVG appears inline as a bounded image after its fence closes', async ({
  page
}, testInfo) => {
  await page.setViewportSize({ width: 320, height: 900 })
  const externalRequests: string[] = []
  await page.route('https://illustrations.example.test/**', async (route) => {
    externalRequests.push(route.request().url())
    await route.abort()
  })
  await page.goto('/__test/settings?inline-illustration')
  const illustration = page.getByTestId(
    TEST_IDS.chat.interactiveUi.illustration
  )
  await expect(illustration).toHaveCount(0)
  await expect(page.locator('pre')).toHaveCount(0)
  await page.getByRole('button', { name: 'Finish illustration' }).click()
  await expect(illustration).toHaveAccessibleName(
    '明治在活动区追逐光点的路线示意'
  )
  await expect(illustration).toHaveJSProperty('naturalWidth', 360)
  expect(
    await illustration.evaluate((image) => image.getBoundingClientRect().right)
  ).toBeLessThanOrEqual(320)
  await expect(page.locator('pre')).toContainText('Remote content example')
  expect(externalRequests).toEqual([])
  await illustration.screenshot({
    path: testInfo.outputPath('inline-illustration.png'),
    animations: 'disabled'
  })
})

test('Set-of-Mark switches diagram annotations and the legend together', async ({
  page
}, testInfo) => {
  await page.setViewportSize({ width: 320, height: 900 })
  await page.goto('/__test/settings?set-of-mark')
  const toggle = page.getByTestId(TEST_IDS.chat.interactiveUi.toggle)
  const diagram = page.getByRole('img', { name: 'Account form mockup' })
  const legend = page.getByText('e1 – username', { exact: false })
  await expect(toggle).toHaveRole('switch')
  await expect(toggle).toHaveAccessibleName('Show Ref')
  await expect(toggle).not.toBeChecked()
  await expect(diagram.getByText('Username')).toBeVisible()
  await expect(diagram.getByText('e1', { exact: true })).toHaveCount(0)
  await expect(legend).toHaveCount(0)
  const before = await diagram.boundingBox()
  await toggle.press('Space')
  await expect(toggle).toBeChecked()
  await expect(legend).toBeVisible()
  for (const ref of ['e1', 'e2', 'e3', 'e4']) {
    await expect(diagram.getByText(ref, { exact: true })).toBeVisible()
  }
  await expect(
    diagram.locator('rect[fill="none"][stroke="currentColor"]')
  ).toHaveCount(4)
  expect(await diagram.boundingBox()).toEqual(before)
  expect(
    await diagram.evaluate((svg) => svg.getBoundingClientRect().right)
  ).toBeLessThanOrEqual(320)
  await page.locator('[data-interactive="interactive-ui"]').screenshot({
    path: testInfo.outputPath('set-of-mark.png'),
    animations: 'disabled'
  })
  await toggle.press('Space')
  await expect(diagram.getByText('e1', { exact: true })).toHaveCount(0)
  await page.getByText('Show Ref', { exact: true }).click()
  await expect(toggle).toBeChecked()
  await page.getByRole('button', { name: 'Reset mockup' }).click()
  await expect(toggle).not.toBeChecked()
  await expect(legend).toHaveCount(0)
})

test('compact diagram nodes keep the subtitle on a complete line', async ({
  page
}) => {
  await page.goto('/__test/settings?set-of-mark&compact-labels')
  const diagram = page.getByRole('img', { name: 'Compact labels' })
  for (const label of ['Google 官方定制', 'An intentionally long label']) {
    const text = diagram.getByText(label)
    await expect(text).toBeVisible()
    await expect(text).toHaveAttribute('title', label)
    await expect(text).toHaveCSS('text-overflow', 'ellipsis')
    expect(await text.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
      label !== 'Google 官方定制'
    )
    expect(
      await text.evaluate((el) => {
        const node = el.closest('foreignObject')!.getBoundingClientRect()
        const line = el.getBoundingClientRect()
        return (
          line.bottom <= node.bottom &&
          line.height <= 16 &&
          el.scrollHeight <= el.clientHeight
        )
      })
    ).toBe(true)
  }
})

test('diagrams keep their logical size and semantic palette across app tones', async ({
  page
}, testInfo) => {
  await page.setViewportSize({ width: 1000, height: 900 })
  await page.goto('/__test/settings?set-of-mark')
  const ui = page.locator('[data-interactive="interactive-ui"]')
  const diagram = page.getByRole('img', { name: 'Account form mockup' })
  await expect(diagram).toBeVisible()
  const bounds = await diagram.boundingBox()
  expect(bounds?.width).toBeLessThanOrEqual(260)
  for (const theme of ['light', 'dark']) {
    const palette = async (tone: string) => {
      await page.evaluate(
        ({ theme, tone }) => {
          document.documentElement.classList.toggle('dark', theme === 'dark')
          document.documentElement.dataset.tone = tone
        },
        { theme, tone }
      )
      return ui.evaluate((element) => {
        const style = getComputedStyle(element)
        return [
          style.getPropertyValue('--primary'),
          style.getPropertyValue('--primary-ink'),
          style.getPropertyValue('--chart-1')
        ]
      })
    }
    const emerald = await palette('emerald')
    expect(await palette('pink')).toEqual(emerald)
    await ui.screenshot({
      path: testInfo.outputPath(`compact-diagram-${theme}.png`),
      animations: 'disabled'
    })
  }
})

test('a discrete input drives metrics across a composed card and its disclosure', async ({
  page
}) => {
  await page.goto('/__test/settings?interactive-composition')
  const select = page.getByTestId(TEST_IDS.chat.interactiveUi.select)
  const details = page.getByTestId(TEST_IDS.chat.interactiveUi.details)
  await expect(select).toHaveAccessibleName('Billing plan')
  await expect(page.getByText('$228.00')).toBeVisible()
  await expect(page.getByText('Monthly cost')).toBeHidden()
  await select.selectOption({ label: 'Team' })
  await expect(page.getByText('$588.00')).toBeVisible()
  await details.press('Enter')
  await expect(page.getByText('$49.00')).toBeVisible()
  await page.getByRole('button', { name: 'Reset plan' }).click()
  await expect(page.getByText('$19.00')).toBeVisible()
  await expect(select).toHaveValue('19')
})

for (const theme of ['light', 'dark']) {
  test(`Interactive UI streams, keeps local state and fits the chat in ${theme}`, async ({
    page
  }, testInfo) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(
      (value) => localStorage.setItem('vite-ui-theme', value),
      theme
    )
    await page.setViewportSize({ width: 1150, height: 900 })
    const requestedImages: string[] = []
    await page.route('https://illustrations.example.test/**', async (route) => {
      requestedImages.push(new URL(route.request().url()).pathname)
      await route.fulfill({
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jV/0AAAAASUVORK5CYII=',
          'base64'
        )
      })
    })
    await page.goto('/__test/settings?interactive-ui')
    const blocks = page.getByTestId(TEST_IDS.chat.interactiveUi.block)
    const choice = page.getByTestId(TEST_IDS.chat.interactiveUi.choice)
    await expect(blocks).toHaveCount(1)
    await expect(blocks.first().getByText('Ueno')).toBeVisible()
    await expect(
      blocks.first().getByRole('link', { name: 'Transit Guide' })
    ).toBeVisible()
    await expect(page.getByRole('meter')).toHaveCount(0)
    await expect(page.locator('pre')).toHaveCount(0)
    const express = choice.getByRole('button', { name: 'Express' })
    await express.press('Enter')
    await expect(express).toHaveAttribute('aria-pressed', 'true')
    await expect(choice.getByRole('status')).toContainText('Correct.')

    const advance = page.getByRole('button', { name: 'Advance stream' })
    await advance.click()
    await expect(
      page.getByRole('meter', { name: 'Connection convenience' })
    ).toHaveAttribute('value', '8.5')
    await expect(choice.getByRole('status')).toContainText('Correct.')
    await expect(blocks.first().getByText('45 min')).toBeVisible()
    await expect(blocks.first().getByText('Check the last train')).toBeVisible()
    await expect(page.locator('pre')).toHaveCount(0)
    await advance.click()
    await expect(blocks).toHaveCount(2)
    await expect(blocks.nth(1).getByText('Asakusa')).toBeVisible()
    await expect(blocks.nth(1).locator('img')).toHaveCount(0)
    await expect(page.locator('pre')).toContainText('Unknown protocol')
    await expect(choice.getByRole('status')).toContainText('Correct.')
    expect(requestedImages).toEqual(['/ueno.png'])

    await blocks.first().screenshot({
      path: testInfo.outputPath(`interactive-ui-${theme}.png`),
      animations: 'disabled'
    })
    await page.setViewportSize({ width: 320, height: 1000 })
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
      )
      .toBe(true)
    await blocks.first().screenshot({
      path: testInfo.outputPath(`interactive-ui-${theme}-narrow.png`),
      animations: 'disabled'
    })
    expect(errors).toEqual([])
  })
}

test('composable UI updates a calculator and preserves inputs as charts arrive', async ({
  page
}, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('vite-ui-theme', 'light'))
  await page.goto('/__test/settings?interactive-ui')
  const advance = page.getByRole('button', { name: 'Advance stream' })
  for (let i = 0; i < 3; i++) await advance.click()
  const input = page.getByRole('slider', { name: 'Monthly input' })
  const range = page.locator('[data-slot="slider"]').filter({ has: input })
  await expect(range.locator('[data-slot="slider-thumb"]')).toHaveCount(1)
  await expect(range.locator('[data-slot="slider-track"]')).toBeVisible()
  await expect(input).toHaveAttribute('aria-valuetext', '160M')
  await expect(page.getByText('$95.84', { exact: true })).toBeVisible()
  await input.press('ArrowRight')
  await expect(range.locator('[data-slot="slider-thumb"]')).toHaveCSS(
    'outline-style',
    'solid'
  )
  await expect(input).toHaveAttribute('aria-valuetext', '170M')
  await expect(page.getByText('$98.08', { exact: true })).toBeVisible()
  await advance.click()
  await expect(input).toHaveAttribute('aria-valuetext', '170M')
  await expect(page.getByText('$98.08', { exact: true })).toBeVisible()
  const bar = page.getByRole('figure', { name: 'Tokens per second' })
  await expect(bar.getByText('2,200 t/s')).toBeVisible()
  await expect(bar.locator('.recharts-bar-rectangle')).toHaveCount(2)
  const change = page.getByRole('figure', { name: 'Week-over-week change' })
  const groupedBars = change.locator('.recharts-bar-rectangle path')
  await expect(groupedBars).toHaveCount(3)
  const fills = await groupedBars.evaluateAll((bars) =>
    bars.map((bar) => getComputedStyle(bar).fill)
  )
  expect(new Set(fills).size).toBe(2)
  await expect(change.getByText('-2%', { exact: true })).toBeVisible()
  const scenarios = page.getByRole('figure', { name: 'Usage scenarios' })
  await expect(scenarios.locator('.recharts-line-curve')).toHaveCount(2)
  await expect(scenarios.getByText('190M', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('figure', { name: 'Three samples' })
  ).toBeVisible()
  await expect(
    page.getByRole('img', { name: 'Core connects to renderers' })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(page.getByText('$95.84', { exact: true })).toBeVisible()
  await expect(scenarios.getByText('180M', { exact: true })).toBeVisible()
  const canvas = page.locator('[data-interactive="interactive-ui"]').last()
  await canvas.screenshot({
    path: testInfo.outputPath('interactive-markup.png')
  })
  await page.setViewportSize({ width: 320, height: 1000 })
  await expect
    .poll(() => canvas.evaluate((node) => node.scrollWidth <= node.clientWidth))
    .toBe(true)
  await canvas.screenshot({
    path: testInfo.outputPath('interactive-markup-narrow.png')
  })
  await page.locator('html').evaluate((root) => {
    root.classList.remove('light')
    root.classList.add('dark')
    root.dataset.tone = 'emerald'
  })
  await page.setViewportSize({ width: 1150, height: 900 })
  const calculator = page.locator('[data-slot="card"]').filter({ has: input })
  await calculator.screenshot({
    path: testInfo.outputPath('interactive-calculator-dark.png')
  })
})

test('combines search media, icons and inline SVG in flexible layouts', async ({
  page
}, testInfo) => {
  const requests: string[] = []
  await page.route('https://illustrations.example.test/**', async (route) => {
    requests.push(new URL(route.request().url()).pathname)
    const portrait = route.request().url().endsWith('/portrait-fallback.png')
    const width = portrait ? 110 : 160
    const height = portrait ? 160 : 110
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#708a94"/><circle cx="80" cy="55" r="24" fill="#ffffff"/></svg>`
    })
  })
  await page.setViewportSize({ width: 970, height: 900 })
  await page.goto('/__test/settings?interactive-ui')
  const advance = page.getByRole('button', { name: 'Advance stream' })
  for (let i = 0; i < 5; i++) await advance.click()
  const stationTitle = page.getByText('Arriving in Ueno')
  await expect(
    stationTitle.locator('..').locator('svg[aria-hidden="true"]')
  ).toBeVisible()
  await expect(
    page.getByRole('img', { name: 'Transfer information' })
  ).toHaveAttribute('width', '16')
  const diagram = page.getByRole('img', { name: 'Platform directions' })
  await expect(diagram.locator('path')).toHaveAttribute(
    'd',
    'M 10 10 L 60 10 L 60 40'
  )
  const labelBounds = diagram.locator('foreignObject')
  await expect(labelBounds).toContainText('Platform 4')
  await expect(labelBounds).toHaveAttribute('x', '42')
  await expect(labelBounds).toHaveAttribute('width', '96')
  const picture = page.getByRole('img', { name: 'Station entrance' })
  await expect(picture).toHaveAttribute(
    'src',
    'https://illustrations.example.test/station.png'
  )
  await expect(picture).toHaveCSS('object-fit', 'cover')
  const videoRow = page
    .locator('[data-ui-layout="row"]')
    .filter({ hasText: 'See the transfer on foot' })
  const preview = videoRow.getByRole('link', { name: 'Station walking tour' })
  await expect(preview).toHaveAttribute(
    'href',
    'https://video.example.test/watch'
  )
  // Images and videos with the same horizontal orientation have the same
  // compact dimensions. Metadata and decoded thumbnails both drive portrait tiles.
  const imageFrame = picture.locator('xpath=ancestor::a[1]')
  const videoFrame = preview.locator(':scope > div').first()
  await expect(imageFrame).toHaveCSS('aspect-ratio', '4 / 3')
  await expect(videoFrame).toHaveCSS('aspect-ratio', '4 / 3')
  const imageBox = await imageFrame.boundingBox()
  const videoBox = await videoFrame.boundingBox()
  expect(imageBox?.width).toBeCloseTo(videoBox!.width, 1)
  expect(imageBox?.height).toBeCloseTo(videoBox!.height, 1)
  for (const alt of ['Tall station sign', 'Portrait without metadata']) {
    const frame = page
      .getByRole('img', { name: alt })
      .locator('xpath=ancestor::a[1]')
    await expect(frame).toHaveCSS('aspect-ratio', '3 / 4')
    const box = await frame.boundingBox()
    expect(box!.height).toBeGreaterThan(box!.width)
    expect(box!.width).toBeLessThan(imageBox!.width)
  }
  await expect(preview).toHaveText('3:15')
  await preview.focus()
  await expect(preview).toBeFocused()
  await expect(
    page.getByText('Station walking tour', { exact: true })
  ).toHaveCount(1)
  await expect(
    page.getByText('Transit Guide Video', { exact: true })
  ).toHaveCount(1)
  await expect.poll(() => requests).toContain('/video.png')
  await expect(
    page.getByRole('img', { name: 'Image from an earlier run' })
  ).toHaveCount(0)
  expect(requests).not.toContain('/prior-run.png')
  await page
    .locator('[data-interactive="interactive-ui"]')
    .screenshot({ path: testInfo.outputPath('interactive-ui-media.png') })
  await page.setViewportSize({ width: 320, height: 920 })
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
    )
    .toBe(true)
})

test('a grammar quiz grades only after submit and can be retried', async ({
  page
}, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('vite-ui-theme', 'dark'))
  await page.setViewportSize({ width: 390, height: 850 })
  await page.goto('/__test/settings?interactive-ui')
  const advance = page.getByRole('button', { name: 'Advance stream' })
  for (let i = 0; i < 6; i++) await advance.click()
  const quiz = page.getByRole('form', { name: '自動詞と他動詞' })
  const submit = quiz.getByRole('button', { name: '提交答案' })
  await expect(
    quiz.getByRole('group', { name: '1. 我打开了灯。', exact: true })
  ).toBeVisible()
  const explanation = quiz.getByText('门自己打开，用自动词「開く」，主语用が。')
  await expect(submit).toBeDisabled()
  await expect(explanation).toHaveCount(0)
  const firstOption = quiz.getByRole('radio', { name: '電気がつきました。' })
  const secondOption = quiz.getByRole('radio', { name: '電気をつけました。' })
  await expect(firstOption).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(firstOption).toBeEnabled()
  await firstOption.press('ArrowRight')
  await expect(secondOption).toBeChecked()
  await expect(secondOption).toBeFocused()
  await expect(secondOption).toHaveCSS('outline-style', 'solid')
  await expect(
    secondOption.locator('[data-slot="radio-group-indicator"]')
  ).toBeVisible()
  await quiz.screenshot({ path: testInfo.outputPath('quiz-dark.png') })
  await expect(submit).toBeDisabled()
  await quiz.getByText('ドアを開けました。', { exact: true }).click()
  await expect(
    quiz.getByRole('radio', { name: 'ドアを開けました。' })
  ).toBeChecked()
  await expect(quiz.getByText('已完成 2/2')).toBeVisible()
  await submit.click()
  await expect(firstOption).toBeDisabled()
  await expect(quiz.getByRole('status')).toHaveText('答对 1/2')
  await expect(explanation).toBeVisible()
  await expect(quiz.getByText('再看看', { exact: true })).toBeVisible()
  await quiz.getByRole('button', { name: '再练一次' }).click()
  await expect(quiz.locator('input:checked')).toHaveCount(0)
  await expect(quiz.getByRole('status')).toBeEmpty()
  await expect(submit).toBeDisabled()
})

test('the enabled quiz submit uses the fixed blue palette in light mode', async ({
  page
}, testInfo) => {
  await page.addInitScript(() => {
    localStorage.setItem('vite-ui-theme', 'light')
  })
  await page.goto('/__test/settings?interactive-ui')
  await page.locator('html').evaluate((root) => {
    root.dataset.tone = 'emerald'
  })
  const advance = page.getByRole('button', { name: 'Advance stream' })
  for (let i = 0; i < 6; i++) await advance.click()
  const quiz = page.getByRole('form', { name: '自動詞と他動詞' })
  await quiz.getByRole('radio', { name: '電気をつけました。' }).check()
  await quiz.getByRole('radio', { name: 'ドアを開けました。' }).check()
  const submit = quiz.getByRole('button', { name: '提交答案' })
  await expect(submit).toBeEnabled()
  await expect(submit).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(submit).toHaveCSS('background-color', 'oklch(0.49 0.17 258)')
  await quiz.screenshot({ path: testInfo.outputPath('quiz-light.png') })
})

test('the Interactive UI preference autosaves and survives reopening Settings', async ({
  page
}) => {
  let saved: Settings = {
    id: 'fixture',
    language: 'en',
    createdAt: '2026-12-03T00:00:00Z',
    updatedAt: '2026-12-03T00:00:00Z'
  }
  await page.route('**/api/v1/settings', async (route) => {
    if (route.request().method() === 'POST') {
      saved = { ...saved, ...route.request().postDataJSON() }
      await route.fulfill({ json: {} })
      return
    }
    await route.fulfill({ json: saved })
  })
  await page.goto('/__test/settings?tab=personality')
  const preference = page.getByTestId(TEST_IDS.settings.interactiveUiIntensity)
  await expect(preference).toHaveAccessibleName('Interactive UI')
  await expect(preference).toHaveAccessibleDescription(
    'How often replies include visual or interactive blocks.'
  )
  await expect(preference).toHaveText('Auto')

  for (const [label, value] of [
    ['More', 'more'],
    ['Less', 'less'],
    ['Off', 'off'],
    ['Auto', 'auto']
  ]) {
    await preference.click()
    await page.getByRole('option', { name: label, exact: true }).click()
    await expect.poll(() => saved.interactiveUIIntensity).toBe(value)
    await page.reload()
    await expect(preference).toHaveText(label)
  }
})

test('one reply can interleave separate blocks with prose or use prose alone', async ({
  page
}) => {
  await page.route('https://illustrations.example.test/**', (route) =>
    route.abort()
  )
  await page.goto('/__test/settings?interactive-ui')
  const advance = page.getByRole('button', { name: 'Advance stream' })
  for (let i = 0; i < 7; i++) await advance.click()

  const blocks = page.locator('[data-interactive="interactive-ui"]')
  await expect(blocks).toHaveCount(2)
  await expect(blocks.first().getByText('Arriving in Ueno')).toBeVisible()
  await expect(
    page.getByText('Try the grammar check next.', { exact: true })
  ).toBeVisible()
  const quiz = blocks.nth(1).getByRole('form', { name: '自動詞と他動詞' })
  await quiz.getByRole('radio', { name: '電気をつけました。' }).check()
  await quiz.getByRole('radio', { name: 'ドアが開きました。' }).check()
  await quiz.getByRole('button', { name: '提交答案' }).click()
  await expect(quiz.getByRole('status')).toHaveText('答对 2/2')
  await expect(blocks.first().getByText('Arriving in Ueno')).toBeVisible()

  await advance.click()
  await expect(blocks).toHaveCount(0)
  await expect(page.getByText('A short answer in plain text.')).toBeVisible()
})

test('V8 controls rank, filter and limit rows and update evidence together', async ({
  page
}, testInfo) => {
  await page.setViewportSize({ width: 1024, height: 900 })
  await page.goto('/__test/settings?interactive-data')
  const card = page.locator('[data-interactive="interactive-ui"]')
  const since = card.getByRole('combobox', { name: 'Time range' })
  const k = card.getByRole('combobox', { name: 'Top-K' })
  const evidence = (label: string) =>
    card.getByText(label, { exact: true }).locator('..')
  await expect(
    card.getByText('Project was renamed', { exact: true })
  ).toBeVisible()
  await expect(
    card.getByText('Selected the AI SDK', { exact: true })
  ).toHaveCount(0)
  await expect(evidence('Current project name')).toHaveText(
    'Current project nameRetrieved'
  )
  await expect(evidence('AI library')).toHaveText('AI libraryMissing')
  await k.selectOption('3')
  await expect(
    card.getByText('Selected the AI SDK', { exact: true })
  ).toBeVisible()
  await expect(
    card.getByText('Designed sandboxed artifacts', { exact: true })
  ).toBeVisible()
  await expect(evidence('AI library')).toHaveText('AI libraryRetrieved')
  await expect(evidence('Artifact architecture')).toHaveText(
    'Artifact architectureRetrieved'
  )
  await card.getByRole('radio', { name: 'Raw conversation' }).click()
  await k.selectOption('1')
  await expect(
    card.getByText('Unrelated recent update', { exact: true })
  ).toBeVisible()
  await expect(evidence('Current project name')).toHaveText(
    'Current project nameMissing'
  )
  await since.selectOption('0')
  await expect(card.getByText('Earlier draft', { exact: true })).toBeVisible()
  await card.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(k).toHaveValue('1')
  await expect(since).toHaveValue('20261017')
  await expect(
    card.getByRole('radio', { name: 'Fact-augmented' })
  ).toBeChecked()
  await expect(
    card.getByRole('progressbar', { name: 'Similarity' })
  ).toHaveAttribute('aria-valuenow', '0.98')
  await page.screenshot({
    path: testInfo.outputPath('retrieval-desktop.png'),
    animations: 'disabled'
  })
  await page.setViewportSize({ width: 390, height: 844 })
  expect(
    await card.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
  ).toBe(true)
  await page.screenshot({
    path: testInfo.outputPath('retrieval-narrow.png'),
    fullPage: true,
    animations: 'disabled'
  })
})

test('the full icon catalog resolves canonical and kebab-case names with a safe fallback', async ({
  page
}) => {
  await page.goto('/__test/settings?interactive-icons')
  const rocket = page.getByRole('img', { name: 'Rocket', exact: true })
  const alias = page.getByRole('img', { name: 'Rocket alias', exact: true })
  const branch = page.getByRole('img', { name: 'Branch', exact: true })
  await expect(rocket.locator('path').first()).toHaveAttribute(
    'd',
    Rocket01Icon[0][1].d as string
  )
  await expect(alias.locator('path').first()).toHaveAttribute(
    'd',
    Rocket01Icon[0][1].d as string
  )
  await expect(branch.locator('path').first()).toHaveAttribute(
    'd',
    GitBranchIcon[0][1].d as string
  )
  const unknown = page.getByRole('img', { name: 'Unknown', exact: true })
  const [tag, attrs] = CircleIcon[0]
  for (const key of ['d', 'cx', 'cy', 'r'] as const) {
    if (key in attrs)
      await expect(unknown.locator(tag).first()).toHaveAttribute(
        key,
        String(attrs[key as keyof typeof attrs])
      )
  }
})
