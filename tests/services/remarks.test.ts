import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import Database from 'better-sqlite3'
import { createTestDb } from '../helpers/testDb'
import { runMigrations } from '../../src/main/db/migrate'
import migration001 from '../../src/main/db/migrations/001_init.sql?raw'
import migration002 from '../../src/main/db/migrations/002_events_view.sql?raw'
import { createParty } from '../../src/main/services/parties'
import { createLot, updateLot } from '../../src/main/services/lots'
import { createBatch } from '../../src/main/services/batches'
import { deleteMasterOption, listMasterOptions } from '../../src/main/services/masters'

let db: Database.Database
let cleanup: () => void

beforeEach(() => {
  ;({ db, cleanup } = createTestDb())
})
afterEach(() => cleanup())

function remarkValues(): string[] {
  return listMasterOptions(db, 'REMARK').map((o) => o.value)
}

function newLot(notes: string | undefined, saveToList: boolean) {
  const supplier =
    (db.prepare(`SELECT id FROM parties WHERE name = 'Sup'`).get() as { id: number } | undefined) ??
    createParty(db, { diamond_type: 'NATURAL', name: 'Sup', role: 'SUPPLIER' })
  return createLot(db, {
    diamond_type: 'NATURAL',
    supplier_id: supplier.id,
    shape: 'Round',
    size: '0.03',
    carats_mct: 1000,
    purchase_rate_paise: 100000,
    purchase_date: '2026-11-01',
    notes,
    save_remark_to_list: saveToList
  })
}

describe('saved remarks', () => {
  it('adds a new remark to the list on save, deduping case and surrounding spaces', () => {
    const a = newLot('Good lustre', true)
    expect(a.notes).toBe('Good lustre')
    expect(remarkValues()).toEqual(['Good lustre'])

    // Same remark typed differently reuses the saved spelling and adds no duplicate
    const b = newLot('  good LUSTRE ', true)
    expect(b.notes).toBe('Good lustre')
    expect(remarkValues()).toEqual(['Good lustre'])
  })

  it('keeps a Custom remark on the record only', () => {
    const lot = newLot('Only for this parcel', false)
    expect(lot.notes).toBe('Only for this parcel')
    expect(remarkValues()).toEqual([])
  })

  it('allows an empty remark, and clearing a remark on edit', () => {
    const lot = newLot(undefined, false)
    expect(lot.notes).toBeNull()
    const withRemark = newLot('Temp', false)
    const cleared = updateLot(db, { id: withRemark.id, notes: '' })
    expect(cleared.notes).toBeNull()
  })

  it('applies to trading batch remarks too', () => {
    const supplier = createParty(db, { diamond_type: 'LAB_GROWN', name: 'HK', role: 'SUPPLIER' })
    const batch = createBatch(db, {
      diamond_type: 'LAB_GROWN',
      supplier_id: supplier.id,
      shape: 'Round',
      size: '1/10',
      total_mct: 1000,
      supplier_rate_paise: 100000,
      date_received: '2026-11-01',
      remarks: 'Memo basis',
      save_remark_to_list: true
    })
    expect(batch.remarks).toBe('Memo basis')
    expect(remarkValues()).toEqual(['Memo basis'])
  })

  it('deletes a remark from the list even when used, without changing records that use it', () => {
    const lot = newLot('Good lustre', true)
    const option = listMasterOptions(db, 'REMARK')[0]
    deleteMasterOption(db, option.id)
    expect(remarkValues()).toEqual([])
    const row = db.prepare(`SELECT notes FROM stock_lots WHERE id = ?`).get(lot.id) as { notes: string }
    expect(row.notes).toBe('Good lustre')
  })

  it('still blocks deleting a used Size', () => {
    newLot(undefined, false)
    const size = listMasterOptions(db, 'SIZE')[0]
    expect(() => deleteMasterOption(db, size.id)).toThrow(/used by existing records/)
  })
})

describe('migration 003 on an existing database', () => {
  it('keeps every existing master option and record remark', () => {
    const file = path.join(os.tmpdir(), `diamond-inventory-mig-${Date.now()}.db`)
    const old = new Database(file)
    try {
      old.pragma('foreign_keys = ON')
      // A database as it looked before this change (schema version 2)
      old.exec(migration001)
      old.exec(migration002)
      old.prepare(`INSERT INTO settings (key, value) VALUES ('schema_version', '2')`).run()
      old.prepare(
        `INSERT INTO master_options (id, category, value, sort_order, is_active, created_at) VALUES (7, 'SIZE', '1/10', 3, 0, 'x')`
      ).run()
      old.prepare(
        `INSERT INTO parties (id, diamond_type, name, role, created_at, updated_at) VALUES (1, 'NATURAL', 'Sup', 'SUPPLIER', 'x', 'x')`
      ).run()
      old.prepare(
        `INSERT INTO trading_batches (batch_no, diamond_type, supplier_id, shape, size, total_mct, supplier_rate_paise, date_received, remarks, created_at, updated_at)
         VALUES ('TRD-20261001-001', 'NATURAL', 1, 'Round', '1/10', 1000, 100, '2026-10-01', 'old free text', 'x', 'x')`
      ).run()

      runMigrations(old, 3)

      expect(old.prepare(`SELECT value FROM settings WHERE key = 'schema_version'`).get()).toEqual({ value: '3' })
      expect(old.prepare(`SELECT * FROM master_options`).all()).toEqual([
        { id: 7, category: 'SIZE', value: '1/10', sort_order: 3, is_active: 0, created_at: 'x' }
      ])
      expect(old.prepare(`SELECT remarks FROM trading_batches`).get()).toEqual({ remarks: 'old free text' })
      // The new category is accepted
      old.prepare(
        `INSERT INTO master_options (category, value, sort_order, is_active, created_at) VALUES ('REMARK', 'r', 0, 1, 'x')`
      ).run()
    } finally {
      old.close()
      fs.rmSync(file, { force: true })
    }
  })
})
