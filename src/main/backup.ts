import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { app, dialog } from 'electron'
import type { BackupInfo, BackupStatus } from '@shared/types'
import { DB_PATH, BACKUP_DIR } from './paths'
import { IpcError } from './ipcResult'
import { verifyStoredPassword } from './auth'
import { getSetting, setSetting } from './services/settings'
import { nowIso } from './util'
import { APP_NAME } from '@shared/appName'
import { copyBackupToMirror, isUsableFolder } from './services/backupMirror'
import { endSession } from './session'

const KEEP_COUNT = 30

/** settings key: optional second folder (USB drive, OneDrive/Google Drive folder) that also gets every backup. */
export const MIRROR_SETTING = 'backup_mirror_dir'

function timestampName(): string {
  const d = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `diamond-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.db`
}

export function pruneOldBackups(): void {
  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.db'))
    .sort()
  const excess = files.length - KEEP_COUNT
  if (excess > 0) {
    for (const f of files.slice(0, excess)) fs.unlinkSync(path.join(BACKUP_DIR, f))
  }
}

export async function backupNow(db: Database.Database): Promise<BackupInfo> {
  const fileName = timestampName()
  const destPath = path.join(BACKUP_DIR, fileName)
  await db.backup(destPath)
  pruneOldBackups()
  // Second copy; skipped quietly when not set or the folder is missing (drive unplugged).
  copyBackupToMirror(destPath, getSetting(db, MIRROR_SETTING), KEEP_COUNT)
  setSetting(db, 'last_backup_at', nowIso())
  const stats = fs.statSync(destPath)
  return { fileName, path: destPath, sizeBytes: stats.size, createdAt: nowIso() }
}

export function getBackupStatus(db: Database.Database): BackupStatus {
  const mirrorDir = getSetting(db, MIRROR_SETTING) || null
  return { lastBackupAt: getSetting(db, 'last_backup_at'), mirrorDir, mirrorAvailable: isUsableFolder(mirrorDir) }
}

/** Opens a folder picker for the second backup folder. Returns null if cancelled. */
export async function chooseMirrorFolder(db: Database.Database): Promise<string | null> {
  const result = await dialog.showOpenDialog({
    title: 'Choose a second backup folder',
    properties: ['openDirectory', 'createDirectory']
  })
  if (result.canceled || result.filePaths.length === 0) return null
  const dir = result.filePaths[0]
  if (path.resolve(dir).toLowerCase() === path.resolve(BACKUP_DIR).toLowerCase()) {
    throw new IpcError('VALIDATION', "Choose a folder other than the app's own backups folder")
  }
  setSetting(db, MIRROR_SETTING, dir)
  return dir
}

export function clearMirrorFolder(db: Database.Database): void {
  setSetting(db, MIRROR_SETTING, '')
}

export function listBackups(): BackupInfo[] {
  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.db'))
    .sort()
    .reverse()
  return files.map((fileName) => {
    const p = path.join(BACKUP_DIR, fileName)
    const stats = fs.statSync(p)
    return { fileName, path: p, sizeBytes: stats.size, createdAt: stats.mtime.toISOString() }
  })
}

/** Backs up on startup only if the last backup is more than 24h old (or never happened). */
export async function backupIfStale(db: Database.Database): Promise<void> {
  const last = getSetting(db, 'last_backup_at')
  const staleMs = 24 * 60 * 60 * 1000
  if (!last || Date.now() - new Date(last).getTime() > staleMs) {
    await backupNow(db)
  }
}

function quickCheckFile(filePath: string): boolean {
  const probe = new Database(filePath, { readonly: true })
  try {
    const result = probe.pragma('quick_check') as Array<{ quick_check: string }>
    return result.length === 1 && result[0].quick_check === 'ok'
  } finally {
    probe.close()
  }
}

/**
 * Validates and swaps in a backup file, then relaunches the whole app so every IPC handler
 * picks up a fresh DB connection — simpler and safer than hot-swapping the live connection
 * every handler closure already holds.
 */
export async function restoreFromBackup(db: Database.Database, fileName: string, password: string): Promise<void> {
  if (!verifyStoredPassword(db, password)) {
    throw new IpcError('AUTH', 'Incorrect password', 'password')
  }

  const backupPath = path.join(BACKUP_DIR, fileName)
  if (!fs.existsSync(backupPath)) {
    throw new IpcError('NOT_FOUND', 'Backup not found')
  }
  if (!quickCheckFile(backupPath)) {
    throw new IpcError('VALIDATION', 'The selected backup failed its integrity check')
  }

  await backupNow(db) // safety copy of the current state before restoring

  db.close()
  fs.copyFileSync(backupPath, DB_PATH)
  // A clean hand-over to the relaunched app, not an unclean close.
  endSession()

  app.relaunch()
  app.exit(0)
}

export async function saveCopyAs(db: Database.Database): Promise<string | null> {
  const fresh = await backupNow(db)
  const result = await dialog.showSaveDialog({
    title: 'Save a copy of the database',
    defaultPath: path.join(app.getPath('documents'), fresh.fileName),
    filters: [{ name: `${APP_NAME} database`, extensions: ['db'] }]
  })
  if (result.canceled || !result.filePath) return null
  fs.copyFileSync(fresh.path, result.filePath)
  return result.filePath
}
