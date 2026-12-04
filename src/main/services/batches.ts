import type Database from 'better-sqlite3'
import type { DiamondType, TradingBatchWithBalances, TradingBatch } from '@shared/types'
import type { BatchCreateInput, BatchListInput, BatchUpdateInput } from '@shared/schemas'
import { IpcError } from '../ipcResult'
import { nowIso } from '../util'
import { nextDocumentNumber } from './numbering'
import { resolveAndUpsertMasterValue, resolveRemark } from './masters'
import { loadAndAssertBatchInvariants } from './balances'
import { writeAudit } from './audit'

function toBatch(row: Record<string, unknown>): TradingBatch {
  return {
    id: row.id as number,
    batch_no: row.batch_no as string,
    diamond_type: row.diamond_type as DiamondType,
    supplier_id: row.supplier_id as number,
    supplier_name: row.supplier_name as string,
    shape: row.shape as string,
    size: row.size as string,
    colour: (row.colour as string | null) ?? null,
    clarity: (row.clarity as string | null) ?? null,
    total_mct: row.total_mct as number,
    supplier_rate_paise: row.supplier_rate_paise as number,
    date_received: row.date_received as string,
    invoice_no: (row.invoice_no as string | null) ?? null,
    remarks: (row.remarks as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    voided_at: (row.voided_at as string | null) ?? null,
    void_reason: (row.void_reason as string | null) ?? null
  }
}

const BATCH_SELECT = `
  SELECT tb.*, p.name AS supplier_name
  FROM trading_batches tb
  JOIN parties p ON p.id = tb.supplier_id
`

function getBuyerNames(db: Database.Database, batchId: number): string[] {
  const rows = db
    .prepare(
      `SELECT DISTINCT p.name FROM inspections i JOIN parties p ON p.id = i.buyer_id
       WHERE i.batch_id = ? AND i.voided_at IS NULL ORDER BY p.name`
    )
    .all(batchId) as { name: string }[]
  return rows.map((r) => r.name)
}

export function getBatchWithBalances(db: Database.Database, id: number): TradingBatchWithBalances {
  const row = db.prepare(`${BATCH_SELECT} WHERE tb.id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new IpcError('NOT_FOUND', 'Batch not found')
  const batch = toBatch(row)
  const balances = loadAndAssertBatchInvariants(db, id)
  return { ...batch, balances, buyer_names: getBuyerNames(db, id) }
}

export function previewBatchNo(db: Database.Database, dateReceived: string): string {
  return nextDocumentNumber(db, 'TRD', dateReceived)
}

export function listBatches(db: Database.Database, filters: BatchListInput): TradingBatchWithBalances[] {
  const clauses: string[] = []
  const params: unknown[] = []

  if (!filters.showVoided) clauses.push('tb.voided_at IS NULL')
  if (filters.diamondType && filters.diamondType !== 'ALL') {
    clauses.push('tb.diamond_type = ?')
    params.push(filters.diamondType)
  }
  if (filters.supplierId) {
    clauses.push('tb.supplier_id = ?')
    params.push(filters.supplierId)
  }
  if (filters.dateFrom) {
    clauses.push('tb.date_received >= ?')
    params.push(filters.dateFrom)
  }
  if (filters.dateTo) {
    clauses.push('tb.date_received <= ?')
    params.push(filters.dateTo)
  }
  if (filters.search) {
    clauses.push('(tb.batch_no LIKE ? OR p.name LIKE ? OR tb.shape LIKE ? OR tb.size LIKE ? OR tb.invoice_no LIKE ?)')
    const term = `%${filters.search}%`
    params.push(term, term, term, term, term)
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  const rows = db
    .prepare(`${BATCH_SELECT} ${where} ORDER BY tb.date_received DESC, tb.id DESC`)
    .all(...params) as Record<string, unknown>[]

  let batches = rows.map((row) => {
    const batch = toBatch(row)
    const balances = loadAndAssertBatchInvariants(db, batch.id)
    return { ...batch, balances, buyer_names: getBuyerNames(db, batch.id) }
  })

  if (filters.buyerId) {
    const buyerIdFilter = filters.buyerId
    const batchIdsForBuyer = new Set(
      (
        db
          .prepare(`SELECT DISTINCT batch_id FROM inspections WHERE buyer_id = ? AND voided_at IS NULL`)
          .all(buyerIdFilter) as { batch_id: number }[]
      ).map((r) => r.batch_id)
    )
    batches = batches.filter((b) => batchIdsForBuyer.has(b.id))
  }

  if (filters.status && filters.status !== 'ALL') {
    batches = batches.filter((b) => b.balances.status === filters.status)
  }

  return batches
}

function validateSupplier(db: Database.Database, supplierId: number, diamondType: DiamondType): void {
  const supplier = db.prepare(`SELECT * FROM parties WHERE id = ?`).get(supplierId) as
    | { diamond_type: DiamondType; role: string }
    | undefined
  if (!supplier) throw new IpcError('NOT_FOUND', 'Supplier not found', 'supplier_id')
  if (supplier.diamond_type !== diamondType) {
    throw new IpcError('VALIDATION', 'Supplier belongs to a different diamond type', 'supplier_id')
  }
  if (supplier.role !== 'SUPPLIER' && supplier.role !== 'BOTH') {
    throw new IpcError('VALIDATION', 'This party is not set up as a supplier', 'supplier_id')
  }
}

export function createBatch(db: Database.Database, input: BatchCreateInput): TradingBatchWithBalances {
  validateSupplier(db, input.supplier_id, input.diamond_type)

  const apply = db.transaction(() => {
    const shape = resolveAndUpsertMasterValue(db, 'SHAPE', input.shape)!
    const size = resolveAndUpsertMasterValue(db, 'SIZE', input.size)!
    const colour = resolveAndUpsertMasterValue(db, 'COLOUR', input.colour)
    const clarity = resolveAndUpsertMasterValue(db, 'CLARITY', input.clarity)
    const remarks = resolveRemark(db, input.remarks, input.save_remark_to_list) ?? null

    const batchNo = nextDocumentNumber(db, 'TRD', input.date_received)
    const now = nowIso()

    const info = db
      .prepare(
        `INSERT INTO trading_batches
           (batch_no, diamond_type, supplier_id, shape, size, colour, clarity, total_mct,
            supplier_rate_paise, date_received, invoice_no, remarks, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        batchNo,
        input.diamond_type,
        input.supplier_id,
        shape,
        size,
        colour,
        clarity,
        input.total_mct,
        input.supplier_rate_paise,
        input.date_received,
        input.invoice_no || null,
        remarks,
        now,
        now
      )
    const id = Number(info.lastInsertRowid)
    const batch = getBatchWithBalances(db, id)
    writeAudit(db, 'trading_batches', id, 'CREATE', null, batch)
    return id
  })

  const id = apply()
  return getBatchWithBalances(db, id)
}

export function updateBatch(db: Database.Database, input: BatchUpdateInput): TradingBatchWithBalances {
  const current = db.prepare(`SELECT * FROM trading_batches WHERE id = ?`).get(input.id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Batch not found')
  if (current.voided_at) throw new IpcError('LOCKED', 'This batch has been voided')

  const activePayment = db
    .prepare(`SELECT 1 FROM supplier_payments WHERE batch_id = ? AND voided_at IS NULL`)
    .get(input.id)
  // The invoice number is a reference only, so it can still be set on a paid batch.
  const onlyInvoiceNo = Object.entries(input).every(
    ([key, value]) => ['id', 'editReason', 'invoice_no'].includes(key) || value === undefined
  )
  if (activePayment && !onlyInvoiceNo) throw new IpcError('LOCKED', 'Void the supplier payment first')

  const before = getBatchWithBalances(db, input.id)

  const apply = db.transaction(() => {
    const shape = input.shape !== undefined ? resolveAndUpsertMasterValue(db, 'SHAPE', input.shape) : undefined
    const size = input.size !== undefined ? resolveAndUpsertMasterValue(db, 'SIZE', input.size) : undefined
    const colour = input.colour !== undefined ? resolveAndUpsertMasterValue(db, 'COLOUR', input.colour) : undefined
    const clarity = input.clarity !== undefined ? resolveAndUpsertMasterValue(db, 'CLARITY', input.clarity) : undefined

    const fields: string[] = []
    const values: unknown[] = []
    function set(column: string, value: unknown): void {
      fields.push(`${column} = ?`)
      values.push(value)
    }
    if (shape !== undefined) set('shape', shape)
    if (size !== undefined) set('size', size)
    if (colour !== undefined) set('colour', colour)
    if (clarity !== undefined) set('clarity', clarity)
    if (input.total_mct !== undefined) set('total_mct', input.total_mct)
    if (input.supplier_rate_paise !== undefined) set('supplier_rate_paise', input.supplier_rate_paise)
    if (input.date_received !== undefined) set('date_received', input.date_received)
    if (input.invoice_no !== undefined) set('invoice_no', input.invoice_no || null)
    const remarks = resolveRemark(db, input.remarks, input.save_remark_to_list)
    if (remarks !== undefined) set('remarks', remarks)
    set('updated_at', nowIso())

    db.prepare(`UPDATE trading_batches SET ${fields.join(', ')} WHERE id = ?`).run(...values, input.id)

    loadAndAssertBatchInvariants(db, input.id)
    const after = getBatchWithBalances(db, input.id)
    writeAudit(db, 'trading_batches', input.id, 'UPDATE', before, after)
  })
  apply()

  return getBatchWithBalances(db, input.id)
}

export function voidBatch(db: Database.Database, id: number, reason: string): void {
  const current = db.prepare(`SELECT * FROM trading_batches WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Batch not found')
  if (current.voided_at) throw new IpcError('VALIDATION', 'This batch is already voided')

  const activeInspection = db
    .prepare(`SELECT inspection_no FROM inspections WHERE batch_id = ? AND voided_at IS NULL LIMIT 1`)
    .get(id) as { inspection_no: string } | undefined
  if (activeInspection) throw new IpcError('LOCKED', `Void ${activeInspection.inspection_no} first`)

  const activeActions = db
    .prepare(`SELECT COUNT(*) AS c FROM rejection_actions WHERE batch_id = ? AND voided_at IS NULL`)
    .get(id) as { c: number }
  if (activeActions.c > 0) {
    throw new IpcError('LOCKED', `Void the ${activeActions.c} keep / return record(s) on this batch first`)
  }

  const activePayment = db
    .prepare(`SELECT 1 FROM supplier_payments WHERE batch_id = ? AND voided_at IS NULL`)
    .get(id)
  if (activePayment) throw new IpcError('LOCKED', 'Void the supplier payment first')

  const apply = db.transaction(() => {
    const before = getBatchWithBalances(db, id)
    const now = nowIso()
    db.prepare(`UPDATE trading_batches SET voided_at = ?, void_reason = ?, updated_at = ? WHERE id = ?`).run(
      now,
      reason,
      now,
      id
    )
    const after = getBatchWithBalances(db, id)
    writeAudit(db, 'trading_batches', id, 'VOID', before, after)
  })
  apply()
}
