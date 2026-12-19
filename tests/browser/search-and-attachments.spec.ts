import { resolve } from 'node:path'

import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { expect, test } from '@playwright/test'

test('group search uses a dialog and keeps the sidebar list visible', async ({
  page
}) => {
  await page.goto('/__test/settings?search-and-attachments')
  const search = page.getByRole('button', { name: /Search groups/ })
  await search.click()
  const dialog = page.getByRole('dialog', { name: 'Search groups' })
  const input = dialog.getByRole('combobox')
  await expect(input).toBeFocused()
  await input.fill('regression')
  await expect(dialog.getByRole('option', { name: /Harbor/ })).toBeVisible()
  await input.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(
    page.getByRole('status').filter({ hasText: 'harbor' })
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /Atlas/ })).toBeVisible()
  await search.click()
  await expect(input).toHaveValue('')
})

test('settings search has no focus ring', async ({ page }) => {
  await page.goto('/__test/settings?settings-search')
  const input = page.getByTestId(TEST_IDS.settings.search)
  await input.focus()
  await expect(input).toBeFocused()
  await expect(input.locator('xpath=..')).toHaveCSS('box-shadow', 'none')
  await input.fill('Cloudflare R2')
  await input.press('Enter')
  await expect(
    page.getByRole('heading', { name: 'Object Storage' })
  ).toBeVisible()
})

test('the chat picker stages documents and audio and submits them without an image type', async ({
  page
}) => {
  await page.goto('/__test/settings?search-and-attachments')
  const picker = page.locator('input[type=file]')
  await expect(picker).toHaveAttribute('accept', /application\/pdf/)
  await expect(picker).toHaveAttribute('accept', /video\/mp4/)
  await picker.setInputFiles([
    {
      name: 'report.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4')
    },
    { name: 'voice.wav', mimeType: 'audio/wav', buffer: Buffer.from('RIFF') },
    {
      name: 'notes.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('The plan is ready.')
    }
  ])
  await expect(page.getByText('report.pdf', { exact: true })).toBeVisible()
  await expect(page.getByText('voice.wav', { exact: true })).toBeVisible()
  await expect(page.getByText('notes.md', { exact: true })).toBeVisible()
  await picker.setInputFiles(resolve('tests/fixtures/chat/sample.webm'))
  await expect(page.getByText('sample.webm', { exact: true })).toBeVisible()

  const post = page.waitForRequest(
    (request) =>
      request.method() === 'POST' && request.url().endsWith('/api/v1/chat')
  )
  await page.route('**/api/v1/chat', (route) =>
    route.fulfill({ contentType: 'text/event-stream', body: '' })
  )
  await page.getByRole('button', { name: 'Send' }).click()
  const body = (await post).postDataJSON()
  expect(
    body.files.map(({ contentType }: { contentType: string }) => contentType)
  ).toEqual(['application/pdf', 'audio/wav'])
  expect(body.message.content.slice(0, 3)).toEqual([
    {
      type: 'text',
      file: { name: 'report.pdf', contentType: 'application/pdf' },
      text: ''
    },
    {
      type: 'text',
      file: { name: 'voice.wav', contentType: 'audio/wav' },
      text: ''
    },
    {
      type: 'text',
      file: { name: 'notes.md', contentType: 'text/markdown' },
      text: 'Attached file "notes.md"\nThe plan is ready.'
    }
  ])
  expect(body.message.content.slice(3)).toEqual([
    {
      type: 'text',
      file: { name: 'sample.webm', contentType: 'video/webm' },
      text: expect.stringContaining('Visual keyframes sampled')
    },
    ...Array.from({ length: 2 }, () => ({
      type: 'image',
      data: expect.stringMatching(/^data:image\/jpeg;base64,/),
      mimeType: 'image/jpeg'
    }))
  ])
})
