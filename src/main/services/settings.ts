import type Database from 'better-sqlite3'
import type { Settings, ThemeSetting } from '@shared/types'
import type { SettingsUpdateInput } from '@shared/schemas'

const DEFAULTS: Record<string, string> = {
  business_name: 'Self',
  business_phone: '',
  theme: 'system'
}

function nowIso(): string {
  return new Date().toISOString()
}

export function getSetting(db: Database.Database, key: string): string | null {
  const row = db.prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as
    | { value: string }
    | undefined
  return row ? row.value : null
}

export function setSetting(db: Database.Database, key: string, value: string): void {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, value)
}

export function getSettings(db: Database.Database): Settings {
  const businessName = getSetting(db, 'business_name') ?? DEFAULTS.business_name
  const businessPhone = getSetting(db, 'business_phone') ?? DEFAULTS.business_phone
  const theme = (getSetting(db, 'theme') ?? DEFAULTS.theme) as ThemeSetting
  const lastBackupAt = getSetting(db, 'last_backup_at')
  const schemaVersion = Number(getSetting(db, 'schema_version') ?? '0')

  return {
    business_name: businessName,
    business_phone: businessPhone,
    theme,
    last_backup_at: lastBackupAt,
    schema_version: schemaVersion
  }
}

export function updateSettings(db: Database.Database, input: SettingsUpdateInput): Settings {
  const apply = db.transaction(() => {
    if (input.business_name !== undefined) setSetting(db, 'business_name', input.business_name)
    if (input.business_phone !== undefined) setSetting(db, 'business_phone', input.business_phone)
    if (input.theme !== undefined) setSetting(db, 'theme', input.theme)
  })
  apply()
  return getSettings(db)
}

export function touchLastBackupAt(db: Database.Database): void {
  setSetting(db, 'last_backup_at', nowIso())
}
