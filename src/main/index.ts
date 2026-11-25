import './paths'
import { app, BrowserWindow, dialog } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { APP_ROOT, DATA_DIR, DB_PATH, LAYOUT_MODE } from './paths'
import { beginSession, endSession, lastSessionWasUnclean } from './session'
import { execFile } from 'node:child_process'
import { openDatabase, DatabaseDamagedError } from './db/connection'
import { runMigrations } from './db/migrate'
import { registerIpcHandlers } from './ipc'
import { startDriveWatch } from './driveWatch'
import { checkDriveType } from './driveType'
import { backupIfStale, backupNow, listBackups } from './backup'
import { APP_NAME } from '@shared/appName'

const isDev = !app.isPackaged

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

let mainWindow: BrowserWindow | null = null
let stopDriveWatch: (() => void) | null = null
let readyToQuit = false
// Set by the drive watcher when the data folder disappears (pendrive pulled out).
let storageLost = false

function assertDataDirWritable(): void {
  try {
    const probe = path.join(DATA_DIR, '.write-check')
    fs.writeFileSync(probe, 'ok')
    fs.unlinkSync(probe)
  } catch {
    dialog.showErrorBox(
      APP_NAME,
      `The app can't save to its data folder:\n${DATA_DIR}\n\n` +
        'If the app is on a pen drive, check that the drive is plugged in and not write-protected. ' +
        'The app will now close.'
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
      APP_NAME,
      'The database failed its integrity check and no backup exists to restore from. The app will now close.'
    )
    return false
  }

  const latest = backups[0]
  const choice = dialog.showMessageBoxSync({
    type: 'error',
    title: APP_NAME,
    message: 'Your data file is damaged.',
    detail:
      'This can happen if the pendrive was removed, or the computer switched off, while the app was saving.\n\n' +
      `${APP_NAME} can restore your most recent backup (${latest.createdAt.slice(0, 10)}). ` +
      'The damaged file is kept next to it, renamed, in case it is needed later.',
    buttons: ['Restore latest backup', 'Quit'],
    defaultId: 0,
    cancelId: 1
  })

  if (choice !== 0) return false

  // Keep the damaged file (and any rollback journal that belongs to it: applying that
  // journal to the restored backup would corrupt it) under a dated name.
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  for (const suffix of ['', '-journal']) {
    if (fs.existsSync(DB_PATH + suffix)) fs.renameSync(DB_PATH + suffix, `${DB_PATH}.damaged-${stamp}${suffix}`)
  }
  fs.copyFileSync(latest.path, DB_PATH)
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
      sandbox: true,
      // Chromium's spell checker uses the Windows spelling service, which writes a user
      // dictionary to the PC's AppData\Roaming\Microsoft\Spelling. Not needed here.
      spellcheck: false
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
    if (!mainWindow.isVisible()) mainWindow.show()
    mainWindow.focus()
  }
})

app.whenReady().then(() => {
  // A second copy only exists to hand its focus request to the first one (see 'second-instance').
  if (!gotLock) return

  assertDataDirWritable()
  // Checked before opening: opening the database rolls back (and removes) any half-written change.
  const recoveredFromUncleanClose = lastSessionWasUnclean()

  function openDb() {
    try {
      return openDatabase()
    } catch (error) {
      if (error instanceof DatabaseDamagedError && offerStartupRestore()) {
        try {
          return openDatabase()
        } catch {
          dialog.showErrorBox(APP_NAME, 'The restored backup also failed its integrity check. The app will now close.')
          return null
        }
      }
      if (!(error instanceof DatabaseDamagedError)) {
        dialog.showErrorBox(APP_NAME, 'Could not open the database. The app will now close.')
      }
      return null
    }
  }

  const db = openDb()
  if (!db) {
    app.quit()
    return
  }

  try {
    runMigrations(db)
  } catch (error) {
    console.error(error)
    dialog.showErrorBox(
      APP_NAME,
      'The app could not prepare its database, so it has to close. Your data has not been changed.\n\n' +
        'Contact the person who set up this computer.'
    )
    app.quit()
    return
  }

  beginSession()

  mainWindow = createWindow()
  registerIpcHandlers(db, mainWindow)
  stopDriveWatch = startDriveWatch(db, mainWindow, () => {
    storageLost = true
  })

  // After an unclean close, take a fresh backup of the state that just passed its checks.
  const startupBackup = recoveredFromUncleanClose ? backupNow(db).then(() => undefined) : backupIfStale(db)
  startupBackup
    .catch(() => undefined)
    .then(() => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('backup:done')
    })

  if (recoveredFromUncleanClose) {
    const win = mainWindow
    win.once('ready-to-show', () => {
      dialog.showMessageBox(win, {
        type: 'info',
        title: APP_NAME,
        message: `${APP_NAME} was not closed properly last time.`,
        detail:
          'For example, the pendrive may have been removed while the app was open.\n\n' +
          'Your data has been checked and is safe. Everything saved before that moment is still there. ' +
          'If you were saving something at that exact moment, check it and enter it again if it is missing.\n\n' +
          'Next time, close the app and wait for the "Saved" message before removing the pendrive.',
        buttons: ['OK']
      })
    })
  }

  // In the pendrive layout, hide the program folder so the pendrive shows only
  // "DP Jewels", "DP Jewels Data" and "READ ME.txt". Best effort; no window flashes.
  if (LAYOUT_MODE === 'usb') {
    execFile('attrib', ['+h', APP_ROOT], { windowsHide: true }, () => undefined)
  }

  // Only for the original pen-drive layout. The pendrive kit (usb) and the PC install
  // know where they are, and some pendrives report themselves as "Fixed" anyway.
  if (LAYOUT_MODE === 'portable') {
    checkDriveType().then((result) => {
      if (result === 'non-removable' && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('drive:non-removable')
      }
    })
  }

  app.on('before-quit', (event) => {
    if (readyToQuit) return
    event.preventDefault()
    stopDriveWatch?.()
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 5000))
    Promise.race([backupNow(db).catch(() => undefined), timeout]).finally(() => {
      // Close the database before marking the session clean.
      // After the drive was lost nothing could be saved: keep the marker (it is on the
      // missing drive anyway) and never claim "Saved".
      let closed = false
      try {
        db.close()
        closed = !storageLost && fs.existsSync(DATA_DIR)
      } catch {
        // drive already gone: leave the marker so the next launch explains what happened
      }
      if (closed) endSession()
      // Pendrive: the backup is made and the database closed, so it is safe to unplug.
      // Not shown after the drive was lost (closed is false then) or on the PC install.
      if (closed && LAYOUT_MODE === 'usb') {
        dialog.showMessageBoxSync({
          type: 'info',
          title: APP_NAME,
          message: 'Saved. You can now remove the pendrive.',
          buttons: ['OK']
        })
      }
      readyToQuit = true
      app.quit()
    })
  })
})

app.on('window-all-closed', () => {
  stopDriveWatch?.()
  app.quit()
})
