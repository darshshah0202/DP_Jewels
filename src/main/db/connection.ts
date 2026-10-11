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

  db.pragma('journal_mode = DELETE')
  db.pragma('synchronous = FULL')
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
