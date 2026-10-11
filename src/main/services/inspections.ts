import type Database from 'better-sqlite3'
import type {
  DiamondType,
  EligibleBatch,
  Inspection,
  InspectionResult,
  InspectionWithBalances,
  PendingRejectedInspection,
  RejectionAction,
  RejectionDecision
} from '@shared/types'
import type {
  InspectionCreateInput,
  InspectionResultCreateParsed,
  InspectionUpdateInput,
  RejectionActionCreateInput
} from '@shared/schemas'
import { amount } from '@shared/units'
import { IpcError } from '../ipcResult'
import { nowIso } from '../util'
import { nextDocumentNumber } from './numbering'
import { loadAndAssertBatchInvariants, loadAndAssertInspectionInvariants } from './balances'
import { writeAudit } from './audit'
import { listBatches } from './batches'

const INSPECTION_SELECT = `
  SELECT i.*, tb.batch_no AS batch_no, p.name AS buyer_name
  FROM inspections i
  JOIN trading_batches tb ON tb.id = i.batch_id
  JOIN parties p ON p.id = i.buyer_id
`

function toInspection(row: Record<string, unknown>): Inspection {
  return {
    id: row.id as number,
    inspection_no: row.inspection_no as string,
    batch_id: row.batch_id as number,
    batch_no: row.batch_no as string,
    buyer_id: row.buyer_id as number,
    buyer_name: row.buyer_name as string,
    date_sent: row.date_sent as string,
    carats_sent_mct: row.carats_sent_mct as number,
    asking_rate_paise: (row.asking_rate_paise as number | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    voided_at: (row.voided_at as string | null) ?? null,
    void_reason: (row.void_reason as string | null) ?? null
  }
}

function toInspectionResult(row: Record<string, unknown>): InspectionResult {
  return {
    id: row.id as number,
    inspection_id: row.inspection_id as number,
    result_date: row.result_date as string,
    approved_mct: row.approved_mct as number,
    rejected_mct: row.rejected_mct as number,
    final_rate_paise: row.final_rate_paise as number,
    approved_amount_paise: row.approved_amount_paise as number,
    notes: (row.notes as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    voided_at: (row.voided_at as string | null) ?? null,
    void_reason: (row.void_reason as string | null) ?? null
  }
}

function toRejectionAction(row: Record<string, unknown>): RejectionAction {
  return {
    id: row.id as number,
    inspection_id: row.inspection_id as number,
    action_date: row.action_date as string,
    decision: row.decision as RejectionDecision,
    carats_mct: row.carats_mct as number,
    notes: (row.notes as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    voided_at: (row.voided_at as string | null) ?? null,
    void_reason: (row.void_reason as string | null) ?? null
  }
}

export function getInspectionWithBalances(db: Database.Database, id: number): InspectionWithBalances {
  const row = db.prepare(`${INSPECTION_SELECT} WHERE i.id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new IpcError('NOT_FOUND', 'Inspection not found')
  const inspection = toInspection(row)
  const balances = loadAndAssertInspectionInvariants(db, id)
  return { ...inspection, balances }
}

export function listInspections(
  db: Database.Database,
  filters: { diamondType?: DiamondType; batchId?: number; showVoided?: boolean }
): InspectionWithBalances[] {
  const clauses: string[] = []
  const params: unknown[] = []
  if (filters.diamondType) {
    clauses.push('tb.diamond_type = ?')
    params.push(filters.diamondType)
  }
  if (filters.batchId) {
    clauses.push('i.batch_id = ?')
    params.push(filters.batchId)
  }
  if (!filters.showVoided) clauses.push('i.voided_at IS NULL')

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  const rows = db
    .prepare(`${INSPECTION_SELECT} ${where} ORDER BY i.date_sent DESC, i.id DESC`)
    .all(...params) as Record<string, unknown>[]

  return rows.map((row) => {
    const inspection = toInspection(row)
    const balances = loadAndAssertInspectionInvariants(db, inspection.id)
    return { ...inspection, balances }
  })
}

export function listOpenInspections(db: Database.Database, diamondType?: DiamondType): InspectionWithBalances[] {
  return listInspections(db, { diamondType }).filter((i) => i.balances.remaining > 0)
}

export function listPendingRejectedInspections(
  db: Database.Database,
  diamondType?: DiamondType
): PendingRejectedInspection[] {
  return listInspections(db, { diamondType })
    .filter((i) => i.balances.pending_rejected > 0)
    .map((i) => {
      const lastRejected = db
        .prepare(
          `SELECT MAX(result_date) AS d FROM inspection_results WHERE inspection_id = ? AND voided_at IS NULL AND rejected_mct > 0`
        )
        .get(i.id) as { d: string | null }
      return {
        id: i.id,
        inspection_no: i.inspection_no,
        batch_no: i.batch_no,
        buyer_name: i.buyer_name,
        pending_mct: i.balances.pending_rejected,
        last_rejected_date: lastRejected.d ?? i.date_sent
      }
    })
}

export function listEligibleBatches(db: Database.Database, diamondType: DiamondType): EligibleBatch[] {
  return listBatches(db, { diamondType, showVoided: false })
    .filter((b) => b.balances.in_hand > 0 && !b.balances.is_paid)
    .map((b) => ({
      id: b.id,
      batch_no: b.batch_no,
      diamond_type: b.diamond_type,
      shape: b.shape,
      size: b.size,
      colour: b.colour,
      clarity: b.clarity,
      in_hand_mct: b.balances.in_hand,
      supplier_rate_paise: b.supplier_rate_paise,
      supplier_name: b.supplier_name
    }))
}

function validateBuyer(db: Database.Database, buyerId: number, diamondType: DiamondType): void {
  const buyer = db.prepare(`SELECT * FROM parties WHERE id = ?`).get(buyerId) as
    | { diamond_type: DiamondType; role: string }
    | undefined
  if (!buyer) throw new IpcError('NOT_FOUND', 'Buyer not found', 'buyer_id')
  if (buyer.diamond_type !== diamondType) {
    throw new IpcError('VALIDATION', 'Buyer belongs to a different diamond type', 'buyer_id')
  }
  if (buyer.role !== 'BUYER' && buyer.role !== 'BOTH') {
    throw new IpcError('VALIDATION', 'This party is not set up as a buyer', 'buyer_id')
  }
}

export function createInspection(db: Database.Database, input: InspectionCreateInput): InspectionWithBalances {
  const batch = db.prepare(`SELECT * FROM trading_batches WHERE id = ?`).get(input.batch_id) as
    | { diamond_type: DiamondType; voided_at: string | null; date_received: string }
    | undefined
  if (!batch) throw new IpcError('NOT_FOUND', 'Batch not found', 'batch_id')
  if (batch.voided_at) throw new IpcError('VALIDATION', 'This batch has been voided', 'batch_id')
  if (input.date_sent < batch.date_received) {
    throw new IpcError('VALIDATION', "Date sent can't be before the date received", 'date_sent')
  }
  validateBuyer(db, input.buyer_id, batch.diamond_type)

  const apply = db.transaction(() => {
    const inspectionNo = nextDocumentNumber(db, 'INS', input.date_sent)
    const now = nowIso()
    const info = db
      .prepare(
        `INSERT INTO inspections (inspection_no, batch_id, buyer_id, date_sent, carats_sent_mct, asking_rate_paise, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        inspectionNo,
        input.batch_id,
        input.buyer_id,
        input.date_sent,
        input.carats_sent_mct,
        input.asking_rate_paise ?? null,
        input.notes ?? null,
        now,
        now
      )
    const id = Number(info.lastInsertRowid)

    loadAndAssertBatchInvariants(db, input.batch_id)
    const inspection = getInspectionWithBalances(db, id)
    writeAudit(db, 'inspections', id, 'CREATE', null, inspection)
    return id
  })

  const id = apply()
  return getInspectionWithBalances(db, id)
}

export function updateInspection(db: Database.Database, input: InspectionUpdateInput): InspectionWithBalances {
  const current = db.prepare(`SELECT * FROM inspections WHERE id = ?`).get(input.id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Inspection not found')
  if (current.voided_at) throw new IpcError('LOCKED', 'This inspection has been voided')

  const before = getInspectionWithBalances(db, input.id)

  const apply = db.transaction(() => {
    const fields: string[] = []
    const values: unknown[] = []
    function set(column: string, value: unknown): void {
      fields.push(`${column} = ?`)
      values.push(value)
    }
    if (input.date_sent !== undefined) set('date_sent', input.date_sent)
    if (input.carats_sent_mct !== undefined) set('carats_sent_mct', input.carats_sent_mct)
    if (input.asking_rate_paise !== undefined) set('asking_rate_paise', input.asking_rate_paise)
    if (input.notes !== undefined) set('notes', input.notes)
    set('updated_at', nowIso())

    db.prepare(`UPDATE inspections SET ${fields.join(', ')} WHERE id = ?`).run(...values, input.id)

    loadAndAssertInspectionInvariants(db, input.id)
    loadAndAssertBatchInvariants(db, current.batch_id as number)

    const after = getInspectionWithBalances(db, input.id)
    writeAudit(db, 'inspections', input.id, 'UPDATE', before, after)
  })
  apply()

  return getInspectionWithBalances(db, input.id)
}

export function voidInspection(db: Database.Database, id: number, reason: string): void {
  const current = db.prepare(`SELECT * FROM inspections WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Inspection not found')
  if (current.voided_at) throw new IpcError('VALIDATION', 'This inspection is already voided')

  const activeResults = db
    .prepare(`SELECT COUNT(*) AS c FROM inspection_results WHERE inspection_id = ? AND voided_at IS NULL`)
    .get(id) as { c: number }
  if (activeResults.c > 0) throw new IpcError('LOCKED', `Void the ${activeResults.c} result(s) under this inspection first`)

  const apply = db.transaction(() => {
    const before = getInspectionWithBalances(db, id)
    const now = nowIso()
    db.prepare(`UPDATE inspections SET voided_at = ?, void_reason = ?, updated_at = ? WHERE id = ?`).run(
      now,
      reason,
      now,
      id
    )
    loadAndAssertBatchInvariants(db, current.batch_id as number)
    const after = getInspectionWithBalances(db, id)
    writeAudit(db, 'inspections', id, 'VOID', before, after)
  })
  apply()
}

// ===== Inspection results =====

export function listInspectionResults(db: Database.Database, inspectionId: number): InspectionResult[] {
  const rows = db
    .prepare(`SELECT * FROM inspection_results WHERE inspection_id = ? ORDER BY result_date, id`)
    .all(inspectionId) as Record<string, unknown>[]
  return rows.map(toInspectionResult)
}

function assertNoActiveBuyerPaymentForInspection(db: Database.Database, inspectionId: number): void {
  const active = db
    .prepare(`SELECT 1 FROM buyer_payments WHERE inspection_id = ? AND voided_at IS NULL LIMIT 1`)
    .get(inspectionId)
  if (active) throw new IpcError('LOCKED', 'Void the buyer payment first')
}

export function createInspectionResult(
  db: Database.Database,
  input: InspectionResultCreateParsed
): InspectionWithBalances {
  const inspection = db.prepare(`SELECT * FROM inspections WHERE id = ?`).get(input.inspection_id) as
    | Record<string, unknown>
    | undefined
  if (!inspection) throw new IpcError('NOT_FOUND', 'Inspection not found', 'inspection_id')
  if (inspection.voided_at) throw new IpcError('VALIDATION', 'This inspection has been voided')
  if (input.result_date < (inspection.date_sent as string)) {
    throw new IpcError('VALIDATION', "Result date can't be before the date sent", 'result_date')
  }

  const apply = db.transaction(() => {
    const approvedAmount = amount(input.approved_mct, input.final_rate_paise)
    const now = nowIso()
    const info = db
      .prepare(
        `INSERT INTO inspection_results
           (inspection_id, result_date, approved_mct, rejected_mct, final_rate_paise, approved_amount_paise, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.inspection_id,
        input.result_date,
        input.approved_mct,
        input.rejected_mct,
        input.final_rate_paise,
        approvedAmount,
        input.notes ?? null,
        now,
        now
      )
    const id = Number(info.lastInsertRowid)

    loadAndAssertInspectionInvariants(db, input.inspection_id)
    loadAndAssertBatchInvariants(db, inspection.batch_id as number)

    const after = db.prepare(`SELECT * FROM inspection_results WHERE id = ?`).get(id) as Record<string, unknown>
    writeAudit(db, 'inspection_results', id, 'CREATE', null, toInspectionResult(after))
  })
  apply()

  return getInspectionWithBalances(db, input.inspection_id)
}

export function voidInspectionResult(db: Database.Database, id: number, reason: string): void {
  const current = db.prepare(`SELECT * FROM inspection_results WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Result not found')
  if (current.voided_at) throw new IpcError('VALIDATION', 'This result is already voided')

  assertNoActiveBuyerPaymentForInspection(db, current.inspection_id as number)

  const inspection = db.prepare(`SELECT batch_id FROM inspections WHERE id = ?`).get(current.inspection_id) as {
    batch_id: number
  }

  const apply = db.transaction(() => {
    const before = toInspectionResult(current)
    const now = nowIso()
    db.prepare(`UPDATE inspection_results SET voided_at = ?, void_reason = ?, updated_at = ? WHERE id = ?`).run(
      now,
      reason,
      now,
      id
    )
    loadAndAssertInspectionInvariants(db, current.inspection_id as number)
    loadAndAssertBatchInvariants(db, inspection.batch_id)
    const after = db.prepare(`SELECT * FROM inspection_results WHERE id = ?`).get(id) as Record<string, unknown>
    writeAudit(db, 'inspection_results', id, 'VOID', before, toInspectionResult(after))
  })
  apply()
}

// ===== Rejection actions =====

export function createRejectionAction(db: Database.Database, input: RejectionActionCreateInput): InspectionWithBalances {
  const inspection = db.prepare(`SELECT * FROM inspections WHERE id = ?`).get(input.inspection_id) as
    | Record<string, unknown>
    | undefined
  if (!inspection) throw new IpcError('NOT_FOUND', 'Inspection not found', 'inspection_id')
  if (inspection.voided_at) throw new IpcError('VALIDATION', 'This inspection has been voided')
  if (input.action_date < (inspection.date_sent as string)) {
    throw new IpcError('VALIDATION', "Action date can't be before the date sent", 'action_date')
  }

  const apply = db.transaction(() => {
    const now = nowIso()
    const info = db
      .prepare(
        `INSERT INTO rejection_actions (inspection_id, action_date, decision, carats_mct, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(input.inspection_id, input.action_date, input.decision, input.carats_mct, input.notes ?? null, now, now)
    const id = Number(info.lastInsertRowid)

    loadAndAssertInspectionInvariants(db, input.inspection_id)
    loadAndAssertBatchInvariants(db, inspection.batch_id as number)

    const after = db.prepare(`SELECT * FROM rejection_actions WHERE id = ?`).get(id) as Record<string, unknown>
    writeAudit(db, 'rejection_actions', id, 'CREATE', null, toRejectionAction(after))
  })
  apply()

  return getInspectionWithBalances(db, input.inspection_id)
}

export function voidRejectionAction(db: Database.Database, id: number, reason: string): void {
  const current = db.prepare(`SELECT * FROM rejection_actions WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Rejection action not found')
  if (current.voided_at) throw new IpcError('VALIDATION', 'This action is already voided')

  const inspection = db.prepare(`SELECT batch_id FROM inspections WHERE id = ?`).get(current.inspection_id) as {
    batch_id: number
  }

  const apply = db.transaction(() => {
    const before = toRejectionAction(current)
    const now = nowIso()
    db.prepare(`UPDATE rejection_actions SET voided_at = ?, void_reason = ?, updated_at = ? WHERE id = ?`).run(
      now,
      reason,
      now,
      id
    )
    loadAndAssertInspectionInvariants(db, current.inspection_id as number)
    loadAndAssertBatchInvariants(db, inspection.batch_id)
    const after = db.prepare(`SELECT * FROM rejection_actions WHERE id = ?`).get(id) as Record<string, unknown>
    writeAudit(db, 'rejection_actions', id, 'VOID', before, toRejectionAction(after))
  })
  apply()
}
