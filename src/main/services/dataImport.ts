import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'

/** Where the PC install (setup kit) keeps its data. */
export const PC_INSTALL_DATA_DIR = 'C:\\DP Jewels\\data'

export interface ImportSourceInfo {
  dir: string
  modifiedAt: string
  sizeBytes: number
}

/** Describes a data folder that can be imported, or null if it has no diamond.db. */
export function describeImportSource(dir: string): ImportSourceInfo | null {
  try {
    const stats = fs.statSync(path.join(dir, 'diamond.db'))
    if (!stats.isFile()) return null
    return { dir, modifiedAt: stats.mtime.toISOString(), sizeBytes: stats.size }
  } catch {
    return null
  }
}

/**
 * Takes a consistent copy of another app's database into `destPath` without writing to
 * the source (opened read-only), then checks the copy is a healthy DP Jewels database.
 * Throws a plain-language Error if not.
 */
export async function snapshotDatabase(sourcePath: string, destPath: string): Promise<void> {
  fs.rmSync(destPath, { force: true })
  let source: Database.Database
  try {
    source = new Database(sourcePath, { readonly: true, fileMustExist: true })
  } catch {
    throw new Error("The data file on the PC couldn't be opened. Close DP Jewels on the PC and try again.")
  }
  try {
    await source.backup(destPath)
  } catch {
    throw new Error("The data file on the PC couldn't be read. Close DP Jewels on the PC and try again.")
  } finally {
    source.close()
  }

  const copy = new Database(destPath, { readonly: true })
  try {
    const check = copy.pragma('quick_check') as Array<{ quick_check: string }>
    const healthy = check.length === 1 && check[0].quick_check === 'ok'
    const isOurs = copy
      .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name IN ('settings', 'stock_lots', 'trading_batches')`)
      .all().length === 3
    if (!healthy) throw new Error('The data file on the PC is damaged, so it was not copied.')
    if (!isOurs) throw new Error("That folder doesn't contain DP Jewels data.")
  } catch (error) {
    copy.close()
    fs.rmSync(destPath, { force: true })
    throw error
  }
  copy.close()
}

/**
 * Copies files from `srcDir` that don't already exist in `destDir` (never overwrites).
 * Returns how many were copied. A missing source folder copies nothing.
 */
export function copyMissingFiles(srcDir: string, destDir: string, filter: (name: string) => boolean = () => true): number {
  let names: string[]
  try {
    names = fs.readdirSync(srcDir).filter(filter)
  } catch {
    return 0
  }
  fs.mkdirSync(destDir, { recursive: true })
  let copied = 0
  for (const name of names) {
    const from = path.join(srcDir, name)
    const to = path.join(destDir, name)
    if (!fs.statSync(from).isFile() || fs.existsSync(to)) continue
    fs.copyFileSync(from, to)
    copied += 1
  }
  return copied
}
