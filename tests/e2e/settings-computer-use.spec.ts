import { TEST_IDS } from '../../packages/shared/src/constants/test-ids'
import { electronTest as test, expect } from '../fixtures/electron'
import { openSettings } from '../helpers/open-settings'

test('Computer Use keeps automation toggles without exposing an action count', async ({
  mainWindow
}) => {
  await openSettings(mainWindow, 'Computer Use')
  await expect(
    mainWindow.getByTestId(TEST_IDS.computerUse.enableToggle)
  ).toBeVisible()
  await expect(
    mainWindow.getByText('Allowlisted apps', { exact: true })
  ).toHaveCount(0)
  await expect(mainWindow.getByText('Max steps', { exact: true })).toHaveCount(
    0
  )
  await expect(
    mainWindow.getByText('Browser actions per run', { exact: true })
  ).toHaveCount(0)
})
