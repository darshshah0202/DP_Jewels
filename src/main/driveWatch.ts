import fs from 'node:fs'
import type { BrowserWindow } from 'electron'
import type Database from 'better-sqlite3'
import { app } from 'electron'
import { DB_PATH } from './paths'

const CHECK_INTERVAL_MS = 2000
const AUTO_QUIT_MS = 15000

export function startDriveWatch(db: Database.Database, window: BrowserWindow, onLost: () => void = () => undefined): () => void {
  const timer = setInterval(() => {
    try {
      fs.accessSync(DB_PATH, fs.constants.R_OK | fs.constants.W_OK)
    } catch {
      clearInterval(timer)
      onLost()
      try {
        db.close()
      } catch {
        // already closed or unreachable — nothing more we can do
      }
      if (!window.isDestroyed()) {
        window.webContents.send('storage:lost')
      }
      setTimeout(() => app.quit(), AUTO_QUIT_MS)
    }
  }, CHECK_INTERVAL_MS)

  return () => clearInterval(timer)
}
