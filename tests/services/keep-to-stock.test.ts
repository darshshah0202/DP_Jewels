import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type Database from 'better-sqlite3'
import { createTestDb } from '../helpers/testDb'
import { runMigrations } from '../../src/main/db/migrate'
import { createParty } from '../../src/main/services/parties'
import { createBatch, getBatchWithBalances } from '../../src/main/services/batches'
import { createInspection, createInspectionResult } from '../../src/main/services/inspections'
import { createRejectionAction, listRejectionActions, voidRejectionAction } from '../../src/main/services/rejectionActions'
import { getLotWithBalances, listLots, updateLot, voidLot } from '../../src/main/services/lots'
import { createApproval } from '../../src/main/services/approvals'
import { createSupplierPayment } from '../../src/main/services/payments'
import { listAllEvents } from '../../src/main/services/events'
import { resetData } from '../../src/main/services/reset'
import type { BatchBalances } from '../../src/shared/types'

let db: Database.Database
let cleanup: () => void

beforeEach(() => {
  ;({ db, cleanup } = createTestDb())
})
afterEach(() => cleanup())

function setup(totalMct = 10000, ratePaise = 200000) {
  const supplier = createParty(db, { diamond_type: 'NATURAL', name: 'SUP', role: 'SUPPLIER' })
  const buyer = createParty(db, { diamond_type: 'NATURAL', name: 'BUY', role: 'BUYER' })
  const batch = createBatch(db, {
    diamond_type: 'NATURAL',
    supplier_id: supplier.id,
    shape: 'Round',
    size: '0.03',
    colour: 'G',
    clarity: 'VS2',
    total_mct: totalMct,
    supplier_rate_paise: ratePaise,
    date_received: '2026-12-01'
  })
  return { supplier, buyer, batch }
}

function balances(batchId: number): BatchBalances {
  return getBatchWithBalances(db, batchId).balances
}

/** received = returned + kept + sold + still pending (in hand, in inspection, rejected pending). */
function expectTallies(batchId: number, totalMct: number): void {
  const b = balances(batchId)
  const pending = b.in_hand + b.in_inspection + b.pending_rejected
  expect(b.returned_to_supplier + b.kept + b.sold + pending).toBe(totalMct)
}

function naturalAvailable(): number {
  return listLots(db, { diamond_type: 'NATURAL' }).reduce((s, l) => s + l.balances.available, 0)
}

describe('Keep / Return straight from In Hand (receive 10, return 4, keep 6)', () => {
  it('tallies at every step across different days and adds kept carats to Natural stock', () => {
    const { batch } = setup()
    expectTallies(batch.id, 10000)

    createRejectionAction(db, { batch_id: batch.id, action_date: '2026-12-01', decision: 'RETURN_TO_SUPPLIER', carats_mct: 4000 })
    expect(balances(batch.id)).toMatchObject({ in_hand: 6000, returned_to_supplier: 4000, kept: 0 })
    expectTallies(batch.id, 10000)

    const first = createRejectionAction(db, { batch_id: batch.id, action_date: '2026-12-02', decision: 'KEEP', carats_mct: 2500 })
    expect(first.action.lot_no).toBe('NAT-20261202-001')
    expect(balances(batch.id)).toMatchObject({ in_hand: 3500, kept: 2500, status: 'IN_HAND' })
    expect(naturalAvailable()).toBe(2500)
    expectTallies(batch.id, 10000)

    createRejectionAction(db, { batch_id: batch.id, action_date: '2026-12-03', decision: 'KEEP', carats_mct: 3500 })
    const b = balances(batch.id)
    expect(b).toMatchObject({ in_hand: 0, kept: 6000, returned_to_supplier: 4000, status: 'READY_FOR_PAYMENT' })
    expect(b.supplier_payable_paise).toBe(1200000) // 6.000 ct x Rs2,000
    expect(naturalAvailable()).toBe(6000)
    expectTallies(batch.id, 10000)

    // The kept lot carries the batch's stone details, supplier and rate.
    const lot = getLotWithBalances(db, first.action.lot_id!)
    expect(lot).toMatchObject({
      diamond_type: 'NATURAL',
      supplier_name: 'SUP',
      shape: 'Round',
      size: '0.03',
      colour: 'G',
      clarity: 'VS2',
      carats_mct: 2500,
      purchase_rate_paise: 200000,
      purchase_amount_paise: 500000,
      purchase_date: '2026-12-02',
      source_batch_no: batch.batch_no
    })

    // Paying the supplier covers the kept carats.
    const payment = createSupplierPayment(db, { batch_id: batch.id, payment_date: '2026-12-04' })
    expect(payment.paid_mct).toBe(6000)
    expect(payment.amount_paise).toBe(1200000)
  })

  it('rejects keeping more than is in hand and leaves nothing behind', () => {
    const { batch } = setup()
    expect(() =>
      createRejectionAction(db, { batch_id: batch.id, action_date: '2026-12-02', decision: 'KEEP', carats_mct: 10001 })
    ).toThrow(/negative/)
    expect(listLots(db, { diamond_type: 'NATURAL', showVoided: true })).toHaveLength(0)
    expect(listRejectionActions(db, batch.id)).toHaveLength(0)
  })

  it("rejects a date before the batch's received date", () => {
    const { batch } = setup()
    expect(() =>
      createRejectionAction(db, { batch_id: batch.id, action_date: '2026-11-30', decision: 'KEEP', carats_mct: 1000 })
    ).toThrow(/before the date received/)
  })
})

describe('Keep / Return on carats a buyer rejected, partial and on different days', () => {
  it('tallies at every step', () => {
    const { buyer, batch } = setup()
    const ins = createInspection(db, { batch_id: batch.id, buyer_id: buyer.id, date_sent: '2026-12-01', carats_sent_mct: 8000 })
    expectTallies(batch.id, 10000)

    createInspectionResult(db, { inspection_id: ins.id, result_date: '2026-12-02', approved_mct: 3000, rejected_mct: 2000, final_rate_paise: 250000 })
    createInspectionResult(db, { inspection_id: ins.id, result_date: '2026-12-03', approved_mct: 0, rejected_mct: 3000, final_rate_paise: 0 })
    expect(balances(batch.id)).toMatchObject({ in_hand: 2000, sold: 3000, pending_rejected: 5000 })
    expectTallies(batch.id, 10000)

    createRejectionAction(db, { inspection_id: ins.id, action_date: '2026-12-03', decision: 'RETURN_TO_SUPPLIER', carats_mct: 1000 })
    createRejectionAction(db, { inspection_id: ins.id, action_date: '2026-12-04', decision: 'KEEP', carats_mct: 1500 })
    expectTallies(batch.id, 10000)
    createRejectionAction(db, { inspection_id: ins.id, action_date: '2026-12-05', decision: 'KEEP', carats_mct: 2500 })
    expect(balances(batch.id)).toMatchObject({ pending_rejected: 0, kept: 4000, returned_to_supplier: 1000, in_hand: 2000 })
    expectTallies(batch.id, 10000)

    // Remaining in-hand stock: keep it too, straight from hand.
    createRejectionAction(db, { batch_id: batch.id, action_date: '2026-12-05', decision: 'KEEP', carats_mct: 2000 })
    const b = balances(batch.id)
    expect(b).toMatchObject({ in_hand: 0, kept: 6000, sold: 3000, returned_to_supplier: 1000, status: 'READY_FOR_PAYMENT' })
    expect(b.supplier_payable_paise).toBe(1800000) // (3 sold + 6 kept) x Rs2,000
    expect(naturalAvailable()).toBe(6000)
    expect(listLots(db, { diamond_type: 'NATURAL' })).toHaveLength(3)
    expectTallies(batch.id, 10000)
  })
})

describe('Undoing a Keep reverses the stock entry', () => {
  it('voids the lot, puts the carats back where they came from', () => {
    const { buyer, batch } = setup()
    const ins = createInspection(db, { batch_id: batch.id, buyer_id: buyer.id, date_sent: '2026-12-01', carats_sent_mct: 4000 })
    createInspectionResult(db, { inspection_id: ins.id, result_date: '2026-12-02', approved_mct: 0, rejected_mct: 4000, final_rate_paise: 0 })
    const fromRejected = createRejectionAction(db, { inspection_id: ins.id, action_date: '2026-12-02', decision: 'KEEP', carats_mct: 4000 })
    const fromHand = createRejectionAction(db, { batch_id: batch.id, action_date: '2026-12-02', decision: 'KEEP', carats_mct: 1000 })
    expect(naturalAvailable()).toBe(5000)

    voidRejectionAction(db, fromHand.action.id, 'typo')
    expect(balances(batch.id)).toMatchObject({ in_hand: 6000, kept: 4000 })
    expect(getLotWithBalances(db, fromHand.action.lot_id!).voided_at).not.toBeNull()
    expect(naturalAvailable()).toBe(4000)

    voidRejectionAction(db, fromRejected.action.id, 'typo')
    expect(balances(batch.id)).toMatchObject({ pending_rejected: 4000, kept: 0 })
    expect(naturalAvailable()).toBe(0)
    expectTallies(batch.id, 10000)
  })

  it('is blocked while the kept lot is out on approval', () => {
    const { supplier, batch } = setup()
    void supplier
    const buyer = createParty(db, { diamond_type: 'NATURAL', name: 'OWN BUYER', role: 'BUYER' })
    const kept = createRejectionAction(db, { batch_id: batch.id, action_date: '2026-12-02', decision: 'KEEP', carats_mct: 3000 })
    const approval = createApproval(db, { lot_id: kept.action.lot_id!, buyer_id: buyer.id, date_sent: '2026-12-03', carats_sent_mct: 1000 })
    expect(() => voidRejectionAction(db, kept.action.id, 'x')).toThrow(new RegExp(`Void ${approval.approval_no} first`))
    expect(balances(batch.id).kept).toBe(3000)
  })

  it('is blocked once the supplier has been paid', () => {
    const { batch } = setup()
    const kept = createRejectionAction(db, { batch_id: batch.id, action_date: '2026-12-02', decision: 'KEEP', carats_mct: 10000 })
    createSupplierPayment(db, { batch_id: batch.id, payment_date: '2026-12-03' })
    expect(() => voidRejectionAction(db, kept.action.id, 'x')).toThrow(/supplier payment/)
  })
})

describe('A kept lot is controlled by its Keep', () => {
  it("can't be voided or have its carats / rate / date changed directly, but other fields can be edited", () => {
    const { batch } = setup()
    const kept = createRejectionAction(db, { batch_id: batch.id, action_date: '2026-12-02', decision: 'KEEP', carats_mct: 3000 })
    const lotId = kept.action.lot_id!
    expect(() => voidLot(db, lotId, 'x')).toThrow(/Void the Keep/)
    expect(() => updateLot(db, { id: lotId, carats_mct: 2000 })).toThrow(/kept from/)
    expect(() => updateLot(db, { id: lotId, purchase_rate_paise: 1 })).toThrow(/kept from/)
    // Same values (as an edit form sends them) plus a stone-type change are fine.
    const updated = updateLot(db, { id: lotId, carats_mct: 3000, stone_type: 'Melee' })
    expect(updated.stone_type).toBe('Melee')
  })
})

describe('Events', () => {
  it('shows keep/return straight from hand against the batch number', () => {
    const { batch } = setup()
    createRejectionAction(db, { batch_id: batch.id, action_date: '2026-12-02', decision: 'RETURN_TO_SUPPLIER', carats_mct: 4000 })
    createRejectionAction(db, { batch_id: batch.id, action_date: '2026-12-02', decision: 'KEEP', carats_mct: 6000 })
    const trading = listAllEvents(db, { module: 'TRADING' })
    const keep = trading.find((e) => e.event === 'Kept into Stock')!
    expect(keep).toMatchObject({ ref_no: batch.batch_no, carats_mct: 6000, amount_paise: 1200000, party: 'SUP' })
    expect(trading.find((e) => e.event === 'Returned to Supplier')!.ref_no).toBe(batch.batch_no)
  })
})

describe('Reset', () => {
  it('clears kept lots and their Keeps without a foreign-key error', () => {
    const { batch } = setup()
    createRejectionAction(db, { batch_id: batch.id, action_date: '2026-12-02', decision: 'KEEP', carats_mct: 1000 })
    expect(() => resetData(db, { alsoClearMasterLists: false })).not.toThrow()
    expect(db.prepare(`SELECT COUNT(*) AS c FROM stock_lots`).get()).toEqual({ c: 0 })
  })
})

describe('Migration 004 on an existing database', () => {
  it('keeps old Keeps as "back in hand", so every existing batch loads with the same balances', () => {
    const { db: old, cleanup: done } = createTestDb()
    try {
      // createTestDb migrated to latest; start again from an empty file at schema 3.
      old.exec(`PRAGMA foreign_keys = OFF`)
      for (const row of old.prepare(`SELECT type, name FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%'`).all() as { type: string; name: string }[]) {
        old.exec(`DROP ${row.type.toUpperCase()} IF EXISTS "${row.name}"`)
      }
      old.exec(`PRAGMA foreign_keys = ON`)
      runMigrations(old, 3)

      const now = '2026-06-01T00:00:00'
      old.exec(`
        INSERT INTO parties (id, diamond_type, name, role, created_at, updated_at) VALUES
          (1, 'LAB_GROWN', 'HK', 'SUPPLIER', '${now}', '${now}'),
          (2, 'LAB_GROWN', 'B1', 'BUYER', '${now}', '${now}');
        INSERT INTO trading_batches (id, batch_no, diamond_type, supplier_id, shape, size, total_mct, supplier_rate_paise, date_received, created_at, updated_at)
          VALUES (1, 'TRD-20260601-001', 'LAB_GROWN', 1, 'Round', '1/10', 10000, 200000, '2026-06-01', '${now}', '${now}');
        INSERT INTO inspections (id, inspection_no, batch_id, buyer_id, date_sent, carats_sent_mct, created_at, updated_at) VALUES
          (1, 'INS-20260602-001', 1, 2, '2026-06-02', 10000, '${now}', '${now}'),
          (2, 'INS-20260605-001', 1, 2, '2026-06-05', 2000, '${now}', '${now}');
        INSERT INTO inspection_results (inspection_id, result_date, approved_mct, rejected_mct, final_rate_paise, approved_amount_paise, created_at, updated_at)
          VALUES (1, '2026-06-03', 7000, 3000, 260000, 1820000, '${now}', '${now}');
        INSERT INTO rejection_actions (id, inspection_id, action_date, decision, carats_mct, created_at, updated_at) VALUES
          (1, 1, '2026-06-04', 'KEEP', 2000, '${now}', '${now}'),
          (2, 1, '2026-06-04', 'RETURN_TO_SUPPLIER', 1000, '${now}', '${now}');
      `)

      runMigrations(old)
      expect(old.prepare(`SELECT value FROM settings WHERE key = 'schema_version'`).get()).toEqual({ value: '4' })
      expect(old.prepare(`SELECT id, batch_id, keep_mode FROM rejection_actions ORDER BY id`).all()).toEqual([
        { id: 1, batch_id: 1, keep_mode: 'BACK_IN_HAND' },
        { id: 2, batch_id: 1, keep_mode: null }
      ])

      // Old Keep put 2.000 ct back in hand, which was then re-sent on INS-20260605-001.
      const b = getBatchWithBalances(old, 1).balances
      expect(b).toMatchObject({ in_hand: 0, in_inspection: 2000, pending_rejected: 0, sold: 7000, kept: 0, kept_back_in_hand: 2000, returned_to_supplier: 1000 })
      expect(b.supplier_payable_paise).toBe(1400000) // unchanged: 7.000 sold x Rs2,000
      expect(listAllEvents(old, { module: 'TRADING' }).some((e) => e.event === 'Kept')).toBe(true)
      expect(listLots(old, { diamond_type: 'LAB_GROWN' })).toHaveLength(0) // no lots invented for old data
    } finally {
      done()
    }
  })

  it('proposed fix: void an old Keep whose carats are still in hand, then Keep again → stock is created', () => {
    const { db: old, cleanup: done } = createTestDb()
    try {
      const sup = createParty(old, { diamond_type: 'LAB_GROWN', name: 'HK', role: 'SUPPLIER' })
      const buy = createParty(old, { diamond_type: 'LAB_GROWN', name: 'B1', role: 'BUYER' })
      const batch = createBatch(old, { diamond_type: 'LAB_GROWN', supplier_id: sup.id, shape: 'Round', size: '1/10', total_mct: 10000, supplier_rate_paise: 200000, date_received: '2026-06-01' })
      const ins = createInspection(old, { batch_id: batch.id, buyer_id: buy.id, date_sent: '2026-06-02', carats_sent_mct: 10000 })
      createInspectionResult(old, { inspection_id: ins.id, result_date: '2026-06-03', approved_mct: 0, rejected_mct: 10000, final_rate_paise: 0 })
      createRejectionAction(old, { inspection_id: ins.id, action_date: '2026-06-04', decision: 'RETURN_TO_SUPPLIER', carats_mct: 4000 })
      // An old-style Keep, as migration 004 marks existing ones.
      const now = '2026-06-05T00:00:00'
      const legacyId = Number(old.prepare(
        `INSERT INTO rejection_actions (batch_id, inspection_id, action_date, decision, keep_mode, carats_mct, created_at, updated_at)
         VALUES (?, ?, '2026-06-05', 'KEEP', 'BACK_IN_HAND', 6000, ?, ?)`
      ).run(batch.id, ins.id, now, now).lastInsertRowid)
      expect(getBatchWithBalances(old, batch.id).balances).toMatchObject({ in_hand: 6000, kept: 0, status: 'IN_HAND' })

      voidRejectionAction(old, legacyId, 'Reclassified: kept into stock')
      createRejectionAction(old, { inspection_id: ins.id, action_date: '2026-06-05', decision: 'KEEP', carats_mct: 6000 })
      const b = getBatchWithBalances(old, batch.id).balances
      expect(b).toMatchObject({ in_hand: 0, kept: 6000, returned_to_supplier: 4000, status: 'READY_FOR_PAYMENT' })
      expect(listLots(old, { diamond_type: 'LAB_GROWN' }).map((l) => l.carats_mct)).toEqual([6000])
    } finally {
      done()
    }
  })
})
