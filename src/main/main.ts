// First import: a packaged build never starts with Chromium remote debugging
// (it would hand the main frame — and the presence token — to whichever local
// process relaunched us with the switch). See remote-debugging-guard.ts.
import './lib/remote-debugging-guard'
import { join } from 'path'

import { APP_DISPLAY_NAME } from '@actovia/shared/constants/brand'
import { app, BrowserWindow, globalShortcut, powerMonitor } from 'electron'
import started from 'electron-squirrel-startup'

import { agentRegistry } from './lib/agents/registry'
import { stopStaleSessions } from './lib/agents/stale-cards'
import { settleDeepResearchResults } from './lib/ai/deep-research/chat-result'
import { closeDuckDB } from './lib/analytics/duckdb'
import {
  registerArtifactScheme,
  serveArtifactProtocol
} from './lib/artifact-protocol'
import { setupAutoUpdater } from './lib/auto-updater'
import { startBackupScheduler } from './lib/backup'
import { markLiveSessionsStopped } from './lib/db/agent-session-queries'
import { pglite } from './lib/db/db'
import { runMigrate } from './lib/db/migrate'
import {
  cleanupStaleRunningTasks,
  cleanupStaleWaitingTasks
} from './lib/db/philharmonic-queries'
import { getSettings } from './lib/db/queries'
import { setDevDockIcon } from './lib/dock-icon'
import { initMainI18n } from './lib/i18n'
import { setupIPC } from './lib/ipc'
import { setupPushRelay } from './lib/lan/push-relay'
import { IdleWatcher, setLockIdleWatcher } from './lib/lock/idle-watcher'
import { readConfig as readLockConfig } from './lib/lock/lock-config'
import { getLockManager } from './lib/lock/lock-manager'
import { hasPin as lockHasPin } from './lib/lock/pin-store'
import { cleanupOldLogs, logger } from './lib/logger'
import { setupMenu } from './lib/menu'
import { ensureActoviaDirs, getActoviaHome } from './lib/paths'
import { secretSafeWriteError } from './lib/secrets'
import { secretsAtRestStartup } from './lib/secrets/migrate'
import { hardenRenderers } from './lib/security'
import { connectHttpServer } from './lib/server/app'
import { getServer, setServer } from './lib/server/instance'
import { onSecondInstance } from './lib/single-instance'
import { destroyTray, setTray } from './lib/tray'
import { createWindow, raiseMainWindow } from './lib/window'
import { isSquirrelInstallation } from './lib/windows-installation'

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined
declare const MAIN_WINDOW_VITE_NAME: string

// Before `ready`: a scheme can only be made privileged up front.
registerArtifactScheme()

// Both Linux makers install actovia.desktop. Match Wayland's app_id and
// X11's WM_CLASS to it so GNOME resolves the installed brand icon.
if (process.platform === 'linux') app.setDesktopName('actovia.desktop')

// The runtime name stays "Actovia" (Keychain item, userData, lock); only what a
// person sees says Actovia.
app.setAboutPanelOptions({
  applicationName: APP_DISPLAY_NAME,
  applicationVersion: app.getVersion()
})
app.userAgentFallback = app.userAgentFallback.replace(
  /\bActovia\//,
  `${APP_DISPLAY_NAME}/`
)

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit()
}

// Capture unhandled runtime errors into the log file
process.on('uncaughtException', (error) => {
  logger.error('app', 'Uncaught exception', {
    error
  })
})

process.on('unhandledRejection', (reason) => {
  logger.error('app', 'Unhandled promise rejection', {
    error: reason
  })
})

app.on('ready', async () => {
  setDevDockIcon()

  // The ~/.actovia directory tree.
  ensureActoviaDirs()
  cleanupOldLogs()

  // Which data directory this run uses (~/.actovia unless ACTOVIA_HOME says
  // otherwise, see paths.ts) — the first thing to check if data seems missing.
  logger.info('app', 'Data directory', {
    dir: getActoviaHome(),
    packaged: app.isPackaged,
    platform: process.platform,
    arch: process.arch
  })

  // Must match Squirrel's shortcut AUMID, otherwise Windows cannot group the
  // running window with its pinned shortcut or resolve its taskbar icon.
  app.setAppUserModelId(
    process.platform === 'win32' && isSquirrelInstallation(app.getPath('exe'))
      ? 'com.squirrel.actovia.Actovia'
      : 'app.yancey.actovia'
  )

  // Must run before setupIPC() / createWindow() — both assume the schema
  // is already migrated once a renderer can issue DB queries.
  await runMigrate()

  // A previous run that crashed left its sessions `working`; nothing runs now.
  await stopStaleSessions().catch((err) => {
    logger.error('app', 'Failed to clear stale agent sessions', { error: err })
  })

  // Secrets at rest (spec 2026-09-25 §2.3), before anything reads settings:
  // encrypt what an earlier build left plaintext, strip keys from queued job
  // payloads, and purge the plaintext both leave on disk. Idempotent; it must
  // not keep the app from starting.
  await secretsAtRestStartup().catch((err) => {
    logger.error(
      'secrets',
      secretSafeWriteError('Startup pass failed', err).message
    )
  })

  // Deep Research reports an earlier build never wrote into their chats
  // (see ai/deep-research/chat-result.ts). Idempotent.
  await settleDeepResearchResults().catch((err) => {
    logger.error('deep-research', 'Failed to settle old research results', {
      error: err
    })
  })

  // Resolves the effective locale from settings + OS and registers the
  // get/set-app-locale IPC. Must run after migrations (it reads settings)
  // and before setupMenu() and createWindow() — both read the resolved
  // locale (menu labels via mainT(), the renderer via window.api.locale
  // from preload).
  await initMainI18n().catch((err) => {
    logger.error(
      'i18n',
      'Failed to initialize main-process i18n; continuing with English defaults',
      { error: err }
    )
  })

  // One-time reconciliation of tasks orphaned by a previous process crash
  // (see cleanupStaleRunningTasks's doc comment). Runs after migrations so
  // the `task` table is guaranteed to exist.
  await cleanupStaleWaitingTasks().catch((err) => {
    logger.warn('app', 'Failed to cleanup stale waiting tasks', {
      error: err
    })
  })
  await cleanupStaleRunningTasks().catch((err) => {
    logger.warn('app', 'Failed to cleanup stale running tasks', {
      error: err
    })
  })

  // Start Hono server
  const server = await connectHttpServer()
  server.start()
  setServer(server)

  // Start backup scheduler (daily at 3:00 AM)
  startBackupScheduler()

  setupMenu()

  // F12 opens/closes DevTools, and reload (CmdOrCtrl+R) / force reload
  // (CmdOrCtrl+Shift+R) stay enabled in packaged builds too, for debugging
  // production-only issues in the field. Cmd/Ctrl+- and Cmd/Ctrl+Shift+=
  // (zoom) stay blocked.
  app.on('browser-window-created', (_, window) => {
    window.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return
      if (input.code === 'F12') {
        if (window.webContents.isDevToolsOpened()) {
          window.webContents.closeDevTools()
        } else {
          window.webContents.openDevTools({ mode: 'undocked' })
        }
      }
      if (input.code === 'Minus' && (input.control || input.meta)) {
        event.preventDefault()
      }
      if (
        input.code === 'Equal' &&
        input.shift &&
        (input.control || input.meta)
      ) {
        event.preventDefault()
      }
    })
  })

  // The artifact sandbox's own origin (see artifact-protocol.ts): the built
  // renderer when packaged, the Vite dev server behind the same scheme in dev.
  serveArtifactProtocol({
    rendererDir: join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}`),
    devServerUrl: MAIN_WINDOW_VITE_DEV_SERVER_URL
  })

  // Before the first window exists, so no webContents is ever unguarded.
  hardenRenderers(MAIN_WINDOW_VITE_DEV_SERVER_URL)

  setupPushRelay()
  setupIPC()
  createWindow()
  // Launching Actovia while it is running lands here (the lock itself is taken
  // in db/db.ts): the closed-to-tray window is the one the user was after.
  onSecondInstance(raiseMainWindow)

  // ── Lock screen ─────────────────────────────────────────────
  const lockManager = getLockManager()
  const lockCfg = readLockConfig()

  // Lock on launch (only if a PIN exists and the setting is on).
  if (lockCfg.lockOnLaunch && lockHasPin()) {
    lockManager.lock('launch')
  }

  // Idle auto-lock watcher.
  const idleWatcher = new IdleWatcher(lockManager)
  setLockIdleWatcher(idleWatcher)
  idleWatcher.start()

  // Lock on system sleep / screen lock.
  const lockOnSleep = () => {
    if (readLockConfig().lockOnSystemSleep) lockManager.lock('system-sleep')
  }
  powerMonitor.on('suspend', lockOnSleep)
  powerMonitor.on('lock-screen', lockOnSleep)

  // Settings-driven startup behavior
  const dbSettings = await getSettings()
  setupAutoUpdater(dbSettings.autoUpdate ?? true)
  app.setLoginItemSettings({ openAtLogin: dbSettings.runOnStartup ?? false })
  if (dbSettings.menuBar !== false) {
    setTray()
  }

  app.on('activate', () => {
    // On OS X it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

let hasClosedPglite = false
const PGLITE_CLOSE_TIMEOUT_MS = 5000
const AGENTS_STOP_TIMEOUT_MS = 3500
app.on('will-quit', (event) => {
  destroyTray()
  globalShortcut.unregisterAll()
  // Release the DuckDB file (Chat Audit) if it was ever opened; a no-op
  // otherwise — the native library is only loaded on first use.
  closeDuckDB()

  // Ensure a clean Postgres shutdown (which always performs a shutdown
  // checkpoint) before the process exits, so the on-disk data directory is
  // left in a consistent, restorable state regardless of the periodic
  // auto-checkpoint interval. will-quit fires once; guard against
  // re-entering below.
  if (hasClosedPglite || pglite.closed) return
  event.preventDefault()

  // Release the server port up front: a restart-on-edit dev loop spawns the
  // new instance immediately and would otherwise crash with EADDRINUSE while
  // this one is still shutting down.
  getServer()?.close()

  // PGlite's WASM teardown can hang (known flaky area), and this process also
  // has cron jobs (initJobQueue, the Philharmonic scheduler, the backup
  // scheduler) and the idle-watcher's setInterval that are never stopped —
  // any one of those can keep Node's event loop alive indefinitely.
  // `app.quit()` only asks Electron to run its normal quit lifecycle; it does
  // not force the OS process to exit if something is still keeping the event
  // loop alive. Race the close against a timeout, then force-exit
  // unconditionally so the process is *guaranteed* to terminate.
  let timedOut = false
  // CLI employees' processes go down first (Actovia's own children must not
  // outlive it), under their own budget, so PGlite keeps its full window.
  const agentsDown = (async () => {
    // The whole shutdown shares one budget: a hung DB write cannot hold quit.
    await Promise.race([
      (async () => {
        await agentRegistry.stopAll()
        await markLiveSessionsStopped()
      })(),
      new Promise((r) => setTimeout(r, AGENTS_STOP_TIMEOUT_MS))
    ]).catch(() => {})
  })()
  const timeout = agentsDown.then(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(() => {
          timedOut = true
          resolve()
        }, PGLITE_CLOSE_TIMEOUT_MS)
      })
  )
  Promise.race([
    agentsDown.then(() =>
      pglite.close().catch((err) => {
        logger.error('app', 'Failed to close PGlite cleanly on quit', {
          error: err
        })
      })
    ),
    timeout
  ])
    .then(() => {
      if (timedOut) {
        logger.error(
          'app',
          `PGlite did not close within ${PGLITE_CLOSE_TIMEOUT_MS}ms on quit; forcing exit anyway`
        )
      }
    })
    .finally(() => {
      hasClosedPglite = true
      app.exit()
    })
})
