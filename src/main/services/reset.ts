import type Database from 'better-sqlite3'

const BUSINESS_TABLES = [
  'buyer_payments',
  'supplier_payments',
  'approval_results',
  'approvals',
  'stock_lots', // before rejection_actions: a kept lot points at its Keep
  'rejection_actions',
  'inspection_results',
  'inspections',
  'trading_batches',
  'parties',
  'audit_log'
]

/**
 * Pure deletion logic — password verification and the pre-reset safety backup are the IPC
 * handler's job (they depend on `backup.ts`, which pulls in the Electron-app-bound `paths.ts`
 * and so can't be exercised from a plain unit test the way this function can).
 */
export function resetData(db: Database.Database, input: { alsoClearMasterLists: boolean }): void {
  const apply = db.transaction(() => {
    for (const table of BUSINESS_TABLES) db.exec(`DELETE FROM ${table}`)
    if (input.alsoClearMasterLists) db.exec(`DELETE FROM master_options`)
  })
  apply()
}
