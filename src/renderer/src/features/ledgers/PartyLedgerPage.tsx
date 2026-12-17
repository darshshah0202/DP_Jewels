import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { BookUser, FileDown } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { KpiCard } from '../../components/KpiCard'
import { DataTable } from '../../components/DataTable'
import { EmptyState } from '../../components/EmptyState'
import { Button } from '../../components/ui/button'
import { StatusChip } from '../../components/StatusChip'
import { BatchDrawer } from '../trading/BatchDrawer'
import { LotDrawer } from '../owned/LotDrawer'
import type { InvoiceTarget } from './InvoiceActions'
import { unwrap } from '../../lib/api'
import { handlePdfExport } from '../../lib/exportPdf'
import { formatCarats, formatDate, formatINR } from '@shared/format'
import type { LedgerModule, PartyLedgerRow } from '@shared/types'
import type { PartyLedgerFilters } from '@shared/schemas'
import {
  DateRangeFilter,
  ModuleChip,
  PartyFilter,
  Segmented,
  TotalsFooter
} from './LedgerFilters'

type InvoiceFilter = 'ALL' | 'IN_INVOICE' | 'NOT_IN_INVOICE'

const KIND_LABEL: Record<PartyLedgerRow['kind'], string> = {
  APPROVAL: 'Approval',
  INSPECTION: 'Inspection'
}

/**
 * Party Ledger: every approval and inspection with a buyer — amount, paid, balance and a
 * running balance per buyer. Suppliers are in the Supplier Ledger.
 */
export function PartyLedgerPage(): React.JSX.Element {
  const [invoice, setInvoice] = useState<InvoiceFilter>('ALL')
  const [module, setModule] = useState<'ALL' | LedgerModule>('ALL')
  const [partyId, setPartyId] = useState<number | null>(null)
  const [dateFrom, setDateFrom] = useState<string | null>(null)
  const [dateTo, setDateTo] = useState<string | null>(null)
  const [openRow, setOpenRow] = useState<PartyLedgerRow | null>(null)

  const filters: PartyLedgerFilters = {
    invoice,
    module,
    partyId: partyId ?? undefined,
    dateFrom: dateFrom ?? undefined,
    dateTo: dateTo ?? undefined
  }
  const ledgerQuery = useQuery({
    queryKey: ['ledger', 'party', filters],
    queryFn: () => unwrap(window.api.ledgers.party(filters))
  })
  const rows = ledgerQuery.data?.rows ?? []
  const t = ledgerQuery.data?.totals

  // The target is the clicked document (APR / INS), not the lot or batch whose drawer opens.
  const invoiceTarget: InvoiceTarget | undefined = openRow
    ? {
        kind: openRow.kind,
        id: (openRow.approval_id ?? openRow.inspection_id)!,
        docNo: openRow.doc_no,
        invoiceNo: openRow.invoice_no,
        voided: false
      }
    : undefined

  const columns: ColumnDef<PartyLedgerRow, unknown>[] = [
    { id: 'date', header: 'Date', cell: (c) => formatDate(c.row.original.date) },
    {
      id: 'doc',
      header: 'Document',
      cell: (c) => (
        <span>
          <span className="font-medium">{c.row.original.doc_no}</span>
          {c.row.original.invoice_no && <span className="ml-1.5 text-xs text-text-muted">Inv {c.row.original.invoice_no}</span>}
        </span>
      )
    },
    { id: 'party', header: 'Party', cell: (c) => c.row.original.party_name },
    {
      id: 'type',
      header: 'Type',
      cell: (c) => (
        <span className="inline-flex items-center gap-2">
          <ModuleChip module={c.row.original.module} />
          <span className="text-xs text-text-muted">
            {KIND_LABEL[c.row.original.kind]} · buyer
          </span>
        </span>
      )
    },
    { id: 'carats', header: 'Carats', cell: (c) => formatCarats(c.row.original.carats_mct) },
    { id: 'amount', header: 'Amount', cell: (c) => formatINR(c.row.original.amount_paise) },
    { id: 'paid', header: 'Paid', cell: (c) => formatINR(c.row.original.paid_paise) },
    { id: 'balance', header: 'Balance', cell: (c) => <span className="font-medium">{formatINR(c.row.original.balance_paise)}</span> },
    { id: 'running', header: 'Running Balance', cell: (c) => formatINR(c.row.original.running_balance_paise) },
    {
      id: 'status',
      header: 'Status',
      cell: (c) =>
        c.row.original.invoice_no ? <StatusChip label="In invoice" tone="success" /> : <StatusChip label="Not in invoice" tone="muted" />
    }
  ]

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader
        title="Party Ledger"
        subtitle="Every approval and inspection with your buyers."
        actions={
          <Button variant="secondary" onClick={() => handlePdfExport(window.api.pdf.partyLedger(filters))}>
            <FileDown size={15} /> Export PDF
          </Button>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <PartyFilter value={partyId} onChange={setPartyId} role="BUYER" placeholder="All buyers" />
        <Segmented<'ALL' | LedgerModule>
          value={module}
          onChange={setModule}
          options={[
            { value: 'ALL', label: 'All types' },
            { value: 'NATURAL', label: 'Natural' },
            { value: 'LAB_GROWN', label: 'Lab Grown' },
            { value: 'TRADING', label: 'Trading' }
          ]}
        />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented<InvoiceFilter>
          value={invoice}
          onChange={setInvoice}
          options={[
            { value: 'ALL', label: 'All' },
            { value: 'IN_INVOICE', label: 'In invoice' },
            { value: 'NOT_IN_INVOICE', label: 'Not in invoice' }
          ]}
        />
        <DateRangeFilter
          from={dateFrom}
          to={dateTo}
          onChange={(from, to) => {
            setDateFrom(from)
            setDateTo(to)
          }}
        />
      </div>

      {t && (
        <div className="mb-4 grid grid-cols-3 gap-4">
          <KpiCard label="Owed to You" value={formatINR(t.receivable_balance_paise).replace('₹', '')} unit="₹" subtitle="buyer balances" icon={BookUser} tone="accent" />
          <KpiCard label="Received" value={formatINR(t.paid_paise).replace('₹', '')} unit="₹" subtitle={`of ${formatINR(t.amount_paise)}`} tone="success" />
          <KpiCard label="Records" value={String(rows.length)} subtitle="approvals and inspections" />
        </div>
      )}

      <DataTable
        columns={columns}
        data={rows}
        onRowClick={setOpenRow}
        emptyState={<EmptyState icon={<BookUser size={22} />} title="No records match these filters" />}
        footer={
          t && rows.length > 0 ? (
            <TotalsFooter
              columnIds={columns.map((c) => c.id!)}
              values={{
                date: 'Total',
                carats: formatCarats(t.carats_mct),
                amount: formatINR(t.amount_paise),
                paid: formatINR(t.paid_paise),
                balance: formatINR(t.balance_paise)
              }}
            />
          ) : undefined
        }
      />

      <LotDrawer lotId={openRow?.lot_id ?? null} onOpenChange={(open) => !open && setOpenRow(null)} invoiceTarget={invoiceTarget} />
      <BatchDrawer batchId={openRow?.batch_id ?? null} onOpenChange={(open) => !open && setOpenRow(null)} invoiceTarget={invoiceTarget} />
    </div>
  )
}
