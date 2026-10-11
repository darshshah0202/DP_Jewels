import './paths'
import { app, BrowserWindow, dialog } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { DATA_DIR, DB_PATH } from './paths'
import { openDatabase, DatabaseDamagedError } from './db/connection'
import { runMigrations } from './db/migrate'
import { registerIpcHandlers } from './ipc'
import { startDriveWatch } from './driveWatch'
import { checkDriveType } from './driveType'
import { backupIfStale, backupNow, listBackups } from './backup'

const isDev = !app.isPackaged

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

let mainWindow: BrowserWindow | null = null
let stopDriveWatch: (() => void) | null = null
let readyToQuit = false

function assertDataDirWritable(): void {
  try {
    const probe = path.join(DATA_DIR, '.write-check')
    fs.writeFileSync(probe, 'ok')
    fs.unlinkSync(probe)
  } catch {
    dialog.showErrorBox(
      'Diamond Inventory',
      `The data folder is not writable:\n${DATA_DIR}\n\nThe pen drive may be read-only or disconnected. The app will now close.`
    )
    app.quit()
    process.exit(1)
  }
}

/**
 * Startup integrity failure recovery. Native dialogs can't collect a password before the
 * renderer exists, so this offers the latest backup unconditionally (the in-app Settings ->
 * Backup & Restore flow stays password-gated for the normal case).
 */
function offerStartupRestore(): boolean {
  const backups = listBackups()
  if (backups.length === 0) {
    dialog.showErrorBox(
      'Diamond Inventory',
      'The database failed its integrity check and no backup exists to restore from. The app will now close.'
    )
    return false
  }

  const choice = dialog.showMessageBoxSync({
    type: 'error',
    title: 'Database damaged',
    message: 'The database failed its integrity check.',
    detail: `Restore from the most recent backup (${backups[0].fileName})? Your current database file will not be touched.`,
    buttons: ['Restore latest backup', 'Quit'],
    defaultId: 0,
    cancelId: 1
  })

  if (choice !== 0) return false

  fs.copyFileSync(backups[0].path, DB_PATH)
  return true
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1280,
    minHeight: 720,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  window.on('ready-to-show', () => {
    window.show()
  })

  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    window.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    window.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  return window
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
})

app.whenReady().then(() => {
  assertDataDirWritable()

  function openDb() {
    try {
      return openDatabase()
    } catch (error) {
      if (error instanceof DatabaseDamagedError && offerStartupRestore()) {
        try {
          return openDatabase()
        } catch {
          dialog.showErrorBox('Diamond Inventory', 'The restored backup also failed its integrity check. The app will now close.')
          return null
        }
      }
      if (!(error instanceof DatabaseDamagedError)) {
        dialog.showErrorBox('Diamond Inventory', 'Could not open the database. The app will now close.')
      }
      return null
    }
  }

  const db = openDb()
  if (!db) {
    app.quit()
    return
  }

  runMigrations(db)

  mainWindow = createWindow()
  registerIpcHandlers(db, mainWindow)
  stopDriveWatch = startDriveWatch(db, mainWindow)

  backupIfStale(db).then(() => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('backup:done')
  })

  if (app.isPackaged) {
    checkDriveType().then((result) => {
      if (result === 'non-removable' && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('drive:non-removable')
      }
    })
  }

  app.on('before-quit', (event) => {
    if (readyToQuit) return
    event.preventDefault()
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 5000))
    Promise.race([backupNow(db).catch(() => undefined), timeout]).finally(() => {
      readyToQuit = true
      app.quit()
    })
  })
})

app.on('window-all-closed', () => {
  stopDriveWatch?.()
  app.quit()
})
