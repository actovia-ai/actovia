import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { expect, test, type Locator } from '@playwright/test'

import { contrastOf } from '../unit/helpers/color'

const tones = [
  'neutral',
  'emerald',
  'blue',
  'violet',
  'rose',
  'pink',
  'orange',
  'yellow'
]

function displayedColors(locator: Locator) {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element)
    const ctx = document.createElement('canvas').getContext('2d')!
    function srgb(color: string) {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 1, 1)
      return (
        '#' +
        Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3), (byte) =>
          byte.toString(16).padStart(2, '0')
        ).join('')
      )
    }
    const tone = element.ownerDocument.documentElement.dataset.tone ?? 'neutral'
    return {
      toneFill: srgb(style.getPropertyValue(`--tone-${tone}`).trim()),
      swatchFill: srgb(style.getPropertyValue(`--tone-swatch-${tone}`).trim()),
      fill: srgb(style.backgroundColor),
      ink: srgb(style.color),
      canvas: srgb(style.getPropertyValue('--background').trim()),
      selectedFill: srgb(style.getPropertyValue('--selected').trim()),
      hoverFill: srgb(style.getPropertyValue('--primary-hover').trim())
    }
  })
}

for (const theme of ['light', 'dark']) {
  test(`color tone keeps ${theme} surfaces and sidebar independent of the accent`, async ({
    page
  }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 960 })
    await page.addInitScript(
      (value) => localStorage.setItem('vite-ui-theme', value),
      theme
    )
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/__test/settings?color-tone')
    await expect(page.locator('html')).toHaveClass(theme)
    const card = page.locator('[data-slot="card"]').first()
    const active = page.getByTestId(TEST_IDS.settings.navItem).first()
    const idle = page.getByTestId(TEST_IDS.settings.navItem).nth(1)
    const primary = page.getByRole('button', { name: 'Save changes' })
    const bubble = page
      .locator('.bg-bubble')
      .filter({ hasText: 'Check these notes' })
    const groupBubble = page
      .locator('.bg-bubble')
      .filter({ hasText: 'Check the same notes' })
    const link = page.getByRole('button', { name: 'Learn more', exact: true })
    const dictate = page.getByRole('button', { name: 'Dictate', exact: true })
    const send = page.getByRole('button', { name: 'Send', exact: true })
    const draft = page.getByTestId(TEST_IDS.composer.textarea)
    await expect(card).toBeVisible()
    const surfaces = () =>
      page.evaluate(() => {
        const style = getComputedStyle(document.documentElement)
        return [
          '--background',
          '--card',
          '--popover',
          '--sidebar',
          '--foreground',
          '--muted',
          '--accent',
          '--border',
          '--chart-1'
        ].map((name) => style.getPropertyValue(name))
      })
    const baseline = await surfaces()
    const sidebar = page.locator('[data-slot="sidebar"]').first()
    const sidebarPalette = () =>
      sidebar.evaluate((element) => {
        const style = getComputedStyle(element)
        return [
          '--primary',
          '--primary-ink',
          '--selected',
          '--ring',
          '--sidebar-primary',
          '--sidebar-ring'
        ].map((name) => style.getPropertyValue(name))
      })
    const neutralSidebar = await sidebarPalette()
    let neutralBubbleInk = ''
    let neutralHover = ''
    let neutralSelection = ''
    const neutralGlyph =
      theme === 'light' ? 'oklch(0.985 0 0)' : 'oklch(0.205 0 0)'
    for (const tone of tones) {
      const swatch = page.getByTestId(`${TEST_IDS.settings.colorTone}-${tone}`)
      await swatch.click()
      await expect(page.locator('html')).toHaveAttribute('data-tone', tone)
      const glyphColor =
        tone === 'neutral' ? neutralGlyph : 'rgb(255, 255, 255)'
      await expect(primary).toHaveCSS('color', glyphColor)
      await expect(dictate.locator('svg')).toHaveCSS('color', glyphColor)
      await draft.fill('A draft')
      await expect(send.locator('svg')).toHaveCSS('color', glyphColor)
      await draft.clear()
      expect(await surfaces()).toEqual(baseline)
      expect(await sidebarPalette()).toEqual(neutralSidebar)
      await expect(swatch).toHaveAttribute('aria-pressed', 'true')
      const swatchColors = await displayedColors(swatch)
      expect(swatchColors.fill).toBe(swatchColors.swatchFill)
      await expect
        .poll(async () => (await displayedColors(primary)).fill)
        .toBe(swatchColors.toneFill)
      const action = await displayedColors(primary)
      expect(contrastOf(action.ink, action.fill)).toBeGreaterThanOrEqual(4.5)
      await primary.hover()
      await expect
        .poll(async () => (await displayedColors(primary)).fill)
        .toBe(action.hoverFill)
      const hoverAction = await displayedColors(primary)
      expect(
        contrastOf(hoverAction.ink, hoverAction.fill)
      ).toBeGreaterThanOrEqual(4.5)
      const message = await displayedColors(bubble)
      expect(await displayedColors(groupBubble)).toMatchObject({
        fill: message.fill,
        ink: message.ink
      })
      if (tone === 'neutral') neutralBubbleInk = message.ink
      else if (theme === 'light') {
        expect(message.ink).not.toBe(neutralBubbleInk)
        expect(new Set(message.ink.slice(1).match(/../g)).size).toBeGreaterThan(
          1
        )
      } else expect(message.ink).toBe(neutralBubbleInk)
      expect(
        (await displayedColors(bubble.locator('.markdown p').first())).ink
      ).toBe(message.ink)
      expect(contrastOf(message.ink, message.fill)).toBeGreaterThanOrEqual(4.5)
      expect(
        contrastOf(
          (await displayedColors(bubble.getByRole('link'))).ink,
          message.fill
        )
      ).toBeGreaterThanOrEqual(4.5)
      expect(
        contrastOf(
          (await displayedColors(bubble.locator('blockquote'))).ink,
          message.fill
        )
      ).toBeGreaterThanOrEqual(4.5)
      if (tone !== 'neutral') {
        expect(contrastOf(message.fill, message.canvas)).toBeGreaterThan(
          contrastOf(message.selectedFill, message.canvas)
        )
      }
      await idle.hover()
      // Wait for the actual transition rather than sampling its first frame.
      await page.waitForTimeout(200)
      const hover = await idle.evaluate(
        (element) => getComputedStyle(element).backgroundColor
      )
      if (tone === 'neutral') neutralHover = hover
      else expect(hover).toBe(neutralHover)
      const selected = await active.evaluate(
        (element) => getComputedStyle(element).backgroundColor
      )
      if (tone === 'neutral') neutralSelection = selected
      else expect(selected).toBe(neutralSelection)
      expect(
        await link.evaluate((element) => getComputedStyle(element).color)
      ).not.toBe('')
      if (['blue', 'emerald', 'pink', 'yellow'].includes(tone)) {
        await page.mouse.move(0, 0)
        await page
          .locator(':focus')
          .evaluateAll((elements) =>
            elements.forEach((element) => (element as HTMLElement).blur())
          )
        await page.screenshot({
          path: testInfo.outputPath(`color-tone-${tone}-${theme}.png`),
          animations: 'disabled'
        })
      }
    }
    // Links must use readable ink rather than the yellow button fill.
    const ink = await link.evaluate((element) => {
      const probe = document.createElement('span')
      probe.style.color = 'var(--primary-ink)'
      document.body.append(probe)
      const expected = getComputedStyle(probe).color
      probe.remove()
      return { actual: getComputedStyle(element).color, expected }
    })
    expect(ink.actual).toBe(ink.expected)
    expect(errors).toEqual([])
  })
}
