import { expect, test } from '@playwright/test'

import { TEST_IDS } from '../../packages/shared/src/constants/test-ids'

test('archiving a recurring schedule requires confirmation and can be restored', async ({
  page
}) => {
  const task = {
    title: 'Daily research',
    priority: 'medium',
    id: 'daily',
    cronExpression: '0 9 * * *',
    updatedAt: '2026-12-29T00:16:13Z',
    status: 'pending',
    input: {
      kind: 'chat-schedule',
      chatId: 'origin',
      endsAt: '2099-12-31T07:25:00Z'
    }
  }
  let updates = 0
  await page.route('**/philharmonic/tasks/*', (route) => {
    const url = route.request().url()
    if (route.request().method() === 'PATCH' && url.endsWith('/daily')) {
      updates += 1
      task.status = route.request().postDataJSON().status
      return route.fulfill({ json: task })
    }
    const list =
      task.status === 'pending'
        ? url.endsWith('/recurring')
        : url.endsWith('/archived')
    return route.fulfill({ json: list ? [task] : [] })
  })
  await page.goto('/__test/settings?scheduled')
  const card = page.getByTestId(TEST_IDS.schedule.taskCard)
  await expect(card).toContainText('ends')
  await card.getByRole('button', { name: 'Stop and archive' }).click()
  const dialog = page.getByTestId(TEST_IDS.schedule.archiveDialog)
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  expect(updates).toBe(0)
  await card.getByRole('button', { name: 'Stop and archive' }).click()
  await page.getByTestId(TEST_IDS.schedule.archiveConfirmButton).click()
  await expect(card).toHaveCount(0)
  await page.getByRole('tab', { name: 'Archived' }).click()
  await expect(card).toContainText('Daily research')
  await expect(card).toContainText('Cancelled')
  await expect(card.getByTestId(TEST_IDS.schedule.restoreButton)).toBeVisible()
  await card.getByTestId(TEST_IDS.schedule.restoreButton).click()
  await expect(card).toHaveCount(0)
  await page.getByRole('tab', { name: 'Recurring' }).click()
  await expect(card).toContainText('Daily research')
})

test('archive is accessible without active tasks and keeps links but no actions', async ({
  page
}) => {
  const base = {
    priority: 'medium',
    updatedAt: '2026-12-28T10:15:00Z',
    input: { kind: 'chat-schedule', chatId: 'origin' }
  }
  await page.route('**/philharmonic/tasks/*', (route) =>
    route.fulfill({
      json: route.request().url().endsWith('/archived')
        ? [
            { ...base, title: 'Daily brief', status: 'cancelled', id: '1' },
            {
              ...base,
              title: 'One-off review',
              status: 'completed',
              id: '2',
              input: null,
              conversationId: 'missing'
            }
          ]
        : []
    })
  )
  await page.setViewportSize({ width: 1000, height: 600 })
  await page.goto('/__test/settings?scheduled')
  await expect(page.getByTestId(TEST_IDS.schedule.example)).toHaveCount(3)
  await expect(
    page.getByTestId(TEST_IDS.schedule.example).last()
  ).toBeInViewport({ ratio: 0.99 })
  await expect(page.getByTestId(TEST_IDS.schedule.composer)).toBeInViewport({
    ratio: 0.99
  })
  await page.getByRole('tab', { name: 'Archived' }).click()
  const cards = page.getByTestId(TEST_IDS.schedule.taskCard)
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toContainText('Cancelled')
  await expect(
    cards.first().getByTestId(TEST_IDS.schedule.restoreButton)
  ).toBeVisible()
  await expect(cards.first().getByRole('link')).toHaveAttribute(
    'href',
    '/chat/origin'
  )
  await expect(cards.last()).toContainText('Completed')
  await expect(cards.last()).toContainText('Original conversation deleted')
  await expect(cards.last().getByRole('button')).toHaveCount(0)
})
