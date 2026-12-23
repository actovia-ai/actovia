import { SERVER_PORT } from '@actovia/shared/constants/systems'
import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { expect, test } from '@playwright/test'

test('filters the MCP directory, authorizes a recommended server, and opens manual setup', async ({
  page,
  context
}, testInfo) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.addInitScript(() => {
    Object.defineProperty(window, 'electron', {
      value: {
        ipcRenderer: {
          invoke: (channel: string) =>
            Promise.resolve(
              channel === 'api:presence-token' ? 'fixture-window' : undefined
            ),
          on: () => {},
          removeListener: () => {}
        }
      }
    })
  })
  await page.route('**/__test/settings?tab=mcp-servers', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: (await response.text()).replace(' data-actovia-client="web"', '')
    })
  })
  let installed: Record<string, unknown> | undefined
  let authorized = false
  let authorizationCalls = 0
  let signOutCalls = 0
  await page.route(
    `http://localhost:${SERVER_PORT}/api/v1/**`,
    async (route) => {
      const url = new URL(route.request().url())
      const method = route.request().method()
      const headers = {
        'access-control-allow-origin': 'http://localhost:63131',
        'access-control-allow-headers': 'content-type, x-actovia-presence',
        'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS'
      }
      if (method === 'OPTIONS') {
        await route.fulfill({ status: 204, headers })
        return
      }
      let json: unknown = {}
      const authorizeMatch = url.pathname.match(
        /^\/api\/v1\/mcp\/([^/]+)\/authorize$/u
      )
      if (authorizeMatch) {
        expect(route.request().headers()['x-actovia-presence']).toBe(
          'fixture-window'
        )
        if (method === 'DELETE') {
          signOutCalls++
          authorized = false
          await route.fulfill({ headers, json: { success: true } })
          return
        }
        expect(method).toBe('POST')
        authorizationCalls++
        authorized = true
        json = { success: true, status: 'authorized' }
        await route.fulfill({ headers, json })
        return
      }
      if (/^\/api\/v1\/mcp\/(?!tools$)[^/]+$/u.test(url.pathname)) {
        if (method === 'PUT')
          installed = { ...installed, ...route.request().postDataJSON() }
        await route.fulfill({ headers, json: installed })
        return
      }
      switch (url.pathname) {
        case '/api/v1/settings':
          json = { language: 'en' }
          break
        case '/api/v1/settings/secrets-status':
          json = { needsReentry: [] }
          break
        case '/api/v1/mcp':
          if (method === 'POST') {
            const body = route.request().postDataJSON()
            const id = String(body.name)
              .toLowerCase()
              .replaceAll(/[^a-z0-9]+/gu, '-')
            installed = { id, ...body }
            json = installed
          } else {
            json = installed
              ? [
                  {
                    ...installed,
                    authStatus:
                      installed.id === 'linear' && !authorized
                        ? 'unknown'
                        : 'authorized'
                  }
                ]
              : []
          }
          break
        case '/api/v1/mcp/tools':
          json = {
            tools:
              installed?.id !== 'linear' || authorized
                ? [
                    {
                      mcpServerName: 'Linear',
                      tools: [
                        { name: 'list_issues', description: 'List issues' }
                      ]
                    }
                  ]
                : [],
            authStatusById: installed
              ? {
                  [String(installed.id)]:
                    installed.id === 'linear' && !authorized
                      ? 'unauthorized'
                      : 'authorized'
                }
              : {}
          }
          break
      }
      await route.fulfill({ headers, json })
    }
  )
  await page.route('https://www.google.com/s2/favicons?**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="8" fill="teal"/></svg>'
    })
  )
  await page.route(
    'https://github.githubassets.com/favicons/favicon*.svg',
    (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="8" fill="black"/></svg>'
      })
  )

  await page.setViewportSize({ width: 1000, height: 1280 })
  await page.goto('/__test/settings?tab=mcp-servers')
  await expect(
    page.getByRole('heading', { name: 'Recommended servers' })
  ).toBeVisible()
  await expect(page.getByRole('tab')).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: 'Google Workspace' })
  ).toBeVisible()
  for (const name of [
    'Canva',
    'Booking.com',
    'HubSpot',
    'Microsoft Learn',
    'PayPal',
    'Skyscanner',
    'Cloudflare'
  ]) {
    await expect(page.getByRole('heading', { name })).toBeVisible()
  }
  await expect(page.getByRole('heading', { name: 'Tripadvisor' })).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Setup guide Skyscanner' })
  ).toHaveAttribute('href', 'https://developers.skyscanner.net/docs/mcp-server')
  for (const name of ['Slack', 'Cloudflare Docs', 'Webflow', 'Intercom']) {
    await expect(page.getByRole('heading', { name })).toHaveCount(0)
  }
  await expect(
    page.getByRole('heading', { name: 'Interactive Brokers' })
  ).toBeVisible()
  await expect(
    page.locator(
      'img[src="https://www.google.com/s2/favicons?domain=https://notion.so&sz=256"]'
    )
  ).toBeVisible()
  const githubIcon = page.locator(
    'img[src="https://github.githubassets.com/favicons/favicon.svg"]'
  )
  await expect(githubIcon).toHaveJSProperty('naturalWidth', 24)
  await page.emulateMedia({ colorScheme: 'dark' })
  const githubDarkIcon = page.locator(
    'img[src="https://github.githubassets.com/favicons/favicon-dark.svg"]'
  )
  await expect(githubDarkIcon).toHaveJSProperty('naturalWidth', 24)
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(githubIcon).toHaveJSProperty('naturalWidth', 24)
  const linear = page.getByTestId(
    `${TEST_IDS.mcpServers.recommendation}-linear`
  )
  await expect(linear).toBeEnabled()
  await expect(linear).toHaveAccessibleName('Add server Linear')
  await page.screenshot({
    path: testInfo.outputPath('mcp-recommendations.png'),
    animations: 'disabled'
  })
  const installedSection = page.getByRole('region', {
    name: 'Installed servers'
  })
  const search = page.getByTestId(TEST_IDS.mcpServers.search)
  await expect(search).toHaveAccessibleName('Search MCP servers')
  await search.fill('performance')
  await expect(page.getByRole('heading', { name: 'Sentry' })).toBeVisible()
  await expect(linear).toHaveCount(0)
  await search.fill('no matching integration')
  await expect(page.getByRole('status')).toHaveText('No matching servers')
  await expect(search).toBeFocused()
  await search.clear()

  expect(authorizationCalls).toBe(0)
  await linear.press('Enter')
  await expect(page.getByText('Authorized', { exact: true })).toBeVisible()
  await expect(
    installedSection.locator('[data-mcp-brand="linear"]')
  ).toBeVisible()
  await expect(
    installedSection.getByText('Remote', { exact: true })
  ).toBeVisible()
  expect(installed).toMatchObject({
    name: 'Linear',
    url: 'https://mcp.linear.app/mcp/readonly',
    transportType: 'streamable-http',
    isActive: true
  })
  await expect(linear).toHaveText('Added')
  await expect(linear).toBeDisabled()
  expect(authorizationCalls).toBe(1)

  // The compact row keeps the tools and account actions accessible.
  const showTools = installedSection.getByRole('button', { name: 'Show tools' })
  await expect(showTools).toHaveCSS('padding-left', '8px')
  await showTools.click()
  await expect(
    installedSection.getByText('list_issues', { exact: true })
  ).toBeVisible()
  const hideTools = installedSection.getByRole('button', { name: 'Hide tools' })
  const panelId = await hideTools.getAttribute('aria-controls')
  const panel = await page.locator(`[id="${panelId}"]`).boundingBox()
  const serverHeading = await installedSection
    .getByRole('heading', { name: 'Linear' })
    .boundingBox()
  expect(panel?.x).toBeCloseTo(serverHeading?.x ?? 0, 0)
  await hideTools.click()
  await expect(
    installedSection.getByText('list_issues', { exact: true })
  ).toHaveCount(0)
  const more = installedSection.getByRole('button', { name: 'More actions' })
  await more.click()
  await page.getByRole('menuitem', { name: 'Delete server' }).click()
  const deleteDialog = page.getByRole('alertdialog')
  await expect(deleteDialog).toBeVisible()
  await deleteDialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(deleteDialog).toHaveCount(0)
  await more.click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(
    installedSection.getByText('Needs authorization', { exact: true })
  ).toBeVisible()
  expect(signOutCalls).toBe(1)
  await installedSection
    .getByRole('button', { name: 'Authorize', exact: true })
    .click()
  await expect(
    installedSection.getByText('Authorized', { exact: true })
  ).toBeVisible()
  expect(authorizationCalls).toBe(2)

  const preview = page.getByTestId(TEST_IDS.mcpServers.preview)
  await preview.click()
  const json = page.getByRole('dialog', { name: 'Preview JSON' })
  await expect(json).toContainText('https://mcp.linear.app/mcp/readonly')
  await json.getByRole('button', { name: 'Copy', exact: true }).click()
  await expect(json.getByRole('button', { name: 'Copied' })).toBeVisible()
  expect(
    JSON.parse(await page.evaluate(() => navigator.clipboard.readText()))
  ).toMatchObject({
    mcpServers: { Linear: { url: 'https://mcp.linear.app/mcp/readonly' } }
  })
  await page.screenshot({
    path: testInfo.outputPath('mcp-config-preview.png'),
    animations: 'disabled'
  })
  await page.keyboard.press('Escape')
  await expect(json).toHaveCount(0)
  await expect(preview).toBeFocused()

  installed = {
    id: 'linear',
    name: 'linear',
    isActive: true,
    transportType: 'stdio',
    command: 'npx',
    args: ['-y', 'mcp-remote', 'https://mcp.linear.app/mcp']
  }
  await page.reload()
  await expect(
    installedSection.locator('[data-mcp-brand="linear"]')
  ).toBeVisible()
  await expect(
    installedSection.getByText('Remote', { exact: true })
  ).toBeVisible()

  await search.fill('linear')
  await expect(
    page.getByRole('heading', { name: 'Installed servers' })
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Notion' })).toHaveCount(0)
  await search.fill('notion')
  await expect(
    page.getByRole('heading', { name: 'Installed servers' })
  ).toHaveCount(0)
  await search.clear()

  await page
    .getByRole('button', { name: 'Add custom server', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Register', exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole('textbox', { name: 'Name', exact: true })
  ).toBeFocused()
  await page.locator('[data-slot="select-trigger"]').last().click()
  await expect(page.getByRole('option')).toHaveCount(2)
  await expect(page.getByRole('option', { name: /SSE/iu })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()

  await page.setViewportSize({ width: 360, height: 1100 })
  await page.evaluate(() => localStorage.setItem('vite-ui-theme', 'dark'))
  await page.reload()
  await expect(page.locator('html')).toHaveClass('dark')
  await expect(linear).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
  await page.screenshot({
    path: testInfo.outputPath('mcp-recommendations-narrow-dark.png'),
    animations: 'disabled'
  })

  await page.getByRole('button', { name: 'Set up with a token GitHub' }).click()
  const github = page.getByRole('dialog', { name: 'GitHub' })
  const token = github.getByLabel('Personal access token')
  await expect(token).toHaveAttribute('type', 'password')
  await token.fill('fixture-read-only-token')
  await github.getByRole('button', { name: 'Add server' }).click()
  await expect(github).toHaveCount(0)
  expect(installed).toMatchObject({
    name: 'GitHub',
    url: 'https://api.githubcopilot.com/mcp/readonly',
    headers: { Authorization: 'Bearer fixture-read-only-token' }
  })
  expect(authorizationCalls).toBe(2)

  await page.getByRole('button', { name: 'Add custom server' }).click()
  const name = page.getByRole('textbox', { name: 'Name', exact: true })
  await expect(name).toHaveAttribute('placeholder', 'e.g. Filesystem')
  await name.blur()
  await expect(name).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await name.fill('draw.io')
  await expect(page.locator('[data-mcp-brand="drawio"]')).toBeVisible()
  await name.fill('Custom tools')
  await page
    .getByPlaceholder('e.g. npx -y @modelcontextprotocol/server-filesystem')
    .fill('custom-tools')
  await expect(page.getByText('Brand', { exact: true })).toHaveCount(0)
  const website = page.getByTestId(TEST_IDS.mcpServers.website)
  await website.fill('https://diagrams.net')
  await website.press('Tab')
  const drawioFavicon =
    'https://www.google.com/s2/favicons?domain=https://diagrams.net&sz=256'
  await expect(page.locator(`img[src="${drawioFavicon}"]`)).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('mcp-logo-picker.png'),
    animations: 'disabled'
  })
  const env = page.getByTestId(TEST_IDS.mcpServers.envInput)
  await env.getByRole('textbox', { name: 'Environment variables' }).focus()
  await page.evaluate(() =>
    navigator.clipboard.writeText('{\n  "LOG_LEVEL": "debug"\n}')
  )
  await page.keyboard.press('ControlOrMeta+v')
  await expect(env.locator('.view-lines')).toContainText('LOG_LEVEL')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(
    installedSection.locator(`img[src="${drawioFavicon}"]`)
  ).toBeVisible()
  await expect(
    installedSection.getByText('Local', { exact: true })
  ).toBeVisible()
  expect(installed?.extraConfig).toEqual({
    actoviaAppearance: { site: 'diagrams.net' }
  })
  expect(installed?.env).toEqual({ LOG_LEVEL: 'debug' })

  installed = {
    ...installed,
    extraConfig: { actoviaAppearance: { brand: 'drawio' } }
  }
  await page.reload()
  await expect(
    installedSection.locator('[data-mcp-brand="drawio"]')
  ).toBeVisible()
  await installedSection.getByRole('button', { name: 'Edit server' }).click()
  await expect(website).toHaveValue('diagrams.net')
  await expect(env.locator('.view-lines')).toContainText('LOG_LEVEL')
  await page.getByRole('button', { name: 'Update', exact: true }).click()
  expect(installed?.extraConfig).toEqual({
    actoviaAppearance: { brand: 'drawio' }
  })
  expect(installed?.env).toEqual({ LOG_LEVEL: 'debug' })

  await installedSection.getByRole('button', { name: 'Edit server' }).click()
  await expect(website).toHaveValue('diagrams.net')
  await website.fill('https://example.com/logo?note=not-sent')
  await website.press('Tab')
  const favicon =
    'https://www.google.com/s2/favicons?domain=https://example.com&sz=256'
  await expect(page.locator(`img[src="${favicon}"]`)).toBeVisible()
  await page.getByRole('button', { name: 'Update', exact: true }).click()
  await expect(installedSection.locator(`img[src="${favicon}"]`)).toBeVisible()
  expect(installed?.extraConfig).toEqual({
    actoviaAppearance: { site: 'example.com' }
  })
  await preview.click()
  await expect(json).toContainText('custom-tools')
  await expect(json).not.toContainText('actoviaAppearance')
  await page.keyboard.press('Escape')

  await installedSection.getByRole('button', { name: 'Edit server' }).click()
  await website.fill('')
  await page.getByRole('button', { name: 'Update', exact: true }).click()
  expect(installed?.extraConfig ?? {}).not.toHaveProperty('actoviaAppearance')

  for (const [id, serverName, url] of [
    ['canva', 'Canva', 'https://mcp.canva.com/mcp'],
    [
      'booking',
      'Booking.com',
      'https://demandapi-mcp.booking.com/v1/mcp/2438770'
    ],
    ['tripadvisor', 'Tripadvisor', 'https://docs.terra.tripadvisor.com/mcp'],
    ['hubspot', 'HubSpot', 'https://mcp.hubspot.com'],
    [
      'microsoftLearn',
      'Microsoft Learn',
      'https://learn.microsoft.com/api/mcp'
    ],
    ['paypal', 'PayPal', 'https://mcp.paypal.com/mcp'],
    ['ibkr', 'Interactive Brokers', 'https://api.ibkr.com/v1/api/mcp-public'],
    ['cloudflare', 'Cloudflare', 'https://mcp.cloudflare.com/mcp']
  ]) {
    const recommendation = page.getByTestId(
      `${TEST_IDS.mcpServers.recommendation}-${id}`
    )
    await expect(recommendation).toBeEnabled()
    await recommendation.click()
    expect(installed).toMatchObject({ name: serverName, url })
    await expect(recommendation).toHaveText('Added')
    await expect(
      installedSection.locator(`[data-mcp-brand="${id}"]`)
    ).toBeVisible()
  }

  installed = {
    id: 'github',
    name: 'GitHub',
    url: 'https://api.githubcopilot.com/mcp/readonly',
    transportType: 'streamable-http',
    isActive: true
  }
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.reload()
  const installedGitHubIcon = installedSection.locator(
    '[data-mcp-brand="github"] img'
  )
  await expect(installedGitHubIcon).toHaveAttribute(
    'src',
    'https://github.githubassets.com/favicons/favicon-dark.svg'
  )
  await page.emulateMedia({ colorScheme: 'light' })
  // The fixture explicitly selected dark mode earlier; OS appearance must
  // not override that selection. Then switch the application's own theme.
  await expect(installedGitHubIcon).toHaveAttribute(
    'src',
    'https://github.githubassets.com/favicons/favicon-dark.svg'
  )
  await page.evaluate(() => localStorage.setItem('vite-ui-theme', 'light'))
  await page.reload()
  await expect(installedGitHubIcon).toHaveAttribute(
    'src',
    'https://github.githubassets.com/favicons/favicon.svg'
  )
})
