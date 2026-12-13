import { expect, test } from '@playwright/test'

import { TEST_IDS } from '../../packages/shared/src/constants/test-ids'

test('loads the bundled Noto Sans SC font for Latin and Chinese', async ({
  page
}) => {
  await page.goto('/__test/settings?reading')
  const font = await page.evaluate(async () => {
    const loadedFaces = await document.fonts.load(
      '400 14px "Noto Sans SC Variable"',
      'Actovia 中文'
    )
    return {
      family: getComputedStyle(document.body).fontFamily,
      loadedFamilies: loadedFaces.map((face) => face.family)
    }
  })

  expect(font.family).toContain('"Noto Sans SC Variable"')
  expect(font.loadedFamilies).toContain('Noto Sans SC Variable')
})

test('renders a visible space after half-width punctuation in chat prose', async ({
  page
}) => {
  await page.goto('/__test/settings?reading')
  const paragraph = page.getByText(/content in focus, with a clear rhythm/u)
  await expect(paragraph).toBeVisible()
  const width = await paragraph.evaluate(async (element) => {
    await document.fonts.ready
    const node = [...element.childNodes].find((child) =>
      child.textContent?.includes('focus, with')
    )
    if (!node) return 0
    const offset = node.textContent!.indexOf('focus, with') + 'focus,'.length
    const range = document.createRange()
    range.setStart(node, offset)
    range.setEnd(node, offset + 1)
    return range.getBoundingClientRect().width
  })
  expect(width).toBeGreaterThan(2)
})

test('desktop controls suppress selection while editable fields and chat text stay selectable', async ({
  page
}) => {
  const selection = () => page.evaluate(() => window.getSelection()?.toString())

  await page.goto('/__test/settings?tab=personality')
  const heading = page.getByRole('heading', { name: 'Style', exact: true })
  const doubleClick = { position: { x: 15, y: 8 } }
  await heading.dblclick(doubleClick)
  await expect.poll(selection).toMatch(/^style$/i)

  await page.evaluate(() => {
    document.documentElement.dataset.actoviaClient = 'desktop'
    window.getSelection()?.removeAllRanges()
  })
  await expect(heading).toHaveCSS('user-select', 'none')
  await heading.dblclick(doubleClick)
  await expect.poll(selection).toBe('')

  await page.goto('/__test/settings?color-tone')
  await page.evaluate(() => {
    document.documentElement.dataset.actoviaClient = 'desktop'
  })
  const search = page.getByTestId(TEST_IDS.settings.search)
  await search.fill('Personality')
  await search.press('ControlOrMeta+a')
  expect(await search.evaluate((el: HTMLInputElement) => el.selectionEnd)).toBe(
    'Personality'.length
  )
  expect(
    await search.evaluate((el: HTMLInputElement) => el.selectionStart)
  ).toBe(0)

  const composer = page.getByTestId(TEST_IDS.composer.textarea)
  await composer.fill('Editable draft')
  await composer.press('ControlOrMeta+a')
  expect(
    await composer.evaluate((el: HTMLTextAreaElement) => el.selectionStart)
  ).toBe(0)
  expect(
    await composer.evaluate((el: HTMLTextAreaElement) => el.selectionEnd)
  ).toBe('Editable draft'.length)

  await page.goto('/__test/settings?reading')
  await page.evaluate(() => {
    document.documentElement.dataset.actoviaClient = 'desktop'
  })
  await page
    .getByText('正文使用 Noto Sans SC。', { exact: false })
    .first()
    .click({ clickCount: 3, position: { x: 24, y: 12 } })
  await expect.poll(selection).toContain('正文使用 Noto Sans SC。')
  await page
    .getByText('参考这份修改，帮我检查代码变更和排版。')
    .click({ clickCount: 3 })
  await expect.poll(selection).toContain('参考这份修改')
  await page
    .locator('pre code')
    .filter({ hasText: 'const configuration' })
    .first()
    .click({ clickCount: 3, position: { x: 25, y: 8 } })
  await expect.poll(selection).toContain('const configuration')
})

for (const theme of ['light', 'dark']) {
  test(`chat reading and file diffs remain readable in ${theme}`, async ({
    page,
    context
  }, testInfo) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(
      (value) => localStorage.setItem('vite-ui-theme', value),
      theme
    )
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.setViewportSize({ width: 1100, height: 1150 })
    await page.goto('/__test/settings?reading')
    const article = page.locator('[data-reading-example] > .markdown')
    await expect(article).toBeVisible()
    await expect(article).toHaveCSS('font-size', '14px')
    await expect(article).toHaveCSS('line-height', '25.2px')
    await expect(article.locator('p').first()).toHaveCSS('font-weight', '400')
    await expect(article).toHaveCSS('width', '704px')
    const userBubble = page.locator('[data-reading-example] .bg-bubble').first()
    const groupBody = page
      .locator('[data-message-id="reading-pm"] .markdown')
      .first()
    for (const [width, fontSize] of [
      [1280, '14px'],
      [1439, '14px'],
      [1440, '16px']
    ] as const) {
      await page.setViewportSize({ width, height: 1150 })
      await expect(article).toHaveCSS('font-size', fontSize)
      await expect(userBubble).toHaveCSS('font-size', fontSize)
      await expect(groupBody).toHaveCSS('font-size', fontSize)
      const bubbleCap = await userBubble
        .locator(':scope > div')
        .first()
        .evaluate((el) => ({
          height: Number(getComputedStyle(el).maxHeight.replace(/px$/, '')),
          line: Number(getComputedStyle(el).lineHeight.replace(/px$/, ''))
        }))
      expect(bubbleCap.height).toBeCloseTo(10 * bubbleCap.line, 0)
    }
    const diff = page.locator('[data-slot="code-diff"]').first()
    await expect(diff.locator('figcaption')).toContainText(
      'pnpm-workspace.yaml'
    )
    await expect(diff.locator('[data-diff-line="added"]')).toContainText('15')
    await expect(diff.locator('[data-diff-line="removed"]')).toContainText('15')
    const patch = diff.getByRole('region', { name: 'pnpm-workspace.yaml' })
    await expect(
      patch.locator('[data-diff-line="added"] > span:first-child')
    ).toHaveText('15+')
    await expect(
      patch.locator('[data-diff-line="removed"] > span:first-child')
    ).toHaveText('15−')
    const endFade = () =>
      patch.evaluate((el) =>
        getComputedStyle(el).getPropertyValue('--scroll-fade-e').trim()
      )
    await expect.poll(endFade).toBe('0px')
    const groupDiff = page.locator(
      '[data-message-id="reading-pm"] [data-slot="code-diff"]'
    )
    await expect(groupDiff.locator('[data-diff-line="added"]')).toHaveCount(4)
    await expect(groupDiff.locator('figcaption')).toContainText('+4')
    await expect(groupDiff.locator('figcaption')).not.toContainText('−0')
    await expect(groupDiff.locator('code[data-numbered]')).toHaveCount(0)
    await expect(groupDiff.locator('pre')).toHaveCSS('font-weight', '400')
    await groupDiff.screenshot({
      path: testInfo.outputPath(`diff-fragment-${theme}.png`),
      animations: 'disabled'
    })
    await expect(page.locator('pre figure')).toHaveCount(0)
    await diff.getByRole('button', { name: 'Copy', exact: true }).click()
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain('@@ -14,3 +14,3 @@')
    await page.screenshot({
      path: testInfo.outputPath(`reading-${theme}.png`),
      fullPage: true,
      animations: 'disabled'
    })
    for (const width of [600, 320]) {
      await page.setViewportSize({ width, height: 1000 })
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      ).toBe(true)
      const codeScrolls = await article
        .locator('pre:not([aria-label]) > div')
        .last()
        .evaluate((el) => el.scrollWidth > el.clientWidth)
      expect(codeScrolls).toBe(true)
    }
    await page.screenshot({
      path: testInfo.outputPath(`reading-${theme}-narrow.png`),
      fullPage: true,
      animations: 'disabled'
    })
    await expect.poll(endFade).toBe('16px')
    await patch.press('ArrowRight')
    await expect
      .poll(() => patch.evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(0)
    await patch.evaluate((el) =>
      el.scrollTo({ left: el.scrollWidth, behavior: 'instant' })
    )
    await expect.poll(endFade).toBe('0px')
    await expect(
      diff.getByRole('button', { name: /cop(y|ied)/i })
    ).toBeVisible()
    await page.evaluate(
      () => (document.documentElement.style.fontSize = '200%')
    )
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    ).toBe(true)
    expect(errors).toEqual([])
  })
}
