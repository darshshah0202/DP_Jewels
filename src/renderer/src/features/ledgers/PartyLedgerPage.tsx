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
  PURCHASE: 'Purchase',
  TRADING_SUPPLY: 'Trading supply',
  APPROVAL: 'Approval',
  INSPECTION: 'Inspection'
}

/**
 * Party Ledger: every document with a buyer or supplier — amount, paid, balance and a
 * running balance per party (and side, for parties that are both buyer and supplier).
 */
export function PartyLedgerPage(): React.JSX.Element {
  const [invoice, setInvoice] = useState<InvoiceFilter>('ALL')
  const [module, setModule] = useState<'ALL' | LedgerModule>('ALL')
  const [side, setSide] = useState<'ALL' | 'BUYER' | 'SUPPLIER'>('ALL')
  const [partyId, setPartyId] = useState<number | null>(null)
  const [dateFrom, setDateFrom] = useState<string | null>(null)
  const [dateTo, setDateTo] = useState<string | null>(null)
  const [openLotId, setOpenLotId] = useState<number | null>(null)
  const [openBatchId, setOpenBatchId] = useState<number | null>(null)

  const filters: PartyLedgerFilters = {
    invoice,
    module,
    side,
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
            {KIND_LABEL[c.row.original.kind]} · {c.row.original.side === 'BUYER' ? 'buyer' : 'supplier'}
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
        subtitle="Every purchase, supply, approval and inspection with your buyers and suppliers."
        actions={
          <Button variant="secondary" onClick={() => handlePdfExport(window.api.pdf.partyLedger(filters))}>
            <FileDown size={15} /> Export PDF
          </Button>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <PartyFilter value={partyId} onChange={setPartyId} placeholder="All parties" />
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
        <Segmented<'ALL' | 'BUYER' | 'SUPPLIER'>
          value={side}
          onChange={setSide}
          options={[
            { value: 'ALL', label: 'Buyers & suppliers' },
            { value: 'BUYER', label: 'Buyers' },
            { value: 'SUPPLIER', label: 'Suppliers' }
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
          <KpiCard label="Owed by You" value={formatINR(t.payable_balance_paise).replace('₹', '')} unit="₹" subtitle="supplier balances" tone="warning" />
          <KpiCard label="Records" value={String(rows.length)} subtitle={`${formatINR(t.paid_paise)} paid of ${formatINR(t.amount_paise)}`} tone="success" />
        </div>
      )}

      <DataTable
        columns={columns}
        data={rows}
        onRowClick={(r) => (r.lot_id !== null ? setOpenLotId(r.lot_id) : setOpenBatchId(r.batch_id))}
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

      <LotDrawer lotId={openLotId} onOpenChange={(open) => !open && setOpenLotId(null)} />
      <BatchDrawer batchId={openBatchId} onOpenChange={(open) => !open && setOpenBatchId(null)} />
    </div>
  )
}
