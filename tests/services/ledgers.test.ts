import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type Database from 'better-sqlite3'
import { createTestDb } from '../helpers/testDb'
import { createParty } from '../../src/main/services/parties'
import { createBatch, updateBatch } from '../../src/main/services/batches'
import { createInspection, createInspectionResult, updateInspection, voidInspection } from '../../src/main/services/inspections'
import { createRejectionAction } from '../../src/main/services/rejectionActions'
import { createLot, updateLot } from '../../src/main/services/lots'
import { createApproval, createApprovalResult, updateApproval } from '../../src/main/services/approvals'
import { createBuyerPayment, createSupplierPayment } from '../../src/main/services/payments'
import { getPartyLedger, getSupplierLedger, ledgerStatus } from '../../src/main/services/ledgers'
import { buildPartyLedgerHtml, buildSupplierLedgerHtml } from '../../src/main/pdf/templates/reports'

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
    expect(getSupplierLedger(db, { supplierId: ramesh.id }).invoices).toHaveLength(0) // owned purchases are listed separately
    expect(getSupplierLedger(db, { dateFrom: '2026-11-05' }).totals.total_mct).toBe(5000)
  })

  it('lists Natural / Lab Grown purchases separately, without kept lots', () => {
    const { hk, ramesh, lot } = seed()
    const ledger = getSupplierLedger(db, {})
    expect(ledger.purchases).toEqual([
      {
        lot_id: lot.id, lot_no: lot.lot_no, invoice_no: 'R-77', supplier_id: ramesh.id, supplier_name: 'RAMESH',
        diamond_type: 'NATURAL', date: '2026-11-01', shape: 'Round', size: '0.10', carats_mct: 5000, amount_paise: 5000000
      }
    ])
    expect(ledger.purchase_totals).toEqual({ carats_mct: 5000, amount_paise: 5000000 })

    expect(getSupplierLedger(db, { supplierId: ramesh.id }).purchases).toHaveLength(1)
    expect(getSupplierLedger(db, { supplierId: hk.id }).purchases).toHaveLength(0)
    expect(getSupplierLedger(db, { dateFrom: '2026-11-02' }).purchases).toHaveLength(0)
    expect(getSupplierLedger(db, { status: 'PAID' }).purchases).toHaveLength(1)
    expect(getSupplierLedger(db, { status: 'UNPAID' }).purchases).toHaveLength(0)

    const html = buildSupplierLedgerHtml('DP Jewels', ledger, 'All')
    expect(html).toContain('Stock purchases (Natural / Lab Grown)')
    expect(html).toContain(lot.lot_no)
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

describe('Party Ledger', () => {
  it('lists buyer documents only, with amount / paid / balance and totals', () => {
    const { ins, approval } = seed()
    const ledger = getPartyLedger(db, {})

    expect(ledger.rows.every((r) => r.side === 'BUYER')).toBe(true)
    expect(ledger.rows.map((r) => [r.party_name, r.kind, r.status, r.approval_id, r.inspection_id])).toEqual([
      ['OWNBUYER', 'APPROVAL', 'UNPAID', approval.id, null],
      ['SHAH', 'INSPECTION', 'PARTLY_PAID', null, ins.id]
    ])
    expect(ledger.rows[1]).toMatchObject({ carats_mct: 4000, amount_paise: 1040000, paid_paise: 520000, balance_paise: 520000 })

    expect(ledger.totals).toEqual({
      carats_mct: 3000 + 4000,
      amount_paise: 3750000 + 1040000,
      paid_paise: 520000,
      balance_paise: 3750000 + 520000,
      receivable_balance_paise: 3750000 + 520000
    })
  })

  it('keeps a running balance per buyer in date order', () => {
    const { a, shah } = seed()
    const second = createInspection(db, { batch_id: a.id, buyer_id: shah.id, date_sent: '2026-11-08', carats_sent_mct: 1000 })
    createInspectionResult(db, { inspection_id: second.id, result_date: '2026-11-09', approved_mct: 1000, rejected_mct: 0, final_rate_paise: 300000 })
    const rows = getPartyLedger(db, {}).rows.filter((r) => r.party_name === 'SHAH')
    expect(rows.map((r) => r.date)).toEqual(['2026-11-02', '2026-11-08'])
    expect(rows.map((r) => r.running_balance_paise)).toEqual([520000, 820000])
  })

  it('filters by status, type, party and date, and the totals follow the filter', () => {
    const { shah, hk } = seed()
    expect(getPartyLedger(db, { module: 'TRADING' }).rows.map((r) => r.kind)).toEqual(['INSPECTION'])
    expect(getPartyLedger(db, { module: 'NATURAL' }).rows.map((r) => r.kind)).toEqual(['APPROVAL'])
    expect(getPartyLedger(db, { status: 'PARTLY_PAID' }).rows.map((r) => r.party_name)).toEqual(['SHAH'])
    const forShah = getPartyLedger(db, { partyId: shah.id })
    expect(forShah.rows).toHaveLength(1)
    expect(forShah.totals.amount_paise).toBe(1040000)
    expect(getPartyLedger(db, { partyId: hk.id }).rows).toHaveLength(0)
    expect(getPartyLedger(db, { dateFrom: '2026-11-03' }).rows).toHaveLength(0)
  })

  it('shows approval and inspection invoice numbers, and moves rows between In / Not in invoice', () => {
    const { ins, approval } = seed()
    const docs = (invoice: 'IN_INVOICE' | 'NOT_IN_INVOICE') => getPartyLedger(db, { invoice }).rows.map((r) => [r.doc_no, r.invoice_no])
    expect(docs('IN_INVOICE')).toEqual([])

    updateApproval(db, { id: approval.id, invoice_no: 'A-1' })
    updateInspection(db, { id: ins.id, invoice_no: '99' })
    expect(docs('IN_INVOICE')).toEqual([[approval.approval_no, 'A-1'], [ins.inspection_no, '99']])

    updateInspection(db, { id: ins.id, invoice_no: '' })
    expect(docs('NOT_IN_INVOICE')).toEqual([[ins.inspection_no, null]])
  })

  it('renders the PDF with buyer totals and no supplier rows', () => {
    seed()
    const html = buildPartyLedgerHtml('DP Jewels', getPartyLedger(db, {}), 'All')
    expect(html).toContain('Party Ledger')
    expect(html).toContain('₹42,700.00') // total balance: 37,500 + 5,200
    expect(html).not.toContain('supplier')
    expect(html).not.toContain('RAMESH')
  })
})

describe('Invoice-only updates', () => {
  const invoiceOf = (table: string, id: number) =>
    (db.prepare(`SELECT invoice_no FROM ${table} WHERE id = ?`).get(id) as { invoice_no: string | null }).invoice_no

  it('work on a paid batch, a lot with approvals, and documents with results and payments', () => {
    const { b, lot, approval, ins } = seed()
    createBuyerPayment(db, { approval_id: approval.id, payment_date: '2026-11-05' })
    const targets = [
      { table: 'trading_batches', id: b.id, save: (invoice_no: string) => updateBatch(db, { id: b.id, invoice_no }) },
      { table: 'stock_lots', id: lot.id, save: (invoice_no: string) => updateLot(db, { id: lot.id, invoice_no }) },
      { table: 'approvals', id: approval.id, save: (invoice_no: string) => updateApproval(db, { id: approval.id, invoice_no }) },
      { table: 'inspections', id: ins.id, save: (invoice_no: string) => updateInspection(db, { id: ins.id, invoice_no }) }
    ]
    for (const t of targets) {
      expect(t.save('X-1')).toMatchObject({ invoice_no: 'X-1' })
      const audit = db
        .prepare(`SELECT action, after_json FROM audit_log WHERE entity = ? AND entity_id = ? ORDER BY id DESC LIMIT 1`)
        .get(t.table, t.id) as { action: string; after_json: string }
      expect(audit.action).toBe('UPDATE')
      expect(JSON.parse(audit.after_json).invoice_no).toBe('X-1')
      t.save('')
      expect(invoiceOf(t.table, t.id)).toBeNull()
    }
  })

  it('work on an inspection whose batch is already paid', () => {
    const { hk, shah } = seed()
    const batch = createBatch(db, {
      diamond_type: 'LAB_GROWN', supplier_id: hk.id, shape: 'Round', size: '1', total_mct: 1000, supplier_rate_paise: 100000, date_received: '2026-11-12'
    })
    const sent = createInspection(db, { batch_id: batch.id, buyer_id: shah.id, date_sent: '2026-11-12', carats_sent_mct: 1000 })
    createInspectionResult(db, { inspection_id: sent.id, result_date: '2026-11-12', approved_mct: 1000, rejected_mct: 0, final_rate_paise: 200000 })
    createSupplierPayment(db, { batch_id: batch.id, payment_date: '2026-11-12' })
    expect(updateInspection(db, { id: sent.id, invoice_no: '7' }).invoice_no).toBe('7')
  })

  it('are refused on a voided document', () => {
    const { a, shah } = seed()
    const sent = createInspection(db, { batch_id: a.id, buyer_id: shah.id, date_sent: '2026-11-08', carats_sent_mct: 1000 })
    voidInspection(db, sent.id, 'test')
    expect(() => updateInspection(db, { id: sent.id, invoice_no: '7' })).toThrow('voided')
  })
})
