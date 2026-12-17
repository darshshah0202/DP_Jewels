import { useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ColumnDef, VisibilityState } from '@tanstack/react-table'
import { ArrowLeftRight, Columns3, Search } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { StockActionBar } from '../../components/StockActionBar'
import { EmptyState } from '../../components/EmptyState'
import { DataTable } from '../../components/DataTable'
import { KpiCard } from '../../components/KpiCard'
import { StatusChip, type ChipTone } from '../../components/StatusChip'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../components/ui/dropdown-menu'
import { ReceiveStockForm } from './ReceiveStockForm'
import { SendInspectionForm } from './SendInspectionForm'
import { RecordInspectionResultForm } from './RecordInspectionResultForm'
import { HandleRejectedForm } from './HandleRejectedForm'
import { BatchDrawer } from './BatchDrawer'
import { MovementsDialog } from './MovementsDialog'
import { PartyForm } from '../parties/PartyForm'
import { SupplierPaymentForm } from './SupplierPaymentForm'
import { BuyerPaymentForm } from '../payments/BuyerPaymentForm'
import { unwrap } from '../../lib/api'
import { usePrimaryActionShortcut, useFocusSearchShortcut } from '../../lib/shortcutBus'
import { formatCarats, formatDate, formatINR } from '@shared/format'
import type { BatchStatus, TradingBatchWithBalances } from '@shared/types'

const STATUS_TONE: Record<BatchStatus, ChipTone> = {
  VOID: 'muted',
  PAID: 'success',
  IN_INSPECTION: 'warning',
  REJECTED_PENDING: 'danger',
  IN_HAND: 'accent',
  READY_FOR_PAYMENT: 'info',
  CLOSED_RETURNED: 'muted'
}
const STATUS_LABEL: Record<BatchStatus, string> = {
  VOID: 'Voided',
  PAID: 'Paid',
  IN_INSPECTION: 'In Inspection',
  REJECTED_PENDING: 'Rejected pending',
  IN_HAND: 'In Hand',
  READY_FOR_PAYMENT: 'Ready for payment',
  CLOSED_RETURNED: 'Closed – returned'
}

const DEFAULT_COLUMN_VISIBILITY: VisibilityState = {
  colour: false,
  clarity: false,
  rejected_pending: false,
  returned: false,
  supplier_rate: false,
  buyer_receivable: false
}

export function TradingPage(): React.JSX.Element {
  const [search, setSearch] = useState('')
  const [showVoided, setShowVoided] = useState(false)
  const [receiveOpen, setReceiveOpen] = useState(false)
  const [sendInspectionOpen, setSendInspectionOpen] = useState(false)
  const [recordResultOpen, setRecordResultOpen] = useState(false)
  const [handleRejectedOpen, setHandleRejectedOpen] = useState(false)
  const [addPartyOpen, setAddPartyOpen] = useState(false)
  const [supplierPaymentOpen, setSupplierPaymentOpen] = useState(false)
  const [buyerPaymentOpen, setBuyerPaymentOpen] = useState(false)
  const [movementsOpen, setMovementsOpen] = useState(false)
  const [openBatchId, setOpenBatchId] = useState<number | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  usePrimaryActionShortcut(() => setReceiveOpen(true))
  useFocusSearchShortcut(() => searchInputRef.current?.focus())
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(DEFAULT_COLUMN_VISIBILITY)

  const batchesQuery = useQuery({
    queryKey: ['batches', search, showVoided],
    queryFn: () => unwrap(window.api.batches.list({ search: search || undefined, showVoided }))
  })
  const batches = batchesQuery.data ?? []

  const kpis = useMemo(() => {
    let inHand = 0
    let inInspection = 0
    let sold = 0
    let returned = 0
    let kept = 0
    let supplierPayable = 0
    let unpaidCount = 0
    let sent = 0
    let selection = 0
    let rejection = 0
    for (const b of batches) {
      inHand += b.balances.in_hand
      inInspection += b.balances.in_inspection
      sold += b.balances.sold
      returned += b.balances.returned_to_supplier
      kept += b.balances.kept
      if (!b.balances.is_paid && b.balances.payable_mct > 0) {
        supplierPayable += b.balances.supplier_payable_paise
        unpaidCount += 1
      }
      // Selection / Rejection never count voided batches, even with "Show voided" ticked.
      if (b.voided_at) continue
      sent += b.balances.sent
      selection += b.balances.approved
      rejection += b.balances.rejected
    }
    return { inHand, inInspection, sold, returned, kept, supplierPayable, unpaidCount, sent, selection, rejection }
  }, [batches])

  const shareOfSent = (mct: number): string =>
    kpis.sent > 0 ? `${Math.round((mct * 1000) / kpis.sent) / 10}% of ${formatCarats(kpis.sent)} sent` : '—'

  const columns: ColumnDef<TradingBatchWithBalances, unknown>[] = [
    { accessorKey: 'batch_no', header: 'Batch No', cell: (c) => <span className="font-medium">{c.row.original.batch_no}</span> },
    {
      id: 'status',
      header: 'Status',
      cell: (c) => <StatusChip label={STATUS_LABEL[c.row.original.balances.status]} tone={STATUS_TONE[c.row.original.balances.status]} />
    },
    { accessorKey: 'diamond_type', header: 'Type', cell: (c) => (c.row.original.diamond_type === 'NATURAL' ? 'Natural' : 'Lab Grown') },
    { accessorKey: 'supplier_name', header: 'Supplier' },
    { id: 'buyers', header: 'Buyer(s)', cell: (c) => c.row.original.buyer_names.join(', ') || '—' },
    { accessorKey: 'shape', header: 'Shape' },
    { accessorKey: 'size', header: 'Size' },
    { accessorKey: 'colour', header: 'Colour', cell: (c) => c.row.original.colour ?? '—' },
    { accessorKey: 'clarity', header: 'Clarity', cell: (c) => c.row.original.clarity ?? '—' },
    { accessorKey: 'total_mct', header: 'Total', cell: (c) => <span className="tabular">{formatCarats(c.row.original.total_mct)}</span> },
    { id: 'in_hand', header: 'In Hand', cell: (c) => <span className="tabular">{formatCarats(c.row.original.balances.in_hand)}</span> },
    { id: 'in_inspection', header: 'In Inspection', cell: (c) => <span className="tabular">{formatCarats(c.row.original.balances.in_inspection)}</span> },
    { id: 'rejected_pending', header: 'Rejected Pending', cell: (c) => <span className="tabular">{formatCarats(c.row.original.balances.pending_rejected)}</span> },
    { id: 'sold', header: 'Sold', cell: (c) => <span className="tabular">{formatCarats(c.row.original.balances.sold)}</span> },
    { id: 'kept', header: 'Kept', cell: (c) => <span className="tabular">{formatCarats(c.row.original.balances.kept)}</span> },
    { id: 'returned', header: 'Returned', cell: (c) => <span className="tabular">{formatCarats(c.row.original.balances.returned_to_supplier)}</span> },
    { id: 'supplier_rate', header: 'Supplier Rate', cell: (c) => <span className="tabular">{formatINR(c.row.original.supplier_rate_paise)}</span> },
    { id: 'supplier_payable', header: 'Supplier Payable', cell: (c) => <span className="tabular">{formatINR(c.row.original.balances.supplier_payable_paise)}</span> },
    { id: 'buyer_receivable', header: 'Buyer Receivable', cell: (c) => <span className="tabular">{formatINR(c.row.original.balances.buyer_receivable_paise)}</span> },
    { accessorKey: 'date_received', header: 'Date Received', cell: (c) => formatDate(c.row.original.date_received) }
  ]

  const columnLabels: Record<string, string> = {
    colour: 'Colour',
    clarity: 'Clarity',
    rejected_pending: 'Rejected Pending',
    kept: 'Kept',
    returned: 'Returned',
    supplier_rate: 'Supplier Rate',
    buyer_receivable: 'Buyer Receivable'
  }

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader
        title="Trading"
        subtitle="Consignment stock received from suppliers and sent for inspection."
        actions={
          <StockActionBar
            actions={{
              addParty: { onClick: () => setAddPartyOpen(true) },
              supplierPayment: { onClick: () => setSupplierPaymentOpen(true) },
              buyerPayment: { onClick: () => setBuyerPaymentOpen(true) },
              handleRejected: { onClick: () => setHandleRejectedOpen(true), label: 'Return / Keep' },
              recordResult: { onClick: () => setRecordResultOpen(true) },
              send: { onClick: () => setSendInspectionOpen(true), label: 'Send Inspection' },
              movements: { onClick: () => setMovementsOpen(true) },
              create: { onClick: () => setReceiveOpen(true), label: 'Receive Stock' }
            }}
          />
        }
      />

      <div className="mb-4 grid grid-cols-4 gap-4">
        <KpiCard label="In Hand" value={formatCarats(kpis.inHand).replace(' ct', '')} unit="ct" icon={ArrowLeftRight} tone="trading" />
        <KpiCard label="In Inspection" value={formatCarats(kpis.inInspection).replace(' ct', '')} unit="ct" tone="warning" />
        <KpiCard label="Kept into Stock" value={formatCarats(kpis.kept).replace(' ct', '')} unit="ct" subtitle="moved to Natural / Lab Grown" tone="success" />
        <KpiCard label="Returned to Supplier" value={formatCarats(kpis.returned).replace(' ct', '')} unit="ct" tone="accent" />
      </div>
      {/* Profit is intentionally not shown on the Trading page (client request). It is still
          calculated and shown in the Batch Statement PDF and the Dashboard money snapshot. */}
      <div className="mb-6 grid grid-cols-3 gap-4">
        <KpiCard label="Supplier Payable" value={formatINR(kpis.supplierPayable).replace('₹', '')} unit="₹" subtitle={`${kpis.unpaidCount} batches`} tone="warning" />
        <KpiCard label="Total Selection" value={formatCarats(kpis.selection).replace(' ct', '')} unit="ct" subtitle={shareOfSent(kpis.selection)} tone="success" />
        <KpiCard label="Total Rejection" value={formatCarats(kpis.rejection).replace(' ct', '')} unit="ct" subtitle={shareOfSent(kpis.rejection)} tone="warning" />
      </div>

      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="relative w-72">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <Input ref={searchInputRef} placeholder="Search batches, supplier, buyer…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8" />
          </div>
          <label className="flex items-center gap-1.5 text-xs text-text-muted">
            <input type="checkbox" checked={showVoided} onChange={(e) => setShowVoided(e.target.checked)} />
            Show voided
          </label>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="sm">
              <Columns3 size={14} /> Columns
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {Object.entries(columnLabels).map(([key, label]) => (
              <DropdownMenuItem
                key={key}
                onSelect={(e) => {
                  e.preventDefault()
                  setColumnVisibility((v) => ({ ...v, [key]: !(v[key] ?? false) }))
                }}
              >
                <span className="flex w-full items-center justify-between">
                  {label}
                  {columnVisibility[key] && <span className="text-accent">✓</span>}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <DataTable
        columns={columns}
        data={batches}
        columnVisibility={columnVisibility}
        onRowClick={(batch) => setOpenBatchId(batch.id)}
        getRowClassName={(batch) => (batch.voided_at ? 'opacity-50' : '')}
        emptyState={<EmptyState icon={<ArrowLeftRight size={22} />} title="No trading batches yet" description="Receive your first batch to get started." />}
      />

      <ReceiveStockForm open={receiveOpen} onOpenChange={setReceiveOpen} />
      <SendInspectionForm open={sendInspectionOpen} onOpenChange={setSendInspectionOpen} />
      <RecordInspectionResultForm open={recordResultOpen} onOpenChange={setRecordResultOpen} />
      <HandleRejectedForm open={handleRejectedOpen} onOpenChange={setHandleRejectedOpen} />
      <PartyForm open={addPartyOpen} onOpenChange={setAddPartyOpen} diamondType="NATURAL" party={null} allowTypeChoice />
      <SupplierPaymentForm open={supplierPaymentOpen} onOpenChange={setSupplierPaymentOpen} />
      <BuyerPaymentForm open={buyerPaymentOpen} onOpenChange={setBuyerPaymentOpen} scope="TRADING" />
      <BatchDrawer batchId={openBatchId} onOpenChange={(open) => !open && setOpenBatchId(null)} />
      <MovementsDialog open={movementsOpen} onOpenChange={setMovementsOpen} />
    </div>
  )
}
