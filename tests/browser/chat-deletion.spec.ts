import { expect, test } from '@playwright/test'

test('chat deletion defaults to preserving memories and can discard linked entries', async ({
  page
}) => {
  const paths: string[] = []
  await page.route('**/api/v1/chat/*/linked-memories', (route) =>
    route.fulfill({
      json: [{ id: 'memory-1', key: 'Trip planning', shared: true }]
    })
  )
  await page.route(
    '**/api/v1/chat/00000000-0000-4000-8000-000000000001*',
    async (route) => {
      if (route.request().method() !== 'DELETE') return route.fallback()
      paths.push(new URL(route.request().url()).search)
      await route.fulfill({ json: { success: true, data: null } })
    }
  )
  await page.goto('/__test/settings?chat-deletion')
  await page.getByRole('button', { name: 'Delete trip chat' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog.getByText('Linked memories (1)')).toBeVisible()
  await expect(
    dialog.getByRole('radio', { name: 'Keep memories' })
  ).toBeChecked()
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect.poll(() => paths).toEqual([''])
  await page.getByRole('button', { name: 'Delete trip chat' }).click()
  await expect(
    dialog.getByRole('radio', { name: 'Keep memories' })
  ).toBeChecked()
  await dialog.getByRole('radio', { name: 'Delete linked memories' }).click()
  await expect(dialog.getByText(/also linked to other chats/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect.poll(() => paths).toEqual(['', '?deleteMemories=true'])
})
