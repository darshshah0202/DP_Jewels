import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowRightLeft, ClipboardCheck, FileDown, MoreHorizontal } from 'lucide-react'
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../../components/ui/sheet'
import { Button } from '../../components/ui/button'
import { StatusChip, type ChipTone } from '../../components/StatusChip'
import { BalanceBar } from '../../components/BalanceBar'
import { Timeline, type TimelineEvent } from '../../components/Timeline'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../components/ui/dropdown-menu'
import { SendApprovalForm } from './SendApprovalForm'
import { RecordResultForm } from './RecordResultForm'
import { AddStockForm } from './AddStockForm'
import { InvoiceActions, type InvoiceTarget } from '../ledgers/InvoiceActions'
import { unwrap, ApiCallError } from '../../lib/api'
import { handlePdfExport } from '../../lib/exportPdf'
import { formatCarats, formatDate, formatINR } from '@shared/format'
import type { LotStatus } from '@shared/types'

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

export function LotDrawer({
  lotId,
  onOpenChange,
  invoiceTarget
}: {
  lotId: number | null
  onOpenChange: (open: boolean) => void
  /** Ledgers only: the clicked document. Shows Add / Remove Invoice. */
  invoiceTarget?: InvoiceTarget
}): React.JSX.Element {
  const queryClient = useQueryClient()
  const [sendApprovalOpen, setSendApprovalOpen] = useState(false)
  const [recordResultOpen, setRecordResultOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [voidOpen, setVoidOpen] = useState(false)

  const lotQuery = useQuery({
    queryKey: ['lot', lotId],
    queryFn: () => unwrap(window.api.lots.get({ id: lotId! })),
    enabled: lotId !== null
  })

  const approvalsQuery = useQuery({
    queryKey: ['approvals', 'byLot', lotId],
    queryFn: () => unwrap(window.api.approvals.list({ lotId: lotId!, showVoided: true })),
    enabled: lotId !== null
  })

  const voidMutation = useMutation({
    mutationFn: (reason: string) => unwrap(window.api.lots.void({ id: lotId!, reason })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lots'] })
      queryClient.invalidateQueries({ queryKey: ['lot'] })
      queryClient.invalidateQueries({ queryKey: ['lot', lotId] })
      toast.success('Lot voided')
      setVoidOpen(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not void lot')
  })

  const lot = lotQuery.data
  const approvals = approvalsQuery.data ?? []
  // The clicked document's current invoice number, so the buttons follow every save.
  const targetDoc = invoiceTarget?.kind === 'APPROVAL' ? approvals.find((a) => a.id === invoiceTarget.id) : lot

  const events: TimelineEvent[] = []
  if (lot) {
    events.push({
      id: `lot-${lot.id}`,
      date: lot.purchase_date,
      title: lot.source_batch_no
        ? `Kept from trading batch ${lot.source_batch_no} (${lot.supplier_name})`
        : `Bought from ${lot.supplier_name}`,
      description: `${formatCarats(lot.carats_mct)} @ ${formatINR(lot.purchase_rate_paise)}/ct`,
      amountLabel: formatINR(lot.purchase_amount_paise),
      voided: !!lot.voided_at
    })
    for (const approval of approvals) {
      events.push({
        id: `approval-${approval.id}`,
        date: approval.date_sent,
        title: `Sent to ${approval.buyer_name} (${approval.approval_no})`,
        description: `${formatCarats(approval.carats_sent_mct)} sent`,
        voided: !!approval.voided_at
      })
    }
    events.sort((a, b) => a.date.localeCompare(b.date))
  }

  return (
    <>
      <Sheet open={lotId !== null} onOpenChange={onOpenChange}>
        <SheetContent widthClassName="w-[560px]">
          {lot && (
            <>
              <SheetHeader>
                <div className="flex items-start justify-between pr-8">
                  <div>
                    <SheetTitle>{lot.lot_no}</SheetTitle>
                    <SheetDescription>
                      {lot.shape} · {lot.size}
                      {lot.colour ? ` · ${lot.colour}` : ''}
                      {lot.clarity ? ` · ${lot.clarity}` : ''}
                    </SheetDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusChip label={STATUS_LABEL[lot.balances.status]} tone={STATUS_TONE[lot.balances.status]} />
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button type="button" className="rounded p-1 text-text-muted hover:bg-surface-2 hover:text-text">
                          <MoreHorizontal size={16} />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem disabled={!!lot.voided_at} onSelect={() => setEditOpen(true)}>
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          destructive
                          disabled={!!lot.voided_at || !!lot.source_batch_no}
                          onSelect={() => setVoidOpen(true)}
                        >
                          {lot.source_batch_no ? `Void the Keep on ${lot.source_batch_no} instead` : 'Void lot'}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </SheetHeader>
              <SheetBody className="space-y-6">
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-[10px] border border-border bg-surface-2 p-3 text-xs">
                  <span className="text-text-muted">Supplier</span>
                  <span className="text-right">{lot.supplier_name}</span>
                  {lot.source_batch_no && (
                    <>
                      <span className="text-text-muted">Kept from</span>
                      <span className="text-right">{lot.source_batch_no} (Trading)</span>
                    </>
                  )}
                  <span className="text-text-muted">Purchased</span>
                  <span className="text-right">{formatDate(lot.purchase_date)}</span>
                  <span className="text-text-muted">Purchase rate</span>
                  <span className="text-right tabular">{formatINR(lot.purchase_rate_paise)}/ct</span>
                  <span className="text-text-muted">Purchase amount</span>
                  <span className="text-right tabular">{formatINR(lot.purchase_amount_paise)}</span>
                  {lot.invoice_no && (
                    <>
                      <span className="text-text-muted">Invoice</span>
                      <span className="text-right">{lot.invoice_no}</span>
                    </>
                  )}
                  <span className="text-text-muted">Remarks</span>
                  <span className="whitespace-pre-wrap break-words text-right">{lot.notes || '—'}</span>
                  <span className="text-text-muted">Profit</span>
                  <span className="text-right tabular font-medium">{formatINR(lot.balances.profit_paise)}</span>
                </div>

                <BalanceBar
                  segments={[
                    { label: 'Available', mct: lot.balances.available, colorVar: 'var(--accent)' },
                    { label: 'On Approval', mct: lot.balances.in_approval, colorVar: 'var(--warning)' },
                    { label: 'Sold', mct: lot.balances.sold, colorVar: 'var(--success)' }
                  ]}
                />

                {!lot.voided_at && (
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      disabled={lot.balances.available === 0}
                      onClick={() => setSendApprovalOpen(true)}
                    >
                      <ArrowRightLeft size={14} /> Send Approval
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      disabled={approvals.filter((a) => !a.voided_at && a.balances.remaining > 0).length === 0}
                      onClick={() => setRecordResultOpen(true)}
                    >
                      <ClipboardCheck size={14} /> Record Result
                    </Button>
                  </div>
                )}

                {invoiceTarget && targetDoc && (
                  <InvoiceActions
                    target={{ ...invoiceTarget, invoiceNo: targetDoc.invoice_no, voided: !!targetDoc.voided_at }}
                  />
                )}

                <Button variant="secondary" size="sm" className="w-full" onClick={() => handlePdfExport(window.api.pdf.lotStatement({ lotId: lot.id }))}>
                  <FileDown size={14} /> Export PDF
                </Button>

                <div>
                  <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-text-muted">Timeline</h4>
                  <Timeline events={events} />
                </div>
              </SheetBody>
            </>
          )}
        </SheetContent>
      </Sheet>

      {lot && (
        <>
          <SendApprovalForm
            open={sendApprovalOpen}
            onOpenChange={setSendApprovalOpen}
            diamondType={lot.diamond_type}
            lockedLotId={lot.id}
          />
          <RecordResultForm open={recordResultOpen} onOpenChange={setRecordResultOpen} diamondType={lot.diamond_type} />
          <AddStockForm open={editOpen} onOpenChange={setEditOpen} diamondType={lot.diamond_type} lot={lot} />
          <ConfirmDialog
            open={voidOpen}
            onOpenChange={setVoidOpen}
            title={`Void ${lot.lot_no}?`}
            description="This can't be undone from here. Provide a reason for the audit log."
            destructive
            confirmLabel="Void lot"
            requireReason
            loading={voidMutation.isPending}
            onConfirm={({ reason }) => reason && voidMutation.mutate(reason)}
          />
        </>
      )}
    </>
  )
}
