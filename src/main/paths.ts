import { app, dialog } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
// Plain constants and a pure function, no side effects: importing them here doesn't
// touch `app` before setPath.
import { APP_NAME } from '@shared/appName'
import { resolveLayout } from './layout'

// Decided from the exe's own location, never a hard-coded drive letter (see layout.ts).
const LAYOUT = resolveLayout(
  { isPackaged: app.isPackaged, execPath: process.execPath, cwd: process.cwd() },
  fs.existsSync
)

export const LAYOUT_MODE = LAYOUT.mode
/** Folder holding the exe: E:\app - do not open, E:\DiamondInventory or C:\DP Jewels */
export const APP_ROOT = LAYOUT.appRoot
/** Data folder: E:\DP Jewels Data, E:\DiamondInventory\data or C:\DP Jewels\data */
export const DATA_DIR = LAYOUT.dataDir
export const DB_PATH = path.join(DATA_DIR, 'diamond.db')
export const BACKUP_DIR = path.join(DATA_DIR, 'backups')
export const EXPORT_DIR = path.join(DATA_DIR, 'exports')
export const ELECTRON_DIR = path.join(DATA_DIR, 'electron')
export const ERROR_LOG = path.join(ELECTRON_DIR, 'logs', 'error.log')
/**
 * Exists while the app is open; deleted only after a clean close (backup made, database
 * closed). Finding it at startup means the last session ended abruptly, e.g. the pendrive
 * was pulled out.
 */
export const SESSION_MARKER = path.join(ELECTRON_DIR, 'session.open')

/**
 * True when installed to this PC by the one-time setup (scripts/client/setup.ps1).
 * There the "running from a non-removable drive" warning is expected and is not shown.
 */
export const INSTALLED_ON_PC = LAYOUT_MODE === 'installed'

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
const TEMP_DIR = path.join(ELECTRON_DIR, 'temp')
for (const d of [DATA_DIR, BACKUP_DIR, EXPORT_DIR, ELECTRON_DIR, TEMP_DIR]) {
  try {
    fs.mkdirSync(d, { recursive: true })
  } catch {
    // handled later
  }
}

// Keep ALL Chromium/Electron state in the data folder
app.setPath('userData', ELECTRON_DIR)
app.setPath('sessionData', ELECTRON_DIR)
app.setPath('logs', path.join(ELECTRON_DIR, 'logs'))
app.setPath('crashDumps', path.join(ELECTRON_DIR, 'crashDumps'))
app.setPath('temp', TEMP_DIR)
app.commandLine.appendSwitch('disk-cache-dir', path.join(ELECTRON_DIR, 'cache'))
// Chromium's helper processes and Node's os.tmpdir() read the TEMP/TMP environment
// variables rather than app.getPath('temp'). Point them at the data folder too, so no temp
// files land in the PC's AppData\Local\Temp. Set before any child process starts.
process.env.TEMP = TEMP_DIR
process.env.TMP = TEMP_DIR
