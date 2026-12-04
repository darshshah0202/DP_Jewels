import type Database from 'better-sqlite3'
import type {
  DiamondType,
  KeepMode,
  RejectionAction,
  RejectionActionCreated,
  RejectionDecision
} from '@shared/types'
import type { RejectionActionCreateInput } from '@shared/schemas'
import { IpcError } from '../ipcResult'
import { nowIso } from '../util'
import { loadAndAssertBatchInvariants, loadAndAssertInspectionInvariants, loadAndAssertLotInvariants } from './balances'
import { writeAudit } from './audit'
import { getBatchWithBalances } from './batches'
import { createLotFromKeep, getLotWithBalances } from './lots'

/**
 * Keep / Return to supplier on a trading batch.
 *
 * - Return to Supplier: the carats leave the batch and go back to the supplier.
 * - Keep: the carats are NOT returned — the client keeps them. A Natural / Lab Grown lot is
 *   created for them in the same transaction (at the supplier rate), and the supplier is owed
 *   for them. Voiding the Keep voids that lot.
 *
 * Either can act on carats a buyer rejected (inspection_id given) or straight on the batch's
 * In Hand stock (batch_id only).
 */

const ACTION_SELECT = `
  SELECT ra.*, tb.batch_no AS batch_no, i.inspection_no AS inspection_no,
         sl.id AS lot_id, sl.lot_no AS lot_no
  FROM rejection_actions ra
  JOIN trading_batches tb ON tb.id = ra.batch_id
  LEFT JOIN inspections i ON i.id = ra.inspection_id
  LEFT JOIN stock_lots sl ON sl.source_action_id = ra.id
`

function toRejectionAction(row: Record<string, unknown>): RejectionAction {
  return {
    id: row.id as number,
    batch_id: row.batch_id as number,
    batch_no: row.batch_no as string,
    inspection_id: (row.inspection_id as number | null) ?? null,
    inspection_no: (row.inspection_no as string | null) ?? null,
    action_date: row.action_date as string,
    decision: row.decision as RejectionDecision,
    keep_mode: (row.keep_mode as KeepMode | null) ?? null,
    carats_mct: row.carats_mct as number,
    lot_id: (row.lot_id as number | null) ?? null,
    lot_no: (row.lot_no as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    voided_at: (row.voided_at as string | null) ?? null,
    void_reason: (row.void_reason as string | null) ?? null
  }
}

export function getRejectionAction(db: Database.Database, id: number): RejectionAction {
  const row = db.prepare(`${ACTION_SELECT} WHERE ra.id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new IpcError('NOT_FOUND', 'Keep / return record not found')
  return toRejectionAction(row)
}

export function listRejectionActions(db: Database.Database, batchId: number): RejectionAction[] {
  const rows = db
    .prepare(`${ACTION_SELECT} WHERE ra.batch_id = ? ORDER BY ra.action_date, ra.id`)
    .all(batchId) as Record<string, unknown>[]
  return rows.map(toRejectionAction)
}

interface BatchRow {
  id: number
  batch_no: string
  diamond_type: DiamondType
  supplier_id: number
  shape: string
  size: string
  colour: string | null
  clarity: string | null
  supplier_rate_paise: number
  date_received: string
  voided_at: string | null
}

function assertBatchNotPaid(db: Database.Database, batchId: number): void {
  const paid = db.prepare(`SELECT 1 FROM supplier_payments WHERE batch_id = ? AND voided_at IS NULL`).get(batchId)
  if (paid) throw new IpcError('LOCKED', 'This batch has been paid. Void the supplier payment first.')
}

export function createRejectionAction(db: Database.Database, input: RejectionActionCreateInput): RejectionActionCreated {
  let batchId: number
  let inspectionNo: string | null = null
  let earliestDate: string
  let earliestLabel: string

  if (input.inspection_id !== undefined) {
    const inspection = db.prepare(`SELECT * FROM inspections WHERE id = ?`).get(input.inspection_id) as
      | { batch_id: number; inspection_no: string; date_sent: string; voided_at: string | null }
      | undefined
    if (!inspection) throw new IpcError('NOT_FOUND', 'Inspection not found', 'inspection_id')
    if (inspection.voided_at) throw new IpcError('VALIDATION', 'This inspection has been voided')
    if (input.batch_id !== undefined && input.batch_id !== inspection.batch_id) {
      throw new IpcError('VALIDATION', 'That inspection belongs to a different batch', 'inspection_id')
    }
    batchId = inspection.batch_id
    inspectionNo = inspection.inspection_no
    earliestDate = inspection.date_sent
    earliestLabel = 'the date sent'
  } else {
    batchId = input.batch_id!
    earliestDate = ''
    earliestLabel = 'the date received'
  }

  const batch = db.prepare(`SELECT * FROM trading_batches WHERE id = ?`).get(batchId) as BatchRow | undefined
  if (!batch) throw new IpcError('NOT_FOUND', 'Batch not found', 'batch_id')
  if (batch.voided_at) throw new IpcError('VALIDATION', 'This batch has been voided')
  if (input.inspection_id === undefined) earliestDate = batch.date_received
  if (input.action_date < earliestDate) {
    throw new IpcError('VALIDATION', `Action date can't be before ${earliestLabel}`, 'action_date')
  }
  assertBatchNotPaid(db, batchId)

  const apply = db.transaction(() => {
    const now = nowIso()
    const keepMode: KeepMode | null = input.decision === 'KEEP' ? 'TO_STOCK' : null
    const info = db
      .prepare(
        `INSERT INTO rejection_actions
           (batch_id, inspection_id, action_date, decision, keep_mode, carats_mct, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        batchId,
        input.inspection_id ?? null,
        input.action_date,
        input.decision,
        keepMode,
        input.carats_mct,
        input.notes ?? null,
        now,
        now
      )
    const id = Number(info.lastInsertRowid)

    if (input.inspection_id !== undefined) loadAndAssertInspectionInvariants(db, input.inspection_id)
    loadAndAssertBatchInvariants(db, batchId)
    writeAudit(db, 'rejection_actions', id, 'CREATE', null, getRejectionAction(db, id))

    if (keepMode === 'TO_STOCK') {
      createLotFromKeep(db, {
        actionId: id,
        batch,
        inspectionNo,
        actionDate: input.action_date,
        caratsMct: input.carats_mct,
        notes: input.notes
      })
    }
    return id
  })

  const id = apply()
  return { action: getRejectionAction(db, id), batch: getBatchWithBalances(db, batchId) }
}

export function voidRejectionAction(db: Database.Database, id: number, reason: string): void {
  const current = getRejectionAction(db, id)
  if (current.voided_at) throw new IpcError('VALIDATION', 'This record is already voided')
  assertBatchNotPaid(db, current.batch_id)

  const lot = current.lot_id !== null ? getLotWithBalances(db, current.lot_id) : null
  if (lot && !lot.voided_at) {
    const approval = db
      .prepare(`SELECT approval_no FROM approvals WHERE lot_id = ? AND voided_at IS NULL LIMIT 1`)
      .get(lot.id) as { approval_no: string } | undefined
    if (approval) {
      throw new IpcError(
        'LOCKED',
        `${lot.lot_no} (the stock this Keep created) has been sent on approval. Void ${approval.approval_no} first.`
      )
    }
  }

  const apply = db.transaction(() => {
    const now = nowIso()
    if (lot && !lot.voided_at) {
      db.prepare(`UPDATE stock_lots SET voided_at = ?, void_reason = ?, updated_at = ? WHERE id = ?`).run(
        now,
        `Keep voided: ${reason}`,
        now,
        lot.id
      )
      loadAndAssertLotInvariants(db, lot.id)
      writeAudit(db, 'stock_lots', lot.id, 'VOID', lot, getLotWithBalances(db, lot.id))
    }

    db.prepare(`UPDATE rejection_actions SET voided_at = ?, void_reason = ?, updated_at = ? WHERE id = ?`).run(
      now,
      reason,
      now,
      id
    )
    if (current.inspection_id !== null) loadAndAssertInspectionInvariants(db, current.inspection_id)
    loadAndAssertBatchInvariants(db, current.batch_id)
    writeAudit(db, 'rejection_actions', id, 'VOID', current, getRejectionAction(db, id))
  })
  apply()
}
