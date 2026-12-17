import type Database from 'better-sqlite3'
import type { Approval, ApprovalResult, ApprovalWithBalances, DiamondType, EligibleLot } from '@shared/types'
import type { ApprovalCreateInput, ApprovalResultCreateParsed, ApprovalUpdateInput } from '@shared/schemas'
import { amount } from '@shared/units'
import { IpcError } from '../ipcResult'
import { nowIso } from '../util'
import { nextDocumentNumber } from './numbering'
import { loadAndAssertApprovalInvariants, loadAndAssertLotInvariants } from './balances'
import { writeAudit } from './audit'
import { listLots } from './lots'

const APPROVAL_SELECT = `
  SELECT a.*, sl.lot_no AS lot_no, p.name AS buyer_name
  FROM approvals a
  JOIN stock_lots sl ON sl.id = a.lot_id
  JOIN parties p ON p.id = a.buyer_id
`

function toApproval(row: Record<string, unknown>): Approval {
  return {
    id: row.id as number,
    approval_no: row.approval_no as string,
    lot_id: row.lot_id as number,
    lot_no: row.lot_no as string,
    buyer_id: row.buyer_id as number,
    buyer_name: row.buyer_name as string,
    date_sent: row.date_sent as string,
    carats_sent_mct: row.carats_sent_mct as number,
    asking_rate_paise: (row.asking_rate_paise as number | null) ?? null,
    invoice_no: (row.invoice_no as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    voided_at: (row.voided_at as string | null) ?? null,
    void_reason: (row.void_reason as string | null) ?? null
  }
}

function toApprovalResult(row: Record<string, unknown>): ApprovalResult {
  return {
    id: row.id as number,
    approval_id: row.approval_id as number,
    result_date: row.result_date as string,
    approved_mct: row.approved_mct as number,
    returned_mct: row.returned_mct as number,
    final_rate_paise: row.final_rate_paise as number,
    approved_amount_paise: row.approved_amount_paise as number,
    notes: (row.notes as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    voided_at: (row.voided_at as string | null) ?? null,
    void_reason: (row.void_reason as string | null) ?? null
  }
}

export function getApprovalWithBalances(db: Database.Database, id: number): ApprovalWithBalances {
  const row = db.prepare(`${APPROVAL_SELECT} WHERE a.id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new IpcError('NOT_FOUND', 'Approval not found')
  const approval = toApproval(row)
  const balances = loadAndAssertApprovalInvariants(db, id)
  return { ...approval, balances }
}

export function listApprovals(
  db: Database.Database,
  filters: { diamondType?: DiamondType; lotId?: number; showVoided?: boolean }
): ApprovalWithBalances[] {
  const clauses: string[] = []
  const params: unknown[] = []
  if (filters.diamondType) {
    clauses.push('sl.diamond_type = ?')
    params.push(filters.diamondType)
  }
  if (filters.lotId) {
    clauses.push('a.lot_id = ?')
    params.push(filters.lotId)
  }
  if (!filters.showVoided) clauses.push('a.voided_at IS NULL')

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  const rows = db
    .prepare(`${APPROVAL_SELECT} ${where} ORDER BY a.date_sent DESC, a.id DESC`)
    .all(...params) as Record<string, unknown>[]

  return rows.map((row) => {
    const approval = toApproval(row)
    const balances = loadAndAssertApprovalInvariants(db, approval.id)
    return { ...approval, balances }
  })
}

export function listEligibleLots(db: Database.Database, diamondType: DiamondType): EligibleLot[] {
  return listLots(db, { diamond_type: diamondType, showVoided: false })
    .filter((lot) => lot.balances.available > 0)
    .map((lot) => ({
      id: lot.id,
      lot_no: lot.lot_no,
      diamond_type: lot.diamond_type,
      shape: lot.shape,
      size: lot.size,
      colour: lot.colour,
      clarity: lot.clarity,
      available_mct: lot.balances.available,
      purchase_rate_paise: lot.purchase_rate_paise,
      supplier_name: lot.supplier_name
    }))
}

export function listOpenApprovals(db: Database.Database, diamondType?: DiamondType): ApprovalWithBalances[] {
  return listApprovals(db, { diamondType }).filter((a) => a.balances.remaining > 0)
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

export function createApproval(db: Database.Database, input: ApprovalCreateInput): ApprovalWithBalances {
  const lot = db.prepare(`SELECT * FROM stock_lots WHERE id = ?`).get(input.lot_id) as
    | { diamond_type: DiamondType; voided_at: string | null; purchase_date: string }
    | undefined
  if (!lot) throw new IpcError('NOT_FOUND', 'Lot not found', 'lot_id')
  if (lot.voided_at) throw new IpcError('VALIDATION', 'This lot has been voided', 'lot_id')
  if (input.date_sent < lot.purchase_date) {
    throw new IpcError('VALIDATION', "Date sent can't be before the purchase date", 'date_sent')
  }
  validateBuyer(db, input.buyer_id, lot.diamond_type)

  const apply = db.transaction(() => {
    const approvalNo = nextDocumentNumber(db, 'APR', input.date_sent)
    const now = nowIso()
    const info = db
      .prepare(
        `INSERT INTO approvals (approval_no, lot_id, buyer_id, date_sent, carats_sent_mct, asking_rate_paise, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        approvalNo,
        input.lot_id,
        input.buyer_id,
        input.date_sent,
        input.carats_sent_mct,
        input.asking_rate_paise ?? null,
        input.notes ?? null,
        now,
        now
      )
    const id = Number(info.lastInsertRowid)

    loadAndAssertLotInvariants(db, input.lot_id)
    const approval = getApprovalWithBalances(db, id)
    writeAudit(db, 'approvals', id, 'CREATE', null, approval)
    return id
  })

  const id = apply()
  return getApprovalWithBalances(db, id)
}

export function updateApproval(db: Database.Database, input: ApprovalUpdateInput): ApprovalWithBalances {
  const current = db.prepare(`SELECT * FROM approvals WHERE id = ?`).get(input.id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Approval not found')
  if (current.voided_at) throw new IpcError('LOCKED', 'This approval has been voided')

  const before = getApprovalWithBalances(db, input.id)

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
    // Reference only: allowed even when the document has results or payments.
    if (input.invoice_no !== undefined) set('invoice_no', input.invoice_no || null)
    if (input.notes !== undefined) set('notes', input.notes)
    set('updated_at', nowIso())

    db.prepare(`UPDATE approvals SET ${fields.join(', ')} WHERE id = ?`).run(...values, input.id)

    loadAndAssertApprovalInvariants(db, input.id)
    loadAndAssertLotInvariants(db, current.lot_id as number)

    const after = getApprovalWithBalances(db, input.id)
    writeAudit(db, 'approvals', input.id, 'UPDATE', before, after)
  })
  apply()

  return getApprovalWithBalances(db, input.id)
}

export function voidApproval(db: Database.Database, id: number, reason: string): void {
  const current = db.prepare(`SELECT * FROM approvals WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Approval not found')
  if (current.voided_at) throw new IpcError('VALIDATION', 'This approval is already voided')

  const activeResults = db
    .prepare(`SELECT COUNT(*) AS c FROM approval_results WHERE approval_id = ? AND voided_at IS NULL`)
    .get(id) as { c: number }
  if (activeResults.c > 0) {
    throw new IpcError('LOCKED', `Void the ${activeResults.c} result(s) under this approval first`)
  }

  const apply = db.transaction(() => {
    const before = getApprovalWithBalances(db, id)
    const now = nowIso()
    db.prepare(`UPDATE approvals SET voided_at = ?, void_reason = ?, updated_at = ? WHERE id = ?`).run(
      now,
      reason,
      now,
      id
    )
    loadAndAssertLotInvariants(db, current.lot_id as number)
    const after = getApprovalWithBalances(db, id)
    writeAudit(db, 'approvals', id, 'VOID', before, after)
  })
  apply()
}

// ===== Approval results =====

function toApprovalResultPublic(row: Record<string, unknown>): ApprovalResult {
  return toApprovalResult(row)
}

export function listApprovalResults(db: Database.Database, approvalId: number): ApprovalResult[] {
  const rows = db
    .prepare(`SELECT * FROM approval_results WHERE approval_id = ? ORDER BY result_date, id`)
    .all(approvalId) as Record<string, unknown>[]
  return rows.map(toApprovalResultPublic)
}

function assertNoActiveBuyerPayment(db: Database.Database, approvalId: number): void {
  const active = db
    .prepare(`SELECT 1 FROM buyer_payments WHERE approval_id = ? AND voided_at IS NULL LIMIT 1`)
    .get(approvalId)
  if (active) {
    throw new IpcError('LOCKED', 'Void the buyer payment first')
  }
}

export function createApprovalResult(db: Database.Database, input: ApprovalResultCreateParsed): ApprovalWithBalances {
  const approval = db.prepare(`SELECT * FROM approvals WHERE id = ?`).get(input.approval_id) as
    | Record<string, unknown>
    | undefined
  if (!approval) throw new IpcError('NOT_FOUND', 'Approval not found', 'approval_id')
  if (approval.voided_at) throw new IpcError('VALIDATION', 'This approval has been voided')
  if (input.result_date < (approval.date_sent as string)) {
    throw new IpcError('VALIDATION', "Result date can't be before the date sent", 'result_date')
  }

  const apply = db.transaction(() => {
    const approvedAmount = amount(input.approved_mct, input.final_rate_paise)
    const now = nowIso()
    const info = db
      .prepare(
        `INSERT INTO approval_results
           (approval_id, result_date, approved_mct, returned_mct, final_rate_paise, approved_amount_paise, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.approval_id,
        input.result_date,
        input.approved_mct,
        input.returned_mct,
        input.final_rate_paise,
        approvedAmount,
        input.notes ?? null,
        now,
        now
      )
    const id = Number(info.lastInsertRowid)

    loadAndAssertApprovalInvariants(db, input.approval_id)
    loadAndAssertLotInvariants(db, approval.lot_id as number)

    const after = db.prepare(`SELECT * FROM approval_results WHERE id = ?`).get(id) as Record<string, unknown>
    writeAudit(db, 'approval_results', id, 'CREATE', null, toApprovalResultPublic(after))
  })
  apply()

  return getApprovalWithBalances(db, input.approval_id)
}

export function voidApprovalResult(db: Database.Database, id: number, reason: string): void {
  const current = db.prepare(`SELECT * FROM approval_results WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Result not found')
  if (current.voided_at) throw new IpcError('VALIDATION', 'This result is already voided')

  assertNoActiveBuyerPayment(db, current.approval_id as number)

  const apply = db.transaction(() => {
    const before = toApprovalResultPublic(current)
    const now = nowIso()
    db.prepare(`UPDATE approval_results SET voided_at = ?, void_reason = ?, updated_at = ? WHERE id = ?`).run(
      now,
      reason,
      now,
      id
    )

    const approval = db.prepare(`SELECT lot_id FROM approvals WHERE id = ?`).get(current.approval_id) as {
      lot_id: number
    }
    loadAndAssertApprovalInvariants(db, current.approval_id as number)
    loadAndAssertLotInvariants(db, approval.lot_id)

    const after = db.prepare(`SELECT * FROM approval_results WHERE id = ?`).get(id) as Record<string, unknown>
    writeAudit(db, 'approval_results', id, 'VOID', before, toApprovalResultPublic(after))
  })
  apply()
}
