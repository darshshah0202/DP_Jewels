import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type Database from 'better-sqlite3'
import { createTestDb } from '../helpers/testDb'
import { createBatch, getBatchWithBalances, voidBatch } from '../../src/main/services/batches'
import {
  createInspection,
  createInspectionResult,
  createRejectionAction,
  voidInspection
} from '../../src/main/services/inspections'
import { createParty } from '../../src/main/services/parties'

let db: Database.Database
let cleanup: () => void

beforeEach(() => {
  ;({ db, cleanup } = createTestDb())
})
afterEach(() => cleanup())

function setup(totalMct: number, supplierRatePaise: number) {
  const supplier = createParty(db, { diamond_type: 'LAB_GROWN', name: 'HK', role: 'SUPPLIER' })
  const buyer = createParty(db, { diamond_type: 'LAB_GROWN', name: 'B ARUNKUMAR', role: 'BUYER' })
  const batch = createBatch(db, {
    diamond_type: 'LAB_GROWN',
    supplier_id: supplier.id,
    shape: 'Round',
    size: '1/10',
    total_mct: totalMct,
    supplier_rate_paise: supplierRatePaise,
    date_received: '2026-06-25'
  })
  return { supplier, buyer, batch }
}

describe('Scenario 1 — batch with partial results, return, then payment', () => {
  it('matches the spec example exactly through the real service layer', () => {
    const { buyer, batch } = setup(60000, 450000) // 60.000 ct @ Rs4,500

    const inspection = createInspection(db, {
      batch_id: batch.id,
      buyer_id: buyer.id,
      date_sent: '2026-06-26',
      carats_sent_mct: 60000
    })
    expect(inspection.inspection_no).toBe('INS-20260626-001')

    createInspectionResult(db, {
      inspection_id: inspection.id,
      result_date: '2026-06-28',
      approved_mct: 51670,
      rejected_mct: 5000,
      final_rate_paise: 500000
    })
    createInspectionResult(db, {
      inspection_id: inspection.id,
      result_date: '2026-06-29',
      approved_mct: 3330,
      rejected_mct: 0,
      final_rate_paise: 500000
    })
    createRejectionAction(db, {
      inspection_id: inspection.id,
      action_date: '2026-06-30',
      decision: 'RETURN_TO_SUPPLIER',
      carats_mct: 5000
    })

    const final = getBatchWithBalances(db, batch.id)
    expect(final.balances.in_hand).toBe(0)
    expect(final.balances.in_inspection).toBe(0)
    expect(final.balances.pending_rejected).toBe(0)
    expect(final.balances.sold).toBe(55000)
    expect(final.balances.returned_to_supplier).toBe(5000)
    expect(final.balances.status).toBe('READY_FOR_PAYMENT')
    expect(final.balances.supplier_payable_paise).toBe(24750000)
  })
})

describe('Scenario 2 — second batch + buyer payment numbers', () => {
  it('matches the spec example exactly', () => {
    const { buyer, batch } = setup(10000, 200000) // 10.000 ct @ Rs2,000

    const inspection = createInspection(db, {
      batch_id: batch.id,
      buyer_id: buyer.id,
      date_sent: '2026-06-26',
      carats_sent_mct: 10000
    })
    createInspectionResult(db, {
      inspection_id: inspection.id,
      result_date: '2026-06-28',
      approved_mct: 7000,
      rejected_mct: 3000,
      final_rate_paise: 260000
    })
    createRejectionAction(db, {
      inspection_id: inspection.id,
      action_date: '2026-06-29',
      decision: 'RETURN_TO_SUPPLIER',
      carats_mct: 3000
    })

    const final = getBatchWithBalances(db, batch.id)
    expect(final.balances.supplier_payable_paise).toBe(1400000)
    expect(final.balances.buyer_receivable_paise).toBe(1820000)
    expect(final.balances.profit_paise).toBe(420000)
  })
})

describe('Scenario 3 — KEEP puts stock back in hand', () => {
  it('increments in_hand and blocks READY_FOR_PAYMENT until resolved', () => {
    const { buyer, batch } = setup(10000, 200000)
    const inspection = createInspection(db, {
      batch_id: batch.id,
      buyer_id: buyer.id,
      date_sent: '2026-06-26',
      carats_sent_mct: 10000
    })
    createInspectionResult(db, {
      inspection_id: inspection.id,
      result_date: '2026-06-28',
      approved_mct: 7000,
      rejected_mct: 3000,
      final_rate_paise: 260000
    })
    createRejectionAction(db, {
      inspection_id: inspection.id,
      action_date: '2026-06-29',
      decision: 'KEEP',
      carats_mct: 2000
    })

    const afterKeep = getBatchWithBalances(db, batch.id)
    expect(afterKeep.balances.in_hand).toBe(2000)
    expect(afterKeep.balances.pending_rejected).toBe(1000)
    expect(afterKeep.balances.status).toBe('REJECTED_PENDING')

    // The 2.000 ct kept can be sent to another buyer
    const inspection2 = createInspection(db, {
      batch_id: batch.id,
      buyer_id: buyer.id,
      date_sent: '2026-06-30',
      carats_sent_mct: 2000
    })
    expect(inspection2.inspection_no).toBe('INS-20260630-001')
    const afterResend = getBatchWithBalances(db, batch.id)
    expect(afterResend.balances.in_hand).toBe(0)
    expect(afterResend.balances.in_inspection).toBe(2000)
  })
})

describe('voidInspection', () => {
  it('is blocked while an active result exists', () => {
    const { buyer, batch } = setup(10000, 200000)
    const inspection = createInspection(db, {
      batch_id: batch.id,
      buyer_id: buyer.id,
      date_sent: '2026-06-26',
      carats_sent_mct: 10000
    })
    createInspectionResult(db, {
      inspection_id: inspection.id,
      result_date: '2026-06-28',
      approved_mct: 10000,
      rejected_mct: 0,
      final_rate_paise: 260000
    })
    expect(() => voidInspection(db, inspection.id, 'test')).toThrow()
  })
})

describe('voidBatch', () => {
  it('is blocked while an active inspection exists', () => {
    const { buyer, batch } = setup(10000, 200000)
    createInspection(db, { batch_id: batch.id, buyer_id: buyer.id, date_sent: '2026-06-26', carats_sent_mct: 5000 })
    expect(() => voidBatch(db, batch.id, 'test')).toThrow()
  })
})

describe('cross-diamond-type validation', () => {
  it('rejects a buyer from the other diamond type', () => {
    const { batch } = setup(10000, 200000)
    const naturalBuyer = createParty(db, { diamond_type: 'NATURAL', name: 'Nat Buyer', role: 'BUYER' })
    expect(() =>
      createInspection(db, {
        batch_id: batch.id,
        buyer_id: naturalBuyer.id,
        date_sent: '2026-06-26',
        carats_sent_mct: 5000
      })
    ).toThrow()
  })
})
