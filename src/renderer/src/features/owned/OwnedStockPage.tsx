import { useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { Gem, FlaskConical, Send, Search, FileDown } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { StockActionBar } from '../../components/StockActionBar'
import { MovementsDialog } from '../trading/MovementsDialog'
import { EmptyState } from '../../components/EmptyState'
import { DataTable } from '../../components/DataTable'
import { KpiCard } from '../../components/KpiCard'
import { StatusChip, type ChipTone } from '../../components/StatusChip'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../../components/ui/tabs'
import { AddStockForm } from './AddStockForm'
import { SendApprovalForm } from './SendApprovalForm'
import { RecordResultForm } from './RecordResultForm'
import { LotDrawer } from './LotDrawer'
import { PartyForm } from '../parties/PartyForm'
import { BuyerPaymentForm } from '../payments/BuyerPaymentForm'
import { unwrap } from '../../lib/api'
import { handlePdfExport } from '../../lib/exportPdf'
import { usePrimaryActionShortcut, useFocusSearchShortcut } from '../../lib/shortcutBus'
import { formatCarats, formatDate, formatINR } from '@shared/format'
import type { ApprovalWithBalances, DiamondType, LotStatus, StockLotWithBalances } from '@shared/types'

const STATUS_TONE: Record<LotStatus, ChipTone> = {
  VOID: 'muted',
  ON_APPROVAL: 'warning',
  IN_STOCK: 'accent',
  SOLD_OUT: 'success'
}
const STATUS_LABEL: Record<LotStatus, string> = {
  VOID: 'Voided',
  ON_APPROVAL: 'On Approval',
  IN_STOCK: 'In Stock',
  SOLD_OUT: 'Sold Out'
}

const COPY: Record<DiamondType, { title: string; icon: typeof Gem }> = {
  NATURAL: { title: 'Natural Diamonds', icon: Gem },
  LAB_GROWN: { title: 'Lab Grown Diamonds', icon: FlaskConical }
}

export function OwnedStockPage({ diamondType }: { diamondType: DiamondType }): React.JSX.Element {
  const { title, icon: Icon } = COPY[diamondType]

  const [tab, setTab] = useState('stock')
  const [search, setSearch] = useState('')
  const [showVoided, setShowVoided] = useState(false)
  const [addStockOpen, setAddStockOpen] = useState(false)
  const [sendApprovalOpen, setSendApprovalOpen] = useState(false)
  const [recordResultOpen, setRecordResultOpen] = useState(false)
  const [addPartyOpen, setAddPartyOpen] = useState(false)
  const [buyerPaymentOpen, setBuyerPaymentOpen] = useState(false)
  const [movementsOpen, setMovementsOpen] = useState(false)
  const [openLotId, setOpenLotId] = useState<number | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  usePrimaryActionShortcut(() => setAddStockOpen(true))
  useFocusSearchShortcut(() => {
    setTab('stock')
    searchInputRef.current?.focus()
  })

  const lotsQuery = useQuery({
    queryKey: ['lots', diamondType, search, showVoided],
    queryFn: () =>
      unwrap(window.api.lots.list({ diamond_type: diamondType, search: search || undefined, showVoided }))
  })
  const approvalsQuery = useQuery({
    queryKey: ['approvals', diamondType],
    queryFn: () => unwrap(window.api.approvals.list({ diamondType }))
  })

  const lots = lotsQuery.data ?? []
  const approvals = approvalsQuery.data ?? []

  const kpis = useMemo(() => {
    let available = 0
    let onApproval = 0
    let sold = 0
    let sent = 0
    let selection = 0
    let rejection = 0
    for (const lot of lots) {
      available += lot.balances.available
      onApproval += lot.balances.in_approval
      sold += lot.balances.sold
      // Selection / Rejection never count voided lots, even with "Show voided" ticked.
      if (lot.voided_at) continue
      sent += lot.balances.sent
      selection += lot.balances.approved
      rejection += lot.balances.returned
    }
    return { available, onApproval, sold, sent, selection, rejection, lotCount: lots.length }
  }, [lots])

  const shareOfSent = (mct: number): string =>
    kpis.sent > 0 ? `${Math.round((mct * 1000) / kpis.sent) / 10}% of ${formatCarats(kpis.sent)} sent` : '—'

  const lotColumns: ColumnDef<StockLotWithBalances, unknown>[] = [
    { accessorKey: 'lot_no', header: 'Lot No', cell: (c) => <span className="font-medium">{c.row.original.lot_no}</span> },
    { accessorKey: 'purchase_date', header: 'Date', cell: (c) => formatDate(c.row.original.purchase_date) },
    { accessorKey: 'supplier_name', header: 'Supplier' },
    { accessorKey: 'shape', header: 'Shape' },
    { accessorKey: 'size', header: 'Size' },
    { accessorKey: 'colour', header: 'Colour', cell: (c) => c.row.original.colour ?? '—' },
    { accessorKey: 'clarity', header: 'Clarity', cell: (c) => c.row.original.clarity ?? '—' },
    { accessorKey: 'carats_mct', header: 'Total', cell: (c) => <span className="tabular">{formatCarats(c.row.original.carats_mct)}</span> },
    { id: 'available', header: 'Available', cell: (c) => <span className="tabular">{formatCarats(c.row.original.balances.available)}</span> },
    { id: 'on_approval', header: 'On Approval', cell: (c) => <span className="tabular">{formatCarats(c.row.original.balances.in_approval)}</span> },
    { id: 'sold', header: 'Sold', cell: (c) => <span className="tabular">{formatCarats(c.row.original.balances.sold)}</span> },
    { accessorKey: 'purchase_rate_paise', header: 'Rate/ct', cell: (c) => <span className="tabular">{formatINR(c.row.original.purchase_rate_paise)}</span> },
    { accessorKey: 'purchase_amount_paise', header: 'Amount', cell: (c) => <span className="tabular">{formatINR(c.row.original.purchase_amount_paise)}</span> },
    {
      id: 'status',
      header: 'Status',
      cell: (c) => <StatusChip label={STATUS_LABEL[c.row.original.balances.status]} tone={STATUS_TONE[c.row.original.balances.status]} />
    }
  ]

  const approvalColumns: ColumnDef<ApprovalWithBalances, unknown>[] = [
    { accessorKey: 'approval_no', header: 'Approval No', cell: (c) => <span className="font-medium">{c.row.original.approval_no}</span> },
    { accessorKey: 'date_sent', header: 'Date', cell: (c) => formatDate(c.row.original.date_sent) },
    { accessorKey: 'lot_no', header: 'Lot No' },
    { accessorKey: 'buyer_name', header: 'Buyer' },
    { accessorKey: 'carats_sent_mct', header: 'Sent', cell: (c) => <span className="tabular">{formatCarats(c.row.original.carats_sent_mct)}</span> },
    { id: 'approved', header: 'Approved', cell: (c) => <span className="tabular">{formatCarats(c.row.original.balances.approved)}</span> },
    { id: 'returned', header: 'Returned', cell: (c) => <span className="tabular">{formatCarats(c.row.original.balances.returned)}</span> },
    { id: 'remaining', header: 'Remaining', cell: (c) => <span className="tabular">{formatCarats(c.row.original.balances.remaining)}</span> },
    { id: 'receivable', header: 'Receivable', cell: (c) => <span className="tabular">{formatINR(c.row.original.balances.receivable_paise)}</span> },
    { id: 'received', header: 'Received', cell: (c) => <span className="tabular">{formatINR(c.row.original.balances.received_paise)}</span> },
    { id: 'outstanding', header: 'Outstanding', cell: (c) => <span className="tabular font-medium">{formatINR(c.row.original.balances.outstanding_paise)}</span> }
  ]

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader
        title={title}
        subtitle="Stock you own, sent on approval, and buyer payments."
        actions={
          // Supplier Payment and Handle Rejected are Trading-only: owned lots are paid for
          // up front, and returned carats go straight back to Available with no pending step.
          <StockActionBar
            actions={{
              addParty: { onClick: () => setAddPartyOpen(true) },
              buyerPayment: { onClick: () => setBuyerPaymentOpen(true) },
              recordResult: { onClick: () => setRecordResultOpen(true) },
              send: { onClick: () => setSendApprovalOpen(true), label: 'Send Approval' },
              movements: { onClick: () => setMovementsOpen(true) },
              create: { onClick: () => setAddStockOpen(true), label: 'Add Stock' }
            }}
          />
        }
      />

      <div className="mb-6 grid grid-cols-5 gap-4">
        <KpiCard label="Available" value={formatCarats(kpis.available).replace(' ct', '')} unit="ct" subtitle={`across ${kpis.lotCount} lots`} icon={Icon} tone={diamondType === 'NATURAL' ? 'natural' : 'lab'} />
        <KpiCard label="On Approval" value={formatCarats(kpis.onApproval).replace(' ct', '')} unit="ct" tone="warning" />
        <KpiCard label="Sold" value={formatCarats(kpis.sold).replace(' ct', '')} unit="ct" tone="success" />
        <KpiCard label="Total Selection" value={formatCarats(kpis.selection).replace(' ct', '')} unit="ct" subtitle={shareOfSent(kpis.selection)} tone="success" />
        <KpiCard label="Total Rejection" value={formatCarats(kpis.rejection).replace(' ct', '')} unit="ct" subtitle={shareOfSent(kpis.rejection)} tone="warning" />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <div className="mb-4 flex items-center justify-between">
          <TabsList>
            <TabsTrigger value="stock">Stock</TabsTrigger>
            <TabsTrigger value="approvals">Approvals</TabsTrigger>
            <TabsTrigger value="activity">Recent Activity</TabsTrigger>
          </TabsList>
          {tab === 'stock' && (
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs text-text-muted">
                <input type="checkbox" checked={showVoided} onChange={(e) => setShowVoided(e.target.checked)} />
                Show voided
              </label>
              <div className="relative w-64">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                <Input ref={searchInputRef} placeholder="Search lots…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8" />
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => handlePdfExport(window.api.pdf.stockReport({ diamondType }))}
              >
                <FileDown size={14} /> Export PDF
              </Button>
            </div>
          )}
        </div>

        <TabsContent value="stock">
          <DataTable
            columns={lotColumns}
            data={lots}
            onRowClick={(lot) => setOpenLotId(lot.id)}
            getRowClassName={(lot) => (lot.voided_at ? 'opacity-50' : '')}
            emptyState={<EmptyState icon={<Icon size={22} />} title="No stock yet" description="Add your first lot to get started." />}
          />
        </TabsContent>

        <TabsContent value="approvals">
          <DataTable
            columns={approvalColumns}
            data={approvals}
            emptyState={<EmptyState icon={<Send size={22} />} title="No approvals yet" />}
          />
        </TabsContent>

        <TabsContent value="activity">
          <EmptyState icon={<Icon size={22} />} title="Recent activity arrives in a later step" />
        </TabsContent>
      </Tabs>

      <AddStockForm open={addStockOpen} onOpenChange={setAddStockOpen} diamondType={diamondType} />
      <SendApprovalForm open={sendApprovalOpen} onOpenChange={setSendApprovalOpen} diamondType={diamondType} />
      <RecordResultForm open={recordResultOpen} onOpenChange={setRecordResultOpen} diamondType={diamondType} />
      <PartyForm open={addPartyOpen} onOpenChange={setAddPartyOpen} diamondType={diamondType} party={null} />
      <BuyerPaymentForm open={buyerPaymentOpen} onOpenChange={setBuyerPaymentOpen} scope={diamondType} />
      <LotDrawer lotId={openLotId} onOpenChange={(open) => !open && setOpenLotId(null)} />
      <MovementsDialog open={movementsOpen} onOpenChange={setMovementsOpen} diamondType={diamondType} />
    </div>
  )
}
