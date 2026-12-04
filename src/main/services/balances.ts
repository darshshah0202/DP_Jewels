import type Database from 'better-sqlite3'
import type { ApprovalBalances, BatchBalances, BatchStatus, InspectionBalances, LotBalances, LotStatus } from '@shared/types'
import { amount } from '@shared/units'
import { IpcError } from '../ipcResult'

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0)
}

// ===== Owned stock (pure — callers must pass only active/non-voided rows) =====

export interface LotBalanceInputs {
  caratsMct: number
  purchaseRatePaise: number
  isVoided: boolean
  approvals: { caratsSentMct: number }[]
  approvalResults: { approvedMct: number; returnedMct: number; approvedAmountPaise: number }[]
}

export function computeLotBalances(input: LotBalanceInputs): LotBalances {
  const sent = sum(input.approvals.map((a) => a.caratsSentMct))
  const approved = sum(input.approvalResults.map((r) => r.approvedMct))
  const returned = sum(input.approvalResults.map((r) => r.returnedMct))
  const receivable = sum(input.approvalResults.map((r) => r.approvedAmountPaise))

  const available = input.caratsMct - sent + returned
  const in_approval = sent - approved - returned
  const sold = approved
  const profit_paise = receivable - amount(sold, input.purchaseRatePaise)

  let status: LotStatus
  if (input.isVoided) status = 'VOID'
  else if (in_approval > 0) status = 'ON_APPROVAL'
  else if (available > 0) status = 'IN_STOCK'
  else status = 'SOLD_OUT'

  return { sent, approved, returned, available, in_approval, sold, profit_paise, status }
}

export interface ApprovalBalanceInputs {
  caratsSentMct: number
  results: { approvedMct: number; returnedMct: number; approvedAmountPaise: number }[]
  buyerPaymentsPaise: number[]
}

export function computeApprovalBalances(input: ApprovalBalanceInputs): ApprovalBalances {
  const approved = sum(input.results.map((r) => r.approvedMct))
  const returned = sum(input.results.map((r) => r.returnedMct))
  const remaining = input.caratsSentMct - approved - returned
  const receivable_paise = sum(input.results.map((r) => r.approvedAmountPaise))
  const received_paise = sum(input.buyerPaymentsPaise)
  const outstanding_paise = receivable_paise - received_paise
  return { approved, returned, remaining, receivable_paise, received_paise, outstanding_paise }
}

export function assertLotInvariants(b: LotBalances): void {
  if (b.available < 0) throw new IpcError('INVARIANT', `Available carats would go negative (${b.available} mct)`)
  if (b.in_approval < 0) throw new IpcError('INVARIANT', `On-approval carats would go negative (${b.in_approval} mct)`)
}

export function assertApprovalInvariants(b: ApprovalBalances): void {
  if (b.remaining < 0) throw new IpcError('INVARIANT', `Remaining carats would go negative (${b.remaining} mct)`)
  if (b.outstanding_paise < 0) throw new IpcError('INVARIANT', 'Outstanding amount would go negative')
}

// ===== Trading (pure — callers must pass only active/non-voided rows) =====

export type KeepMode = 'TO_STOCK' | 'BACK_IN_HAND'

export interface BatchRejectionActionInput {
  decision: 'KEEP' | 'RETURN_TO_SUPPLIER'
  caratsMct: number
  /**
   * Only for KEEP. 'TO_STOCK' (default, every Keep made since migration 004): the client keeps
   * the carats as own stock. 'BACK_IN_HAND': a Keep recorded before that, which put the carats
   * back In Hand on the batch so they could be re-sent.
   */
  keepMode?: KeepMode | null
  /** false = done straight from the batch's In Hand stock, without a buyer inspection. */
  fromInspection?: boolean
}

export interface BatchBalanceInputs {
  totalMct: number
  supplierRatePaise: number
  isVoided: boolean
  hasActiveSupplierPayment: boolean
  inspections: { caratsSentMct: number }[]
  inspectionResults: { approvedMct: number; rejectedMct: number; approvedAmountPaise: number }[]
  rejectionActions: BatchRejectionActionInput[]
  buyerPaymentsPaise: number[]
}

/**
 * Every carat received sits in exactly one bucket:
 *   total = in_hand + in_inspection + pending_rejected + sold + kept + returned_to_supplier
 * kept = carats the client kept (not returned) — they are now in Natural / Lab Grown stock.
 * The supplier is owed for sold + kept carats.
 */
export function computeBatchBalances(input: BatchBalanceInputs): BatchBalances {
  const actions = input.rejectionActions.map((a) => ({
    ...a,
    keepMode: a.decision === 'KEEP' ? (a.keepMode ?? 'TO_STOCK') : null,
    fromInspection: a.fromInspection ?? true
  }))
  const sent = sum(input.inspections.map((i) => i.caratsSentMct))
  const approved = sum(input.inspectionResults.map((r) => r.approvedMct))
  const rejected = sum(input.inspectionResults.map((r) => r.rejectedMct))
  const kept = sum(actions.filter((a) => a.keepMode === 'TO_STOCK').map((a) => a.caratsMct))
  const kept_back_in_hand = sum(actions.filter((a) => a.keepMode === 'BACK_IN_HAND').map((a) => a.caratsMct))
  const returned_to_supplier = sum(
    actions.filter((a) => a.decision === 'RETURN_TO_SUPPLIER').map((a) => a.caratsMct)
  )
  const fromHand = sum(actions.filter((a) => !a.fromInspection).map((a) => a.caratsMct))
  const fromRejected = sum(actions.filter((a) => a.fromInspection).map((a) => a.caratsMct))

  const in_hand = input.totalMct - sent + kept_back_in_hand - fromHand
  const in_inspection = sent - approved - rejected
  const pending_rejected = rejected - fromRejected
  const sold = approved
  const payable_mct = sold + kept

  const supplier_payable_paise = amount(payable_mct, input.supplierRatePaise)
  const buyer_receivable_paise = sum(input.inspectionResults.map((r) => r.approvedAmountPaise))
  const buyer_received_paise = sum(input.buyerPaymentsPaise)
  const buyer_outstanding_paise = buyer_receivable_paise - buyer_received_paise
  // Trading profit is on carats sold to buyers only. Kept carats become owned stock, and
  // their profit shows on the lot they created when that lot is sold.
  const profit_paise = buyer_receivable_paise - amount(sold, input.supplierRatePaise)

  let status: BatchStatus
  if (input.isVoided) status = 'VOID'
  else if (input.hasActiveSupplierPayment) status = 'PAID'
  else if (in_inspection > 0) status = 'IN_INSPECTION'
  else if (pending_rejected > 0) status = 'REJECTED_PENDING'
  else if (in_hand > 0) status = 'IN_HAND'
  else if (payable_mct > 0) status = 'READY_FOR_PAYMENT'
  else status = 'CLOSED_RETURNED'

  return {
    sent,
    approved,
    rejected,
    kept,
    kept_back_in_hand,
    returned_to_supplier,
    in_hand,
    in_inspection,
    pending_rejected,
    sold,
    payable_mct,
    supplier_payable_paise,
    buyer_receivable_paise,
    buyer_received_paise,
    buyer_outstanding_paise,
    profit_paise,
    status,
    is_paid: input.hasActiveSupplierPayment
  }
}

export interface InspectionBalanceInputs {
  caratsSentMct: number
  results: { approvedMct: number; rejectedMct: number; approvedAmountPaise: number }[]
  rejectionActions: { decision: 'KEEP' | 'RETURN_TO_SUPPLIER'; caratsMct: number }[]
  buyerPaymentsPaise: number[]
}

export function computeInspectionBalances(input: InspectionBalanceInputs): InspectionBalances {
  const approved = sum(input.results.map((r) => r.approvedMct))
  const rejected = sum(input.results.map((r) => r.rejectedMct))
  const kept = sum(input.rejectionActions.filter((a) => a.decision === 'KEEP').map((a) => a.caratsMct))
  const returned = sum(
    input.rejectionActions.filter((a) => a.decision === 'RETURN_TO_SUPPLIER').map((a) => a.caratsMct)
  )
  const remaining = input.caratsSentMct - approved - rejected
  const pending_rejected = rejected - kept - returned
  const receivable_paise = sum(input.results.map((r) => r.approvedAmountPaise))
  const received_paise = sum(input.buyerPaymentsPaise)
  const outstanding_paise = receivable_paise - received_paise
  return { approved, rejected, kept, returned, remaining, pending_rejected, receivable_paise, received_paise, outstanding_paise }
}

export function assertBatchInvariants(totalMct: number, b: BatchBalances): void {
  if (b.in_hand < 0) throw new IpcError('INVARIANT', `In hand carats would go negative (${b.in_hand} mct)`)
  if (b.in_inspection < 0) throw new IpcError('INVARIANT', `In inspection carats would go negative (${b.in_inspection} mct)`)
  if (b.pending_rejected < 0) throw new IpcError('INVARIANT', `Pending-rejected carats would go negative (${b.pending_rejected} mct)`)
  if (b.sold < 0) throw new IpcError('INVARIANT', 'Sold carats would go negative')
  if (b.returned_to_supplier < 0) throw new IpcError('INVARIANT', 'Returned-to-supplier carats would go negative')
  if (b.kept < 0) throw new IpcError('INVARIANT', 'Kept carats would go negative')

  const computedTotal = b.in_hand + b.in_inspection + b.pending_rejected + b.sold + b.kept + b.returned_to_supplier
  if (computedTotal !== totalMct) {
    throw new IpcError(
      'INVARIANT',
      `Batch balances don't add up to the total (${computedTotal} mct vs ${totalMct} mct)`
    )
  }
}

export function assertInspectionInvariants(b: InspectionBalances): void {
  if (b.remaining < 0) throw new IpcError('INVARIANT', `Remaining carats would go negative (${b.remaining} mct)`)
  if (b.pending_rejected < 0) throw new IpcError('INVARIANT', `Pending-rejected carats would go negative (${b.pending_rejected} mct)`)
  if (b.outstanding_paise < 0) throw new IpcError('INVARIANT', 'Outstanding amount would go negative')
}

// ===== DB-backed wrappers used by write transactions =====

export function loadAndAssertLotInvariants(db: Database.Database, lotId: number): LotBalances {
  const lot = db.prepare(`SELECT * FROM stock_lots WHERE id = ?`).get(lotId) as
    | { carats_mct: number; purchase_rate_paise: number; voided_at: string | null }
    | undefined
  if (!lot) throw new IpcError('NOT_FOUND', 'Lot not found')

  const approvals = db
    .prepare(`SELECT carats_sent_mct FROM approvals WHERE lot_id = ? AND voided_at IS NULL`)
    .all(lotId) as { carats_sent_mct: number }[]
  const approvalIds = db
    .prepare(`SELECT id FROM approvals WHERE lot_id = ? AND voided_at IS NULL`)
    .all(lotId) as { id: number }[]
  const results = approvalIds.length
    ? (db
        .prepare(
          `SELECT approved_mct, returned_mct, approved_amount_paise FROM approval_results
           WHERE voided_at IS NULL AND approval_id IN (${approvalIds.map(() => '?').join(',')})`
        )
        .all(...approvalIds.map((a) => a.id)) as {
        approved_mct: number
        returned_mct: number
        approved_amount_paise: number
      }[])
    : []

  const balances = computeLotBalances({
    caratsMct: lot.carats_mct,
    purchaseRatePaise: lot.purchase_rate_paise,
    isVoided: lot.voided_at !== null,
    approvals: approvals.map((a) => ({ caratsSentMct: a.carats_sent_mct })),
    approvalResults: results.map((r) => ({
      approvedMct: r.approved_mct,
      returnedMct: r.returned_mct,
      approvedAmountPaise: r.approved_amount_paise
    }))
  })

  assertLotInvariants(balances)
  return balances
}

export function loadAndAssertApprovalInvariants(db: Database.Database, approvalId: number): ApprovalBalances {
  const approval = db.prepare(`SELECT * FROM approvals WHERE id = ?`).get(approvalId) as
    | { carats_sent_mct: number }
    | undefined
  if (!approval) throw new IpcError('NOT_FOUND', 'Approval not found')

  const results = db
    .prepare(
      `SELECT approved_mct, returned_mct, approved_amount_paise FROM approval_results
       WHERE approval_id = ? AND voided_at IS NULL`
    )
    .all(approvalId) as { approved_mct: number; returned_mct: number; approved_amount_paise: number }[]

  const payments = db
    .prepare(`SELECT amount_paise FROM buyer_payments WHERE approval_id = ? AND voided_at IS NULL`)
    .all(approvalId) as { amount_paise: number }[]

  const balances = computeApprovalBalances({
    caratsSentMct: approval.carats_sent_mct,
    results: results.map((r) => ({
      approvedMct: r.approved_mct,
      returnedMct: r.returned_mct,
      approvedAmountPaise: r.approved_amount_paise
    })),
    buyerPaymentsPaise: payments.map((p) => p.amount_paise)
  })

  assertApprovalInvariants(balances)
  return balances
}

export function loadAndAssertBatchInvariants(db: Database.Database, batchId: number): BatchBalances {
  const batch = db.prepare(`SELECT * FROM trading_batches WHERE id = ?`).get(batchId) as
    | { total_mct: number; supplier_rate_paise: number; voided_at: string | null }
    | undefined
  if (!batch) throw new IpcError('NOT_FOUND', 'Batch not found')

  const inspections = db
    .prepare(`SELECT id, carats_sent_mct FROM inspections WHERE batch_id = ? AND voided_at IS NULL`)
    .all(batchId) as { id: number; carats_sent_mct: number }[]
  const inspectionIds = inspections.map((i) => i.id)

  const results = inspectionIds.length
    ? (db
        .prepare(
          `SELECT approved_mct, rejected_mct, approved_amount_paise FROM inspection_results
           WHERE voided_at IS NULL AND inspection_id IN (${inspectionIds.map(() => '?').join(',')})`
        )
        .all(...inspectionIds) as { approved_mct: number; rejected_mct: number; approved_amount_paise: number }[])
    : []

  const rejectionActions = db
    .prepare(
      `SELECT decision, keep_mode, inspection_id, carats_mct FROM rejection_actions
       WHERE batch_id = ? AND voided_at IS NULL`
    )
    .all(batchId) as {
    decision: 'KEEP' | 'RETURN_TO_SUPPLIER'
    keep_mode: KeepMode | null
    inspection_id: number | null
    carats_mct: number
  }[]

  const buyerPayments = inspectionIds.length
    ? (db
        .prepare(
          `SELECT amount_paise FROM buyer_payments
           WHERE voided_at IS NULL AND inspection_id IN (${inspectionIds.map(() => '?').join(',')})`
        )
        .all(...inspectionIds) as { amount_paise: number }[])
    : []

  const activePayment = db
    .prepare(`SELECT 1 FROM supplier_payments WHERE batch_id = ? AND voided_at IS NULL`)
    .get(batchId)

  const balances = computeBatchBalances({
    totalMct: batch.total_mct,
    supplierRatePaise: batch.supplier_rate_paise,
    isVoided: batch.voided_at !== null,
    hasActiveSupplierPayment: Boolean(activePayment),
    inspections: inspections.map((i) => ({ caratsSentMct: i.carats_sent_mct })),
    inspectionResults: results.map((r) => ({
      approvedMct: r.approved_mct,
      rejectedMct: r.rejected_mct,
      approvedAmountPaise: r.approved_amount_paise
    })),
    rejectionActions: rejectionActions.map((a) => ({
      decision: a.decision,
      caratsMct: a.carats_mct,
      keepMode: a.keep_mode,
      fromInspection: a.inspection_id !== null
    })),
    buyerPaymentsPaise: buyerPayments.map((p) => p.amount_paise)
  })

  assertBatchInvariants(batch.total_mct, balances)
  return balances
}

export function loadAndAssertInspectionInvariants(db: Database.Database, inspectionId: number): InspectionBalances {
  const inspection = db.prepare(`SELECT * FROM inspections WHERE id = ?`).get(inspectionId) as
    | { carats_sent_mct: number }
    | undefined
  if (!inspection) throw new IpcError('NOT_FOUND', 'Inspection not found')

  const results = db
    .prepare(
      `SELECT approved_mct, rejected_mct, approved_amount_paise FROM inspection_results
       WHERE inspection_id = ? AND voided_at IS NULL`
    )
    .all(inspectionId) as { approved_mct: number; rejected_mct: number; approved_amount_paise: number }[]

  const rejectionActions = db
    .prepare(`SELECT decision, carats_mct FROM rejection_actions WHERE inspection_id = ? AND voided_at IS NULL`)
    .all(inspectionId) as { decision: 'KEEP' | 'RETURN_TO_SUPPLIER'; carats_mct: number }[]

  const payments = db
    .prepare(`SELECT amount_paise FROM buyer_payments WHERE inspection_id = ? AND voided_at IS NULL`)
    .all(inspectionId) as { amount_paise: number }[]

  const balances = computeInspectionBalances({
    caratsSentMct: inspection.carats_sent_mct,
    results: results.map((r) => ({
      approvedMct: r.approved_mct,
      rejectedMct: r.rejected_mct,
      approvedAmountPaise: r.approved_amount_paise
    })),
    rejectionActions: rejectionActions.map((a) => ({ decision: a.decision, caratsMct: a.carats_mct })),
    buyerPaymentsPaise: payments.map((p) => p.amount_paise)
  })

  assertInspectionInvariants(balances)
  return balances
}
