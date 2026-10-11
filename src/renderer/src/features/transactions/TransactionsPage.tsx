import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { FileDown, List, Search } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState } from '../../components/EmptyState'
import { DataTable } from '../../components/DataTable'
import { Input } from '../../components/ui/input'
import { Button } from '../../components/ui/button'
import { StatusChip, type ChipTone } from '../../components/StatusChip'
import { unwrap } from '../../lib/api'
import { handlePdfExport } from '../../lib/exportPdf'
import { formatCarats, formatDate, formatINR } from '@shared/format'
import type { EventFilters, EventModule, EventRow } from '@shared/types'

const MODULE_LABEL: Record<EventModule, string> = {
  NATURAL: 'Natural',
  LAB_GROWN: 'Lab Grown',
  TRADING: 'Trading'
}
const MODULE_TONE: Record<EventModule, ChipTone> = {
  NATURAL: 'warning',
  LAB_GROWN: 'info',
  TRADING: 'accent'
}

const PAGE_SIZE = 100

export function TransactionsPage(): React.JSX.Element {
  const [search, setSearch] = useState('')
  const [moduleFilter, setModuleFilter] = useState<EventModule | 'ALL'>('ALL')
  const [page, setPage] = useState(1)

  const filters: EventFilters = {
    search: search || undefined,
    module: moduleFilter === 'ALL' ? undefined : moduleFilter
  }

  const eventsQuery = useQuery({
    queryKey: ['events', filters, page],
    queryFn: () => unwrap(window.api.events.list({ filters, page, pageSize: PAGE_SIZE }))
  })

  const data = eventsQuery.data
  const rows = data?.rows ?? []
  const total = data?.total ?? 0
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const to = Math.min(page * PAGE_SIZE, total)

  const columns: ColumnDef<EventRow, unknown>[] = [
    { accessorKey: 'date', header: 'Date', cell: (c) => formatDate(c.row.original.date) },
    {
      id: 'module',
      header: 'Module',
      cell: (c) => <StatusChip label={MODULE_LABEL[c.row.original.module]} tone={MODULE_TONE[c.row.original.module]} />
    },
    { accessorKey: 'event', header: 'Event' },
    { accessorKey: 'ref_no', header: 'Ref No', cell: (c) => <span className="font-medium">{c.row.original.ref_no}</span> },
    { accessorKey: 'supplier', header: 'Supplier', cell: (c) => c.row.original.supplier ?? '—' },
    { accessorKey: 'buyer', header: 'Buyer', cell: (c) => c.row.original.buyer ?? '—' },
    { accessorKey: 'shape', header: 'Shape', cell: (c) => c.row.original.shape ?? '—' },
    { accessorKey: 'size', header: 'Size', cell: (c) => c.row.original.size ?? '—' },
    {
      id: 'carats',
      header: 'Carats',
      cell: (c) => <span className="tabular">{c.row.original.carats_mct !== null ? formatCarats(c.row.original.carats_mct) : '—'}</span>
    },
    {
      id: 'rate',
      header: 'Rate',
      cell: (c) => <span className="tabular">{c.row.original.rate_paise !== null ? formatINR(c.row.original.rate_paise) : '—'}</span>
    },
    {
      id: 'amount',
      header: 'Amount',
      cell: (c) => <span className="tabular">{c.row.original.amount_paise !== null ? formatINR(c.row.original.amount_paise) : '—'}</span>
    },
    { accessorKey: 'invoice_no', header: 'Invoice', cell: (c) => c.row.original.invoice_no ?? '—' }
  ]

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader
        title="All Transactions"
        subtitle="Every movement and payment across Natural, Lab Grown and Trading."
        actions={
          <Button variant="secondary" onClick={() => handlePdfExport(window.api.pdf.transactionsReport({ filters }))}>
            <FileDown size={15} /> Export PDF
          </Button>
        }
      />

      <div className="mb-4 flex items-center gap-3">
        <div className="relative w-72">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <Input
            placeholder="Search ref no, party, shape…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            className="pl-8"
          />
        </div>
        <div className="flex gap-1 rounded-lg border border-border bg-surface-2 p-1">
          {(['ALL', 'NATURAL', 'LAB_GROWN', 'TRADING'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setModuleFilter(m)
                setPage(1)
              }}
              className={
                'rounded-md px-3 py-1.5 text-sm font-medium transition-colors ' +
                (moduleFilter === m ? 'bg-surface text-accent shadow-sm' : 'text-text-muted hover:text-text')
              }
            >
              {m === 'ALL' ? 'All' : MODULE_LABEL[m]}
            </button>
          ))}
        </div>
      </div>

      <DataTable
        columns={columns}
        data={rows}
        emptyState={<EmptyState icon={<List size={22} />} title="No transactions yet" />}
      />

      {total > 0 && (
        <div className="mt-3 flex items-center justify-between text-xs text-text-muted">
          <span>
            Rows {from}–{to} of {total.toLocaleString('en-IN')}
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button variant="secondary" size="sm" disabled={to >= total} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
