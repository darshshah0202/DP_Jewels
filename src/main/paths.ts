import { app } from 'electron'
import path from 'node:path'
import fs from 'node:fs'

export const APP_ROOT = app.isPackaged
  ? path.dirname(process.execPath) // e.g. E:\DiamondInventory
  : path.join(process.cwd(), 'dev-data') // dev only (gitignored)

export const DATA_DIR = path.join(APP_ROOT, 'data')
export const DB_PATH = path.join(DATA_DIR, 'diamond.db')
export const BACKUP_DIR = path.join(DATA_DIR, 'backups')
export const EXPORT_DIR = path.join(DATA_DIR, 'exports')
export const ELECTRON_DIR = path.join(DATA_DIR, 'electron')

for (const d of [DATA_DIR, BACKUP_DIR, EXPORT_DIR, ELECTRON_DIR]) {
  fs.mkdirSync(d, { recursive: true })
}

// Keep ALL Chromium/Electron state on the drive
app.setPath('userData', ELECTRON_DIR)
app.setPath('sessionData', ELECTRON_DIR)
app.setPath('logs', path.join(ELECTRON_DIR, 'logs'))
app.setPath('crashDumps', path.join(ELECTRON_DIR, 'crashDumps'))
app.setPath('temp', path.join(ELECTRON_DIR, 'temp'))
app.commandLine.appendSwitch('disk-cache-dir', path.join(ELECTRON_DIR, 'cache'))
