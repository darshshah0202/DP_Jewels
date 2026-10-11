import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type Database from 'better-sqlite3'
import { createTestDb } from '../helpers/testDb'
import { createLot, updateLot, getLotWithBalances } from '../../src/main/services/lots'
import { createApproval, createApprovalResult, voidApproval } from '../../src/main/services/approvals'
import { createParty } from '../../src/main/services/parties'
import { listMasterOptions } from '../../src/main/services/masters'

let db: Database.Database
let cleanup: () => void

beforeEach(() => {
  ;({ db, cleanup } = createTestDb())
})
afterEach(() => cleanup())

function setupPartiesAndLot() {
  const supplier = createParty(db, { diamond_type: 'NATURAL', name: 'Supplier A', role: 'SUPPLIER' })
  const buyer = createParty(db, { diamond_type: 'NATURAL', name: 'Buyer A', role: 'BUYER' })
  const lot = createLot(db, {
    diamond_type: 'NATURAL',
    supplier_id: supplier.id,
    shape: 'round',
    size: '0.03',
    carats_mct: 5000,
    purchase_rate_paise: 1000000,
    purchase_date: '2026-10-01'
  })
  return { supplier, buyer, lot }
}

describe('createLot', () => {
  it('generates a lot number and computes the purchase amount', () => {
    const { lot } = setupPartiesAndLot()
    expect(lot.lot_no).toBe('NAT-20261001-001')
    expect(lot.purchase_amount_paise).toBe(5000000) // 5.000ct x Rs10,000 = Rs50,000
    expect(lot.balances.status).toBe('IN_STOCK')
  })

  it('upserts the typed shape into master_options with trimmed, canonical casing', () => {
    setupPartiesAndLot()
    const shapes = listMasterOptions(db, 'SHAPE')
    expect(shapes).toHaveLength(1)
    expect(shapes[0].value).toBe('round')

    // A second lot typing "Round" (different case) should reuse the existing spelling.
    const supplier = db.prepare(`SELECT id FROM parties LIMIT 1`).get() as { id: number }
    const lot2 = createLot(db, {
      diamond_type: 'NATURAL',
      supplier_id: supplier.id,
      shape: 'Round',
      size: '0.05',
      carats_mct: 2000,
      purchase_rate_paise: 500000,
      purchase_date: '2026-10-02'
    })
    expect(lot2.shape).toBe('round')
    expect(listMasterOptions(db, 'SHAPE')).toHaveLength(1)
  })
})

describe('Scenario 4 — full owned-stock flow through the service layer', () => {
  it('matches the spec example exactly', () => {
    const { buyer, lot } = setupPartiesAndLot()

    const approval = createApproval(db, {
      lot_id: lot.id,
      buyer_id: buyer.id,
      date_sent: '2026-10-05',
      carats_sent_mct: 5000
    })
    expect(approval.approval_no).toBe('APR-20261005-001')

    createApprovalResult(db, {
      approval_id: approval.id,
      result_date: '2026-10-08',
      approved_mct: 3000,
      returned_mct: 2000,
      final_rate_paise: 1250000
    })

    const finalLot = getLotWithBalances(db, lot.id)
    expect(finalLot.balances.available).toBe(2000)
    expect(finalLot.balances.sold).toBe(3000)
    expect(finalLot.balances.profit_paise).toBe(750000)
    expect(finalLot.balances.status).toBe('IN_STOCK')
  })
})

describe('Scenario 5 — invariant failure on edit rolls back', () => {
  it('rejects reducing total carats below what has already been sent, and changes nothing', () => {
    const { buyer, lot } = setupPartiesAndLot()
    createApproval(db, { lot_id: lot.id, buyer_id: buyer.id, date_sent: '2026-10-05', carats_sent_mct: 4000 })

    const before = getLotWithBalances(db, lot.id)

    expect(() => updateLot(db, { id: lot.id, carats_mct: 1000 })).toThrow()

    const after = getLotWithBalances(db, lot.id)
    expect(after.carats_mct).toBe(before.carats_mct)
    expect(after.balances).toEqual(before.balances)
  })
})

describe('voidApproval', () => {
  it('is blocked while an active result exists', () => {
    const { buyer, lot } = setupPartiesAndLot()
    const approval = createApproval(db, {
      lot_id: lot.id,
      buyer_id: buyer.id,
      date_sent: '2026-10-05',
      carats_sent_mct: 5000
    })
    createApprovalResult(db, {
      approval_id: approval.id,
      result_date: '2026-10-06',
      approved_mct: 5000,
      returned_mct: 0,
      final_rate_paise: 1200000
    })

    expect(() => voidApproval(db, approval.id, 'test')).toThrow()
  })
})

describe('cross-diamond-type validation', () => {
  it('rejects a supplier from the other diamond type', () => {
    const labSupplier = createParty(db, { diamond_type: 'LAB_GROWN', name: 'Lab Supplier', role: 'SUPPLIER' })
    expect(() =>
      createLot(db, {
        diamond_type: 'NATURAL',
        supplier_id: labSupplier.id,
        shape: 'round',
        size: '0.03',
        carats_mct: 1000,
        purchase_rate_paise: 100000,
        purchase_date: '2026-10-01'
      })
    ).toThrow()
  })
})
