import type Database from 'better-sqlite3'
import type { DiamondType, Party, PartyRole } from '@shared/types'
import { IpcError } from '../ipcResult'
import { nowIso } from '../util'

const USAGE_QUERIES = [
  `SELECT COUNT(*) AS c FROM stock_lots WHERE supplier_id = ?`,
  `SELECT COUNT(*) AS c FROM approvals WHERE buyer_id = ?`,
  `SELECT COUNT(*) AS c FROM trading_batches WHERE supplier_id = ?`,
  `SELECT COUNT(*) AS c FROM inspections WHERE buyer_id = ?`,
  `SELECT COUNT(*) AS c FROM buyer_payments WHERE buyer_id = ?`
]

function toParty(row: Record<string, unknown>): Party {
  return {
    id: row.id as number,
    diamond_type: row.diamond_type as DiamondType,
    name: row.name as string,
    role: row.role as PartyRole,
    phone: (row.phone as string | null) ?? null,
    is_active: Boolean(row.is_active),
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    record_count: Number(row.record_count ?? 0)
  }
}

export function recordCountForParty(db: Database.Database, id: number): number {
  let total = 0
  for (const sql of USAGE_QUERIES) {
    const row = db.prepare(sql).get(id) as { c: number }
    total += row.c
  }
  return total
}

export function listParties(
  db: Database.Database,
  filters: { diamond_type?: DiamondType; role?: PartyRole; showInactive?: boolean }
): Party[] {
  const clauses: string[] = []
  const params: unknown[] = []

  if (filters.diamond_type) {
    clauses.push('diamond_type = ?')
    params.push(filters.diamond_type)
  }
  if (filters.role) {
    clauses.push('(role = ? OR role = ?)')
    params.push(filters.role, 'BOTH')
  }
  if (!filters.showInactive) {
    clauses.push('is_active = 1')
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  const rows = db
    .prepare(`SELECT * FROM parties ${where} ORDER BY name COLLATE NOCASE`)
    .all(...params) as Record<string, unknown>[]

  return rows.map((row) => {
    const party = toParty(row)
    party.record_count = recordCountForParty(db, party.id)
    return party
  })
}

export function createParty(
  db: Database.Database,
  input: { diamond_type: DiamondType; name: string; role: PartyRole; phone?: string }
): Party {
  const existing = db
    .prepare(`SELECT id FROM parties WHERE diamond_type = ? AND name = ? COLLATE NOCASE`)
    .get(input.diamond_type, input.name)
  if (existing) {
    throw new IpcError('VALIDATION', `A party named "${input.name}" already exists`, 'name')
  }

  const now = nowIso()
  const info = db
    .prepare(
      `INSERT INTO parties (diamond_type, name, role, phone, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)`
    )
    .run(input.diamond_type, input.name.trim(), input.role, input.phone?.trim() ?? null, now, now)

  const row = db.prepare(`SELECT * FROM parties WHERE id = ?`).get(info.lastInsertRowid) as Record<
    string,
    unknown
  >
  return toParty(row)
}

export function updateParty(
  db: Database.Database,
  id: number,
  patch: { name?: string; role?: PartyRole; phone?: string }
): Party {
  const current = db.prepare(`SELECT * FROM parties WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Party not found')

  if (patch.name !== undefined) {
    const duplicate = db
      .prepare(
        `SELECT id FROM parties WHERE diamond_type = ? AND name = ? COLLATE NOCASE AND id != ?`
      )
      .get(current.diamond_type, patch.name, id)
    if (duplicate) {
      throw new IpcError('VALIDATION', `A party named "${patch.name}" already exists`, 'name')
    }
  }

  const name = patch.name !== undefined ? patch.name.trim() : (current.name as string)
  const role = patch.role ?? (current.role as PartyRole)
  const phone = patch.phone !== undefined ? patch.phone.trim() : (current.phone as string | null)

  db.prepare(`UPDATE parties SET name = ?, role = ?, phone = ?, updated_at = ? WHERE id = ?`).run(
    name,
    role,
    phone,
    nowIso(),
    id
  )

  const row = db.prepare(`SELECT * FROM parties WHERE id = ?`).get(id) as Record<string, unknown>
  return toParty(row)
}

export function setPartyActive(db: Database.Database, id: number, isActive: boolean): Party {
  db.prepare(`UPDATE parties SET is_active = ?, updated_at = ? WHERE id = ?`).run(
    isActive ? 1 : 0,
    nowIso(),
    id
  )
  const row = db.prepare(`SELECT * FROM parties WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!row) throw new IpcError('NOT_FOUND', 'Party not found')
  return toParty(row)
}

export function deleteParty(db: Database.Database, id: number): void {
  const current = db.prepare(`SELECT id FROM parties WHERE id = ?`).get(id)
  if (!current) throw new IpcError('NOT_FOUND', 'Party not found')

  if (recordCountForParty(db, id) > 0) {
    throw new IpcError('LOCKED', 'This party has existing records and can only be deactivated')
  }

  db.prepare(`DELETE FROM parties WHERE id = ?`).run(id)
}
