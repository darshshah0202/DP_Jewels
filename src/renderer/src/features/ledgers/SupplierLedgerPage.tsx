import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { AlertTriangle, BookOpen, CheckCircle2, FileDown } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { KpiCard } from '../../components/KpiCard'
import { DataTable } from '../../components/DataTable'
import { EmptyState } from '../../components/EmptyState'
import { Button } from '../../components/ui/button'
import { BatchDrawer } from '../trading/BatchDrawer'
import { LotDrawer } from '../owned/LotDrawer'
import { unwrap } from '../../lib/api'
import { handlePdfExport } from '../../lib/exportPdf'
import { formatCarats, formatDate, formatINR } from '@shared/format'
import type { SupplierLedgerInvoice, SupplierLedgerPurchase } from '@shared/types'
import type { SupplierLedgerFilters } from '@shared/schemas'
import {
  DateRangeFilter,
  LedgerStatusChip,
  ModuleChip,
  PartyFilter,
  Segmented,
  STATUS_OPTIONS,
  TotalsFooter,
  type StatusFilter
} from './LedgerFilters'

const ct = (mct: number): string => formatCarats(mct).replace(' ct', '')
const rupees = (paise: number): string => formatINR(paise).replace('₹', '')

/**
 * Supplier Ledger. One invoice = one trading batch (the supplier invoices the whole lot at
 * once). Goods are "taken" over time — sold to a buyer or kept into own stock; the rest is
 * pending or returned. invoiced = taken + pending + returned, and kept carats must match the
 * Natural / Lab Grown lots the Keeps created. Natural / Lab Grown purchases (Add Stock, paid
 * up front) are listed in their own table and don't count towards the invoice totals.
 */
export function SupplierLedgerPage(): React.JSX.Element {
  const [supplierId, setSupplierId] = useState<number | null>(null)
  const [dateFrom, setDateFrom] = useState<string | null>(null)
  const [dateTo, setDateTo] = useState<string | null>(null)
  const [status, setStatus] = useState<StatusFilter>('ALL')
  const [openInvoice, setOpenInvoice] = useState<SupplierLedgerInvoice | null>(null)
  const [openPurchase, setOpenPurchase] = useState<SupplierLedgerPurchase | null>(null)

  const filters: SupplierLedgerFilters = {
    supplierId: supplierId ?? undefined,
    dateFrom: dateFrom ?? undefined,
    dateTo: dateTo ?? undefined,
    status
  }
  const ledgerQuery = useQuery({
    queryKey: ['ledger', 'supplier', filters],
    queryFn: () => unwrap(window.api.ledgers.supplier(filters))
  })
  const invoices = ledgerQuery.data?.invoices ?? []
  const t = ledgerQuery.data?.totals
  const purchases = ledgerQuery.data?.purchases ?? []
  const purchaseTotals = ledgerQuery.data?.purchase_totals

  const problems = invoices.flatMap((i) => {
    const ref = i.invoice_no ?? i.batch_no
    const out: string[] = []
    if (i.tally_diff_mct !== 0)
      out.push(`${ref}: invoiced ${formatCarats(i.total_mct)} but taken + pending + returned = ${formatCarats(i.total_mct - i.tally_diff_mct)} (difference ${formatCarats(i.tally_diff_mct)})`)
    if (i.stock_diff_mct !== 0)
      out.push(`${ref}: kept ${formatCarats(i.kept_mct)} but the stock lots from it hold ${formatCarats(i.in_stock_mct)} (difference ${formatCarats(i.stock_diff_mct)})`)
    return out
  })

  const invoiceColumns: ColumnDef<SupplierLedgerInvoice, unknown>[] = [
    { id: 'date', header: 'Date', cell: (c) => formatDate(c.row.original.date) },
    { id: 'invoice', header: 'Invoice No', cell: (c) => <span className="font-medium">{c.row.original.invoice_no ?? '—'}</span> },
    { id: 'batch', header: 'Batch', cell: (c) => c.row.original.batch_no },
    { id: 'supplier', header: 'Supplier', cell: (c) => c.row.original.supplier_name },
    { id: 'type', header: 'Type', cell: (c) => <ModuleChip module={c.row.original.diamond_type} /> },
    { id: 'goods', header: 'Goods', cell: (c) => `${c.row.original.shape} · ${c.row.original.size}` },
    { id: 'total', header: 'Carats', cell: (c) => formatCarats(c.row.original.total_mct) },
    { id: 'invoice_amount', header: 'Invoice Amount', cell: (c) => formatINR(c.row.original.invoice_amount_paise) },
    { id: 'payable', header: 'Payable (taken)', cell: (c) => formatINR(c.row.original.payable_paise) },
    { id: 'paid', header: 'Paid', cell: (c) => formatINR(c.row.original.paid_paise) },
    { id: 'balance', header: 'Balance', cell: (c) => <span className="font-medium">{formatINR(c.row.original.balance_paise)}</span> },
    { id: 'status', header: 'Status', cell: (c) => <LedgerStatusChip status={c.row.original.status} /> }
  ]

  const pendingColumns: ColumnDef<SupplierLedgerInvoice, unknown>[] = [
    { id: 'invoice', header: 'Invoice', cell: (c) => <span className="font-medium">{c.row.original.invoice_no ?? c.row.original.batch_no}</span> },
    { id: 'supplier', header: 'Supplier', cell: (c) => c.row.original.supplier_name },
    { id: 'total', header: 'Invoiced', cell: (c) => formatCarats(c.row.original.total_mct) },
    { id: 'taken', header: 'Taken', cell: (c) => formatCarats(c.row.original.taken_mct) },
    { id: 'pending', header: 'Pending', cell: (c) => <span className="font-medium">{formatCarats(c.row.original.pending_mct)}</span> },
    { id: 'returned', header: 'Returned', cell: (c) => formatCarats(c.row.original.returned_mct) },
    {
      id: 'takes',
      header: 'Taken on',
      cell: (c) =>
        c.row.original.takes.length === 0 ? (
          '—'
        ) : (
          <div className="flex max-w-[420px] flex-wrap gap-1 whitespace-normal py-1">
            {c.row.original.takes.map((k, index) => (
              <span key={index} className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] text-text-muted" title={k.ref_no}>
                {formatDate(k.date)} · {formatCarats(k.carats_mct)} {k.kind === 'KEPT' ? 'kept' : 'sold'}
              </span>
            ))}
          </div>
        )
    },
    {
      id: 'check',
      header: 'Check',
      cell: (c) =>
        c.row.original.tally_diff_mct === 0 && c.row.original.stock_diff_mct === 0 ? (
          <span className="text-success">✓</span>
        ) : (
          <span className="text-warning">⚠</span>
        )
    }
  ]

  const purchaseColumns: ColumnDef<SupplierLedgerPurchase, unknown>[] = [
    { id: 'date', header: 'Date', cell: (c) => formatDate(c.row.original.date) },
    { id: 'invoice', header: 'Invoice No', cell: (c) => <span className="font-medium">{c.row.original.invoice_no || '—'}</span> },
    { id: 'lot', header: 'Lot No', cell: (c) => c.row.original.lot_no },
    { id: 'supplier', header: 'Supplier', cell: (c) => c.row.original.supplier_name },
    { id: 'type', header: 'Type', cell: (c) => <ModuleChip module={c.row.original.diamond_type} /> },
    { id: 'goods', header: 'Goods', cell: (c) => `${c.row.original.shape} · ${c.row.original.size}` },
    { id: 'carats', header: 'Carats', cell: (c) => formatCarats(c.row.original.carats_mct) },
    { id: 'amount', header: 'Amount', cell: (c) => formatINR(c.row.original.amount_paise) },
    { id: 'status', header: 'Status', cell: () => <LedgerStatusChip status="PAID" /> }
  ]

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader
        title="Supplier Ledger"
        subtitle="Each supplier invoice, what has been taken from it so far, and what is still pending."
        actions={
          <Button variant="secondary" onClick={() => handlePdfExport(window.api.pdf.supplierLedger(filters))}>
            <FileDown size={15} /> Export PDF
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <PartyFilter value={supplierId} onChange={setSupplierId} role="SUPPLIER" placeholder="All suppliers" />
        <DateRangeFilter
          from={dateFrom}
          to={dateTo}
          onChange={(from, to) => {
            setDateFrom(from)
            setDateTo(to)
          }}
        />
        <Segmented<StatusFilter> value={status} onChange={setStatus} options={STATUS_OPTIONS} />
      </div>

      {t && (
        <div className="mb-4 grid grid-cols-4 gap-4">
          <KpiCard label="Invoiced" value={ct(t.total_mct)} unit="ct" subtitle={`${formatINR(t.invoice_amount_paise)} · ${invoices.length} invoices`} icon={BookOpen} tone="trading" />
          <KpiCard label="Taken" value={ct(t.taken_mct)} unit="ct" subtitle={`${formatCarats(t.sold_mct)} sold · ${formatCarats(t.kept_mct)} kept`} tone="success" />
          <KpiCard label="Pending" value={ct(t.pending_mct)} unit="ct" subtitle={`${formatCarats(t.returned_mct)} returned`} tone="warning" />
          <KpiCard label="Balance to Pay" value={rupees(t.balance_paise)} unit="₹" subtitle={`${formatINR(t.paid_paise)} paid of ${formatINR(t.payable_paise)}`} tone="accent" />
        </div>
      )}

      {t && invoices.length > 0 &&
        (problems.length > 0 ? (
          <div className="mb-4 rounded-[10px] border border-warning/40 bg-warning/10 p-3 text-sm">
            <p className="mb-1 flex items-center gap-2 font-medium text-warning">
              <AlertTriangle size={15} /> These totals don't tally
            </p>
            <ul className="list-disc pl-6 text-text">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mb-4 flex items-center gap-2 text-xs text-text-muted">
            <CheckCircle2 size={14} className="text-success" />
            Tallies: invoiced {formatCarats(t.total_mct)} = taken {formatCarats(t.taken_mct)} + pending {formatCarats(t.pending_mct)} + returned{' '}
            {formatCarats(t.returned_mct)}. Kept {formatCarats(t.kept_mct)} = in stock lots {formatCarats(t.in_stock_mct)}.
          </p>
        ))}

      <h3 className="mb-2 text-base font-semibold">Invoices</h3>
      <DataTable
        columns={invoiceColumns}
        data={invoices}
        onRowClick={setOpenInvoice}
        emptyState={<EmptyState icon={<BookOpen size={22} />} title="No supplier invoices" description="Trading batches received from suppliers appear here." />}
        footer={
          t && invoices.length > 0 ? (
            <TotalsFooter
              columnIds={invoiceColumns.map((c) => c.id!)}
              values={{
                date: 'Total',
                total: formatCarats(t.total_mct),
                invoice_amount: formatINR(t.invoice_amount_paise),
                payable: formatINR(t.payable_paise),
                paid: formatINR(t.paid_paise),
                balance: formatINR(t.balance_paise)
              }}
            />
          ) : undefined
        }
      />

      <h3 className="mb-2 mt-6 text-base font-semibold">Taken and pending</h3>
      <DataTable
        columns={pendingColumns}
        data={invoices}
        onRowClick={setOpenInvoice}
        emptyState={<EmptyState icon={<BookOpen size={22} />} title="Nothing pending" />}
        footer={
          t && invoices.length > 0 ? (
            <TotalsFooter
              columnIds={pendingColumns.map((c) => c.id!)}
              values={{
                invoice: 'Total',
                total: formatCarats(t.total_mct),
                taken: formatCarats(t.taken_mct),
                pending: formatCarats(t.pending_mct),
                returned: formatCarats(t.returned_mct)
              }}
            />
          ) : undefined
        }
      />

      <h3 className="mb-2 mt-6 text-base font-semibold">Stock purchases (Natural / Lab Grown)</h3>
      <DataTable
        columns={purchaseColumns}
        data={purchases}
        onRowClick={setOpenPurchase}
        emptyState={<EmptyState icon={<BookOpen size={22} />} title="No stock purchases" description="Stock bought with Add Stock appears here." />}
        footer={
          purchaseTotals && purchases.length > 0 ? (
            <TotalsFooter
              columnIds={purchaseColumns.map((c) => c.id!)}
              values={{
                date: 'Total',
                carats: formatCarats(purchaseTotals.carats_mct),
                amount: formatINR(purchaseTotals.amount_paise)
              }}
            />
          ) : undefined
        }
      />

      <BatchDrawer
        batchId={openInvoice?.batch_id ?? null}
        onOpenChange={(open) => !open && setOpenInvoice(null)}
        invoiceTarget={
          openInvoice
            ? { kind: 'BATCH', id: openInvoice.batch_id, docNo: openInvoice.batch_no, invoiceNo: openInvoice.invoice_no, voided: false }
            : undefined
        }
      />
      <LotDrawer
        lotId={openPurchase?.lot_id ?? null}
        onOpenChange={(open) => !open && setOpenPurchase(null)}
        invoiceTarget={
          openPurchase
            ? { kind: 'LOT', id: openPurchase.lot_id, docNo: openPurchase.lot_no, invoiceNo: openPurchase.invoice_no, voided: false }
            : undefined
        }
      />
    </div>
  )
}
