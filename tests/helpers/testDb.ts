import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { runMigrations } from '../../src/main/db/migrate'

export function createTestDb(): { db: Database.Database; cleanup: () => void } {
  const file = path.join(os.tmpdir(), `diamond-inventory-test-${Date.now()}-${Math.random().toString(36).slice(2)}.db`)
  const db = new Database(file)
  db.pragma('foreign_keys = ON')
  runMigrations(db)

  return {
    db,
    cleanup: () => {
      db.close()
      fs.rmSync(file, { force: true })
    }
  }
}

export function nowIso(): string {
  return new Date().toISOString()
}
