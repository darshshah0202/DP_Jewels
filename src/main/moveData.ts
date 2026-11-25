import fs from 'node:fs'
import path from 'node:path'
import type Database from 'better-sqlite3'
import { app, dialog } from 'electron'
import { BACKUP_DIR, DATA_DIR, DB_PATH, EXPORT_DIR } from './paths'
import { IpcError } from './ipcResult'
import { verifyStoredPassword } from './auth'
import { backupNow, pruneOldBackups } from './backup'
import { endSession } from './session'
import {
  copyMissingFiles,
  describeImportSource,
  PC_INSTALL_DATA_DIR,
  snapshotDatabase,
  type ImportSourceInfo
} from './services/dataImport'

/** The PC install's data (C:\DP Jewels\data), if it exists on this computer. */
export function findPcInstallData(): ImportSourceInfo | null {
  return describeImportSource(PC_INSTALL_DATA_DIR)
}

/** Folder picker for a data folder somewhere else (it must contain diamond.db). */
export async function chooseImportFolder(): Promise<ImportSourceInfo | null> {
  const result = await dialog.showOpenDialog({
    title: 'Choose the folder that contains diamond.db',
    properties: ['openDirectory']
  })
  if (result.canceled || result.filePaths.length === 0) return null
  const info = describeImportSource(result.filePaths[0])
  if (!info) throw new IpcError('VALIDATION', "That folder doesn't contain a diamond.db file.")
  return info
}

/**
 * Replaces this pendrive's data with a copy of another data folder (normally the PC install
 * at C:\DP Jewels\data). The source is only read, never changed. A backup of the pendrive's
 * current data is taken first, so this can be undone with Settings > Backup & Restore.
 * Then the app restarts on the copied data.
 */
export async function moveDataToThisDrive(db: Database.Database, sourceDir: string, password: string): Promise<void> {
  if (!verifyStoredPassword(db, password)) {
    throw new IpcError('AUTH', 'Incorrect password', 'password')
  }
  if (path.resolve(sourceDir).toLowerCase() === path.resolve(DATA_DIR).toLowerCase()) {
    throw new IpcError('VALIDATION', 'That is already the data on this pendrive.')
  }
  if (!describeImportSource(sourceDir)) {
    throw new IpcError('NOT_FOUND', `No DP Jewels data was found in ${sourceDir}.`)
  }

  const incoming = `${DB_PATH}.incoming`
  try {
    await snapshotDatabase(path.join(sourceDir, 'diamond.db'), incoming)
  } catch (error) {
    throw new IpcError('VALIDATION', error instanceof Error ? error.message : 'The data could not be copied.')
  }

  // 1. Safety backup of what is on the pendrive now.
  await backupNow(db)
  // 2. Bring over the PC's backups and exported PDFs too (never overwriting anything here).
  copyMissingFiles(path.join(sourceDir, 'backups'), BACKUP_DIR, (n) => /^diamond-\d{8}-\d{6}\.db$/.test(n))
  pruneOldBackups()
  copyMissingFiles(path.join(sourceDir, 'exports'), EXPORT_DIR)
  // 3. Swap in the copied database and restart on it.
  db.close()
  fs.renameSync(incoming, DB_PATH)
  endSession()
  app.relaunch()
  app.exit(0)
}
