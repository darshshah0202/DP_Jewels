import type Database from 'better-sqlite3'
import type { DiamondType, EventFilters, EventModule, EventPage, EventRow, MovementRow } from '@shared/types'
import { getSettings } from './settings'

function toEventRow(row: Record<string, unknown>): EventRow {
  return {
    id: row.id as string,
    date: row.date as string,
    module: row.module as EventModule,
    event: row.event as string,
    ref_no: row.ref_no as string,
    party: (row.party as string | null) ?? null,
    buyer: (row.buyer as string | null) ?? null,
    supplier: (row.supplier as string | null) ?? null,
    shape: (row.shape as string | null) ?? null,
    size: (row.size as string | null) ?? null,
    colour: (row.colour as string | null) ?? null,
    clarity: (row.clarity as string | null) ?? null,
    carats_mct: (row.carats_mct as number | null) ?? null,
    rate_paise: (row.rate_paise as number | null) ?? null,
    amount_paise: (row.amount_paise as number | null) ?? null,
    invoice_no: (row.invoice_no as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    voided: Boolean(row.voided)
  }
}

function buildWhere(filters: EventFilters): { where: string; params: unknown[] } {
  const clauses: string[] = []
  const params: unknown[] = []

  if (!filters.showVoided) clauses.push('voided = 0')
  if (filters.dateFrom) {
    clauses.push('date >= ?')
    params.push(filters.dateFrom)
  }
  if (filters.dateTo) {
    clauses.push('date <= ?')
    params.push(filters.dateTo)
  }
  if (filters.module) {
    clauses.push('module = ?')
    params.push(filters.module)
  }
  if (filters.diamondType) {
    clauses.push('diamond_type = ?')
    params.push(filters.diamondType)
  }
  if (filters.eventTypes && filters.eventTypes.length > 0) {
    clauses.push(`event IN (${filters.eventTypes.map(() => '?').join(',')})`)
    params.push(...filters.eventTypes)
  }
  if (filters.party) {
    clauses.push('party LIKE ?')
    params.push(`%${filters.party}%`)
  }
  if (filters.buyer) {
    clauses.push('buyer LIKE ?')
    params.push(`%${filters.buyer}%`)
  }
  if (filters.supplier) {
    clauses.push('supplier LIKE ?')
    params.push(`%${filters.supplier}%`)
  }
  if (filters.invoiceNo) {
    clauses.push('invoice_no LIKE ?')
    params.push(`%${filters.invoiceNo}%`)
  }
  if (filters.search) {
    clauses.push(
      '(ref_no LIKE ? OR party LIKE ? OR buyer LIKE ? OR supplier LIKE ? OR shape LIKE ? OR notes LIKE ?)'
    )
    const term = `%${filters.search}%`
    params.push(term, term, term, term, term, term)
  }
  if (filters.caratsMin !== undefined) {
    clauses.push('carats_mct >= ?')
    params.push(filters.caratsMin)
  }
  if (filters.caratsMax !== undefined) {
    clauses.push('carats_mct <= ?')
    params.push(filters.caratsMax)
  }
  if (filters.amountMin !== undefined) {
    clauses.push('amount_paise >= ?')
    params.push(filters.amountMin)
  }
  if (filters.amountMax !== undefined) {
    clauses.push('amount_paise <= ?')
    params.push(filters.amountMax)
  }

  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params }
}

export function listEvents(db: Database.Database, filters: EventFilters, page: number, pageSize: number): EventPage {
  const { where, params } = buildWhere(filters)

  const total = (db.prepare(`SELECT COUNT(*) AS c FROM v_events ${where}`).get(...params) as { c: number }).c

  const offset = (page - 1) * pageSize
  const rows = db
    .prepare(`SELECT * FROM v_events ${where} ORDER BY date DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...params, pageSize, offset) as Record<string, unknown>[]

  return { rows: rows.map(toEventRow), total, page, pageSize }
}

export function listAllEvents(db: Database.Database, filters: EventFilters): EventRow[] {
  const { where, params } = buildWhere(filters)
  const rows = db
    .prepare(`SELECT * FROM v_events ${where} ORDER BY date DESC, id DESC`)
    .all(...params) as Record<string, unknown>[]
  return rows.map(toEventRow)
}

const MOVEMENT_LABELS: Record<string, string> = {
  'Received Stock': 'Received Stock',
  'Sent for Inspection': 'Sent for Inspection',
  Approved: 'Approved / Sold',
  Rejected: 'Rejected',
  Kept: 'Kept (back in hand)',
  'Kept into Stock': 'Kept into Stock',
  'Returned to Supplier': 'Returned to Supplier',
  'Supplier Payment': 'Supplier Payment',
  'Buyer Payment': 'Buyer Payment'
}

export function listMovements(db: Database.Database, batchId: number | null): MovementRow[] {
  const settings = getSettings(db)
  const businessName = settings.business_name

  const rows = db
    .prepare(`SELECT * FROM v_events WHERE module = 'TRADING' AND voided = 0 ORDER BY date, id`)
    .all() as Record<string, unknown>[]

  const events = rows.map(toEventRow)
  const filtered = batchId ? events.filter((e) => belongsToBatch(db, e, batchId)) : events

  return filtered.map((e) => {
    const { from, to } = movementFromTo(e, businessName)
    return {
      date: e.date,
      batchNo: resolveBatchNo(db, e),
      movement: MOVEMENT_LABELS[e.event] ?? e.event,
      from,
      to,
      carats_mct: e.carats_mct,
      rate_paise: e.rate_paise,
      amount_paise: e.amount_paise
    }
  })
}

const OWNED_MOVEMENT_LABELS: Record<string, string> = {
  Buy: 'Bought Stock',
  'Send Approval': 'Sent on Approval',
  Approved: 'Approved / Sold',
  Returned: 'Returned to Stock',
  'Buyer Payment': 'Buyer Payment'
}

/**
 * Owned-stock counterpart of listMovements: every stock and money movement for the
 * Natural or Lab Grown lots, newest last. `batchNo` carries the LOT number here, so the
 * same MovementRow shape (and the same dialog/PDF) serves both sections.
 */
export function listOwnedMovements(db: Database.Database, diamondType: DiamondType): MovementRow[] {
  const businessName = getSettings(db).business_name

  const rows = db
    .prepare(`SELECT * FROM v_events WHERE module = ? AND voided = 0 ORDER BY date, id`)
    .all(diamondType) as Record<string, unknown>[]

  const lotByApprovalNo = new Map(
    (
      db
        .prepare(
          `SELECT a.approval_no, sl.lot_no FROM approvals a JOIN stock_lots sl ON sl.id = a.lot_id WHERE sl.diamond_type = ?`
        )
        .all(diamondType) as Array<{ approval_no: string; lot_no: string }>
    ).map((r) => [r.approval_no, r.lot_no])
  )

  return rows.map(toEventRow).map((e) => {
    const { from, to } = ownedMovementFromTo(e, businessName)
    return {
      date: e.date,
      batchNo: e.event === 'Buy' ? e.ref_no : (lotByApprovalNo.get(e.ref_no) ?? e.ref_no),
      movement: OWNED_MOVEMENT_LABELS[e.event] ?? e.event,
      from,
      to,
      carats_mct: e.carats_mct,
      rate_paise: e.rate_paise,
      amount_paise: e.amount_paise
    }
  })
}

function ownedMovementFromTo(event: EventRow, businessName: string): { from: string; to: string } {
  switch (event.event) {
    case 'Buy':
      return { from: event.supplier ?? '—', to: businessName }
    case 'Send Approval':
      return { from: businessName, to: event.buyer ?? '—' }
    case 'Approved':
      return { from: event.buyer ?? '—', to: event.buyer ?? '—' }
    case 'Returned':
    case 'Buyer Payment':
      return { from: event.buyer ?? '—', to: businessName }
    default:
      return { from: '—', to: '—' }
  }
}

function belongsToBatch(db: Database.Database, event: EventRow, batchId: number): boolean {
  const batch = db.prepare(`SELECT batch_no FROM trading_batches WHERE id = ?`).get(batchId) as
    | { batch_no: string }
    | undefined
  if (!batch) return false
  // Receive, supplier payment and keep/return straight from In Hand carry the batch number.
  if (event.ref_no === batch.batch_no) return true
  // ref_no for inspection-rooted events is the inspection/batch number; resolve via inspections table
  const inspection = db
    .prepare(`SELECT i.inspection_no FROM inspections i WHERE i.batch_id = ? AND i.inspection_no = ?`)
    .get(batchId, event.ref_no)
  return Boolean(inspection)
}

function resolveBatchNo(db: Database.Database, event: EventRow): string {
  if (event.event === 'Received Stock' || event.event === 'Supplier Payment') return event.ref_no
  const row = db
    .prepare(`SELECT tb.batch_no FROM inspections i JOIN trading_batches tb ON tb.id = i.batch_id WHERE i.inspection_no = ?`)
    .get(event.ref_no) as { batch_no: string } | undefined
  return row?.batch_no ?? event.ref_no
}

function movementFromTo(event: EventRow, businessName: string): { from: string; to: string } {
  switch (event.event) {
    case 'Received Stock':
      return { from: event.supplier ?? '—', to: businessName }
    case 'Sent for Inspection':
      return { from: businessName, to: event.buyer ?? '—' }
    case 'Approved':
      return { from: event.buyer ?? '—', to: event.buyer ?? '—' }
    case 'Rejected':
      return { from: event.buyer ?? '—', to: businessName }
    case 'Kept':
      return { from: businessName, to: businessName }
    case 'Kept into Stock':
      return { from: event.supplier ?? '—', to: `${businessName} (own stock)` }
    case 'Returned to Supplier':
      return { from: businessName, to: event.supplier ?? '—' }
    case 'Supplier Payment':
      return { from: businessName, to: event.supplier ?? '—' }
    case 'Buyer Payment':
      return { from: event.buyer ?? '—', to: businessName }
    default:
      return { from: '—', to: '—' }
  }
}
