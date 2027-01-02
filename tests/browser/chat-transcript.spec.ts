import { expect, test } from '@playwright/test'

import { TEST_IDS } from '../../packages/shared/src/constants/test-ids'

test('a tall single page opens on real text and cannot scroll past the last reply', async ({
  page
}) => {
  const firstPage = Promise.withResolvers<void>()
  let requests = 0
  await page.route('**/chat/fixture-chat/page*', async (route) => {
    requests++
    await firstPage.promise
    const messages = Array.from({ length: 8 }, (_, i) => {
      const runId = `question-${i}`
      return [
        {
          id: runId,
          runId,
          role: 'user',
          content: `Question ${i}`,
          createdAt: i * 2
        },
        {
          id: `reply-${i}`,
          runId,
          role: 'assistant',
          content: [
            {
              type: 'text',
              text:
                '## 观测记录\n\n这是一段用于验证长对话滚动位置的正文。\n\n'.repeat(
                  58
                ) + `End of reply ${i}`
            }
          ],
          createdAt: i * 2 + 1
        }
      ]
    }).flat()
    await route.fulfill({
      json: {
        messages,
        hasOlder: false,
        olderCursor: null,
        sources: [],
        questions: []
      }
    })
  })
  await page.goto('/__test/settings?chat-transcript&history')
  await expect(page.locator('[data-slot="skeleton"]').first()).toBeVisible()
  // Out-of-flow content in a rich answer may extend past its layout box.
  await page.addStyleTag({
    content: `
    [data-chat-transcript] > :last-child { position: relative }
    [data-chat-transcript] > :last-child::after {
      position: absolute; top: 100%; height: 2400px; width: 1px;
      visibility: hidden; content: "";
    }
  `
  })
  firstPage.resolve()
  const scroll = page.locator('[data-chat-scroll]')
  const last = scroll.getByText('End of reply 7', { exact: true })
  await expect(last).toBeInViewport()
  expect(await scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(32768)
  await scroll.evaluate((el) => {
    el.scrollTop = 0
  })
  await expect(scroll.getByText('Question 0', { exact: true })).toBeInViewport()
  await page.getByRole('button', { name: 'Scroll to bottom' }).click()
  await expect(last).toBeInViewport()
  expect(requests).toBe(1)
})

test('a slow prepend keeps the latest scroll position even if the tail has grown', async ({
  page
}) => {
  const gate = Promise.withResolvers<void>()
  let requests = 0
  await page.route('**/chat/fixture-chat/page?*', async (route) => {
    requests++
    await gate.promise
    await route.fulfill({
      json: {
        hasOlder: false,
        olderCursor: null,
        questions: [],
        sources: [],
        messages: [
          {
            id: 'question-0',
            runId: 'question-0',
            role: 'user',
            content: 'Older question',
            createdAt: 0
          },
          {
            id: 'reply-0',
            runId: 'question-0',
            role: 'assistant',
            content: [{ type: 'text', text: 'History. '.repeat(200) }],
            createdAt: 1
          }
        ]
      }
    })
  })
  await page.goto('/__test/settings?chat-transcript&long&paging')
  const scroll = page.locator('[data-chat-scroll]')
  await expect
    .poll(() => scroll.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(2000)
  await scroll.evaluate((el) => {
    el.scrollTop = 540
  })
  await expect.poll(() => requests).toBe(1)
  // Wait for the delayed progress indicator. It must take no space.
  await expect(scroll.getByLabel('Loading earlier messages')).toBeAttached()
  const before = await scroll.evaluate((el) => {
    el.scrollTop = 250
    el.querySelector<HTMLElement>(
      '[data-chat-transcript]'
    )!.style.paddingBottom = '620px'
    return el
      .querySelector('[data-user-msg-id="question-3"]')!
      .getBoundingClientRect().top
  })
  gate.resolve()
  await expect(scroll.locator('[data-user-msg-id]')).toHaveCount(141)
  const after = await scroll
    .locator('[data-user-msg-id="question-3"]')
    .evaluate((row) => row.getBoundingClientRect().top)
  expect(Math.abs(after - before)).toBeLessThanOrEqual(1)
  expect(requests).toBe(1)
})

test('an outline jump can overtake a pending scroll request', async ({
  page
}) => {
  const slow = Promise.withResolvers<void>()
  const started = Promise.withResolvers<void>()
  await page.route('**/chat/fixture-chat/page?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    expect(query.get('metadata')).toBe('omit')
    if (!query.has('through')) {
      started.resolve()
      await slow.promise
    }
    await route.fulfill({
      json: {
        hasOlder: false,
        olderCursor: null,
        questions: [],
        sources: [],
        messages: [
          {
            id: 'question-0',
            runId: 'question-0',
            role: 'user',
            content: 'Older question',
            createdAt: 0
          }
        ]
      }
    })
  })
  await page.goto('/__test/settings?chat-transcript&long&paging')
  const scroll = page.locator('[data-chat-scroll]')
  await expect
    .poll(() => scroll.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(2000)
  await scroll.evaluate((el) => {
    el.scrollTop = 460
  })
  await started.promise
  const rail = page.getByTestId(TEST_IDS.chatToc.rail)
  await rail.hover()
  try {
    await rail.getByTestId(TEST_IDS.chatToc.entry).first().click()
    await expect(
      scroll.locator('[data-user-msg-id="question-0"]')
    ).toBeInViewport()
  } finally {
    slow.resolve()
  }
  await expect(scroll.locator('[data-user-msg-id]')).toHaveCount(141)
})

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

test('a long outline caps its dots and scrolls full-height rows independently', async ({
  page
}) => {
  await page.setViewportSize({ width: 960, height: 600 })
  await page.goto('/__test/settings?chat-transcript&long')
  const rail = page.getByTestId(TEST_IDS.chatToc.rail)
  const dots = rail.getByRole('button')
  await expect(dots).toHaveCount(12)
  await expect(dots.first()).toHaveAccessibleName('Question 1')
  await expect(dots.last()).toHaveAccessibleName('Question 140')
  await expect(dots.last()).toHaveAttribute('aria-current', 'location')
  const scroll = page.locator('[data-chat-scroll]')
  const before = await scroll.evaluate((el) => el.scrollTop)
  await rail.hover()
  const rows = rail.getByTestId(TEST_IDS.chatToc.entry)
  await expect(rows).toHaveCount(140)
  await expect(rows.last()).toBeInViewport({ ratio: 0.95 })
  await expect(rows.first()).not.toBeInViewport()
  expect(
    await rows.evaluateAll((items) =>
      items.every(
        (el) => el.clientHeight >= 28 && el.scrollHeight <= el.clientHeight
      )
    )
  ).toBe(true)
  // This question has no representative dot. It remains reachable in the list.
  const target = rows.nth(76)
  await target.scrollIntoViewIfNeeded()
  await expect(target).toBeInViewport({ ratio: 0.95 })
  expect(await scroll.evaluate((el) => el.scrollTop)).toBe(before)
  await target.click()
  await page.mouse.move(20, 20)
  await expect(rows).toHaveCount(0)
  await expect
    .poll(() =>
      scroll.evaluate((container) => {
        const row = container.querySelector('[data-user-msg-id="question-77"]')!
        return Math.abs(
          row.getBoundingClientRect().top -
            container.getBoundingClientRect().top -
            88
        )
      })
    )
    .toBeLessThanOrEqual(1)
  await expect(
    rail.getByRole('button', { name: 'Question 77', exact: true })
  ).toHaveAttribute('aria-current', 'location')
  await expect(dots).toHaveCount(12)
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
