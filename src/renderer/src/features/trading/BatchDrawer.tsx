import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowRightLeft, ClipboardCheck, FileDown, FileText, MoreHorizontal, RefreshCcw, Wallet } from 'lucide-react'
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../../components/ui/sheet'
import { Button } from '../../components/ui/button'
import { StatusChip, type ChipTone } from '../../components/StatusChip'
import { BalanceBar } from '../../components/BalanceBar'
import { Timeline, type TimelineEvent } from '../../components/Timeline'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import { SendInspectionForm } from './SendInspectionForm'
import { RecordInspectionResultForm } from './RecordInspectionResultForm'
import { HandleRejectedForm } from './HandleRejectedForm'
import { SupplierPaymentForm } from './SupplierPaymentForm'
import { InvoiceActions, type InvoiceTarget } from '../ledgers/InvoiceActions'
import { unwrap, ApiCallError } from '../../lib/api'
import { handlePdfExport } from '../../lib/exportPdf'
import { formatCarats, formatDate, formatINR } from '@shared/format'
import type { BatchStatus } from '@shared/types'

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
  REJECTED_PENDING: 'Rejected – decision pending',
  IN_HAND: 'In Hand',
  READY_FOR_PAYMENT: 'Ready for supplier payment',
  CLOSED_RETURNED: 'Closed – all returned'
}

export function BatchDrawer({
  batchId,
  onOpenChange,
  invoiceTarget
}: {
  batchId: number | null
  onOpenChange: (open: boolean) => void
  /** Ledgers only: the clicked document. Shows Add / Remove Invoice instead of Download Invoice. */
  invoiceTarget?: InvoiceTarget
}): React.JSX.Element {
  const queryClient = useQueryClient()
  const [sendInspectionOpen, setSendInspectionOpen] = useState(false)
  const [recordResultOpen, setRecordResultOpen] = useState(false)
  const [handleRejectedOpen, setHandleRejectedOpen] = useState(false)
  const [supplierPaymentOpen, setSupplierPaymentOpen] = useState(false)
  const [voidOpen, setVoidOpen] = useState(false)

  const batchQuery = useQuery({
    queryKey: ['batch', batchId],
    queryFn: () => unwrap(window.api.batches.get({ id: batchId! })),
    enabled: batchId !== null
  })

  const inspectionsQuery = useQuery({
    queryKey: ['inspections', 'byBatch', batchId],
    queryFn: () => unwrap(window.api.inspections.list({ batchId: batchId!, showVoided: true })),
    enabled: batchId !== null
  })

  const actionsQuery = useQuery({
    queryKey: ['rejection-actions', batchId],
    queryFn: () => unwrap(window.api.rejectionActions.list({ batchId: batchId! })),
    enabled: batchId !== null
  })
  const [voidActionId, setVoidActionId] = useState<number | null>(null)
  const voidActionMutation = useMutation({
    mutationFn: (reason: string) => unwrap(window.api.rejectionActions.void({ id: voidActionId!, reason })),
    onSuccess: () => {
      for (const key of ['batches', 'batch', 'inspections', 'inspections-pending-rejected', 'lots', 'lot', 'events', 'dashboard', 'rejection-actions']) {
        queryClient.invalidateQueries({ queryKey: [key] })
      }
      toast.success('Voided')
      setVoidActionId(null)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not void')
  })

  const [invoiceOpen, setInvoiceOpen] = useState(false)
  const [invoiceDraft, setInvoiceDraft] = useState('')
  const invoiceMutation = useMutation({
    mutationFn: () => unwrap(window.api.batches.update({ id: batchId!, invoice_no: invoiceDraft.trim() })),
    onSuccess: () => {
      for (const key of ['batches', 'batch', 'ledger']) queryClient.invalidateQueries({ queryKey: [key] })
      toast.success('Invoice number saved')
      setInvoiceOpen(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not save')
  })

  const voidMutation = useMutation({
    mutationFn: (reason: string) => unwrap(window.api.batches.void({ id: batchId!, reason })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['batches'] })
      queryClient.invalidateQueries({ queryKey: ['batch'] })
      queryClient.invalidateQueries({ queryKey: ['batch', batchId] })
      toast.success('Batch voided')
      setVoidOpen(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not void batch')
  })

  const batch = batchQuery.data
  const inspections = inspectionsQuery.data ?? []
  const actions = actionsQuery.data ?? []
  // The clicked document's current invoice number, so the buttons follow every save.
  const targetDoc = invoiceTarget?.kind === 'INSPECTION' ? inspections.find((i) => i.id === invoiceTarget.id) : batch
  const voidAction = actions.find((a) => a.id === voidActionId) ?? null

  const events: TimelineEvent[] = []
  if (batch) {
    events.push({
      id: `batch-${batch.id}`,
      date: batch.date_received,
      title: `Received from ${batch.supplier_name}`,
      description: `${formatCarats(batch.total_mct)} @ ${formatINR(batch.supplier_rate_paise)}/ct`,
      voided: !!batch.voided_at
    })
    for (const inspection of inspections) {
      events.push({
        id: `inspection-${inspection.id}`,
        date: inspection.date_sent,
        title: `Sent to ${inspection.buyer_name} (${inspection.inspection_no})`,
        description: `${formatCarats(inspection.carats_sent_mct)} sent`,
        voided: !!inspection.voided_at
      })
    }
    for (const action of actions) {
      const from = action.inspection_no ? `rejected on ${action.inspection_no}` : 'from in hand'
      const title =
        action.decision === 'RETURN_TO_SUPPLIER'
          ? `Returned to ${batch.supplier_name}`
          : action.keep_mode === 'BACK_IN_HAND'
            ? 'Kept — back in hand'
            : `Kept into ${batch.diamond_type === 'NATURAL' ? 'Natural' : 'Lab Grown'} stock${action.lot_no ? ` (${action.lot_no})` : ''}`
      events.push({
        id: `action-${action.id}`,
        date: action.action_date,
        title,
        description: `${formatCarats(action.carats_mct)} ${from}${action.voided_at ? ` · voided: ${action.void_reason ?? ''}` : ''}`,
        voided: !!action.voided_at,
        actions:
          action.voided_at || batch.balances.is_paid ? undefined : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="rounded p-1 text-text-muted hover:bg-surface-2 hover:text-text" aria-label="More">
                  <MoreHorizontal size={14} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem destructive onSelect={() => setVoidActionId(action.id)}>
                  Void
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )
      })
    }
    events.sort((a, b) => a.date.localeCompare(b.date))
  }

  const canSendInspection = batch && !batch.voided_at && batch.balances.in_hand > 0 && !batch.balances.is_paid
  const canRecordResult = inspections.some((i) => !i.voided_at && i.balances.remaining > 0)
  const canHandleRejected =
    batch && !batch.balances.is_paid ? batch.balances.pending_rejected > 0 || batch.balances.in_hand > 0 : false

  return (
    <>
      <Sheet open={batchId !== null} onOpenChange={onOpenChange}>
        <SheetContent widthClassName="w-[560px]">
          {batch && (
            <>
              <SheetHeader>
                <div className="flex items-start justify-between pr-8">
                  <div>
                    <SheetTitle>{batch.batch_no}</SheetTitle>
                    <SheetDescription>
                      {batch.shape} · {batch.size}
                      {batch.colour ? ` · ${batch.colour}` : ''}
                      {batch.clarity ? ` · ${batch.clarity}` : ''}
                    </SheetDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusChip label={STATUS_LABEL[batch.balances.status]} tone={STATUS_TONE[batch.balances.status]} />
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button type="button" className="rounded p-1 text-text-muted hover:bg-surface-2 hover:text-text">
                          <MoreHorizontal size={16} />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        {!invoiceTarget && (
                          <DropdownMenuItem
                            disabled={!!batch.voided_at}
                            onSelect={() => {
                              setInvoiceDraft(batch.invoice_no ?? '')
                              setInvoiceOpen(true)
                            }}
                          >
                            {batch.invoice_no ? 'Edit invoice no' : 'Set invoice no'}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem destructive disabled={!!batch.voided_at} onSelect={() => setVoidOpen(true)}>
                          Void batch
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </SheetHeader>
              <SheetBody className="space-y-6">
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-[10px] border border-border bg-surface-2 p-3 text-xs">
                  <span className="text-text-muted">Supplier</span>
                  <span className="text-right">{batch.supplier_name}</span>
                  <span className="text-text-muted">Buyer(s)</span>
                  <span className="text-right">{batch.buyer_names.join(', ') || '—'}</span>
                  <span className="text-text-muted">Supplier invoice</span>
                  <span className="text-right">{batch.invoice_no ?? '—'}</span>
                  <span className="text-text-muted">Received</span>
                  <span className="text-right">{formatDate(batch.date_received)}</span>
                  <span className="text-text-muted">Supplier rate</span>
                  <span className="text-right tabular">{formatINR(batch.supplier_rate_paise)}/ct</span>
                  <span className="text-text-muted">Kept into stock</span>
                  <span className="text-right tabular">{formatCarats(batch.balances.kept)}</span>
                  <span className="text-text-muted">Supplier payable</span>
                  <span className="text-right tabular">{formatINR(batch.balances.supplier_payable_paise)}</span>
                  <span className="text-text-muted">Buyer receivable</span>
                  <span className="text-right tabular">{formatINR(batch.balances.buyer_receivable_paise)}</span>
                  <span className="text-text-muted">Remarks</span>
                  <span className="whitespace-pre-wrap break-words text-right">{batch.remarks || '—'}</span>
                </div>

                <BalanceBar
                  segments={[
                    { label: 'In Hand', mct: batch.balances.in_hand, colorVar: 'var(--accent)' },
                    { label: 'In Inspection', mct: batch.balances.in_inspection, colorVar: 'var(--warning)' },
                    { label: 'Rejected Pending', mct: batch.balances.pending_rejected, colorVar: 'var(--danger)' },
                    { label: 'Sold', mct: batch.balances.sold, colorVar: 'var(--success)' },
                    { label: 'Kept into Stock', mct: batch.balances.kept, colorVar: batch.diamond_type === 'NATURAL' ? 'var(--natural)' : 'var(--lab)' },
                    { label: 'Returned', mct: batch.balances.returned_to_supplier, colorVar: 'var(--text-muted)' }
                  ]}
                />

                {!batch.voided_at && (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" className="flex-1" disabled={!canSendInspection} onClick={() => setSendInspectionOpen(true)}>
                      <ArrowRightLeft size={14} /> Send Inspection
                    </Button>
                    <Button variant="secondary" size="sm" className="flex-1" disabled={!canRecordResult} onClick={() => setRecordResultOpen(true)}>
                      <ClipboardCheck size={14} /> Record Result
                    </Button>
                    <Button variant="secondary" size="sm" className="flex-1" disabled={!canHandleRejected} onClick={() => setHandleRejectedOpen(true)}>
                      <RefreshCcw size={14} /> Return / Keep
                    </Button>
                    {batch.balances.status === 'READY_FOR_PAYMENT' && (
                      <Button size="sm" className="flex-1" onClick={() => setSupplierPaymentOpen(true)}>
                        <Wallet size={14} /> Pay Supplier
                      </Button>
                    )}
                  </div>
                )}

                {invoiceTarget && targetDoc && (
                  <InvoiceActions
                    target={{ ...invoiceTarget, invoiceNo: targetDoc.invoice_no, voided: !!targetDoc.voided_at }}
                  />
                )}
                {!invoiceTarget && (batch.balances.status === 'READY_FOR_PAYMENT' || batch.balances.status === 'PAID') && (
                  <Button size="sm" className="w-full" onClick={() => handlePdfExport(window.api.pdf.supplierInvoice({ batchId: batch.id }))}>
                    <FileText size={14} /> Download Invoice
                  </Button>
                )}

                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={() => handlePdfExport(window.api.pdf.batchStatement({ batchId: batch.id }))}
                >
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

      {batch && (
        <>
          <SendInspectionForm
            open={sendInspectionOpen}
            onOpenChange={setSendInspectionOpen}
            lockedBatchId={batch.id}
            lockedDiamondType={batch.diamond_type}
          />
          <RecordInspectionResultForm open={recordResultOpen} onOpenChange={setRecordResultOpen} />
          <HandleRejectedForm open={handleRejectedOpen} onOpenChange={setHandleRejectedOpen} lockedBatchId={batch.id} />
          <ConfirmDialog
            open={voidActionId !== null}
            onOpenChange={(o) => !o && setVoidActionId(null)}
            title={voidAction?.decision === 'RETURN_TO_SUPPLIER' ? 'Void this return?' : 'Void this keep?'}
            description={
              voidAction?.lot_no
                ? `The carats go back to where they came from, and ${voidAction.lot_no} is removed from stock.`
                : 'The carats go back to where they came from.'
            }
            destructive
            confirmLabel="Void"
            requireReason
            loading={voidActionMutation.isPending}
            onConfirm={({ reason }) => reason && voidActionMutation.mutate(reason)}
          />
          <SupplierPaymentForm open={supplierPaymentOpen} onOpenChange={setSupplierPaymentOpen} lockedBatchId={batch.id} />
          <Dialog open={invoiceOpen} onOpenChange={setInvoiceOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Supplier invoice no — {batch.batch_no}</DialogTitle>
                <DialogDescription>Shown in the Supplier Ledger. Leave empty to show the batch number.</DialogDescription>
              </DialogHeader>
              <Input
                autoFocus
                value={invoiceDraft}
                onChange={(e) => setInvoiceDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && invoiceMutation.mutate()}
              />
              <DialogFooter>
                <Button variant="secondary" onClick={() => setInvoiceOpen(false)}>
                  Cancel
                </Button>
                <Button disabled={invoiceMutation.isPending} onClick={() => invoiceMutation.mutate()}>
                  Save
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <ConfirmDialog
            open={voidOpen}
            onOpenChange={setVoidOpen}
            title={`Void ${batch.batch_no}?`}
            description="This can't be undone from here. Provide a reason for the audit log."
            destructive
            confirmLabel="Void batch"
            requireReason
            loading={voidMutation.isPending}
            onConfirm={({ reason }) => reason && voidMutation.mutate(reason)}
          />
        </>
      )}
    </>
  )
}
