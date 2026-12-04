import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../../components/ui/sheet'
import { Button } from '../../components/ui/button'
import { Label } from '../../components/ui/label'
import { Input } from '../../components/ui/input'
import { DateInput } from '../../components/DateInput'
import { DocumentPicker } from '../../components/DocumentPicker'
import { todayIso } from '../../lib/dates'
import { unwrap, ApiCallError } from '../../lib/api'
import { handlePdfExport } from '../../lib/exportPdf'
import { formatCarats, formatINR } from '@shared/format'
import type { PayableBatch } from '@shared/types'

export function SupplierPaymentForm({
  open,
  onOpenChange,
  lockedBatchId
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  lockedBatchId?: number
}): React.JSX.Element {
  const queryClient = useQueryClient()
  const [batchId, setBatchId] = useState<number | null>(lockedBatchId ?? null)
  const [paymentDate, setPaymentDate] = useState(todayIso())
  const [notes, setNotes] = useState('')

  const payableQuery = useQuery({
    queryKey: ['batches-payable'],
    queryFn: () => unwrap(window.api.supplierPayments.listPayable()),
    enabled: open
  })
  const batches = payableQuery.data ?? []
  const selected = batches.find((b) => b.id === batchId) ?? null

  useEffect(() => {
    if (open) {
      setBatchId(lockedBatchId ?? null)
      setPaymentDate(todayIso())
      setNotes('')
    }
  }, [open, lockedBatchId])

  const mutation = useMutation({
    mutationFn: () =>
      unwrap(window.api.supplierPayments.create({ batch_id: batchId!, payment_date: paymentDate, notes: notes || undefined })),
    onSuccess: (payment) => {
      queryClient.invalidateQueries({ queryKey: ['batches'] })
      queryClient.invalidateQueries({ queryKey: ['batch'] })
      queryClient.invalidateQueries({ queryKey: ['batches-payable'] })
      toast.success(`Paid ${formatINR(payment.amount_paise)}`, {
        action: {
          label: 'Export Voucher',
          onClick: () => handlePdfExport(window.api.pdf.supplierVoucher({ paymentId: payment.id }))
        }
      })
      onOpenChange(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not record payment')
  })

  const canSave = batchId && paymentDate

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent widthClassName="w-[520px]">
        <SheetHeader>
          <SheetTitle>Supplier Payment</SheetTitle>
          <SheetDescription>Made once per batch, after everything is sold, kept or returned.</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-5">
          <div className="space-y-1.5">
            <Label>Batch</Label>
            <DocumentPicker<PayableBatch>
              items={batches}
              value={batchId}
              getId={(b) => b.id}
              getLabel={(b) => `${b.batch_no} · ${b.supplier_name} — ${formatINR(b.balances.supplier_payable_paise)}`}
              onChange={(id) => !lockedBatchId && setBatchId(id)}
              emptyMessage="No batches ready for payment"
            />
          </div>

          {selected && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-[10px] border border-border bg-surface-2 p-3 text-xs">
              <span className="text-text-muted">Supplier</span>
              <span className="text-right">{selected.supplier_name}</span>
              <span className="text-text-muted">Buyer(s)</span>
              <span className="text-right">{selected.buyer_names.join(', ') || '—'}</span>
              <span className="text-text-muted">Type</span>
              <span className="text-right">{selected.diamond_type === 'NATURAL' ? 'Natural' : 'Lab Grown'}</span>
              <span className="text-text-muted">Shape / Size</span>
              <span className="text-right">{selected.shape} / {selected.size}</span>
              <span className="text-text-muted">Total</span>
              <span className="text-right tabular">{formatCarats(selected.total_mct)}</span>
              <span className="text-text-muted">Sold</span>
              <span className="text-right tabular">{formatCarats(selected.balances.sold)}</span>
              <span className="text-text-muted">Kept into Stock</span>
              <span className="text-right tabular">{formatCarats(selected.balances.kept)}</span>
              <span className="text-text-muted">Returned to Supplier</span>
              <span className="text-right tabular">{formatCarats(selected.balances.returned_to_supplier)}</span>
              <span className="text-text-muted">Supplier Rate</span>
              <span className="text-right tabular">{formatINR(selected.supplier_rate_paise)}/ct</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Paid Carats</Label>
              <div className="flex h-9 items-center rounded-[8px] border border-dashed border-border bg-surface-2 px-3 text-sm tabular">
                {selected ? formatCarats(selected.balances.payable_mct) : '—'}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Price per Carat</Label>
              <div className="flex h-9 items-center rounded-[8px] border border-dashed border-border bg-surface-2 px-3 text-sm tabular">
                {selected ? formatINR(selected.supplier_rate_paise) : '—'}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Amount</Label>
            <div className="flex h-9 items-center rounded-[8px] border border-dashed border-accent/40 bg-accent/5 px-3 text-sm font-medium tabular text-accent">
              {selected ? formatINR(selected.balances.supplier_payable_paise) : '—'}
            </div>
            {selected && (
              <p className="text-[11px] text-text-muted">
                {selected.balances.kept > 0 &&
                  `(${formatCarats(selected.balances.sold)} sold + ${formatCarats(selected.balances.kept)} kept) `}
                {formatCarats(selected.balances.payable_mct)} × {formatINR(selected.supplier_rate_paise)} ={' '}
                {formatINR(selected.balances.supplier_payable_paise)}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sp-date">Payment Date</Label>
            <DateInput id="sp-date" value={paymentDate} onChange={setPaymentDate} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sp-notes">Notes</Label>
            <Input id="sp-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </SheetBody>
        <SheetFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!canSave || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? 'Paying…' : 'Pay'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
