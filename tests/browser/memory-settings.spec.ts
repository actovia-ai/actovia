import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { expect, test } from '@playwright/test'

test('Open in Settings from chat opens Stored memories and preserves Back to app', async ({
  page
}) => {
  const memory = {
    id: 'languages',
    section: 'topic',
    key: 'Japanese Language & Culture',
    summary: 'Studying Japanese',
    details: [],
    isActive: true
  }
  await page.route('**/api/v1/memory', (route) =>
    route.fulfill({ json: [memory] })
  )
  await page.route('**/api/v1/memory/usage?chatId=chat-fixture', (route) =>
    route.fulfill({ json: { 'run-fixture': [memory] } })
  )
  await page.goto('/__test/settings?used-memories')
  const trigger = page.getByTestId(TEST_IDS.chat.usedMemories.trigger)
  await trigger.click()
  await page.getByTestId(TEST_IDS.chat.usedMemories.openSettings).click()

  const manager = page.getByRole('dialog', { name: 'Stored memories' })
  await expect(manager.getByText(memory.key, { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(manager).toHaveCount(0)
  await expect(page.getByTestId(TEST_IDS.memorySettings.manage)).toBeVisible()
  await page.getByRole('button', { name: 'Back to app' }).click()
  await expect(trigger).toBeVisible()
})

test('a new memory is saved only after explicit confirmation', async ({
  page
}) => {
  let saved: Record<string, unknown> | undefined
  const writes: unknown[] = []
  await page.route('**/api/v1/memory', (route) => {
    if (route.request().method() === 'POST') {
      const draft = route.request().postDataJSON()
      writes.push(draft)
      saved = { id: 'created', isActive: true, ...draft }
      return route.fulfill({ json: saved })
    }
    return route.fulfill({ json: saved ? [saved] : [] })
  })
  await page.goto('/__test/settings?settings-search&tab=memory')
  const manage = page.getByTestId(TEST_IDS.memorySettings.manage)
  const savedMemories = page.getByRole('dialog', { name: 'Stored memories' })
  const newMemory = page.getByTestId(TEST_IDS.memorySettings.new)
  const draft = page.getByRole('dialog', { name: 'New memory' })
  const title = draft.getByRole('textbox', { name: 'Title' })
  const save = draft.getByTestId(TEST_IDS.memorySettings.saveDraft)

  await manage.click()
  await newMemory.click()
  await expect(save).toBeDisabled()
  await draft.getByRole('button', { name: 'Close' }).click()
  await expect(draft).toHaveCount(0)

  await manage.click()
  await newMemory.click()
  await title.fill('Unsaved draft')
  await draft.getByRole('button', { name: 'Cancel' }).click()
  await expect(savedMemories.getByText('Unsaved draft')).toHaveCount(0)
  expect(writes).toEqual([])

  await newMemory.click()
  await expect(title).toHaveValue('')
  await title.fill('  Language practice  ')
  await draft
    .getByRole('textbox', { name: 'Summary' })
    .fill('  Weekly practice  ')
  await draft.getByRole('textbox', { name: 'Details' }).fill('- Read a chapter')
  await save.click()
  await expect(
    savedMemories.getByRole('textbox', { name: 'Title' })
  ).toHaveValue('Language practice')
  expect(writes).toEqual([
    {
      section: 'topic',
      key: 'Language practice',
      summary: 'Weekly practice',
      details: ['Read a chapter'],
      source: 'explicit'
    }
  ])
})

test('the visibility actions disable and restore a memory', async ({
  page
}) => {
  const memory = {
    id: 'practice',
    section: 'topic',
    key: 'Language practice',
    summary: 'Weekly practice',
    details: [],
    isActive: true
  }
  await page.route('**/api/v1/memory', (route) =>
    route.fulfill({ json: [memory] })
  )
  const writes: boolean[] = []
  await page.route('**/api/v1/memory/practice', (route) => {
    memory.isActive = route.request().postDataJSON().isActive
    writes.push(memory.isActive)
    return route.fulfill({ json: {} })
  })
  await page.goto('/__test/settings?settings-search&tab=memory')
  await page.getByTestId(TEST_IDS.memorySettings.manage).click()
  const toggle = page.getByTestId(TEST_IDS.memorySettings.toggle)
  await expect(toggle).toHaveAccessibleName('Disable')
  await toggle.focus()
  await toggle.press('Enter')
  await expect(toggle).toHaveAccessibleName('Restore')
  await expect(page.getByText('Disabled', { exact: false })).toBeVisible()
  await expect.poll(() => writes).toEqual([false])
  await toggle.focus()
  await toggle.press('Enter')
  await expect(toggle).toHaveAccessibleName('Disable')
  await expect.poll(() => writes).toEqual([false, true])
})

test('Memory composer grows with its draft and sends only after IME confirmation', async ({
  page
}) => {
  const submitted: unknown[] = []
  await page.route('**/api/v1/memory', (route) => route.fulfill({ json: [] }))
  await page.route('**/api/v1/memory/instruct', (route) => {
    submitted.push(route.request().postDataJSON())
    return route.fulfill({ json: { applied: 0 } })
  })
  await page.goto('/__test/settings?settings-search&tab=memory')

  const composer = page.getByTestId(TEST_IDS.memorySettings.composer)
  await expect(composer).toHaveCount(0)
  await page.getByTestId(TEST_IDS.memorySettings.manage).click()
  await expect(composer).toBeVisible()
  const height = () => composer.evaluate((element) => element.clientHeight)
  const singleLineHeight = await height()

  await composer.fill('需要自动折行的草稿'.repeat(16))
  expect(await height()).toBeGreaterThan(singleLineHeight)
  await composer.fill(Array.from({ length: 30 }, () => '多行草稿').join('\n'))
  expect(await height()).toBeGreaterThan(singleLineHeight)
  expect(
    await composer.evaluate(
      (element) => element.scrollHeight > element.clientHeight
    )
  ).toBe(true)

  await composer.fill('记住这件事')
  expect(await height()).toBe(singleLineHeight)
  await composer.press('Shift+Enter')
  await expect(composer).toHaveValue('记住这件事\n')
  await composer.pressSequentially('Actovia')

  await composer.dispatchEvent('compositionstart')
  await composer.dispatchEvent('keydown', { key: 'Enter' })
  await composer.dispatchEvent('compositionend')
  await composer.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await composer.dispatchEvent('keydown', { key: 'Enter', keyCode: 229 })
  await expect(composer).toHaveValue('记住这件事\nActovia')
  expect(submitted).toEqual([])

  await composer.press('Enter')
  await expect(composer).toHaveValue('')
  expect(submitted).toEqual([{ instruction: '记住这件事\nActovia' }])
  expect(await height()).toBe(singleLineHeight)
})

test('Stored memories scroll inside a dialog with the composer anchored below', async ({
  page
}) => {
  await page.route('**/api/v1/memory', (route) =>
    route.fulfill({
      json: Array.from({ length: 35 }, (_, index) => ({
        id: String(index + 1),
        section: 'topic',
        key: `Memory ${index + 1}`,
        summary: 'A saved detail',
        details: [],
        isActive: true
      }))
    })
  )
  await page.goto('/__test/settings?settings-search&tab=memory')
  const manage = page.getByTestId(TEST_IDS.memorySettings.manage)
  await manage.click()

  const dialog = page.getByRole('dialog', { name: 'Stored memories' })
  const composer = dialog.getByTestId(TEST_IDS.memorySettings.composer)
  const scrollArea = dialog.getByRole('region', { name: 'Stored memories' })
  const lastMemory = dialog.getByText('Memory 35', { exact: true })
  await expect(lastMemory).toBeAttached()
  await expect(dialog.locator('[data-slot="card"]')).toHaveCount(0)
  const bottomGap = async () => {
    const bounds = (await dialog.boundingBox())!
    const field = (await composer.boundingBox())!
    return bounds.y + bounds.height - field.y - field.height
  }

  await expect(composer).toBeInViewport()
  const initialGap = await bottomGap()
  expect(initialGap).toBeGreaterThan(8)
  expect(initialGap).toBeLessThan(40)

  await scrollArea.evaluate((element) => {
    element.scrollTop = element.scrollHeight / 2
  })
  await expect.poll(bottomGap).toBeCloseTo(initialGap, 0)

  await scrollArea.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await expect.poll(bottomGap).toBeCloseTo(initialGap, 0)
  const lastRow = (await lastMemory.boundingBox())!
  expect(lastRow.y + lastRow.height).toBeLessThan(
    (await composer.boundingBox())!.y
  )

  await lastMemory.click()
  await expect(composer).toHaveAttribute(
    'placeholder',
    'Tell the assistant what to change or remove…'
  )
  await expect.poll(bottomGap).toBeCloseTo(initialGap, 0)
  await dialog.getByRole('button', { name: 'Memory', exact: true }).click()
  await expect(lastMemory).toBeInViewport()

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(manage).toBeFocused()
})

test('memory details hide source labels and preserve untouched evidence on edit', async ({
  page
}) => {
  const evidence = '[User reported · 2026-12-22] Longtime Zelda fan'
  const memory = {
    id: 'zelda',
    section: 'topic',
    key: 'Nintendo / Zelda',
    summary: 'Games',
    details: [evidence],
    isActive: true
  }
  await page.route('**/api/v1/memory', (route) =>
    route.fulfill({ json: [memory] })
  )
  const patches: unknown[] = []
  await page.route('**/api/v1/memory/zelda', (route) => {
    const patch = route.request().postDataJSON()
    patches.push(patch)
    return route.fulfill({ json: { ...memory, ...patch } })
  })
  await page.goto('/__test/settings?settings-search&tab=memory')
  await page.getByTestId(TEST_IDS.memorySettings.manage).click()
  const dialog = page.getByRole('dialog', { name: 'Stored memories' })
  await dialog.getByText(memory.key, { exact: true }).click()
  const details = dialog.getByRole('textbox', { name: 'Details' })
  await expect(details).toHaveValue('Longtime Zelda fan')
  await details.fill('Longtime Zelda fan\nKnows Ocarina of Time')
  await details.blur()
  await expect
    .poll(() => patches)
    .toEqual([{ details: [evidence, 'Knows Ocarina of Time'] }])
})
