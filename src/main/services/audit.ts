import type Database from 'better-sqlite3'
import type { AuditAction, AuditLogEntry } from '@shared/types'
import { nowIso } from '../util'

export function writeAudit(
  db: Database.Database,
  entity: string,
  entityId: number,
  action: AuditAction,
  before: unknown,
  after: unknown
): void {
  db.prepare(
    `INSERT INTO audit_log (at, entity, entity_id, action, before_json, after_json) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    nowIso(),
    entity,
    entityId,
    action,
    before === null || before === undefined ? null : JSON.stringify(before),
    after === null || after === undefined ? null : JSON.stringify(after)
  )
}

const ENTITY_LABEL_QUERIES: Record<string, string> = {
  stock_lots: `SELECT lot_no AS label FROM stock_lots WHERE id = ?`,
  approvals: `SELECT approval_no AS label FROM approvals WHERE id = ?`,
  approval_results: `SELECT 'Result for ' || (SELECT approval_no FROM approvals WHERE id = approval_results.approval_id) AS label FROM approval_results WHERE id = ?`,
  trading_batches: `SELECT batch_no AS label FROM trading_batches WHERE id = ?`,
  inspections: `SELECT inspection_no AS label FROM inspections WHERE id = ?`,
  inspection_results: `SELECT 'Result for ' || (SELECT inspection_no FROM inspections WHERE id = inspection_results.inspection_id) AS label FROM inspection_results WHERE id = ?`,
  rejection_actions: `SELECT CASE decision WHEN 'KEEP' THEN 'Keep on ' ELSE 'Return on ' END || COALESCE((SELECT inspection_no FROM inspections WHERE id = rejection_actions.inspection_id), (SELECT batch_no FROM trading_batches WHERE id = rejection_actions.batch_id)) AS label FROM rejection_actions WHERE id = ?`,
  supplier_payments: `SELECT 'Supplier payment for ' || (SELECT batch_no FROM trading_batches WHERE id = supplier_payments.batch_id) AS label FROM supplier_payments WHERE id = ?`,
  buyer_payments: `SELECT 'Buyer payment' AS label FROM buyer_payments WHERE id = ?`,
  parties: `SELECT name AS label FROM parties WHERE id = ?`,
  master_options: `SELECT value AS label FROM master_options WHERE id = ?`
}

export function listAuditLog(
  db: Database.Database,
  filters: { entity?: string; entityId?: number; page: number; pageSize: number }
): { rows: AuditLogEntry[]; total: number } {
  const clauses: string[] = []
  const params: unknown[] = []
  if (filters.entity) {
    clauses.push('entity = ?')
    params.push(filters.entity)
  }
  if (filters.entityId !== undefined) {
    clauses.push('entity_id = ?')
    params.push(filters.entityId)
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''

  const total = (db.prepare(`SELECT COUNT(*) AS c FROM audit_log ${where}`).get(...params) as { c: number }).c

  const offset = (filters.page - 1) * filters.pageSize
  const rows = db
    .prepare(`SELECT * FROM audit_log ${where} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...params, filters.pageSize, offset) as Array<{
    id: number
    at: string
    entity: string
    entity_id: number
    action: AuditAction
    before_json: string | null
    after_json: string | null
  }>

  const entries: AuditLogEntry[] = rows.map((row) => {
    const labelQuery = ENTITY_LABEL_QUERIES[row.entity]
    let label = `#${row.entity_id}`
    if (labelQuery) {
      const labelRow = db.prepare(labelQuery).get(row.entity_id) as { label: string } | undefined
      if (labelRow?.label) label = labelRow.label
    }
    return {
      id: row.id,
      at: row.at,
      entity: row.entity,
      entity_id: row.entity_id,
      entity_label: label,
      action: row.action,
      before_json: row.before_json,
      after_json: row.after_json
    }
  })

  return { rows: entries, total }
}
