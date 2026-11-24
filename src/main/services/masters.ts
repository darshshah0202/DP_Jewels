import type Database from 'better-sqlite3'
import type { MasterCategory, MasterOption } from '@shared/types'
import { IpcError } from '../ipcResult'
import { nowIso } from '../util'

const RECORD_COLUMNS: Record<MasterCategory, Array<{ table: string; column: string }>> = {
  SHAPE: [
    { table: 'stock_lots', column: 'shape' },
    { table: 'trading_batches', column: 'shape' }
  ],
  SIZE: [
    { table: 'stock_lots', column: 'size' },
    { table: 'trading_batches', column: 'size' }
  ],
  COLOUR: [
    { table: 'stock_lots', column: 'colour' },
    { table: 'trading_batches', column: 'colour' }
  ],
  CLARITY: [
    { table: 'stock_lots', column: 'clarity' },
    { table: 'trading_batches', column: 'clarity' }
  ],
  STONE_TYPE: [{ table: 'stock_lots', column: 'stone_type' }],
  REMARK: [
    { table: 'stock_lots', column: 'notes' },
    { table: 'trading_batches', column: 'remarks' }
  ]
}

// Records store remarks as plain text, so deleting a saved remark from the list
// never changes them — deletion is always allowed for these categories.
const DELETABLE_WHILE_USED: ReadonlySet<MasterCategory> = new Set(['REMARK'])

function toMasterOption(row: Record<string, unknown>): MasterOption {
  return {
    id: row.id as number,
    category: row.category as MasterCategory,
    value: row.value as string,
    sort_order: row.sort_order as number,
    is_active: Boolean(row.is_active),
    created_at: row.created_at as string
  }
}

export function listMasterOptions(db: Database.Database, category?: MasterCategory): MasterOption[] {
  const rows = category
    ? db
        .prepare(`SELECT * FROM master_options WHERE category = ? ORDER BY sort_order, id`)
        .all(category)
    : db.prepare(`SELECT * FROM master_options ORDER BY category, sort_order, id`).all()
  return (rows as Record<string, unknown>[]).map(toMasterOption)
}

/**
 * Looks up (or creates) a master option by case-insensitive, trimmed value, returning
 * the canonically-stored spelling. Used when a workflow form is SAVED — never while typing —
 * so a cancelled form leaves no junk values behind. Returns null for an empty/absent value.
 */
export function resolveAndUpsertMasterValue(
  db: Database.Database,
  category: MasterCategory,
  rawValue: string | null | undefined
): string | null {
  if (!rawValue) return null
  const trimmed = rawValue.trim()
  if (!trimmed) return null

  const existing = db
    .prepare(`SELECT value FROM master_options WHERE category = ? AND value = ? COLLATE NOCASE`)
    .get(category, trimmed) as { value: string } | undefined
  if (existing) return existing.value

  const maxOrder = db
    .prepare(`SELECT COALESCE(MAX(sort_order), -1) AS m FROM master_options WHERE category = ?`)
    .get(category) as { m: number }

  db.prepare(
    `INSERT INTO master_options (category, value, sort_order, is_active, created_at) VALUES (?, ?, ?, 1, ?)`
  ).run(category, trimmed, maxOrder.m + 1, nowIso())

  return trimmed
}

/**
 * Resolves the remark text for a lot/batch write.
 * - undefined → field not being changed (update paths)
 * - empty/blank → null (remarks are optional)
 * - saveToList → stored in the REMARK list too (deduped case-insensitively; the
 *   existing spelling is reused), exactly like a new Size
 * - otherwise → a "Custom" one-off remark, kept on the record only
 */
export function resolveRemark(
  db: Database.Database,
  text: string | null | undefined,
  saveToList: boolean | undefined
): string | null | undefined {
  if (text === undefined) return undefined
  const trimmed = (text ?? '').trim()
  if (!trimmed) return null
  return saveToList ? resolveAndUpsertMasterValue(db, 'REMARK', trimmed) : trimmed
}

export function createMasterOption(
  db: Database.Database,
  category: MasterCategory,
  value: string
): MasterOption {
  const trimmed = value.trim()
  const existing = db
    .prepare(`SELECT id FROM master_options WHERE category = ? AND value = ? COLLATE NOCASE`)
    .get(category, trimmed)
  if (existing) {
    throw new IpcError('VALIDATION', `"${trimmed}" already exists in this list`, 'value')
  }

  const maxOrder = db
    .prepare(`SELECT COALESCE(MAX(sort_order), -1) AS m FROM master_options WHERE category = ?`)
    .get(category) as { m: number }

  const info = db
    .prepare(
      `INSERT INTO master_options (category, value, sort_order, is_active, created_at) VALUES (?, ?, ?, 1, ?)`
    )
    .run(category, trimmed, maxOrder.m + 1, nowIso())

  return toMasterOption(
    db.prepare(`SELECT * FROM master_options WHERE id = ?`).get(info.lastInsertRowid) as Record<
      string,
      unknown
    >
  )
}

export function renameMasterOption(
  db: Database.Database,
  id: number,
  newValue: string,
  alsoUpdateRecords: boolean
): MasterOption {
  const current = db.prepare(`SELECT * FROM master_options WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Master option not found')

  const trimmed = newValue.trim()
  const category = current.category as MasterCategory
  const oldValue = current.value as string

  const duplicate = db
    .prepare(
      `SELECT id FROM master_options WHERE category = ? AND value = ? COLLATE NOCASE AND id != ?`
    )
    .get(category, trimmed, id)
  if (duplicate) {
    throw new IpcError('VALIDATION', `"${trimmed}" already exists in this list`, 'value')
  }

  const apply = db.transaction(() => {
    db.prepare(`UPDATE master_options SET value = ? WHERE id = ?`).run(trimmed, id)
    if (alsoUpdateRecords && trimmed !== oldValue) {
      for (const { table, column } of RECORD_COLUMNS[category]) {
        db.prepare(`UPDATE ${table} SET ${column} = ? WHERE ${column} = ? COLLATE NOCASE`).run(
          trimmed,
          oldValue
        )
      }
    }
  })
  apply()

  return toMasterOption(
    db.prepare(`SELECT * FROM master_options WHERE id = ?`).get(id) as Record<string, unknown>
  )
}

export function reorderMasterOptions(
  db: Database.Database,
  category: MasterCategory,
  orderedIds: number[]
): void {
  const apply = db.transaction(() => {
    orderedIds.forEach((id, index) => {
      db.prepare(`UPDATE master_options SET sort_order = ? WHERE id = ? AND category = ?`).run(
        index,
        id,
        category
      )
    })
  })
  apply()
}

export function setMasterOptionActive(db: Database.Database, id: number, isActive: boolean): MasterOption {
  db.prepare(`UPDATE master_options SET is_active = ? WHERE id = ?`).run(isActive ? 1 : 0, id)
  const row = db.prepare(`SELECT * FROM master_options WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!row) throw new IpcError('NOT_FOUND', 'Master option not found')
  return toMasterOption(row)
}

export function deleteMasterOption(db: Database.Database, id: number): void {
  const current = db.prepare(`SELECT * FROM master_options WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Master option not found')

  const category = current.category as MasterCategory
  const value = current.value as string

  for (const { table, column } of DELETABLE_WHILE_USED.has(category) ? [] : RECORD_COLUMNS[category]) {
    const used = db
      .prepare(`SELECT 1 FROM ${table} WHERE ${column} = ? COLLATE NOCASE LIMIT 1`)
      .get(value)
    if (used) {
      throw new IpcError('LOCKED', `"${value}" is used by existing records and can't be deleted`)
    }
  }

  db.prepare(`DELETE FROM master_options WHERE id = ?`).run(id)
}
