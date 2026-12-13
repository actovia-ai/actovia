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
