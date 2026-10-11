import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type Database from 'better-sqlite3'
import { createTestDb } from '../helpers/testDb'
import { createParty } from '../../src/main/services/parties'
import { createLot } from '../../src/main/services/lots'
import { listMasterOptions } from '../../src/main/services/masters'
import { setupPassword } from '../../src/main/auth'
import { resetData } from '../../src/main/services/reset'

let db: Database.Database
let cleanup: () => void

beforeEach(() => {
  ;({ db, cleanup } = createTestDb())
})
afterEach(() => cleanup())

describe('resetData', () => {
  it('clears business rows but keeps settings, password and (by default) master lists', () => {
    setupPassword(db, 'secret123')
    const supplier = createParty(db, { diamond_type: 'NATURAL', name: 'Sup', role: 'SUPPLIER' })
    createLot(db, {
      diamond_type: 'NATURAL',
      supplier_id: supplier.id,
      shape: 'Round',
      size: '0.03',
      carats_mct: 1000,
      purchase_rate_paise: 100000,
      purchase_date: '2026-01-01'
    })

    resetData(db, { alsoClearMasterLists: false })

    const parties = db.prepare('SELECT COUNT(*) AS c FROM parties').get() as { c: number }
    const lots = db.prepare('SELECT COUNT(*) AS c FROM stock_lots').get() as { c: number }
    expect(parties.c).toBe(0)
    expect(lots.c).toBe(0)
    expect(listMasterOptions(db, 'SHAPE')).toHaveLength(1) // "Round" survives

    const passwordRow = db.prepare(`SELECT value FROM settings WHERE key = 'password_hash'`).get()
    expect(passwordRow).toBeDefined()
  })

  it('also clears master lists when asked', () => {
    const supplier = createParty(db, { diamond_type: 'NATURAL', name: 'Sup', role: 'SUPPLIER' })
    createLot(db, {
      diamond_type: 'NATURAL',
      supplier_id: supplier.id,
      shape: 'Round',
      size: '0.03',
      carats_mct: 1000,
      purchase_rate_paise: 100000,
      purchase_date: '2026-01-01'
    })

    resetData(db, { alsoClearMasterLists: true })
    expect(listMasterOptions(db, 'SHAPE')).toHaveLength(0)
  })

  it('lets document numbering start fresh after a reset', () => {
    const supplier = createParty(db, { diamond_type: 'NATURAL', name: 'Sup', role: 'SUPPLIER' })
    const lot = createLot(db, {
      diamond_type: 'NATURAL',
      supplier_id: supplier.id,
      shape: 'Round',
      size: '0.03',
      carats_mct: 1000,
      purchase_rate_paise: 100000,
      purchase_date: '2026-01-01'
    })
    expect(lot.lot_no).toBe('NAT-20260101-001')

    resetData(db, { alsoClearMasterLists: false })

    const supplier2 = createParty(db, { diamond_type: 'NATURAL', name: 'Sup2', role: 'SUPPLIER' })
    const lot2 = createLot(db, {
      diamond_type: 'NATURAL',
      supplier_id: supplier2.id,
      shape: 'Round',
      size: '0.03',
      carats_mct: 1000,
      purchase_rate_paise: 100000,
      purchase_date: '2026-01-01'
    })
    expect(lot2.lot_no).toBe('NAT-20260101-001')
  })
})
