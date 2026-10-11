import type Database from 'better-sqlite3'

export type DocumentPrefix = 'NAT' | 'LAB' | 'APR' | 'TRD' | 'INS'

const NUMBERING_TABLES: Record<DocumentPrefix, { table: string; column: string }> = {
  NAT: { table: 'stock_lots', column: 'lot_no' },
  LAB: { table: 'stock_lots', column: 'lot_no' },
  APR: { table: 'approvals', column: 'approval_no' },
  TRD: { table: 'trading_batches', column: 'batch_no' },
  INS: { table: 'inspections', column: 'inspection_no' }
}

function toYmd(isoDate: string): string {
  return isoDate.replaceAll('-', '')
}

/**
 * NNN = (max existing suffix for this prefix+date, including voided rows) + 1.
 * Numbers are immutable and never reused, so voided rows must count too.
 */
export function nextDocumentNumber(
  db: Database.Database,
  prefix: DocumentPrefix,
  isoDate: string
): string {
  const { table, column } = NUMBERING_TABLES[prefix]
  const ymd = toYmd(isoDate)
  const likePattern = `${prefix}-${ymd}-%`

  const rows = db
    .prepare(`SELECT ${column} AS no FROM ${table} WHERE ${column} LIKE ?`)
    .all(likePattern) as Array<{ no: string }>

  let maxSuffix = 0
  for (const row of rows) {
    const match = /-(\d{3})$/.exec(row.no)
    if (match) maxSuffix = Math.max(maxSuffix, Number(match[1]))
  }

  const next = maxSuffix + 1
  return `${prefix}-${ymd}-${String(next).padStart(3, '0')}`
}
