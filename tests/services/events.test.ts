import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type Database from 'better-sqlite3'
import { createTestDb } from '../helpers/testDb'
import { createParty } from '../../src/main/services/parties'
import { createLot } from '../../src/main/services/lots'
import { createApproval, createApprovalResult } from '../../src/main/services/approvals'
import { createBatch } from '../../src/main/services/batches'
import { createInspection, createInspectionResult } from '../../src/main/services/inspections'
import { createRejectionAction } from '../../src/main/services/rejectionActions'
import { listAllEvents, listMovements, listOwnedMovements } from '../../src/main/services/events'

let db: Database.Database
let cleanup: () => void

beforeEach(() => {
  ;({ db, cleanup } = createTestDb())
})
afterEach(() => cleanup())

describe('v_events — owned stock', () => {
  it('produces a Buy, Send Approval, Approved and Returned event, never leaking internal table names', () => {
    const supplier = createParty(db, { diamond_type: 'NATURAL', name: 'Sup', role: 'SUPPLIER' })
    const buyer = createParty(db, { diamond_type: 'NATURAL', name: 'Buy', role: 'BUYER' })
    const lot = createLot(db, {
      diamond_type: 'NATURAL',
      supplier_id: supplier.id,
      shape: 'Round',
      size: '0.03',
      carats_mct: 5000,
      purchase_rate_paise: 1000000,
      purchase_date: '2026-10-01'
    })
    const approval = createApproval(db, {
      lot_id: lot.id,
      buyer_id: buyer.id,
      date_sent: '2026-10-05',
      carats_sent_mct: 5000
    })
    createApprovalResult(db, {
      approval_id: approval.id,
      result_date: '2026-10-08',
      approved_mct: 3000,
      returned_mct: 2000,
      final_rate_paise: 1250000
    })

    const events = listAllEvents(db, {})
    const types = events.map((e) => e.event).sort()
    expect(types).toEqual(['Approved', 'Buy', 'Returned', 'Send Approval'])

    for (const e of events) {
      expect(e.ref_no).not.toMatch(/stock_lots|approval_results|ledger/)
      expect(e.module).toBe('NATURAL')
    }

    const approved = events.find((e) => e.event === 'Approved')!
    expect(approved.carats_mct).toBe(3000)
    expect(approved.amount_paise).toBe(3750000)
    const returned = events.find((e) => e.event === 'Returned')!
    expect(returned.carats_mct).toBe(2000)
    expect(returned.amount_paise).toBeNull()

    // Owned movements show the LOT number on every row (not the approval number)
    const movements = listOwnedMovements(db, 'NATURAL')
    expect(movements.map((m) => m.movement)).toEqual([
      'Bought Stock',
      'Sent on Approval',
      'Approved / Sold',
      'Returned to Stock'
    ])
    for (const m of movements) expect(m.batchNo).toBe(lot.lot_no)
    expect(movements[0]).toMatchObject({ from: 'Sup', carats_mct: 5000 })
    expect(movements[1]).toMatchObject({ to: 'Buy', carats_mct: 5000 })
    // Lab Grown scope sees none of the Natural lot's movements
    expect(listOwnedMovements(db, 'LAB_GROWN')).toEqual([])
  })
})

describe('v_events — trading, including KEEP/RETURN split', () => {
  it('splits a mixed result into Approved and Rejected, and rejection actions by decision', () => {
    const supplier = createParty(db, { diamond_type: 'LAB_GROWN', name: 'HK', role: 'SUPPLIER' })
    const buyer = createParty(db, { diamond_type: 'LAB_GROWN', name: 'Buyer', role: 'BUYER' })
    const batch = createBatch(db, {
      diamond_type: 'LAB_GROWN',
      supplier_id: supplier.id,
      shape: 'Round',
      size: '1/10',
      total_mct: 10000,
      supplier_rate_paise: 200000,
      date_received: '2026-06-25'
    })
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
    createRejectionAction(db, {
      inspection_id: inspection.id,
      action_date: '2026-06-30',
      decision: 'RETURN_TO_SUPPLIER',
      carats_mct: 1000
    })

    const events = listAllEvents(db, {})
    const trading = events.filter((e) => e.module === 'TRADING')
    expect(trading.map((e) => e.event).sort()).toEqual([
      'Approved',
      'Kept into Stock',
      'Received Stock',
      'Rejected',
      'Returned to Supplier',
      'Sent for Inspection'
    ])
    // The Keep also created a Lab Grown lot, which shows as a purchase in that section.
    const owned = events.filter((e) => e.module !== 'TRADING')
    expect(owned.map((e) => [e.module, e.event, e.carats_mct])).toEqual([['LAB_GROWN', 'Buy', 2000]])
  })
})

describe('listMovements', () => {
  it('uses the business name instead of MIDDLEMAN and shows the real batch number, not an internal id', () => {
    const supplier = createParty(db, { diamond_type: 'LAB_GROWN', name: 'HK', role: 'SUPPLIER' })
    const buyer = createParty(db, { diamond_type: 'LAB_GROWN', name: 'Buyer', role: 'BUYER' })
    const batch = createBatch(db, {
      diamond_type: 'LAB_GROWN',
      supplier_id: supplier.id,
      shape: 'Round',
      size: '1/10',
      total_mct: 5000,
      supplier_rate_paise: 200000,
      date_received: '2026-06-25'
    })
    createInspection(db, { batch_id: batch.id, buyer_id: buyer.id, date_sent: '2026-06-26', carats_sent_mct: 5000 })

    const movements = listMovements(db, batch.id)
    expect(movements.every((m) => m.batchNo === batch.batch_no)).toBe(true)
    expect(movements.every((m) => /^\d+$/.test(m.batchNo) === false)).toBe(true)

    const received = movements.find((m) => m.movement === 'Received Stock')!
    expect(received.from).toBe('HK')
    expect(received.to).toBe('Self') // default business name
  })
})
