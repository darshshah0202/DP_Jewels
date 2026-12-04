import type Database from 'better-sqlite3'
import type { BuyerPayment, OutstandingSource, PayableBatch, SupplierPayment } from '@shared/types'
import { amount } from '@shared/units'
import { IpcError } from '../ipcResult'
import { nowIso } from '../util'
import { writeAudit } from './audit'
import { listBatches } from './batches'
import { listApprovals } from './approvals'
import { listInspections } from './inspections'

// ===== Supplier payments =====

function toSupplierPayment(row: Record<string, unknown>): SupplierPayment {
  return {
    id: row.id as number,
    batch_id: row.batch_id as number,
    batch_no: row.batch_no as string,
    payment_date: row.payment_date as string,
    paid_mct: row.paid_mct as number,
    rate_paise: row.rate_paise as number,
    amount_paise: row.amount_paise as number,
    notes: (row.notes as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    voided_at: (row.voided_at as string | null) ?? null,
    void_reason: (row.void_reason as string | null) ?? null
  }
}

export function listPayableBatches(db: Database.Database): PayableBatch[] {
  return listBatches(db, { showVoided: false }).filter((b) => b.balances.status === 'READY_FOR_PAYMENT')
}

export function getSupplierPayment(db: Database.Database, id: number): SupplierPayment {
  const row = db
    .prepare(
      `SELECT sp.*, tb.batch_no AS batch_no FROM supplier_payments sp
       JOIN trading_batches tb ON tb.id = sp.batch_id WHERE sp.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined
  if (!row) throw new IpcError('NOT_FOUND', 'Supplier payment not found')
  return toSupplierPayment(row)
}

export function createSupplierPayment(
  db: Database.Database,
  input: { batch_id: number; payment_date: string; notes?: string }
): SupplierPayment {
  const batches = listBatches(db, { showVoided: false })
  const batch = batches.find((b) => b.id === input.batch_id)
  if (!batch) throw new IpcError('NOT_FOUND', 'Batch not found', 'batch_id')
  if (batch.balances.status !== 'READY_FOR_PAYMENT') {
    const issues: string[] = []
    if (batch.balances.in_hand > 0) issues.push(`${batch.balances.in_hand / 1000} ct still in hand`)
    if (batch.balances.in_inspection > 0) issues.push(`${batch.balances.in_inspection / 1000} ct still in inspection`)
    if (batch.balances.pending_rejected > 0)
      issues.push(`${batch.balances.pending_rejected / 1000} ct rejected awaiting decision`)
    if (batch.balances.payable_mct === 0) issues.push('nothing has been sold or kept yet')
    throw new IpcError('VALIDATION', issues.join(', ') || 'This batch is not ready for payment')
  }

  const apply = db.transaction(() => {
    const paidMct = batch.balances.payable_mct // sold to buyers + kept by you
    const ratePaise = batch.supplier_rate_paise
    const amountPaise = amount(paidMct, ratePaise)
    const now = nowIso()
    const info = db
      .prepare(
        `INSERT INTO supplier_payments (batch_id, payment_date, paid_mct, rate_paise, amount_paise, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(input.batch_id, input.payment_date, paidMct, ratePaise, amountPaise, input.notes ?? null, now, now)
    const id = Number(info.lastInsertRowid)
    const payment = getSupplierPayment(db, id)
    writeAudit(db, 'supplier_payments', id, 'CREATE', null, payment)
    return id
  })

  const id = apply()
  return getSupplierPayment(db, id)
}

export function voidSupplierPayment(db: Database.Database, id: number, reason: string): void {
  const current = db.prepare(`SELECT * FROM supplier_payments WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Supplier payment not found')
  if (current.voided_at) throw new IpcError('VALIDATION', 'This payment is already voided')

  const apply = db.transaction(() => {
    const before = getSupplierPayment(db, id)
    const now = nowIso()
    db.prepare(`UPDATE supplier_payments SET voided_at = ?, void_reason = ?, updated_at = ? WHERE id = ?`).run(
      now,
      reason,
      now,
      id
    )
    const after = getSupplierPayment(db, id)
    writeAudit(db, 'supplier_payments', id, 'VOID', before, after)
  })
  apply()
}

// ===== Buyer payments =====

function toBuyerPayment(row: Record<string, unknown>): BuyerPayment {
  return {
    id: row.id as number,
    approval_id: (row.approval_id as number | null) ?? null,
    inspection_id: (row.inspection_id as number | null) ?? null,
    ref_no: row.ref_no as string,
    buyer_id: row.buyer_id as number,
    buyer_name: row.buyer_name as string,
    payment_date: row.payment_date as string,
    amount_paise: row.amount_paise as number,
    notes: (row.notes as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    voided_at: (row.voided_at as string | null) ?? null,
    void_reason: (row.void_reason as string | null) ?? null
  }
}

const BUYER_PAYMENT_SELECT = `
  SELECT bp.*, p.name AS buyer_name,
    COALESCE(a.approval_no, i.inspection_no) AS ref_no
  FROM buyer_payments bp
  JOIN parties p ON p.id = bp.buyer_id
  LEFT JOIN approvals a ON a.id = bp.approval_id
  LEFT JOIN inspections i ON i.id = bp.inspection_id
`

export function getBuyerPayment(db: Database.Database, id: number): BuyerPayment {
  const row = db.prepare(`${BUYER_PAYMENT_SELECT} WHERE bp.id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!row) throw new IpcError('NOT_FOUND', 'Buyer payment not found')
  return toBuyerPayment(row)
}

export function listOutstandingSources(db: Database.Database): OutstandingSource[] {
  const sources: OutstandingSource[] = []

  for (const approval of listApprovals(db, {})) {
    if (approval.balances.outstanding_paise > 0) {
      sources.push({
        kind: 'APPROVAL',
        id: approval.id,
        ref_no: approval.approval_no,
        secondary_ref_no: approval.lot_no,
        diamond_type: approval.lot_id ? inferLotDiamondType(db, approval.lot_id) : 'NATURAL',
        buyer_id: approval.buyer_id,
        buyer_name: approval.buyer_name,
        approved_mct: approval.balances.approved,
        receivable_paise: approval.balances.receivable_paise,
        received_paise: approval.balances.received_paise,
        outstanding_paise: approval.balances.outstanding_paise
      })
    }
  }

  for (const inspection of listInspections(db, {})) {
    if (inspection.balances.outstanding_paise > 0) {
      sources.push({
        kind: 'INSPECTION',
        id: inspection.id,
        ref_no: inspection.inspection_no,
        secondary_ref_no: inspection.batch_no,
        diamond_type: inferBatchDiamondType(db, inspection.batch_id),
        buyer_id: inspection.buyer_id,
        buyer_name: inspection.buyer_name,
        approved_mct: inspection.balances.approved,
        receivable_paise: inspection.balances.receivable_paise,
        received_paise: inspection.balances.received_paise,
        outstanding_paise: inspection.balances.outstanding_paise
      })
    }
  }

  return sources
}

function inferLotDiamondType(db: Database.Database, lotId: number): 'NATURAL' | 'LAB_GROWN' {
  const row = db.prepare(`SELECT diamond_type FROM stock_lots WHERE id = ?`).get(lotId) as {
    diamond_type: 'NATURAL' | 'LAB_GROWN'
  }
  return row.diamond_type
}

function inferBatchDiamondType(db: Database.Database, batchId: number): 'NATURAL' | 'LAB_GROWN' {
  const row = db.prepare(`SELECT diamond_type FROM trading_batches WHERE id = ?`).get(batchId) as {
    diamond_type: 'NATURAL' | 'LAB_GROWN'
  }
  return row.diamond_type
}

export function createBuyerPayment(
  db: Database.Database,
  input: { approval_id?: number; inspection_id?: number; payment_date: string; notes?: string }
): BuyerPayment {
  const apply = db.transaction(() => {
    let buyerId: number
    let outstanding: number

    if (input.approval_id) {
      const approval = listApprovals(db, {}).find((a) => a.id === input.approval_id)
      if (!approval) throw new IpcError('NOT_FOUND', 'Approval not found', 'approval_id')
      if (approval.balances.outstanding_paise <= 0) {
        throw new IpcError('VALIDATION', 'Nothing outstanding on this approval')
      }
      buyerId = approval.buyer_id
      outstanding = approval.balances.outstanding_paise
    } else if (input.inspection_id) {
      const inspection = listInspections(db, {}).find((i) => i.id === input.inspection_id)
      if (!inspection) throw new IpcError('NOT_FOUND', 'Inspection not found', 'inspection_id')
      if (inspection.balances.outstanding_paise <= 0) {
        throw new IpcError('VALIDATION', 'Nothing outstanding on this inspection')
      }
      buyerId = inspection.buyer_id
      outstanding = inspection.balances.outstanding_paise
    } else {
      throw new IpcError('VALIDATION', 'Pick an approval or inspection')
    }

    const now = nowIso()
    const info = db
      .prepare(
        `INSERT INTO buyer_payments (approval_id, inspection_id, buyer_id, payment_date, amount_paise, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.approval_id ?? null,
        input.inspection_id ?? null,
        buyerId,
        input.payment_date,
        outstanding,
        input.notes ?? null,
        now,
        now
      )
    const id = Number(info.lastInsertRowid)
    const payment = getBuyerPayment(db, id)
    writeAudit(db, 'buyer_payments', id, 'CREATE', null, payment)
    return id
  })

  const id = apply()
  return getBuyerPayment(db, id)
}

export function voidBuyerPayment(db: Database.Database, id: number, reason: string): void {
  const current = db.prepare(`SELECT * FROM buyer_payments WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Buyer payment not found')
  if (current.voided_at) throw new IpcError('VALIDATION', 'This payment is already voided')

  const apply = db.transaction(() => {
    const before = getBuyerPayment(db, id)
    const now = nowIso()
    db.prepare(`UPDATE buyer_payments SET voided_at = ?, void_reason = ?, updated_at = ? WHERE id = ?`).run(
      now,
      reason,
      now,
      id
    )
    const after = getBuyerPayment(db, id)
    writeAudit(db, 'buyer_payments', id, 'VOID', before, after)
  })
  apply()
}
