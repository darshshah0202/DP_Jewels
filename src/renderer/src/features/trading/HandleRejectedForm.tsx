import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../../components/ui/sheet'
import { Button } from '../../components/ui/button'
import { Label } from '../../components/ui/label'
import { Input } from '../../components/ui/input'
import { CaratInput } from '../../components/CaratInput'
import { DateInput } from '../../components/DateInput'
import { DocumentPicker } from '../../components/DocumentPicker'
import { todayIso } from '../../lib/dates'
import { unwrap, ApiCallError } from '../../lib/api'
import { formatCarats, formatDate } from '@shared/format'
import type { PendingRejectedInspection, RejectionDecision } from '@shared/types'

export function HandleRejectedForm({
  open,
  onOpenChange,
  lockedInspectionId
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  lockedInspectionId?: number
}): React.JSX.Element {
  const queryClient = useQueryClient()
  const [inspectionId, setInspectionId] = useState<number | null>(lockedInspectionId ?? null)
  const [decision, setDecision] = useState<RejectionDecision>('KEEP')
  const [actionDate, setActionDate] = useState(todayIso())
  const [caratsMct, setCaratsMct] = useState<number | null>(null)
  const [notes, setNotes] = useState('')

  const pendingQuery = useQuery({
    queryKey: ['inspections-pending-rejected'],
    queryFn: () => unwrap(window.api.inspections.listPendingRejected()),
    enabled: open
  })
  const items = pendingQuery.data ?? []
  const selected = items.find((i) => i.id === inspectionId) ?? null

  useEffect(() => {
    if (open) {
      setInspectionId(lockedInspectionId ?? null)
      setDecision('KEEP')
      setActionDate(todayIso())
      setNotes('')
    }
  }, [open, lockedInspectionId])

  useEffect(() => {
    if (selected) setCaratsMct(selected.pending_mct)
  }, [selected?.id])

  const mutation = useMutation({
    mutationFn: () =>
      unwrap(
        window.api.rejectionActions.create({
          inspection_id: inspectionId!,
          action_date: actionDate,
          decision,
          carats_mct: caratsMct!,
          notes: notes || undefined
        })
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['batches'] })
      queryClient.invalidateQueries({ queryKey: ['batch'] })
      queryClient.invalidateQueries({ queryKey: ['inspections'] })
      toast.success('Decision recorded')
      onOpenChange(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not record decision')
  })

  const canSave = inspectionId && caratsMct && caratsMct > 0 && caratsMct <= (selected?.pending_mct ?? 0) && actionDate

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent widthClassName="w-[520px]">
        <SheetHeader>
          <SheetTitle>Handle Rejected</SheetTitle>
          <SheetDescription>Trading</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-5">
          <div className="space-y-1.5">
            <Label>Inspection</Label>
            <DocumentPicker<PendingRejectedInspection>
              items={items}
              value={inspectionId}
              getId={(i) => i.id}
              getLabel={(i) => `${i.inspection_no} · ${i.batch_no} · ${i.buyer_name} — ${formatCarats(i.pending_mct)} pending`}
              onChange={(id) => !lockedInspectionId && setInspectionId(id)}
              emptyMessage="Nothing awaiting a decision"
            />
          </div>

          {selected && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-[10px] border border-border bg-surface-2 p-3 text-xs">
              <span className="text-text-muted">Batch</span>
              <span className="text-right">{selected.batch_no}</span>
              <span className="text-text-muted">Buyer</span>
              <span className="text-right">{selected.buyer_name}</span>
              <span className="text-text-muted">Pending</span>
              <span className="text-right tabular">{formatCarats(selected.pending_mct)}</span>
              <span className="text-text-muted">Last rejected</span>
              <span className="text-right">{formatDate(selected.last_rejected_date)}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Decision</Label>
            <div className="flex gap-1 rounded-lg border border-border bg-surface-2 p-1">
              {(
                [
                  { value: 'KEEP' as const, label: 'Keep' },
                  { value: 'RETURN_TO_SUPPLIER' as const, label: 'Return to Supplier' }
                ]
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDecision(opt.value)}
                  className={
                    'flex-1 rounded-md py-1.5 text-sm font-medium transition-colors ' +
                    (decision === opt.value ? 'bg-surface text-accent shadow-sm' : 'text-text-muted hover:text-text')
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-text-muted">
              {decision === 'KEEP'
                ? 'Back to In Hand — can be sent to another buyer.'
                : 'Sent back to the supplier, out of your stock.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="rejected-date">Action Date</Label>
              <DateInput id="rejected-date" value={actionDate} onChange={setActionDate} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rejected-carats">Carats</Label>
              <CaratInput id="rejected-carats" value={caratsMct} onChange={setCaratsMct} max={selected?.pending_mct} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rejected-notes">Notes</Label>
            <Input id="rejected-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </SheetBody>
        <SheetFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!canSave || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? 'Saving…' : 'Save'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
