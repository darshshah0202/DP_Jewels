import type Database from 'better-sqlite3'
import type { DashboardOverview, MoneyPeriod, NeedsAttentionItem, SectionCardData } from '@shared/types'
import { formatCarats, formatINR } from '@shared/format'
import { getSettings } from './settings'
import { listLots } from './lots'
import { listApprovals } from './approvals'
import { listBatches } from './batches'
import { listInspections, listPendingRejectedInspections } from './inspections'
import { listPayableBatches } from './payments'
import { listAllEvents } from './events'

function daysSince(isoDate: string): number {
  // Both sides compared as whole UTC calendar days so a same-day item never reads as negative
  // due to the local-time-vs-UTC-midnight offset.
  const then = new Date(`${isoDate}T00:00:00Z`).getTime()
  const todayIso = new Date().toISOString().slice(0, 10)
  const now = new Date(`${todayIso}T00:00:00Z`).getTime()
  return Math.max(0, Math.round((now - then) / (1000 * 60 * 60 * 24)))
}

function ownedSectionCard(db: Database.Database, diamondType: 'NATURAL' | 'LAB_GROWN'): SectionCardData {
  const lots = listLots(db, { diamond_type: diamondType, showVoided: false })
  const approvals = listApprovals(db, { diamondType })

  let available = 0
  let onApproval = 0
  let sold = 0
  let outstanding = 0
  for (const lot of lots) {
    available += lot.balances.available
    onApproval += lot.balances.in_approval
    sold += lot.balances.sold
  }
  for (const approval of approvals) outstanding += approval.balances.outstanding_paise

  return {
    availableOrInHand: available,
    onApprovalOrInInspection: onApproval,
    outstandingOrPayable: outstanding,
    balanceBar: [
      { label: 'Available', value: available, colorToken: 'var(--accent)' },
      { label: 'On Approval', value: onApproval, colorToken: 'var(--warning)' },
      { label: 'Sold', value: sold, colorToken: 'var(--success)' }
    ]
  }
}

function tradingSectionCard(db: Database.Database): SectionCardData {
  const batches = listBatches(db, { showVoided: false })
  let inHand = 0
  let inInspection = 0
  let sold = 0
  let returned = 0
  let payable = 0
  for (const b of batches) {
    inHand += b.balances.in_hand
    inInspection += b.balances.in_inspection
    sold += b.balances.sold
    returned += b.balances.returned_to_supplier
    if (!b.balances.is_paid && b.balances.sold > 0) payable += b.balances.supplier_payable_paise
  }

  return {
    availableOrInHand: inHand,
    onApprovalOrInInspection: inInspection,
    outstandingOrPayable: payable,
    balanceBar: [
      { label: 'In Hand', value: inHand, colorToken: 'var(--accent)' },
      { label: 'In Inspection', value: inInspection, colorToken: 'var(--warning)' },
      { label: 'Sold', value: sold, colorToken: 'var(--success)' },
      { label: 'Returned', value: returned, colorToken: 'var(--text-muted)' }
    ]
  }
}

function buildNeedsAttention(db: Database.Database): NeedsAttentionItem[] {
  const items: NeedsAttentionItem[] = []

  for (const batch of listPayableBatches(db)) {
    items.push({
      id: `payable-${batch.id}`,
      kind: 'SUPPLIER_PAYMENT',
      description: `${batch.batch_no} is ready for supplier payment`,
      amountLabel: formatINR(batch.balances.supplier_payable_paise),
      ageDays: daysSince(batch.date_received),
      refId: batch.id,
      refNo: batch.batch_no
    })
  }

  for (const pending of listPendingRejectedInspections(db)) {
    items.push({
      id: `rejected-${pending.id}`,
      kind: 'REJECTED_PENDING',
      description: `${pending.inspection_no} has rejected stock awaiting a decision`,
      amountLabel: formatCarats(pending.pending_mct),
      ageDays: daysSince(pending.last_rejected_date),
      refId: pending.id,
      refNo: pending.inspection_no
    })
  }

  const openDocs = [
    ...listApprovals(db, {})
      .filter((a) => a.balances.remaining > 0)
      .map((a) => ({ refNo: a.approval_no, refId: a.id, date: a.date_sent })),
    ...listInspections(db, {})
      .filter((i) => i.balances.remaining > 0)
      .map((i) => ({ refNo: i.inspection_no, refId: i.id, date: i.date_sent }))
  ]
  for (const doc of openDocs) {
    const age = daysSince(doc.date)
    if (age > 7) {
      items.push({
        id: `open-${doc.refNo}`,
        kind: 'OPEN_RESULT',
        description: `${doc.refNo} has been open for ${age} days`,
        amountLabel: `${age} days`,
        ageDays: age,
        refId: doc.refId,
        refNo: doc.refNo
      })
    }
  }

  for (const approval of listApprovals(db, {})) {
    if (approval.balances.outstanding_paise > 0) {
      items.push({
        id: `outstanding-approval-${approval.id}`,
        kind: 'BUYER_OUTSTANDING',
        description: `${approval.buyer_name} owes on ${approval.approval_no}`,
        amountLabel: formatINR(approval.balances.outstanding_paise),
        ageDays: daysSince(approval.date_sent),
        refId: approval.id,
        refNo: approval.approval_no
      })
    }
  }
  for (const inspection of listInspections(db, {})) {
    if (inspection.balances.outstanding_paise > 0) {
      items.push({
        id: `outstanding-inspection-${inspection.id}`,
        kind: 'BUYER_OUTSTANDING',
        description: `${inspection.buyer_name} owes on ${inspection.inspection_no}`,
        amountLabel: formatINR(inspection.balances.outstanding_paise),
        ageDays: daysSince(inspection.date_sent),
        refId: inspection.id,
        refNo: inspection.inspection_no
      })
    }
  }

  const priority: Record<NeedsAttentionItem['kind'], number> = {
    SUPPLIER_PAYMENT: 0,
    REJECTED_PENDING: 1,
    OPEN_RESULT: 2,
    BUYER_OUTSTANDING: 3
  }
  items.sort((a, b) => priority[a.kind] - priority[b.kind] || b.ageDays - a.ageDays)

  return items
}

function periodStartDate(period: MoneyPeriod): string | null {
  const now = new Date()
  if (period === 'all') return null
  if (period === 'year') {
    return `${now.getFullYear()}-01-01`
  }
  const month = String(now.getMonth() + 1).padStart(2, '0')
  return `${now.getFullYear()}-${month}-01`
}

export function getDashboardOverview(db: Database.Database, period: MoneyPeriod): DashboardOverview {
  const settings = getSettings(db)

  const natural = ownedSectionCard(db, 'NATURAL')
  const labGrown = ownedSectionCard(db, 'LAB_GROWN')
  const trading = tradingSectionCard(db)

  // Trading's `outstandingOrPayable` is the supplier-payable figure; buyer outstanding is a separate aggregation.
  let tradingBuyerOutstanding = 0
  for (const b of listBatches(db, { showVoided: false })) tradingBuyerOutstanding += b.balances.buyer_outstanding_paise

  const totalBuyerOutstanding = natural.outstandingOrPayable + labGrown.outstandingOrPayable + tradingBuyerOutstanding
  const supplierPayablePaise = trading.outstandingOrPayable

  const since = periodStartDate(period)
  const profitPaise = computeProfitForPeriod(db, since)

  const needsAttention = buildNeedsAttention(db)
  const recentActivity = listAllEvents(db, {}).slice(0, 10)

  return {
    businessName: settings.business_name,
    natural,
    labGrown,
    trading,
    needsAttention: needsAttention.slice(0, 8),
    needsAttentionTotal: needsAttention.length,
    money: {
      buyerOutstandingPaise: totalBuyerOutstanding,
      supplierPayablePaise,
      profitPaise,
      period
    },
    recentActivity
  }
}

function computeProfitForPeriod(db: Database.Database, since: string | null): number {
  const approvedRows = db
    .prepare(
      `SELECT ar.approved_amount_paise AS receivable, sl.purchase_rate_paise AS rate, ar.approved_mct AS mct
       FROM approval_results ar
       JOIN approvals a ON a.id = ar.approval_id
       JOIN stock_lots sl ON sl.id = a.lot_id
       WHERE ar.voided_at IS NULL ${since ? 'AND ar.result_date >= ?' : ''}`
    )
    .all(...(since ? [since] : [])) as { receivable: number; rate: number; mct: number }[]

  const inspectionRows = db
    .prepare(
      `SELECT ir.approved_amount_paise AS receivable, tb.supplier_rate_paise AS rate, ir.approved_mct AS mct
       FROM inspection_results ir
       JOIN inspections i ON i.id = ir.inspection_id
       JOIN trading_batches tb ON tb.id = i.batch_id
       WHERE ir.voided_at IS NULL ${since ? 'AND ir.result_date >= ?' : ''}`
    )
    .all(...(since ? [since] : [])) as { receivable: number; rate: number; mct: number }[]

  let profit = 0
  for (const row of [...approvedRows, ...inspectionRows]) {
    const cost = Math.round((row.mct * row.rate) / 1000)
    profit += row.receivable - cost
  }
  return profit
}
