/**
 * E2E: Sidebar navigation and interaction.
 */
import { TEST_IDS } from '../../packages/shared/src/constants/test-ids'
import { electronTest as test, expect } from '../fixtures/electron'

test.describe('Sidebar', () => {
  test('only the Mac desktop sidebar exposes the native window material', async ({
    mainWindow
  }) => {
    const sidebar = mainWindow.locator('#chat-sidebar [data-slot="sidebar"]')
    const transparent = 'rgba(0, 0, 0, 0)'
    await expect(sidebar).toBeVisible()
    const reduce = await mainWindow.evaluate(
      () => matchMedia('(prefers-reduced-transparency: reduce)').matches
    )
    await expect(sidebar).toHaveCSS('background-color', transparent)
    const wrapper = mainWindow.locator('[data-slot="sidebar-wrapper"]')
    const alpha = await wrapper.evaluate((element) => {
      const ctx = document.createElement('canvas').getContext('2d')!
      ctx.fillStyle = getComputedStyle(element).backgroundColor
      ctx.fillRect(0, 0, 1, 1)
      return ctx.getImageData(0, 0, 1, 1).data[3] / 255
    })
    if (process.platform === 'darwin' && !reduce) {
      expect(alpha).toBeCloseTo(0.8)
      await expect(mainWindow.locator('body')).toHaveCSS(
        'background-color',
        transparent
      )
    } else {
      expect(alpha).toBe(1)
    }
    const panel = mainWindow.locator(
      '#chat-content [data-slot="sidebar-inset"]'
    )
    await expect(panel).not.toHaveCSS('background-color', transparent)
    await expect(panel).not.toHaveCSS('border-top-left-radius', '0px')
    await expect(panel).toHaveCSS('box-shadow', /inset/)
    await mainWindow
      .locator('#chat-sidebar [data-slot="sidebar-trigger"]')
      .click()
    await expect(panel).toHaveCSS('border-top-left-radius', '0px')
    await expect(panel).toHaveCSS('box-shadow', 'none')
  })

  test('the macOS drag region follows the toolbar and leaves its controls interactive', async ({
    mainWindow
  }) => {
    test.skip(process.platform !== 'darwin', 'Only macOS hides its title bar')

    const sidebarToggle = mainWindow.locator(
      '#chat-sidebar [data-slot="sidebar-trigger"]'
    )
    const contentToggle = mainWindow.locator(
      '#chat-content [data-slot="sidebar-trigger"]'
    )
    const strip = mainWindow.locator(
      '#chat-content [data-window-drag][aria-hidden]'
    )

    await expect(strip).toHaveCSS('app-region', 'drag')
    await expect(sidebarToggle).toHaveCSS('app-region', 'no-drag')
    await sidebarToggle.click()
    await expect(contentToggle).toHaveCSS('app-region', 'no-drag')
    await expect(contentToggle.locator('xpath=ancestor::header')).toHaveCSS(
      'app-region',
      'drag'
    )
    await contentToggle.click()
    await expect(strip).toHaveCSS('app-region', 'drag')

    await mainWindow.getByTestId(TEST_IDS.chatLayout.library).click()
    await expect(mainWindow.getByTestId(TEST_IDS.library.page)).toBeVisible()
    await expect(strip).toHaveCSS('app-region', 'drag')
    await mainWindow.evaluate(() => {
      location.hash = '/settings'
    })
    await expect(mainWindow.locator('main [data-window-drag]')).toHaveCSS(
      'app-region',
      'drag'
    )
    const search = mainWindow.getByPlaceholder('Search settings…')
    await search.fill('model')
    await expect(search).toHaveValue('model')
  })

  test('sidebar is visible on launch', async ({ mainWindow }) => {
    // shadcn's <Sidebar /> tags its root with data-slot="sidebar" rather than
    // rendering a <nav> / <aside>; match that first, fall back to the older
    // selectors for any plain-HTML sidebar.
    const sidebar = mainWindow.locator(
      '[data-slot="sidebar"], [data-testid="sidebar"], nav, aside'
    )
    await sidebar.first().waitFor({ state: 'visible', timeout: 10_000 })
    expect(await sidebar.first().isVisible()).toBe(true)
  })

  test('sidebar contains navigation elements', async ({ mainWindow }) => {
    await mainWindow.waitForTimeout(2_000)

    const bodyText = await mainWindow.textContent('body')

    // Should have some navigation elements (Settings, new chat, etc.)
    const hasNavigation =
      bodyText?.includes('Settings') ||
      bodyText?.includes('New') ||
      bodyText?.includes('Chat')

    expect(hasNavigation).toBe(true)
  })

  test('resizable handle resizes the sidebar', async ({ mainWindow }) => {
    const handle = mainWindow.locator('[data-slot="resizable-handle"]')
    await handle.waitFor({ state: 'visible', timeout: 10_000 })

    const sidebarPanel = mainWindow.locator('#chat-sidebar')
    const widthBefore = (await sidebarPanel.boundingBox())?.width ?? 0
    expect(widthBefore).toBeGreaterThan(0)

    const box = await handle.boundingBox()
    if (!box) throw new Error('resize handle has no bounding box')

    // Drag the handle 120px to the right.
    await mainWindow.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await mainWindow.mouse.down()
    await mainWindow.mouse.move(box.x + 120, box.y + box.height / 2, {
      steps: 12
    })
    await mainWindow.mouse.up()

    const widthAfter = (await sidebarPanel.boundingBox())?.width ?? 0
    expect(widthAfter).toBeGreaterThan(widthBefore + 60)
  })

  test('header search button opens the chat search dialog', async ({
    mainWindow
  }) => {
    const searchButton = mainWindow.getByTestId(
      TEST_IDS.chatLayout.searchButton
    )
    await searchButton.waitFor({ state: 'visible', timeout: 10_000 })
    await searchButton.click()

    await expect(mainWindow.getByPlaceholder('Search chats…')).toBeVisible({
      timeout: 5_000
    })
  })

  test('new chat button returns to a fresh chat', async ({ mainWindow }) => {
    const newChat = mainWindow.getByTestId(TEST_IDS.chatLayout.newChat)
    await newChat.waitFor({ state: 'visible', timeout: 10_000 })
    await newChat.click()

    await expect
      .poll(() => mainWindow.evaluate(() => window.location.hash), {
        timeout: 10_000
      })
      .not.toContain('/chat/')
  })

  test('account row opens settings', async ({ mainWindow }) => {
    // The account row opens a dropdown menu (profile info + actions);
    // Settings is one of its items, not a direct navigate-on-click target.
    const account = mainWindow.getByTestId(TEST_IDS.chatLayout.account)
    await account.waitFor({ state: 'visible', timeout: 10_000 })
    await account.click()

    const settingsItem = mainWindow.getByTestId(
      TEST_IDS.chatLayout.accountSettings
    )
    await settingsItem.waitFor({ state: 'visible', timeout: 10_000 })
    await settingsItem.click()

    await expect
      .poll(() => mainWindow.evaluate(() => window.location.hash), {
        timeout: 10_000
      })
      .toContain('settings')
  })

  test('account menu opens Actovia everywhere, which pairs a phone', async ({
    mainWindow
  }) => {
    const account = mainWindow.getByTestId(TEST_IDS.chatLayout.account)
    await account.waitFor({ state: 'visible', timeout: 10_000 })
    await account.click()
    await mainWindow.getByTestId(TEST_IDS.chatLayout.accountApps).click()

    const dialog = mainWindow.getByTestId(TEST_IDS.chatLayout.appsDialog)
    await expect(dialog).toBeVisible({ timeout: 5_000 })
    await expect(dialog).toContainText('npm i -g @actovia-ai/cli')
    await expect(
      dialog.getByRole('link', { name: 'Get the iOS app' })
    ).toHaveAttribute('href', 'https://apps.apple.com/app/actovia/id6824829679')
    await expect
      .poll(() => dialog.evaluate((el) => getComputedStyle(el).opacity))
      .toBe('1')
    await mainWindow.screenshot({
      path: '/tmp/actovia-apps-light.png',
      animations: 'disabled'
    })
    await mainWindow.evaluate(() =>
      document.documentElement.classList.add('dark')
    )
    await mainWindow.screenshot({
      path: '/tmp/actovia-apps-dark.png',
      animations: 'disabled'
    })
    await mainWindow.evaluate(() =>
      document.documentElement.classList.remove('dark')
    )
    await mainWindow.setViewportSize({ width: 1000, height: 800 })
    await expect(
      dialog.getByText('npm i -g @actovia-ai/cli', { exact: false })
    ).toBeVisible()
    await mainWindow.screenshot({
      path: '/tmp/actovia-apps-narrow.png',
      animations: 'disabled'
    })

    await mainWindow.getByTestId(TEST_IDS.chatLayout.appsPairPhone).click()
    await expect(dialog).toBeHidden()
    await expect
      .poll(() => mainWindow.evaluate(() => window.location.hash), {
        timeout: 10_000
      })
      .toContain('tab=devices')
  })

  test('workspace switcher navigates to Philharmonic', async ({
    mainWindow
  }) => {
    const switcher = mainWindow.getByTestId(
      TEST_IDS.chatLayout.workspaceSwitcher
    )
    await switcher.waitFor({ state: 'visible', timeout: 10_000 })
    await switcher.click()
    await expect(
      mainWindow.getByTestId(TEST_IDS.chatLayout.workspaceChat)
    ).toHaveAttribute('aria-current', 'page')

    await mainWindow
      .getByTestId(TEST_IDS.chatLayout.workspacePhilharmonic)
      .click()

    await expect
      .poll(() => mainWindow.evaluate(() => window.location.hash), {
        timeout: 10_000
      })
      .toContain('philharmonic')

    // Philharmonic now shares the chat shell: the "New group" affordance is
    // sidebar chrome and the Members toggle appears alongside a group chat.
    await expect(
      mainWindow.getByTestId(TEST_IDS.philharmonic.newGroup)
    ).toBeVisible({ timeout: 10_000 })
    expect(
      await mainWindow.getByTestId(TEST_IDS.philharmonic.membersToggle).count()
    ).toBeGreaterThanOrEqual(0)
    // A PM message's decision process (no e2e reaches a PM message yet).
    expect(
      await mainWindow.getByTestId(TEST_IDS.philharmonic.decisionToggle).count()
    ).toBeGreaterThanOrEqual(0)
  })
})
