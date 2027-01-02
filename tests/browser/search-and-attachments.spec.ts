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
  const overlay = page.locator('[data-slot="dialog-overlay"]')
  await expect(overlay).toBeVisible()
  await expect(overlay).toHaveCSS('backdrop-filter', 'none')
  const input = dialog.getByRole('combobox')
  const clear = dialog.getByRole('button', { name: 'Clear search' })
  await expect(input).toBeFocused()
  await expect(clear).toHaveCount(0)
  await input.fill('regression')
  await expect(dialog.getByRole('option', { name: /Harbor/ })).toBeVisible()
  await clear.press('Enter')
  await expect(dialog).toBeVisible()
  await expect(input).toHaveValue('')
  await expect(input).toBeFocused()
  await expect(clear).toHaveCount(0)
  await expect(dialog.getByRole('option', { name: /Atlas/ })).toBeVisible()
  await input.fill('regression')
  await clear.click()
  await expect(input).toHaveValue('')
  await expect(input).toBeFocused()
  await input.fill('regression')
  await input.press('Escape')
  await expect(dialog).toBeHidden()
  await search.click()
  await expect(input).toHaveValue('')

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

test('only the active group animates its Ody avatar and reduced motion uses the still', async ({
  page
}) => {
  await page.goto('/__test/settings?search-and-attachments')
  const atlas = page.getByRole('button', { name: /Atlas/ })
  const harbor = page.getByRole('button', { name: /Harbor/ })
  const canvas = page.locator('[data-slot="ody-animated-avatar"]')
  const active = atlas.locator('canvas')
  await expect(canvas).toHaveCount(1)
  await expect(active).toBeVisible()
  await expect(active).toHaveAttribute('data-motion', 'idle')
  expect(
    await active.evaluate((element: HTMLCanvasElement) => {
      const pixels = element
        .getContext('2d')!
        .getImageData(0, 0, element.width, element.height).data
      return pixels.some((channel, index) => index % 4 === 3 && channel > 0)
    })
  ).toBe(true)
  const firstFrame = await active.evaluate((element: HTMLCanvasElement) =>
    element.toDataURL()
  )
  await expect
    .poll(() =>
      active.evaluate((element: HTMLCanvasElement) => element.toDataURL())
    )
    .not.toBe(firstFrame)
  await expect(harbor.locator('img')).toBeVisible()
  await harbor.click()
  await expect(atlas.locator('img')).toBeVisible()
  await expect(harbor.locator('canvas')).toBeVisible()
  await expect(canvas).toHaveCount(1)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(canvas).toHaveCount(0)
  await expect(harbor.locator('img')).toBeVisible()

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/__test/settings?search-and-attachments&working-ody')
  await expect(canvas).toBeVisible()
  await expect(canvas).toHaveAttribute('data-motion', 'working')
})

test('the account and its menu use 14px while the composer keeps a soft shadow', async ({
  page
}) => {
  await page.goto('/__test/settings?search-and-attachments')
  const account = page.getByTestId(TEST_IDS.chatLayout.account)
  await expect(account).toHaveCSS('font-size', '14px')
  await account.click()
  await expect(page.getByTestId(TEST_IDS.chatLayout.accountSettings)).toHaveCSS(
    'font-size',
    '14px'
  )
  await page.keyboard.press('Escape')

  const composer = page.locator('[data-voice-beam]')
  await expect(composer).not.toHaveCSS('box-shadow', 'none')
  const shadow = await composer.evaluate((el) => getComputedStyle(el).boxShadow)
  await composer.locator('textarea').focus()
  await expect(composer).toHaveCSS('box-shadow', shadow)
})

test('New group shares the sidebar footer with Workforce and Dashboard', async ({
  page
}) => {
  await page.goto('/__test/settings?search-and-attachments')
  const actions = page
    .locator('[data-slot="sidebar-footer"] [data-slot="sidebar-menu"]')
    .first()
  await expect(actions.getByRole('button')).toHaveText([
    'New group',
    'Workforce',
    'Dashboard'
  ])
  const create = actions.getByTestId(TEST_IDS.philharmonic.newGroup)
  await expect(create).toHaveCSS('font-size', '13px')
  await create.click()
  await expect(page.locator('output')).toHaveText('new-group')
})

for (const theme of ['light', 'dark'] as const) {
  test(`settings search stays outlined and group search sits beside the workspace title in ${theme} mode`, async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme: theme })
    const transparent = 'rgba(0, 0, 0, 0)'
    await page.goto('/__test/settings?settings-search')
    const input = page.getByTestId(TEST_IDS.settings.search)
    await expect(input).toHaveCSS('font-size', '14px')
    await expect(page.getByTestId(TEST_IDS.settings.navItem).first()).toHaveCSS(
      'font-size',
      '14px'
    )
    const group = input.locator('xpath=..')
    await expect(group).toHaveCSS('border-width', '1px')
    await expect(group).not.toHaveCSS('border-color', transparent)
    const restingBorder = await group.evaluate(
      (el) => getComputedStyle(el).borderColor
    )
    await expect(group).not.toHaveCSS('background-color', transparent)
    await input.focus()
    await expect(input).toBeFocused()
    await expect(group).not.toHaveCSS('border-color', restingBorder)
    await expect(group).toHaveCSS('box-shadow', 'none')
    await input.blur()
    await expect(group).toHaveCSS('border-color', restingBorder)
    await input.fill('Cloudflare R2')
    await input.press('Enter')
    await expect(
      page.getByRole('heading', { name: 'Object Storage' })
    ).toBeVisible()

    await page.goto('/__test/settings?search-and-attachments')
    const search = page.getByRole('button', {
      name: /Search groups/,
      includeHidden: true
    })
    await expect(search).toBeVisible()
    const title = page.getByTestId(TEST_IDS.chatLayout.workspaceSwitcher)
    const heading = (await title.boundingBox())!
    const icon = (await search.boundingBox())!
    expect(icon.x).toBeGreaterThan(heading.x + heading.width)
    expect(icon.y + icon.height / 2).toBeCloseTo(
      heading.y + heading.height / 2,
      0
    )
    expect(icon.width).toBe(icon.height)
    await expect(search).toHaveAttribute('aria-expanded', 'false')
    await search.click()
    await expect(
      page.getByRole('dialog', { name: 'Search groups' })
    ).toBeVisible()
    await expect(search).toHaveAttribute('aria-expanded', 'true')
  })
}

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
