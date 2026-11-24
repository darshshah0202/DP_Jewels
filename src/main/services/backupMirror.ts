import fs from 'node:fs'
import path from 'node:path'

/** Only files the app itself names, so pruning never touches anything else in the folder. */
const BACKUP_FILE = /^diamond-\d{8}-\d{6}\.db$/

export type MirrorResult = 'copied' | 'skipped' | 'failed'

/** True when `dir` is set and is an existing folder (e.g. the USB drive is plugged in). */
export function isUsableFolder(dir: string | null | undefined): dir is string {
  if (!dir) return false
  try {
    return fs.statSync(dir).isDirectory()
  } catch {
    return false
  }
}

/**
 * Copies one backup file into the second backup folder and keeps the newest `keep`
 * app backups there. Never throws: a missing folder (drive unplugged, cloud folder not
 * synced yet) is skipped quietly, and any copy error is reported as 'failed' only.
 */
export function copyBackupToMirror(sourcePath: string, mirrorDir: string | null | undefined, keep = 30): MirrorResult {
  if (!isUsableFolder(mirrorDir)) return 'skipped'
  try {
    fs.copyFileSync(sourcePath, path.join(mirrorDir, path.basename(sourcePath)))
    const ours = fs
      .readdirSync(mirrorDir)
      .filter((f) => BACKUP_FILE.test(f))
      .sort()
    for (const f of ours.slice(0, Math.max(0, ours.length - keep))) {
      fs.rmSync(path.join(mirrorDir, f), { force: true })
    }
    return 'copied'
  } catch (error) {
    console.error('Second backup folder copy failed:', error)
    return 'failed'
  }
}
