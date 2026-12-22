import { expect, test } from '@playwright/test'

import { TEST_IDS } from '../../packages/shared/src/constants/test-ids'

test('completed replies can continue the chat or request a schedule', async ({
  page
}) => {
  const prompt = page.getByTestId(TEST_IDS.chat.followUp.prompt)
  const schedule = page.getByTestId(TEST_IDS.chat.followUp.schedule)
  await page.goto('/__test/settings?chat-transcript')
  await expect(page.getByText('The two options fit your budget.')).toBeVisible()
  await expect(prompt).toHaveCount(0)
  await expect(schedule).toHaveCount(0)
  await page.getByRole('button', { name: 'Finish response' }).click()
  await prompt.press('Enter')
  await expect(page.locator('[data-user-msg-id="new-question"]')).toContainText(
    'Compare the options by cost'
  )
  await expect(prompt).toHaveCount(0)

  await page.reload()
  await page.getByRole('button', { name: 'Finish response' }).click()
  await schedule.click()
  await expect(page.locator('[data-user-msg-id="new-question"]')).toContainText(
    'Help me schedule this task: Check prices every Monday at 9 AM'
  )
  await expect(schedule).toHaveCount(0)

  await page.goto('/__test/settings?chat-transcript&confirm')
  await expect(page.getByText('Add to your calendar?')).toBeVisible()
  await expect(prompt).toHaveCount(0)
  await expect(schedule).toHaveCount(0)
})

test('the navigator reads logarithmically many row positions when scrolling a long transcript', async ({
  page
}) => {
  await page.goto('/__test/settings?chat-transcript&long')
  const rail = page.getByTestId(TEST_IDS.chatToc.rail)
  const scroll = page.locator('[data-chat-scroll]')
  await expect(
    rail.getByRole('button', { name: 'Question 140', exact: true })
  ).toHaveAttribute('aria-current', 'location')

  const measuredRows = await scroll.evaluate(async (container) => {
    const target = container.querySelector('[data-user-msg-id="question-75"]')!
    const top =
      container.scrollTop +
      target.getBoundingClientRect().top -
      container.getBoundingClientRect().top
    const getRect = Element.prototype.getBoundingClientRect
    let reads = 0
    Element.prototype.getBoundingClientRect = function () {
      if (this.hasAttribute('data-user-msg-id')) reads++
      return getRect.call(this)
    }
    try {
      container.scrollTo({ top, behavior: 'instant' })
      for (let frame = 0; frame < 3; frame++) {
        await new Promise(requestAnimationFrame)
      }
      return reads
    } finally {
      Element.prototype.getBoundingClientRect = getRect
    }
  })

  await expect(
    rail.getByRole('button', { name: 'Question 75', exact: true })
  ).toHaveAttribute('aria-current', 'location')
  expect(measuredRows).toBeGreaterThan(0)
  expect(measuredRows).toBeLessThanOrEqual(8)
  await expect(scroll.locator('[data-user-msg-id]')).toHaveCount(140)
  await page.getByRole('button', { name: 'Scroll to bottom' }).click()
  await expect(
    rail.getByRole('button', { name: 'Question 140', exact: true })
  ).toHaveAttribute('aria-current', 'location')
})

test('streamed interactive cards follow the end until the reader scrolls away', async ({
  page
}) => {
  await page.setViewportSize({ width: 970, height: 800 })
  await page.goto('/__test/settings?chat-transcript')
  const scroll = page.locator('[data-chat-scroll]')
  const grow = page.getByRole('button', { name: 'Grow streamed response' })
  const distance = () =>
    scroll.evaluate(
      (element) =>
        element.scrollHeight - element.scrollTop - element.clientHeight
    )
  await grow.click()
  const first = page
    .locator('[data-slot="card"]')
    .filter({ hasText: 'Streamed card 1' })
  await expect(first).toBeVisible()
  await expect(first).toHaveCSS('transition-property', 'opacity')
  await expect.poll(distance).toBeLessThanOrEqual(2)
  const original = await first.elementHandle()

  await grow.click()
  await expect(page.getByText('Streamed card 2', { exact: true })).toBeVisible()
  await expect.poll(distance).toBeLessThanOrEqual(2)
  expect(await original?.evaluate((element) => element.isConnected)).toBe(true)

  await scroll.evaluate((element) => {
    element.scrollTop = Math.max(0, element.scrollTop - 240)
  })
  await expect(
    page.getByRole('button', { name: 'Scroll to bottom' })
  ).toBeVisible()
  const readingOffset = await scroll.evaluate((element) => element.scrollTop)
  await grow.click()
  await expect(
    page.getByText('Streamed card 3', { exact: true })
  ).toBeAttached()
  await expect
    .poll(() => scroll.evaluate((element) => element.scrollTop))
    .toBeCloseTo(readingOffset, 0)

  await scroll.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await expect(
    page.getByRole('button', { name: 'Scroll to bottom' })
  ).toHaveCount(0)
  await grow.click()
  await expect(page.getByText('Streamed card 4', { exact: true })).toBeVisible()
  await expect.poll(distance).toBeLessThanOrEqual(2)
})

test('generated images keep the full prompt in the timeline and the zoom controls remain clickable', async ({
  page
}) => {
  await page.route(
    '**/api/v1/media/fixture-chat/lighthouse.png',
    async (route) => {
      await route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="360"><rect width="240" height="360" fill="#27647a"/><rect x="100" y="100" width="40" height="240" fill="#fff"/></svg>'
      })
    }
  )
  await page.setViewportSize({ width: 1000, height: 800 })
  await page.goto('/__test/settings?image-transcript')
  const prompt =
    'Paint a lighthouse by the sea. Keep every detail in the full prompt.'
  const toggle = page.getByTestId(TEST_IDS.chat.timelineToggle)
  const card = page.getByTestId(TEST_IDS.imageGeneration.card)
  await expect(card).toBeVisible()
  await expect(card.getByText('Image ready')).toHaveCount(0)
  await expect(card.getByText(prompt, { exact: true })).toHaveCount(0)
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  await expect(page.getByText(prompt, { exact: true })).toBeVisible()
  await expect(page.getByText('Image ready', { exact: true })).toBeVisible()
  await toggle.click()
  await expect(page.getByText(prompt, { exact: true })).toBeHidden()

  const drag = page.locator('header[data-window-drag]')
  await expect(drag).toHaveCSS('app-region', 'drag')
  const modal = page.locator('[data-rmiz-modal][open]')
  const generatedImage = card.locator('img')
  for (let iteration = 0; iteration < 3; iteration++) {
    await generatedImage.click()
    await expect(modal).toBeVisible()
    await expect(drag).toHaveCSS('app-region', 'no-drag')
    const close = modal.locator('[data-rmiz-btn-unzoom]')
    await expect(close).toHaveCSS('app-region', 'no-drag')
    await expect(modal.getByTestId(TEST_IDS.attachment.zoomDownload)).toHaveCSS(
      'app-region',
      'no-drag'
    )
    await close.click()
    await expect(modal).toHaveCount(0)
    await expect(drag).toHaveCSS('app-region', 'drag')
  }
})
