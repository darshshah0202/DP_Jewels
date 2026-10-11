import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type Database from 'better-sqlite3'
import { createTestDb, nowIso } from '../helpers/testDb'
import { nextDocumentNumber } from '../../src/main/services/numbering'

let db: Database.Database
let cleanup: () => void

beforeEach(() => {
  ;({ db, cleanup } = createTestDb())
})

afterEach(() => cleanup())

function insertParty(): number {
  const now = nowIso()
  const info = db
    .prepare(
      `INSERT INTO parties (diamond_type, name, role, created_at, updated_at)
       VALUES ('NATURAL', 'Test Supplier', 'SUPPLIER', ?, ?)`
    )
    .run(now, now)
  return Number(info.lastInsertRowid)
}

function insertLot(lotNo: string, supplierId: number, purchaseDate: string, voided = false): void {
  const now = nowIso()
  db.prepare(
    `INSERT INTO stock_lots
       (lot_no, diamond_type, supplier_id, shape, size, carats_mct, purchase_rate_paise,
        purchase_amount_paise, purchase_date, created_at, updated_at, voided_at, void_reason)
     VALUES (?, 'NATURAL', ?, 'Round', '0.03', 5000, 450000, 2250000, ?, ?, ?, ?, ?)`
  ).run(lotNo, supplierId, purchaseDate, now, now, voided ? now : null, voided ? 'test' : null)
}

describe('nextDocumentNumber', () => {
  it('starts at 001 for a fresh prefix+date', () => {
    expect(nextDocumentNumber(db, 'NAT', '2026-10-11')).toBe('NAT-20261011-001')
  })

  it('increments per existing row for the same prefix+date', () => {
    const supplierId = insertParty()
    insertLot('NAT-20261011-001', supplierId, '2026-10-11')
    expect(nextDocumentNumber(db, 'NAT', '2026-10-11')).toBe('NAT-20261011-002')
    insertLot('NAT-20261011-002', supplierId, '2026-10-11')
    expect(nextDocumentNumber(db, 'NAT', '2026-10-11')).toBe('NAT-20261011-003')
  })

  it('does not reuse the number of a voided document', () => {
    const supplierId = insertParty()
    insertLot('NAT-20261011-001', supplierId, '2026-10-11', true)
    expect(nextDocumentNumber(db, 'NAT', '2026-10-11')).toBe('NAT-20261011-002')
  })

  it('is independent per date', () => {
    const supplierId = insertParty()
    insertLot('NAT-20261011-001', supplierId, '2026-10-11')
    expect(nextDocumentNumber(db, 'NAT', '2026-10-12')).toBe('NAT-20261012-001')
  })

  it('NAT and LAB share stock_lots but number independently by prefix', () => {
    const supplierId = insertParty()
    insertLot('NAT-20261011-001', supplierId, '2026-10-11')
    expect(nextDocumentNumber(db, 'LAB', '2026-10-11')).toBe('LAB-20261011-001')
  })
})
