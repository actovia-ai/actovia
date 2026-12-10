import { TEST_IDS } from '../../packages/shared/src/constants/test-ids'
import { ApiClient } from '../fixtures/api-client'
import { electronTest as test, expect } from '../fixtures/electron'

test.describe('Chat MCP mentions', () => {
  test('selects and removes active MCP servers from the composer', async ({
    mainWindow
  }) => {
    const api = new ApiClient()
    const created = await api.post<{ id: string }>('/api/v1/mcp', {
      name: 'e2e-mcp-mentions',
      transportType: 'stdio',
      command: 'npx',
      args: ['mcp-server-example'],
      isActive: true
    })
    expect(created.status).toBe(201)

    await mainWindow.reload()
    await mainWindow.waitForLoadState('domcontentloaded')

    const composer = mainWindow.getByTestId(TEST_IDS.composer.textarea)
    await composer.fill('@e2e-mcp')
    await expect(
      mainWindow.getByTestId(TEST_IDS.composer.mcpMentionMenu)
    ).toBeVisible()
    await expect(
      mainWindow.getByTestId(TEST_IDS.composer.mcpMentionOption)
    ).toHaveAttribute('data-option', created.data.id)

    await composer.press('Enter')
    const mention = mainWindow.getByTestId(TEST_IDS.composer.mcpMention)
    await expect(mention).toContainText('e2e-mcp-mentions')
    await mention.click()
    await expect(mention).toHaveCount(0)
  })
})
