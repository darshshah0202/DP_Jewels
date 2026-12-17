import type Database from 'better-sqlite3'
import migration001 from './migrations/001_init.sql?raw'
import migration002 from './migrations/002_events_view.sql?raw'
import migration003 from './migrations/003_remark_master.sql?raw'
import migration004 from './migrations/004_keep_to_stock.sql?raw'
import migration005 from './migrations/005_batch_invoice_no.sql?raw'
import migration006 from './migrations/006_buyer_invoice_no.sql?raw'

interface Migration {
  version: number
  name: string
  sql: string
}

// New migrations: add `src/main/db/migrations/NNN_name.sql`, import it here
// with `?raw`, and append it below. Never edit a migration once released.
const MIGRATIONS: Migration[] = [
  { version: 1, name: '001_init', sql: migration001 },
  { version: 2, name: '002_events_view', sql: migration002 },
  { version: 3, name: '003_remark_master', sql: migration003 },
  { version: 4, name: '004_keep_to_stock', sql: migration004 },
  { version: 5, name: '005_batch_invoice_no', sql: migration005 },
  { version: 6, name: '006_buyer_invoice_no', sql: migration006 }
]

function readCurrentVersion(db: Database.Database): number {
  const settingsTable = db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'settings'`)
    .get()
  if (!settingsTable) return 0

  const row = db.prepare(`SELECT value FROM settings WHERE key = 'schema_version'`).get() as
    | { value: string }
    | undefined
  return row ? Number(row.value) : 0
}

/** `targetVersion` is only for tests that need a database at an older schema. */
export function runMigrations(db: Database.Database, targetVersion = Infinity): void {
  const currentVersion = readCurrentVersion(db)

  const pending = MIGRATIONS.filter((m) => m.version > currentVersion && m.version <= targetVersion).sort(
    (a, b) => a.version - b.version
  )

  for (const migration of pending) {
    const apply = db.transaction(() => {
      db.exec(migration.sql)
      db.prepare(
        `INSERT INTO settings (key, value) VALUES ('schema_version', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      ).run(String(migration.version))
    })
    apply()
  }
}
