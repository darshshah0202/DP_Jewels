import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type Database from 'better-sqlite3'
import { createTestDb } from '../helpers/testDb'
import { createParty } from '../../src/main/services/parties'
import { createBatch } from '../../src/main/services/batches'
import { createInspection, createInspectionResult } from '../../src/main/services/inspections'
import { createRejectionAction } from '../../src/main/services/rejectionActions'
import { createLot } from '../../src/main/services/lots'
import { createApproval, createApprovalResult } from '../../src/main/services/approvals'
import { createBuyerPayment, createSupplierPayment } from '../../src/main/services/payments'
import { getSupplierLedger, ledgerStatus } from '../../src/main/services/ledgers'
import { buildSupplierLedgerHtml } from '../../src/main/pdf/templates/reports'

let db: Database.Database
let cleanup: () => void

beforeEach(() => {
  ;({ db, cleanup } = createTestDb())
})
afterEach(() => cleanup())

/**
 * HK (Lab Grown supplier):
 *   INV-1 / batch A — 10 ct @ ₹2,000: 6 sent to SHAH; 4 approved @ ₹2,600 (2 + 2 on different
 *     days, buyer paid after the first); 2 rejected → keep 1, return 1; then 2 kept straight from
 *     hand. Pending: 2 ct still in hand.
 *   batch B — 5 ct @ ₹1,000, all kept, supplier paid.
 * RAMESH (Natural supplier): Add Stock lot 5 ct @ ₹10,000, sent to OWNBUYER, 3 approved @ ₹12,500.
 */
function seed() {
  const hk = createParty(db, { diamond_type: 'LAB_GROWN', name: 'HK', role: 'SUPPLIER' })
  const shah = createParty(db, { diamond_type: 'LAB_GROWN', name: 'SHAH', role: 'BUYER' })
  const ramesh = createParty(db, { diamond_type: 'NATURAL', name: 'RAMESH', role: 'SUPPLIER' })
  const ownBuyer = createParty(db, { diamond_type: 'NATURAL', name: 'OWNBUYER', role: 'BUYER' })

  const a = createBatch(db, {
    diamond_type: 'LAB_GROWN', supplier_id: hk.id, shape: 'Round', size: '1/10',
    total_mct: 10000, supplier_rate_paise: 200000, date_received: '2026-11-01', invoice_no: 'INV-1'
  })
  const ins = createInspection(db, { batch_id: a.id, buyer_id: shah.id, date_sent: '2026-11-02', carats_sent_mct: 6000 })
  createInspectionResult(db, { inspection_id: ins.id, result_date: '2026-11-03', approved_mct: 2000, rejected_mct: 2000, final_rate_paise: 260000 })
  createBuyerPayment(db, { inspection_id: ins.id, payment_date: '2026-11-04' }) // ₹5,200
  createInspectionResult(db, { inspection_id: ins.id, result_date: '2026-11-05', approved_mct: 2000, rejected_mct: 0, final_rate_paise: 260000 })
  createRejectionAction(db, { inspection_id: ins.id, action_date: '2026-11-06', decision: 'KEEP', carats_mct: 1000 })
  createRejectionAction(db, { inspection_id: ins.id, action_date: '2026-11-06', decision: 'RETURN_TO_SUPPLIER', carats_mct: 1000 })
  createRejectionAction(db, { batch_id: a.id, action_date: '2026-11-07', decision: 'KEEP', carats_mct: 2000 })

  const b = createBatch(db, {
    diamond_type: 'LAB_GROWN', supplier_id: hk.id, shape: 'Oval', size: '0.03',
    total_mct: 5000, supplier_rate_paise: 100000, date_received: '2026-11-10'
  })
  createRejectionAction(db, { batch_id: b.id, action_date: '2026-11-10', decision: 'KEEP', carats_mct: 5000 })
  createSupplierPayment(db, { batch_id: b.id, payment_date: '2026-11-11' })

  const lot = createLot(db, {
    diamond_type: 'NATURAL', supplier_id: ramesh.id, shape: 'Round', size: '0.10',
    carats_mct: 5000, purchase_rate_paise: 1000000, purchase_date: '2026-11-01', invoice_no: 'R-77'
  })
  const approval = createApproval(db, { lot_id: lot.id, buyer_id: ownBuyer.id, date_sent: '2026-11-02', carats_sent_mct: 5000 })
  createApprovalResult(db, { approval_id: approval.id, result_date: '2026-11-03', approved_mct: 3000, returned_mct: 2000, final_rate_paise: 1250000 })

  return { hk, shah, ramesh, ownBuyer, a, b, ins, lot, approval }
}

describe('ledgerStatus', () => {
  it('derives Paid / Partly paid / Unpaid / Nothing due from amount and paid', () => {
    expect(ledgerStatus(0, 0)).toBe('NOTHING_DUE')
    expect(ledgerStatus(1000, 0)).toBe('UNPAID')
    expect(ledgerStatus(1000, 400)).toBe('PARTLY_PAID')
    expect(ledgerStatus(1000, 1000)).toBe('PAID')
  })
})

describe('Supplier Ledger', () => {
  it('tallies invoiced = taken + pending + returned, and kept = stock lots', () => {
    const { a } = seed()
    const ledger = getSupplierLedger(db, {})
    expect(ledger.invoices.map((i) => i.invoice_no ?? i.batch_no)).toEqual(['INV-1', ledger.invoices[1].batch_no])

    const inv1 = ledger.invoices[0]
    expect(inv1).toMatchObject({
      batch_id: a.id,
      total_mct: 10000,
      sold_mct: 4000,
      kept_mct: 3000,
      taken_mct: 7000,
      pending_mct: 2000,
      returned_mct: 1000,
      in_stock_mct: 3000,
      invoice_amount_paise: 2000000,
      payable_paise: 1400000, // 7 ct taken x Rs2,000
      paid_paise: 0,
      status: 'UNPAID',
      tally_diff_mct: 0,
      stock_diff_mct: 0
    })
    expect(inv1.takes.map((t) => [t.date, t.kind, t.carats_mct])).toEqual([
      ['2026-11-03', 'SOLD', 2000],
      ['2026-11-05', 'SOLD', 2000],
      ['2026-11-06', 'KEPT', 1000],
      ['2026-11-07', 'KEPT', 2000]
    ])

    expect(ledger.invoices[1]).toMatchObject({ kept_mct: 5000, payable_paise: 500000, paid_paise: 500000, status: 'PAID', paid_date: '2026-11-11' })

    expect(ledger.totals).toEqual({
      total_mct: 15000,
      taken_mct: 12000,
      sold_mct: 4000,
      kept_mct: 8000,
      pending_mct: 2000,
      returned_mct: 1000,
      in_stock_mct: 8000,
      invoice_amount_paise: 2500000,
      payable_paise: 1900000,
      paid_paise: 500000,
      balance_paise: 1400000,
      tally_diff_mct: 0,
      stock_diff_mct: 0
    })
    const t = ledger.totals
    expect(t.taken_mct + t.pending_mct + t.returned_mct).toBe(t.total_mct)
  })

  it('filters by status, supplier and date', () => {
    const { hk, ramesh } = seed()
    expect(getSupplierLedger(db, { status: 'PAID' }).invoices).toHaveLength(1)
    expect(getSupplierLedger(db, { status: 'UNPAID' }).invoices.map((i) => i.invoice_no)).toEqual(['INV-1'])
    expect(getSupplierLedger(db, { supplierId: hk.id }).invoices).toHaveLength(2)
    expect(getSupplierLedger(db, { supplierId: ramesh.id }).invoices).toHaveLength(0) // owned purchases aren't invoices here
    expect(getSupplierLedger(db, { dateFrom: '2026-11-05' }).totals.total_mct).toBe(5000)
  })

  it('warns with the difference when stock no longer matches what was kept', () => {
    const { a } = seed()
    // Simulate stock that went missing outside the normal flow.
    db.prepare(
      `UPDATE stock_lots SET voided_at = 'x' WHERE source_action_id IN (SELECT id FROM rejection_actions WHERE batch_id = ? AND inspection_id IS NULL)`
    ).run(a.id)
    const inv1 = getSupplierLedger(db, {}).invoices[0]
    expect(inv1.stock_diff_mct).toBe(2000)
    const html = buildSupplierLedgerHtml('DP Jewels', getSupplierLedger(db, {}), 'All')
    expect(html).toContain('difference 2.000 ct')
  })
})
