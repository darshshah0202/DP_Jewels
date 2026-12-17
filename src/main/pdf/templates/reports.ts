import { formatCarats, formatDate, formatINR } from '@shared/format'
import { renderReportShell, escapeHtml } from './shared'
import type {
  EventRow,
  LedgerStatus,
  PartyLedger,
  PartyLedgerRow,
  SupplierLedger,
  InspectionWithBalances,
  MovementRow,
  StockLotWithBalances,
  SupplierPayment,
  TradingBatchWithBalances
} from '@shared/types'

function kv(rows: [string, string][]): string {
  return `<div class="kv">${rows.map(([k, v]) => `<div class="k">${escapeHtml(k)}</div><div>${v}</div>`).join('')}</div>`
}

// ===== 1. Batch Statement =====
export function buildBatchStatementHtml(
  businessName: string,
  batch: TradingBatchWithBalances,
  inspections: InspectionWithBalances[]
): string {
  const rows = inspections
    .map(
      (i) => `<tr>
        <td>${escapeHtml(i.inspection_no)}</td>
        <td>${formatDate(i.date_sent)}</td>
        <td>${escapeHtml(i.buyer_name)}</td>
        <td class="num">${formatCarats(i.carats_sent_mct)}</td>
        <td class="num">${formatCarats(i.balances.approved)}</td>
        <td class="num">${formatCarats(i.balances.rejected)}</td>
        <td class="num">${formatINR(i.balances.receivable_paise)}</td>
      </tr>`
    )
    .join('')

  const bodyHtml = `
    ${kv([
      ['Batch No', escapeHtml(batch.batch_no)],
      ['Diamond Type', batch.diamond_type === 'NATURAL' ? 'Natural' : 'Lab Grown'],
      ['Supplier', escapeHtml(batch.supplier_name)],
      ['Shape / Size', `${escapeHtml(batch.shape)} / ${escapeHtml(batch.size)}`],
      ['Date Received', formatDate(batch.date_received)],
      ['Total', formatCarats(batch.total_mct)],
      ['Supplier Rate', `${formatINR(batch.supplier_rate_paise)}/ct`],
      ['Remarks', batch.remarks ? escapeHtml(batch.remarks) : '—']
    ])}
    <div class="section-title">Balances</div>
    ${kv([
      ['In Hand', formatCarats(batch.balances.in_hand)],
      ['In Inspection', formatCarats(batch.balances.in_inspection)],
      ['Rejected Pending', formatCarats(batch.balances.pending_rejected)],
      ['Sold', formatCarats(batch.balances.sold)],
      ['Kept into Stock', formatCarats(batch.balances.kept)],
      ['Returned to Supplier', formatCarats(batch.balances.returned_to_supplier)],
      ['Supplier Payable', formatINR(batch.balances.supplier_payable_paise)],
      ['Buyer Receivable', formatINR(batch.balances.buyer_receivable_paise)],
      ['Profit', formatINR(batch.balances.profit_paise)]
    ])}
    <div class="section-title">Inspections</div>
    <table>
      <thead><tr><th>Inspection No</th><th>Date</th><th>Buyer</th><th>Sent</th><th>Approved</th><th>Rejected</th><th>Receivable</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7">No inspections yet.</td></tr>'}</tbody>
    </table>
  `

  return renderReportShell({ businessName, reportTitle: 'Batch Statement', subtitle: batch.batch_no, bodyHtml })
}

// ===== 2. Supplier Payment Voucher =====
export function buildSupplierVoucherHtml(
  businessName: string,
  payment: SupplierPayment,
  batch: TradingBatchWithBalances
): string {
  const bodyHtml = `
    ${kv([
      ['Batch No', escapeHtml(batch.batch_no)],
      ['Supplier', escapeHtml(batch.supplier_name)],
      ['Shape / Size', `${escapeHtml(batch.shape)} / ${escapeHtml(batch.size)}`],
      ['Payment Date', formatDate(payment.payment_date)]
    ])}
    <table>
      <thead><tr><th>Paid Carats</th><th>Rate/ct</th><th>Amount</th></tr></thead>
      <tbody>
        <tr>
          <td class="num">${formatCarats(payment.paid_mct)}</td>
          <td class="num">${formatINR(payment.rate_paise)}</td>
          <td class="num">${formatINR(payment.amount_paise)}</td>
        </tr>
      </tbody>
    </table>
    <p style="font-size: 10.5px; margin-top: 10px;">
      ${formatCarats(payment.paid_mct)} &times; ${formatINR(payment.rate_paise)} = <strong>${formatINR(payment.amount_paise)}</strong>
    </p>
    <div class="sig-line">
      <div>Supplier Signature</div>
      <div>${escapeHtml(businessName)}</div>
    </div>
  `
  return renderReportShell({ businessName, reportTitle: 'Supplier Payment Voucher', subtitle: batch.batch_no, bodyHtml })
}

// ===== 2b. Supplier Invoice (batch) =====
// What the business owes the supplier for one trading batch: sold + kept carats × supplier rate.
export function buildSupplierInvoiceHtml(
  businessName: string,
  batch: TradingBatchWithBalances,
  payment: { payment_date: string; amount_paise: number } | null
): string {
  const rate = batch.supplier_rate_paise
  const b = batch.balances
  const line = (label: string, mct: number, charged: boolean): string => `<tr>
      <td>${label}</td>
      <td class="num">${formatCarats(mct)}</td>
      <td class="num">${charged ? formatINR(rate) : '—'}</td>
      <td class="num">${charged ? formatINR(Math.round((mct * rate) / 1000)) : formatINR(0)}</td>
    </tr>`
  const stone = [batch.shape, batch.size, batch.colour, batch.clarity].filter(Boolean).map((v) => escapeHtml(v as string)).join(' · ')
  const bodyHtml = `
    ${kv([
      ['Supplier', escapeHtml(batch.supplier_name)],
      ['Supplier Invoice No', batch.invoice_no ? escapeHtml(batch.invoice_no) : '—'],
      ['Batch No', escapeHtml(batch.batch_no)],
      ['Diamond Type', batch.diamond_type === 'NATURAL' ? 'Natural' : 'Lab Grown'],
      ['Stone', stone],
      ['Date Received', formatDate(batch.date_received)],
      ['Total Received', formatCarats(batch.total_mct)]
    ])}
    <table>
      <thead><tr><th>Description</th><th class="num">Carats</th><th class="num">Rate/ct</th><th class="num">Amount</th></tr></thead>
      <tbody>
        ${line('Sold to buyers', b.sold, true)}
        ${b.kept > 0 ? line('Kept into own stock', b.kept, true) : ''}
        ${b.returned_to_supplier > 0 ? line('Returned to supplier (not charged)', b.returned_to_supplier, false) : ''}
      </tbody>
      <tfoot class="totals"><tr>
        <td>Total payable</td>
        <td class="num">${formatCarats(b.sold + b.kept)}</td>
        <td></td>
        <td class="num">${formatINR(b.supplier_payable_paise)}</td>
      </tr></tfoot>
    </table>
    <p style="font-size: 10.5px; margin-top: 10px;">
      ${formatCarats(b.sold + b.kept)} &times; ${formatINR(rate)} = <strong>${formatINR(b.supplier_payable_paise)}</strong>
    </p>
    <p style="font-size: 10.5px;">
      Status: <strong>${payment ? `Paid on ${formatDate(payment.payment_date)} (${formatINR(payment.amount_paise)})` : 'Unpaid'}</strong>
    </p>
    <div class="sig-line">
      <div>Supplier Signature</div>
      <div>${escapeHtml(businessName)}</div>
    </div>
  `
  return renderReportShell({ businessName, reportTitle: 'Supplier Invoice', subtitle: batch.batch_no, bodyHtml })
}

// ===== 3. Lot Statement =====
export function buildLotStatementHtml(businessName: string, lot: StockLotWithBalances): string {
  const bodyHtml = `
    ${kv([
      ['Lot No', escapeHtml(lot.lot_no)],
      ['Diamond Type', lot.diamond_type === 'NATURAL' ? 'Natural' : 'Lab Grown'],
      ['Supplier', escapeHtml(lot.supplier_name)],
      ['Shape / Size', `${escapeHtml(lot.shape)} / ${escapeHtml(lot.size)}`],
      ['Purchase Date', formatDate(lot.purchase_date)],
      ['Purchase Rate', `${formatINR(lot.purchase_rate_paise)}/ct`],
      ['Purchase Amount', formatINR(lot.purchase_amount_paise)],
      ['Remarks', lot.notes ? escapeHtml(lot.notes) : '—']
    ])}
    <div class="section-title">Balances</div>
    ${kv([
      ['Available', formatCarats(lot.balances.available)],
      ['On Approval', formatCarats(lot.balances.in_approval)],
      ['Sold', formatCarats(lot.balances.sold)],
      ['Profit', formatINR(lot.balances.profit_paise)]
    ])}
  `
  return renderReportShell({ businessName, reportTitle: 'Lot Statement', subtitle: lot.lot_no, bodyHtml })
}

// ===== 4. Stock Report =====
export function buildStockReportHtml(
  businessName: string,
  diamondType: 'NATURAL' | 'LAB_GROWN',
  lots: StockLotWithBalances[]
): string {
  let totalCarats = 0
  let totalAmount = 0
  const rows = lots
    .map((l) => {
      totalCarats += l.carats_mct
      totalAmount += l.purchase_amount_paise
      return `<tr>
        <td>${escapeHtml(l.lot_no)}</td>
        <td>${formatDate(l.purchase_date)}</td>
        <td>${escapeHtml(l.supplier_name)}</td>
        <td>${escapeHtml(l.shape)}</td>
        <td>${escapeHtml(l.size)}</td>
        <td class="num">${formatCarats(l.carats_mct)}</td>
        <td class="num">${formatCarats(l.balances.available)}</td>
        <td class="num">${formatINR(l.purchase_amount_paise)}</td>
        <td>${l.notes ? escapeHtml(l.notes) : '—'}</td>
      </tr>`
    })
    .join('')

  const bodyHtml = `
    <table>
      <thead><tr><th>Lot No</th><th>Date</th><th>Supplier</th><th>Shape</th><th>Size</th><th>Total</th><th>Available</th><th>Amount</th><th>Remarks</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="9">No stock.</td></tr>'}</tbody>
      <tfoot class="totals"><tr><td colspan="5">Total</td><td class="num">${formatCarats(totalCarats)}</td><td></td><td class="num">${formatINR(totalAmount)}</td><td></td></tr></tfoot>
    </table>
  `
  return renderReportShell({
    businessName,
    reportTitle: 'Stock Report',
    subtitle: diamondType === 'NATURAL' ? 'Natural Diamonds' : 'Lab Grown Diamonds',
    bodyHtml
  })
}

// ===== 5. Transactions Report =====
export function buildTransactionsReportHtml(businessName: string, events: EventRow[], filterSummary: string): string {
  let totalCarats = 0
  let totalAmount = 0
  const rows = events
    .map((e) => {
      if (e.carats_mct) totalCarats += e.carats_mct
      if (e.amount_paise) totalAmount += e.amount_paise
      return `<tr>
        <td>${formatDate(e.date)}</td>
        <td><span class="chip">${escapeHtml(e.module)}</span></td>
        <td>${escapeHtml(e.event)}</td>
        <td>${escapeHtml(e.ref_no)}</td>
        <td>${e.supplier ? escapeHtml(e.supplier) : e.buyer ? escapeHtml(e.buyer) : '—'}</td>
        <td class="num">${e.carats_mct !== null ? formatCarats(e.carats_mct) : '—'}</td>
        <td class="num">${e.amount_paise !== null ? formatINR(e.amount_paise) : '—'}</td>
      </tr>`
    })
    .join('')

  const bodyHtml = `
    <table>
      <thead><tr><th>Date</th><th>Module</th><th>Event</th><th>Ref No</th><th>Party</th><th>Carats</th><th>Amount</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7">No transactions.</td></tr>'}</tbody>
      <tfoot class="totals"><tr><td colspan="5">Total</td><td class="num">${formatCarats(totalCarats)}</td><td class="num">${formatINR(totalAmount)}</td></tr></tfoot>
    </table>
  `
  return renderReportShell({ businessName, reportTitle: 'Transactions Report', subtitle: filterSummary, bodyHtml })
}

// ===== 6. Movements Report =====
export function buildMovementsReportHtml(
  businessName: string,
  movements: MovementRow[],
  batchNo?: string,
  refHeader = 'Batch No'
): string {
  const rows = movements
    .map(
      (m) => `<tr>
        <td>${formatDate(m.date)}</td>
        <td>${escapeHtml(m.batchNo)}</td>
        <td>${escapeHtml(m.movement)}</td>
        <td>${escapeHtml(m.from)}</td>
        <td>${escapeHtml(m.to)}</td>
        <td class="num">${m.carats_mct !== null ? formatCarats(m.carats_mct) : '—'}</td>
        <td class="num">${m.rate_paise !== null ? formatINR(m.rate_paise) : '—'}</td>
        <td class="num">${m.amount_paise !== null ? formatINR(m.amount_paise) : '—'}</td>
      </tr>`
    )
    .join('')

  const bodyHtml = `
    <table>
      <thead><tr><th>Date</th><th>${escapeHtml(refHeader)}</th><th>Movement</th><th>From</th><th>To</th><th>Carats</th><th>Rate</th><th>Amount</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="8">No movements.</td></tr>'}</tbody>
    </table>
  `
  return renderReportShell({
    businessName,
    reportTitle: 'Movements Report',
    subtitle: batchNo ?? 'All batches',
    bodyHtml
  })
}

// ===== 7. Supplier Ledger =====
const LEDGER_STATUS_LABEL: Record<LedgerStatus, string> = {
  PAID: 'Paid',
  PARTLY_PAID: 'Partly paid',
  UNPAID: 'Unpaid',
  NOTHING_DUE: 'Nothing due'
}

function warningHtml(text: string): string {
  return `<p style="margin: 8px 0; padding: 6px 10px; border: 1px solid #d97706; border-radius: 6px; background: #fff7ed; color: #9a3412; font-size: 10.5px;">⚠ ${escapeHtml(text)}</p>`
}

export function buildSupplierLedgerHtml(businessName: string, ledger: SupplierLedger, filterSummary: string): string {
  const t = ledger.totals
  const invoiceRows = ledger.invoices
    .map(
      (i) => `<tr>
        <td>${formatDate(i.date)}</td>
        <td>${escapeHtml(i.invoice_no ?? '—')}</td>
        <td>${escapeHtml(i.batch_no)}</td>
        <td>${escapeHtml(i.supplier_name)}</td>
        <td class="num">${formatCarats(i.total_mct)}</td>
        <td class="num">${formatINR(i.invoice_amount_paise)}</td>
        <td class="num">${formatINR(i.payable_paise)}</td>
        <td class="num">${formatINR(i.paid_paise)}</td>
        <td><span class="chip">${LEDGER_STATUS_LABEL[i.status]}</span></td>
      </tr>`
    )
    .join('')
  const pendingRows = ledger.invoices
    .map(
      (i) => `<tr>
        <td>${escapeHtml(i.invoice_no ?? i.batch_no)}</td>
        <td class="num">${formatCarats(i.total_mct)}</td>
        <td class="num">${formatCarats(i.taken_mct)}</td>
        <td class="num">${formatCarats(i.pending_mct)}</td>
        <td class="num">${formatCarats(i.returned_mct)}</td>
        <td>${i.takes.map((k) => `${formatDate(k.date)}: ${formatCarats(k.carats_mct)} ${k.kind === 'KEPT' ? 'kept' : 'sold'}`).join('<br/>') || '—'}</td>
      </tr>`
    )
    .join('')
  const purchaseRows = ledger.purchases
    .map(
      (p) => `<tr>
        <td>${formatDate(p.date)}</td>
        <td>${escapeHtml(p.invoice_no ?? '—')}</td>
        <td>${escapeHtml(p.lot_no)}</td>
        <td>${escapeHtml(p.supplier_name)}</td>
        <td>${MODULE_LABEL[p.diamond_type]}</td>
        <td>${escapeHtml(p.shape)} · ${escapeHtml(p.size)}</td>
        <td class="num">${formatCarats(p.carats_mct)}</td>
        <td class="num">${formatINR(p.amount_paise)}</td>
        <td><span class="chip">${LEDGER_STATUS_LABEL.PAID}</span></td>
      </tr>`
    )
    .join('')

  const warnings: string[] = []
  for (const i of ledger.invoices) {
    if (i.tally_diff_mct !== 0)
      warnings.push(`${i.invoice_no ?? i.batch_no}: invoiced ${formatCarats(i.total_mct)} ≠ taken + pending + returned (difference ${formatCarats(i.tally_diff_mct)})`)
    if (i.stock_diff_mct !== 0)
      warnings.push(`${i.invoice_no ?? i.batch_no}: kept ${formatCarats(i.kept_mct)} but stock lots hold ${formatCarats(i.in_stock_mct)} (difference ${formatCarats(i.stock_diff_mct)})`)
  }

  const bodyHtml = `
    ${warnings.map(warningHtml).join('')}
    <div class="section-title">Invoices</div>
    <table>
      <thead><tr><th>Date</th><th>Invoice No</th><th>Batch</th><th>Supplier</th><th>Carats</th><th>Invoice Amount</th><th>Payable (taken)</th><th>Paid</th><th>Status</th></tr></thead>
      <tbody>${invoiceRows || '<tr><td colspan="9">No invoices.</td></tr>'}</tbody>
      <tfoot class="totals"><tr><td colspan="4">Total</td><td class="num">${formatCarats(t.total_mct)}</td><td class="num">${formatINR(t.invoice_amount_paise)}</td><td class="num">${formatINR(t.payable_paise)}</td><td class="num">${formatINR(t.paid_paise)}</td><td></td></tr></tfoot>
    </table>
    <div class="section-title">Taken and pending</div>
    <table>
      <thead><tr><th>Invoice</th><th>Invoiced</th><th>Taken</th><th>Pending</th><th>Returned</th><th>Taken on</th></tr></thead>
      <tbody>${pendingRows || '<tr><td colspan="6">No invoices.</td></tr>'}</tbody>
      <tfoot class="totals"><tr><td>Total</td><td class="num">${formatCarats(t.total_mct)}</td><td class="num">${formatCarats(t.taken_mct)}</td><td class="num">${formatCarats(t.pending_mct)}</td><td class="num">${formatCarats(t.returned_mct)}</td><td></td></tr></tfoot>
    </table>
    <p style="font-size: 10px; color: #5b6474; margin-top: 8px;">
      Invoiced = taken + pending + returned. Taken = sold to buyers + kept into own stock (${formatCarats(t.kept_mct)} kept; ${formatCarats(t.in_stock_mct)} in stock lots).
      Balance to pay: <strong>${formatINR(t.balance_paise)}</strong>.
    </p>
    <div class="section-title">Stock purchases (Natural / Lab Grown)</div>
    <table>
      <thead><tr><th>Date</th><th>Invoice No</th><th>Lot No</th><th>Supplier</th><th>Type</th><th>Goods</th><th>Carats</th><th>Amount</th><th>Status</th></tr></thead>
      <tbody>${purchaseRows || '<tr><td colspan="9">No purchases.</td></tr>'}</tbody>
      <tfoot class="totals"><tr><td colspan="6">Total</td><td class="num">${formatCarats(ledger.purchase_totals.carats_mct)}</td><td class="num">${formatINR(ledger.purchase_totals.amount_paise)}</td><td></td></tr></tfoot>
    </table>
  `
  return renderReportShell({ businessName, reportTitle: 'Supplier Ledger', subtitle: filterSummary, bodyHtml })
}

// ===== 8. Party Ledger =====
const PARTY_KIND_LABEL: Record<PartyLedgerRow['kind'], string> = {
  APPROVAL: 'Approval',
  INSPECTION: 'Inspection'
}
const MODULE_LABEL: Record<PartyLedgerRow['module'], string> = { NATURAL: 'Natural', LAB_GROWN: 'Lab Grown', TRADING: 'Trading' }

export function buildPartyLedgerHtml(businessName: string, ledger: PartyLedger, filterSummary: string): string {
  const t = ledger.totals
  const rows = ledger.rows
    .map(
      (r) => `<tr>
        <td>${formatDate(r.date)}</td>
        <td>${escapeHtml(r.doc_no)}${r.invoice_no ? `<br/><span style="color:#5b6474">Inv ${escapeHtml(r.invoice_no)}</span>` : ''}</td>
        <td>${escapeHtml(r.party_name)}</td>
        <td>${MODULE_LABEL[r.module]} · ${PARTY_KIND_LABEL[r.kind]} (buyer)</td>
        <td class="num">${formatCarats(r.carats_mct)}</td>
        <td class="num">${formatINR(r.amount_paise)}</td>
        <td class="num">${formatINR(r.paid_paise)}</td>
        <td class="num">${formatINR(r.balance_paise)}</td>
        <td class="num">${formatINR(r.running_balance_paise)}</td>
        <td><span class="chip">${r.invoice_no ? 'In invoice' : 'Not in invoice'}</span></td>
      </tr>`
    )
    .join('')
  const bodyHtml = `
    <table>
      <thead><tr><th>Date</th><th>Document</th><th>Party</th><th>Type</th><th>Carats</th><th>Amount</th><th>Paid</th><th>Balance</th><th>Running</th><th>Status</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="10">No records.</td></tr>'}</tbody>
      <tfoot class="totals"><tr><td colspan="4">Total</td><td class="num">${formatCarats(t.carats_mct)}</td><td class="num">${formatINR(t.amount_paise)}</td><td class="num">${formatINR(t.paid_paise)}</td><td class="num">${formatINR(t.balance_paise)}</td><td colspan="2"></td></tr></tfoot>
    </table>
    <p style="font-size: 10px; color: #5b6474; margin-top: 8px;">
      Owed to you by buyers: <strong>${formatINR(t.receivable_balance_paise)}</strong>.
      Running balance is per buyer, in date order over the rows shown.
    </p>
  `
  return renderReportShell({ businessName, reportTitle: 'Party Ledger', subtitle: filterSummary, bodyHtml })
}
