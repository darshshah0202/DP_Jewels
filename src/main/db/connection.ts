import Database from 'better-sqlite3'
import { DB_PATH } from '../paths'

export class DatabaseDamagedError extends Error {
  constructor() {
    super('Database failed its integrity check')
    this.name = 'DatabaseDamagedError'
  }
}

export function openDatabase(): Database.Database {
  const db = new Database(DB_PATH)

  // Settings chosen for a slow, removable pendrive (CLAUDE.md §3.4):
  // - journal_mode=DELETE: a rollback journal that exists only during a write. At rest the
  //   data is ONE file, so copying diamond.db (or a backup) is always complete. WAL is not
  //   used: it keeps committed changes in a separate -wal file plus a memory-mapped -shm
  //   file, so pulling the drive or copying just the .db can lose recent saves.
  // - synchronous=FULL: each save is flushed to the drive before it is reported as done.
  //   If the drive is pulled mid-save, the leftover -journal lets SQLite undo the half-written
  //   change on the next open, so the file returns to the last completed save.
  // - temp_store=MEMORY: sorting/temporary tables stay in RAM, avoiding extra slow writes
  //   to the pendrive.
  db.pragma('journal_mode = DELETE')
  db.pragma('synchronous = FULL')
  db.pragma('temp_store = MEMORY')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')

  const result = db.pragma('quick_check') as Array<{ quick_check: string }>
  const ok = result.length === 1 && result[0].quick_check === 'ok'
  if (!ok) {
    db.close()
    throw new DatabaseDamagedError()
  }

  return db
}
