// Read-only check for trading Keeps recorded under the old meaning ("back in hand").
//
//   npm run check-keep -- "E:\DP Jewels Data\diamond.db"
//   npm run check-keep -- "E:\DP Jewels Data\backups\diamond-20261201-101500.db"
//
// Before the Dec 2026 change, Keep put rejected carats back In Hand on the trading batch.
// They never reached Natural / Lab Grown stock and the supplier was never owed for them.
// This lists every such Keep and how much of it is still sitting In Hand (i.e. was not
// re-sent to another buyer) — those carats are the likely "kept by the client" ones.
//
// The database is opened read-only. Nothing is changed. Works before and after migration 004.
// Runs under Electron's Node because better-sqlite3 is built for Electron.

import Database from 'better-sqlite3'
import fs from 'node:fs'

const file = process.argv[2]
if (!file || !fs.existsSync(file)) {
  console.error('Usage: npm run check-keep -- "<path to diamond.db or a backup .db>"')
  process.exit(1)
}

const db = new Database(file, { readonly: true, fileMustExist: true })
const columns = db.prepare(`PRAGMA table_info(rejection_actions)`).all().map((c) => c.name)
const migrated = columns.includes('keep_mode')
const legacyFilter = migrated ? `ra.keep_mode = 'BACK_IN_HAND'` : `ra.decision = 'KEEP'`
const ct = (mct) => `${(mct / 1000).toFixed(3)} ct`

const keeps = db
  .prepare(
    `SELECT ra.id, ra.action_date, ra.carats_mct, i.inspection_no, tb.id AS batch_id, tb.batch_no,
            tb.diamond_type, tb.total_mct, p.name AS supplier
     FROM rejection_actions ra
     JOIN inspections i ON i.id = ra.inspection_id
     JOIN trading_batches tb ON tb.id = i.batch_id
     JOIN parties p ON p.id = tb.supplier_id
     WHERE ra.voided_at IS NULL AND tb.voided_at IS NULL AND ${legacyFilter}
     ORDER BY tb.batch_no, ra.action_date, ra.id`
  )
  .all()

console.log(`Database: ${file}`)
console.log(`Schema: ${migrated ? 'updated (Keep = into stock)' : 'before the update (all Keeps are old-style)'}`)

if (keeps.length === 0) {
  console.log('\nNo old-style Keeps found. Nothing to fix.')
  process.exit(0)
}

const byBatch = new Map()
for (const k of keeps) {
  if (!byBatch.has(k.batch_id)) byBatch.set(k.batch_id, [])
  byBatch.get(k.batch_id).push(k)
}

const sum = (sql, id) => db.prepare(sql).get(id).s ?? 0
let candidates = 0
for (const [batchId, rows] of byBatch) {
  const first = rows[0]
  const sent = sum(`SELECT SUM(carats_sent_mct) s FROM inspections WHERE batch_id = ? AND voided_at IS NULL`, batchId)
  const keptBack = rows.reduce((s, r) => s + r.carats_mct, 0)
  const fromHand = migrated
    ? sum(`SELECT SUM(carats_mct) s FROM rejection_actions WHERE batch_id = ? AND inspection_id IS NULL AND voided_at IS NULL`, batchId)
    : 0
  const inHand = first.total_mct - sent + keptBack - fromHand
  const paid = db.prepare(`SELECT 1 FROM supplier_payments WHERE batch_id = ? AND voided_at IS NULL`).get(batchId)
  const convertible = Math.max(0, Math.min(keptBack, inHand))
  if (convertible > 0) candidates++

  console.log(`\n${first.batch_no} · ${first.diamond_type === 'NATURAL' ? 'Natural' : 'Lab Grown'} · supplier ${first.supplier}${paid ? ' · SUPPLIER PAID' : ''}`)
  for (const r of rows) console.log(`  Keep ${r.action_date}  ${ct(r.carats_mct).padStart(12)}  on ${r.inspection_no}`)
  console.log(`  Kept back in hand: ${ct(keptBack)} · still in hand now: ${ct(inHand)}`)
  console.log(
    convertible > 0
      ? `  -> Up to ${ct(convertible)} looks like stock the client kept but which never reached ${first.diamond_type === 'NATURAL' ? 'Natural' : 'Lab Grown'} stock.`
      : '  -> The kept carats were re-sent to buyers. Nothing to convert.'
  )
}

console.log(`\n${keeps.length} old-style Keep(s) on ${byBatch.size} batch(es); ${candidates} batch(es) may need fixing.`)
console.log('Nothing was changed. See docs/DECISIONS.md ("Fixing old Keeps") for the proposed fix.')
db.close()
