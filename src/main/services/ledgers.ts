import type Database from 'better-sqlite3'
import type {
  DiamondType,
  LedgerStatus,
  PartyLedger,
  PartyLedgerRow,
  SupplierLedger,
  SupplierLedgerInvoice,
  SupplierLedgerTake
} from '@shared/types'
import type { PartyLedgerFilters, SupplierLedgerFilters } from '@shared/schemas'
import { listBatches } from './batches'
import { listApprovals } from './approvals'
import { listInspections } from './inspections'
import { listLots } from './lots'

/**
 * Both ledgers are read-only views over existing records — nothing new is stored.
 *
 * Status of anything with an amount owed (Paid / Partly paid / Unpaid):
 *   nothing owed yet (amount 0)   → NOTHING_DUE
 *   no payment                    → UNPAID
 *   paid ≥ amount                 → PAID
 *   otherwise                     → PARTLY_PAID
 */
export function ledgerStatus(amountPaise: number, paidPaise: number): LedgerStatus {
  if (amountPaise <= 0 && paidPaise <= 0) return 'NOTHING_DUE'
  if (paidPaise <= 0) return 'UNPAID'
  if (paidPaise >= amountPaise) return 'PAID'
  return 'PARTLY_PAID'
}

// ===== Supplier Ledger =====
//
// One "invoice" = one trading batch: the supplier invoices the whole lot of goods at once
// (total carats × supplier rate), and the client takes them over time — by selling to a
// buyer (approved on an inspection) or by keeping them (Keep → own stock). What is not
// taken yet is pending (in hand, at a buyer, or rejected awaiting a decision); the rest has
// been returned. The supplier is owed for taken carats, settled by the supplier payment.

function inDateRange(date: string, from?: string, to?: string): boolean {
  return (!from || date >= from) && (!to || date <= to)
}

export function getSupplierLedger(db: Database.Database, filters: SupplierLedgerFilters): SupplierLedger {
  const batches = listBatches(db, { showVoided: false, supplierId: filters.supplierId }).filter((b) =>
    inDateRange(b.date_received, filters.dateFrom, filters.dateTo)
  )

  const takesSql = db.prepare(
    `SELECT ir.result_date AS date, 'SOLD' AS kind, ir.approved_mct AS carats_mct, i.inspection_no AS ref_no
     FROM inspection_results ir JOIN inspections i ON i.id = ir.inspection_id
     WHERE i.batch_id = ? AND i.voided_at IS NULL AND ir.voided_at IS NULL AND ir.approved_mct > 0
     UNION ALL
     SELECT ra.action_date, 'KEPT', ra.carats_mct, COALESCE(sl.lot_no, '')
     FROM rejection_actions ra LEFT JOIN stock_lots sl ON sl.source_action_id = ra.id
     WHERE ra.batch_id = ? AND ra.voided_at IS NULL AND ra.keep_mode = 'TO_STOCK'
     ORDER BY 1, 2`
  )
  const returnedSql = db.prepare(
    `SELECT COALESCE(SUM(carats_mct), 0) AS s FROM rejection_actions
     WHERE batch_id = ? AND voided_at IS NULL AND decision = 'RETURN_TO_SUPPLIER'`
  )
  const stockSql = db.prepare(
    `SELECT COALESCE(SUM(sl.carats_mct), 0) AS s FROM stock_lots sl
     JOIN rejection_actions ra ON ra.id = sl.source_action_id
     WHERE ra.batch_id = ? AND sl.voided_at IS NULL`
  )
  const paymentSql = db.prepare(
    `SELECT amount_paise, payment_date FROM supplier_payments WHERE batch_id = ? AND voided_at IS NULL`
  )

  let invoices: SupplierLedgerInvoice[] = batches.map((b) => {
    // Recomputed from the underlying rows (not from the batch balances) so the tally check
    // is an independent cross-check.
    const takes = takesSql.all(b.id, b.id) as SupplierLedgerTake[]
    const sold = takes.filter((t) => t.kind === 'SOLD').reduce((s, t) => s + t.carats_mct, 0)
    const kept = takes.filter((t) => t.kind === 'KEPT').reduce((s, t) => s + t.carats_mct, 0)
    const returned = (returnedSql.get(b.id) as { s: number }).s
    const inStock = (stockSql.get(b.id) as { s: number }).s
    const pending = b.balances.in_hand + b.balances.in_inspection + b.balances.pending_rejected
    const payment = paymentSql.get(b.id) as { amount_paise: number; payment_date: string } | undefined
    const paid = payment?.amount_paise ?? 0
    const payable = b.balances.supplier_payable_paise

    return {
      batch_id: b.id,
      batch_no: b.batch_no,
      invoice_no: b.invoice_no,
      supplier_id: b.supplier_id,
      supplier_name: b.supplier_name,
      diamond_type: b.diamond_type,
      date: b.date_received,
      shape: b.shape,
      size: b.size,
      total_mct: b.total_mct,
      rate_paise: b.supplier_rate_paise,
      invoice_amount_paise: Math.round((b.total_mct * b.supplier_rate_paise) / 1000),
      sold_mct: sold,
      kept_mct: kept,
      taken_mct: sold + kept,
      pending_mct: pending,
      returned_mct: returned,
      in_stock_mct: inStock,
      takes,
      payable_paise: payable,
      paid_paise: paid,
      balance_paise: payable - paid,
      paid_date: payment?.payment_date ?? null,
      status: ledgerStatus(payable, paid),
      tally_diff_mct: b.total_mct - (sold + kept + pending + returned),
      stock_diff_mct: kept - inStock
    }
  })

  if (filters.status && filters.status !== 'ALL') invoices = invoices.filter((i) => i.status === filters.status)
  invoices.sort((a, b) => a.supplier_name.localeCompare(b.supplier_name) || a.date.localeCompare(b.date) || a.batch_id - b.batch_id)

  const sum = (pick: (i: SupplierLedgerInvoice) => number): number => invoices.reduce((s, i) => s + pick(i), 0)
  return {
    invoices,
    totals: {
      total_mct: sum((i) => i.total_mct),
      taken_mct: sum((i) => i.taken_mct),
      sold_mct: sum((i) => i.sold_mct),
      kept_mct: sum((i) => i.kept_mct),
      pending_mct: sum((i) => i.pending_mct),
      returned_mct: sum((i) => i.returned_mct),
      in_stock_mct: sum((i) => i.in_stock_mct),
      invoice_amount_paise: sum((i) => i.invoice_amount_paise),
      payable_paise: sum((i) => i.payable_paise),
      paid_paise: sum((i) => i.paid_paise),
      balance_paise: sum((i) => i.balance_paise),
      tally_diff_mct: sum((i) => i.tally_diff_mct),
      stock_diff_mct: sum((i) => i.stock_diff_mct)
    }
  }
}

// ===== Party Ledger =====
//
// One row per document with a party:
//   Supplier side — a Natural / Lab Grown purchase (Add Stock; paid up front, so always Paid)
//                   and a trading batch (owed for sold + kept carats, settled by the supplier
//                   payment). Lots created by a Keep are part of their batch, not separate rows.
//   Buyer side    — an approval (owned stock) or an inspection (trading): approved carats,
//                   receivable, buyer payments received.
// balance = amount − paid. The running balance is per party and side (what that party owes
// you / you owe them), accumulated in date order over the rows shown.

const TYPES: DiamondType[] = ['NATURAL', 'LAB_GROWN']

export function getPartyLedger(db: Database.Database, filters: PartyLedgerFilters): PartyLedger {
  const rows: Omit<PartyLedgerRow, 'running_balance_paise'>[] = []
  const partyType = new Map(
    (db.prepare(`SELECT id, diamond_type FROM parties`).all() as { id: number; diamond_type: DiamondType }[]).map((p) => [
      p.id,
      p.diamond_type
    ])
  )

  for (const type of TYPES) {
    for (const lot of listLots(db, { diamond_type: type, showVoided: false })) {
      if (lot.source_action_id !== null) continue
      rows.push({
        key: `lot-${lot.id}`,
        date: lot.purchase_date,
        doc_no: lot.lot_no,
        invoice_no: lot.invoice_no,
        kind: 'PURCHASE',
        side: 'SUPPLIER',
        module: type,
        party_id: lot.supplier_id,
        party_name: lot.supplier_name,
        party_diamond_type: type,
        carats_mct: lot.carats_mct,
        amount_paise: lot.purchase_amount_paise,
        paid_paise: lot.purchase_amount_paise,
        balance_paise: 0,
        status: 'PAID',
        lot_id: lot.id,
        batch_id: null
      })
    }
  }

  const paymentSql = db.prepare(`SELECT amount_paise FROM supplier_payments WHERE batch_id = ? AND voided_at IS NULL`)
  for (const b of listBatches(db, { showVoided: false })) {
    const paid = (paymentSql.get(b.id) as { amount_paise: number } | undefined)?.amount_paise ?? 0
    const amount = b.balances.supplier_payable_paise
    rows.push({
      key: `batch-${b.id}`,
      date: b.date_received,
      doc_no: b.batch_no,
      invoice_no: b.invoice_no,
      kind: 'TRADING_SUPPLY',
      side: 'SUPPLIER',
      module: 'TRADING',
      party_id: b.supplier_id,
      party_name: b.supplier_name,
      party_diamond_type: b.diamond_type,
      carats_mct: b.balances.payable_mct,
      amount_paise: amount,
      paid_paise: paid,
      balance_paise: amount - paid,
      status: ledgerStatus(amount, paid),
      lot_id: null,
      batch_id: b.id
    })
  }

  for (const a of listApprovals(db, {})) {
    const type = partyType.get(a.buyer_id) ?? 'NATURAL'
    rows.push({
      key: `approval-${a.id}`,
      date: a.date_sent,
      doc_no: a.approval_no,
      invoice_no: null,
      kind: 'APPROVAL',
      side: 'BUYER',
      module: type,
      party_id: a.buyer_id,
      party_name: a.buyer_name,
      party_diamond_type: type,
      carats_mct: a.balances.approved,
      amount_paise: a.balances.receivable_paise,
      paid_paise: a.balances.received_paise,
      balance_paise: a.balances.outstanding_paise,
      status: ledgerStatus(a.balances.receivable_paise, a.balances.received_paise),
      lot_id: a.lot_id,
      batch_id: null
    })
  }

  for (const i of listInspections(db, {})) {
    rows.push({
      key: `inspection-${i.id}`,
      date: i.date_sent,
      doc_no: i.inspection_no,
      invoice_no: null,
      kind: 'INSPECTION',
      side: 'BUYER',
      module: 'TRADING',
      party_id: i.buyer_id,
      party_name: i.buyer_name,
      party_diamond_type: partyType.get(i.buyer_id) ?? 'NATURAL',
      carats_mct: i.balances.approved,
      amount_paise: i.balances.receivable_paise,
      paid_paise: i.balances.received_paise,
      balance_paise: i.balances.outstanding_paise,
      status: ledgerStatus(i.balances.receivable_paise, i.balances.received_paise),
      lot_id: null,
      batch_id: i.batch_id
    })
  }

  const filtered = rows.filter(
    (r) =>
      (!filters.status || filters.status === 'ALL' || r.status === filters.status) &&
      (!filters.invoice || filters.invoice === 'ALL' || (filters.invoice === 'IN_INVOICE') === !!r.invoice_no) &&
      (!filters.module || filters.module === 'ALL' || r.module === filters.module) &&
      (!filters.side || filters.side === 'ALL' || r.side === filters.side) &&
      (!filters.partyId || r.party_id === filters.partyId) &&
      inDateRange(r.date, filters.dateFrom, filters.dateTo)
  )

  filtered.sort(
    (a, b) =>
      a.party_name.localeCompare(b.party_name) ||
      a.party_id - b.party_id ||
      a.side.localeCompare(b.side) ||
      a.date.localeCompare(b.date) ||
      a.doc_no.localeCompare(b.doc_no)
  )

  const running = new Map<string, number>()
  const withRunning: PartyLedgerRow[] = filtered.map((r) => {
    const key = `${r.party_id}-${r.side}`
    const next = (running.get(key) ?? 0) + r.balance_paise
    running.set(key, next)
    return { ...r, running_balance_paise: next }
  })

  const sum = (pick: (r: PartyLedgerRow) => number): number => withRunning.reduce((s, r) => s + pick(r), 0)
  return {
    rows: withRunning,
    totals: {
      carats_mct: sum((r) => r.carats_mct),
      amount_paise: sum((r) => r.amount_paise),
      paid_paise: sum((r) => r.paid_paise),
      balance_paise: sum((r) => r.balance_paise),
      receivable_balance_paise: sum((r) => (r.side === 'BUYER' ? r.balance_paise : 0)),
      payable_balance_paise: sum((r) => (r.side === 'SUPPLIER' ? r.balance_paise : 0))
    }
  }
}
