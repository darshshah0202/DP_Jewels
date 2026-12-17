import type Database from 'better-sqlite3'
import type { DiamondType, StockLot, StockLotWithBalances } from '@shared/types'
import type { LotCreateInput, LotListInput, LotUpdateInput } from '@shared/schemas'
import { amount } from '@shared/units'
import { IpcError } from '../ipcResult'
import { nowIso } from '../util'
import { nextDocumentNumber } from './numbering'
import { resolveAndUpsertMasterValue, resolveRemark } from './masters'
import { loadAndAssertLotInvariants } from './balances'
import { writeAudit } from './audit'

function toStockLot(row: Record<string, unknown>): StockLot {
  return {
    id: row.id as number,
    lot_no: row.lot_no as string,
    diamond_type: row.diamond_type as DiamondType,
    supplier_id: row.supplier_id as number,
    supplier_name: row.supplier_name as string,
    shape: row.shape as string,
    size: row.size as string,
    colour: (row.colour as string | null) ?? null,
    clarity: (row.clarity as string | null) ?? null,
    stone_type: (row.stone_type as string | null) ?? null,
    carats_mct: row.carats_mct as number,
    pieces: (row.pieces as number | null) ?? null,
    purchase_rate_paise: row.purchase_rate_paise as number,
    purchase_amount_paise: row.purchase_amount_paise as number,
    purchase_date: row.purchase_date as string,
    invoice_no: (row.invoice_no as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    source_action_id: (row.source_action_id as number | null) ?? null,
    source_batch_no: (row.source_batch_no as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    voided_at: (row.voided_at as string | null) ?? null,
    void_reason: (row.void_reason as string | null) ?? null
  }
}

const LOT_SELECT = `
  SELECT sl.*, p.name AS supplier_name, stb.batch_no AS source_batch_no
  FROM stock_lots sl
  JOIN parties p ON p.id = sl.supplier_id
  LEFT JOIN rejection_actions sra ON sra.id = sl.source_action_id
  LEFT JOIN trading_batches stb ON stb.id = sra.batch_id
`

export function getLotWithBalances(db: Database.Database, id: number): StockLotWithBalances {
  const row = db.prepare(`${LOT_SELECT} WHERE sl.id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new IpcError('NOT_FOUND', 'Lot not found')
  const lot = toStockLot(row)
  const balances = loadAndAssertLotInvariants(db, id)
  return { ...lot, balances }
}

export function previewLotNo(db: Database.Database, diamondType: DiamondType, purchaseDate: string): string {
  return nextDocumentNumber(db, diamondType === 'NATURAL' ? 'NAT' : 'LAB', purchaseDate)
}

export function listLots(db: Database.Database, filters: LotListInput): StockLotWithBalances[] {
  const clauses = ['sl.diamond_type = ?']
  const params: unknown[] = [filters.diamond_type]

  if (!filters.showVoided) clauses.push('sl.voided_at IS NULL')
  if (filters.dateFrom) {
    clauses.push('sl.purchase_date >= ?')
    params.push(filters.dateFrom)
  }
  if (filters.dateTo) {
    clauses.push('sl.purchase_date <= ?')
    params.push(filters.dateTo)
  }
  if (filters.search) {
    clauses.push(
      '(sl.lot_no LIKE ? OR p.name LIKE ? OR sl.shape LIKE ? OR sl.size LIKE ? OR sl.invoice_no LIKE ?)'
    )
    const term = `%${filters.search}%`
    params.push(term, term, term, term, term)
  }

  const where = `WHERE ${clauses.join(' AND ')}`
  const rows = db
    .prepare(`${LOT_SELECT} ${where} ORDER BY sl.purchase_date DESC, sl.id DESC`)
    .all(...params) as Record<string, unknown>[]

  let lots = rows.map((row) => {
    const lot = toStockLot(row)
    const balances = loadAndAssertLotInvariants(db, lot.id)
    return { ...lot, balances }
  })

  if (filters.status && filters.status !== 'ALL') {
    lots = lots.filter((l) => l.balances.status === filters.status)
  }

  return lots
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

export function createLot(db: Database.Database, input: LotCreateInput): StockLotWithBalances {
  validateSupplier(db, input.supplier_id, input.diamond_type)

  const apply = db.transaction(() => {
    const shape = resolveAndUpsertMasterValue(db, 'SHAPE', input.shape)!
    const size = resolveAndUpsertMasterValue(db, 'SIZE', input.size)!
    const colour = resolveAndUpsertMasterValue(db, 'COLOUR', input.colour)
    const clarity = resolveAndUpsertMasterValue(db, 'CLARITY', input.clarity)
    const stoneType = resolveAndUpsertMasterValue(db, 'STONE_TYPE', input.stone_type)
    const notes = resolveRemark(db, input.notes, input.save_remark_to_list) ?? null

    const lotNo = nextDocumentNumber(db, input.diamond_type === 'NATURAL' ? 'NAT' : 'LAB', input.purchase_date)
    const purchaseAmount = amount(input.carats_mct, input.purchase_rate_paise)
    const now = nowIso()

    const info = db
      .prepare(
        `INSERT INTO stock_lots
           (lot_no, diamond_type, supplier_id, shape, size, colour, clarity, stone_type,
            carats_mct, pieces, purchase_rate_paise, purchase_amount_paise, purchase_date,
            invoice_no, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        lotNo,
        input.diamond_type,
        input.supplier_id,
        shape,
        size,
        colour,
        clarity,
        stoneType,
        input.carats_mct,
        input.pieces ?? null,
        input.purchase_rate_paise,
        purchaseAmount,
        input.purchase_date,
        input.invoice_no ?? null,
        notes,
        now,
        now
      )

    const id = Number(info.lastInsertRowid)
    const lot = getLotWithBalances(db, id)
    writeAudit(db, 'stock_lots', id, 'CREATE', null, lot)
    return id
  })

  const id = apply()
  return getLotWithBalances(db, id)
}

export function updateLot(db: Database.Database, input: LotUpdateInput): StockLotWithBalances {
  const current = db.prepare(`SELECT * FROM stock_lots WHERE id = ?`).get(input.id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Lot not found')
  if (current.voided_at) throw new IpcError('LOCKED', 'This lot has been voided')

  const before = getLotWithBalances(db, input.id)

  if (before.source_action_id !== null) {
    const changes =
      (input.carats_mct !== undefined && input.carats_mct !== before.carats_mct) ||
      (input.purchase_rate_paise !== undefined && input.purchase_rate_paise !== before.purchase_rate_paise) ||
      (input.purchase_date !== undefined && input.purchase_date !== before.purchase_date)
    if (changes) {
      throw new IpcError(
        'LOCKED',
        `This lot was kept from ${before.source_batch_no}. Its carats, rate and date come from that batch — void the Keep on ${before.source_batch_no} and record it again to change them.`
      )
    }
  }

  if (input.purchase_date) {
    const hasEarlierChild = db
      .prepare(`SELECT 1 FROM approvals WHERE lot_id = ? AND voided_at IS NULL AND date_sent < ? LIMIT 1`)
      .get(input.id, input.purchase_date)
    if (hasEarlierChild) {
      throw new IpcError('VALIDATION', "The purchase date can't be after an approval already sent", 'purchase_date')
    }
  }

  const apply = db.transaction(() => {
    const shape = input.shape !== undefined ? resolveAndUpsertMasterValue(db, 'SHAPE', input.shape) : undefined
    const size = input.size !== undefined ? resolveAndUpsertMasterValue(db, 'SIZE', input.size) : undefined
    const colour = input.colour !== undefined ? resolveAndUpsertMasterValue(db, 'COLOUR', input.colour) : undefined
    const clarity = input.clarity !== undefined ? resolveAndUpsertMasterValue(db, 'CLARITY', input.clarity) : undefined
    const stoneType =
      input.stone_type !== undefined ? resolveAndUpsertMasterValue(db, 'STONE_TYPE', input.stone_type) : undefined

    const caratsMct = input.carats_mct ?? (current.carats_mct as number)
    const purchaseRate = input.purchase_rate_paise ?? (current.purchase_rate_paise as number)
    const purchaseAmount = amount(caratsMct, purchaseRate)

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
    if (stoneType !== undefined) set('stone_type', stoneType)
    if (input.carats_mct !== undefined) set('carats_mct', input.carats_mct)
    if (input.pieces !== undefined) set('pieces', input.pieces)
    if (input.purchase_rate_paise !== undefined) set('purchase_rate_paise', input.purchase_rate_paise)
    if (input.carats_mct !== undefined || input.purchase_rate_paise !== undefined) {
      set('purchase_amount_paise', purchaseAmount)
    }
    if (input.purchase_date !== undefined) set('purchase_date', input.purchase_date)
    if (input.invoice_no !== undefined) set('invoice_no', input.invoice_no || null)
    const notes = resolveRemark(db, input.notes, input.save_remark_to_list)
    if (notes !== undefined) set('notes', notes)
    set('updated_at', nowIso())

    db.prepare(`UPDATE stock_lots SET ${fields.join(', ')} WHERE id = ?`).run(...values, input.id)

    loadAndAssertLotInvariants(db, input.id)
    const after = getLotWithBalances(db, input.id)
    writeAudit(db, 'stock_lots', input.id, 'UPDATE', before, after)
  })
  apply()

  return getLotWithBalances(db, input.id)
}

export function voidLot(db: Database.Database, id: number, reason: string): void {
  const current = db.prepare(`SELECT * FROM stock_lots WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!current) throw new IpcError('NOT_FOUND', 'Lot not found')
  if (current.voided_at) throw new IpcError('VALIDATION', 'This lot is already voided')

  if (current.source_action_id !== null) {
    const source = getLotWithBalances(db, id)
    throw new IpcError(
      'LOCKED',
      `This lot was kept from ${source.source_batch_no}. Void the Keep on that batch instead — it removes this lot too.`
    )
  }

  const activeApproval = db
    .prepare(`SELECT approval_no FROM approvals WHERE lot_id = ? AND voided_at IS NULL LIMIT 1`)
    .get(id) as { approval_no: string } | undefined
  if (activeApproval) {
    throw new IpcError('LOCKED', `Void ${activeApproval.approval_no} first`)
  }

  const apply = db.transaction(() => {
    const before = getLotWithBalances(db, id)
    const now = nowIso()
    db.prepare(`UPDATE stock_lots SET voided_at = ?, void_reason = ?, updated_at = ? WHERE id = ?`).run(
      now,
      reason,
      now,
      id
    )
    const after = getLotWithBalances(db, id)
    writeAudit(db, 'stock_lots', id, 'VOID', before, after)
  })
  apply()
}

/**
 * Creates the Natural / Lab Grown lot for a Keep on a trading batch. Must run inside the
 * caller's transaction. The lot copies the batch's stone details and is bought at the
 * supplier rate on the Keep date.
 */
export function createLotFromKeep(
  db: Database.Database,
  input: {
    actionId: number
    batch: {
      batch_no: string
      diamond_type: DiamondType
      supplier_id: number
      shape: string
      size: string
      colour: string | null
      clarity: string | null
      supplier_rate_paise: number
    }
    inspectionNo: string | null
    actionDate: string
    caratsMct: number
    notes?: string | null
  }
): StockLotWithBalances {
  const { batch } = input
  const lotNo = nextDocumentNumber(db, batch.diamond_type === 'NATURAL' ? 'NAT' : 'LAB', input.actionDate)
  const source = input.inspectionNo ? `${batch.batch_no} (${input.inspectionNo})` : batch.batch_no
  const notes = [`Kept from ${source}`, input.notes?.trim()].filter(Boolean).join(' — ')
  const now = nowIso()
  const info = db
    .prepare(
      `INSERT INTO stock_lots
         (lot_no, diamond_type, supplier_id, shape, size, colour, clarity, stone_type,
          carats_mct, pieces, purchase_rate_paise, purchase_amount_paise, purchase_date,
          invoice_no, notes, source_action_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?, ?, NULL, ?, ?, ?, ?)`
    )
    .run(
      lotNo,
      batch.diamond_type,
      batch.supplier_id,
      batch.shape,
      batch.size,
      batch.colour,
      batch.clarity,
      input.caratsMct,
      batch.supplier_rate_paise,
      amount(input.caratsMct, batch.supplier_rate_paise),
      input.actionDate,
      notes,
      input.actionId,
      now,
      now
    )
  const id = Number(info.lastInsertRowid)
  const lot = getLotWithBalances(db, id)
  writeAudit(db, 'stock_lots', id, 'CREATE', null, lot)
  return lot
}
