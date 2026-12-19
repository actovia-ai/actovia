import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { expect, test } from '@playwright/test'

test('Developer Settings shows all tool previews together without calling tools', async ({
  page
}) => {
  const actions: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/api/v1/'))
      actions.push(request.url())
  })
  await page.goto('/__test/settings?settings-search')
  const search = page.getByTestId(TEST_IDS.settings.search)
  await search.fill('Tool Card Preview')
  await search.press('Enter')
  await expect(
    page.getByRole('heading', { name: 'Tool Card Preview' })
  ).toBeVisible()
  await expect(page).toHaveURL(/tab=tool-card-preview/)
  const main = page.getByRole('main')
  const section = (name: string) =>
    main.getByRole('region', { name, exact: true })
  await expect(
    main.locator('section[aria-labelledby^="preview-"] > h2')
  ).toHaveText([
    'Terminal',
    'Workspace files',
    'Computer & Browser Use',
    'Deep Research',
    'Weather',
    'Image Generation',
    'Map Itinerary',
    'Create Artifact',
    'MCP',
    'Philharmonic'
  ])
  await expect(main.getByRole('combobox')).toHaveCount(0)
  const terminal = section('Terminal')
  await terminal.getByRole('button', { name: 'Ran bun test checkout' }).click()
  await expect(terminal.getByText('12 pass', { exact: false })).toBeVisible()
  await expect(
    section('Workspace files').getByText('checkout.md', { exact: true })
  ).toBeVisible()
  await expect(
    section('Computer & Browser Use').getByText(
      'Exported the sample report as a PDF.'
    )
  ).toBeVisible()
  await expect(
    section('Deep Research').getByRole('heading', {
      name: 'Reducing traffic on neighborhood streets'
    })
  ).toBeVisible()
  await expect(
    section('Weather')
      .getByRole('paragraph')
      .filter({ hasText: 'Kyoto, Japan' })
      .first()
  ).toBeVisible()
  await expect(
    section('Image Generation').getByRole('img', {
      name: 'Actovia',
      exact: true
    })
  ).toBeVisible()
  await expect(
    section('Map Itinerary').getByText('Fushimi Inari Taisha', { exact: true })
  ).toBeVisible()
  const artifact = section('Create Artifact').frameLocator(
    'iframe[title="Weekly activity"]'
  )
  await expect(
    artifact.getByRole('heading', { name: 'Weekly activity' })
  ).toBeVisible()
  await expect(section('MCP').getByText(/List Projects/)).toBeVisible()
  const run = section('Philharmonic')
  await run.getByTestId(TEST_IDS.philharmonic.codingChanges).click()
  await run.getByTestId(TEST_IDS.philharmonic.codingPatch).click()
  await expect(
    run.getByRole('region', { name: 'src/checkout.ts' })
  ).toBeVisible()
  expect(actions).toEqual([])
})
