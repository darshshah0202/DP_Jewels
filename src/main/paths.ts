import { app, dialog } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
// Plain constant, no side effects: importing it here doesn't touch `app` before setPath.
import { APP_NAME } from '@shared/appName'

export const APP_ROOT = app.isPackaged
  ? path.dirname(process.execPath) // e.g. E:\DiamondInventory or C:\DP Jewels
  : path.join(process.cwd(), 'dev-data') // dev only (gitignored)

export const DATA_DIR = path.join(APP_ROOT, 'data')
export const DB_PATH = path.join(DATA_DIR, 'diamond.db')
export const BACKUP_DIR = path.join(DATA_DIR, 'backups')
export const EXPORT_DIR = path.join(DATA_DIR, 'exports')
export const ELECTRON_DIR = path.join(DATA_DIR, 'electron')
export const ERROR_LOG = path.join(ELECTRON_DIR, 'logs', 'error.log')

/**
 * Present when the app was installed to a fixed folder on this PC by the one-time
 * setup (scripts/client/setup.ps1) rather than run from a pen drive. In that mode the
 * "running from a non-removable drive" warning is expected and is not shown.
 */
export const INSTALLED_ON_PC = fs.existsSync(path.join(APP_ROOT, 'installed.flag'))

// Any unexpected error in the main process is shown as a plain-language message box
// (never Electron's default stack-trace dialog). Details go to data\electron\logs\error.log.
// Registered here because this module is the first import in index.ts.
process.on('uncaughtException', (error) => {
  try {
    fs.mkdirSync(path.dirname(ERROR_LOG), { recursive: true })
    fs.appendFileSync(ERROR_LOG, `[${new Date().toISOString()}] ${error?.stack ?? String(error)}\n`)
  } catch {
    // logging is best effort
  }
  dialog.showErrorBox(
    APP_NAME,
    'Sorry, the app ran into a problem and has to close.\n\n' +
      'Please open it again. If this keeps happening, contact the person who set up this computer.'
  )
  app.exit(1)
})

// Folder creation failure is reported by assertDataDirWritable() in index.ts with a
// friendly message, so it must not throw here at import time.
for (const d of [DATA_DIR, BACKUP_DIR, EXPORT_DIR, ELECTRON_DIR]) {
  try {
    fs.mkdirSync(d, { recursive: true })
  } catch {
    // handled later
  }
}

// Keep ALL Chromium/Electron state on the drive
app.setPath('userData', ELECTRON_DIR)
app.setPath('sessionData', ELECTRON_DIR)
app.setPath('logs', path.join(ELECTRON_DIR, 'logs'))
app.setPath('crashDumps', path.join(ELECTRON_DIR, 'crashDumps'))
app.setPath('temp', path.join(ELECTRON_DIR, 'temp'))
app.commandLine.appendSwitch('disk-cache-dir', path.join(ELECTRON_DIR, 'cache'))
