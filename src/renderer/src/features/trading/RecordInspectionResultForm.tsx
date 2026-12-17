import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../../components/ui/sheet'
import { Button } from '../../components/ui/button'
import { Label } from '../../components/ui/label'
import { Input } from '../../components/ui/input'
import { CaratInput } from '../../components/CaratInput'
import { MoneyInput } from '../../components/MoneyInput'
import { DateInput } from '../../components/DateInput'
import { DocumentPicker } from '../../components/DocumentPicker'
import { todayIso } from '../../lib/dates'
import { unwrap, ApiCallError } from '../../lib/api'
import { formatCarats, formatINR } from '@shared/format'
import { amount } from '@shared/units'
import type { InspectionWithBalances } from '@shared/types'

export function RecordInspectionResultForm({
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
  const [resultDate, setResultDate] = useState(todayIso())
  const [approvedMct, setApprovedMct] = useState<number | null>(null)
  const [rejectedMct, setRejectedMct] = useState<number | null>(null)
  // Rejected follows "remaining − approved" until the user types in it themselves.
  const [rejectedTouched, setRejectedTouched] = useState(false)
  const [finalRatePaise, setFinalRatePaise] = useState<number | null>(null)
  const [notes, setNotes] = useState('')

  const inspectionsQuery = useQuery({
    queryKey: ['inspections-open'],
    queryFn: () => unwrap(window.api.inspections.listOpen()),
    enabled: open
  })
  const inspections = inspectionsQuery.data ?? []
  const selected = inspections.find((i) => i.id === inspectionId) ?? null

  const batchQuery = useQuery({
    queryKey: ['batch', selected?.batch_id],
    queryFn: () => unwrap(window.api.batches.get({ id: selected!.batch_id })),
    enabled: !!selected
  })

  useEffect(() => {
    if (open) {
      setInspectionId(lockedInspectionId ?? null)
      setResultDate(todayIso())
      setApprovedMct(null)
      setRejectedMct(null)
      setRejectedTouched(false)
      setFinalRatePaise(null)
      setNotes('')
    }
  }, [open, lockedInspectionId])

  const approvedAmount = approvedMct && finalRatePaise ? amount(approvedMct, finalRatePaise) : 0
  const supplierRate = batchQuery.data?.supplier_rate_paise ?? 0
  const marginPerCt = finalRatePaise && supplierRate ? finalRatePaise - supplierRate : 0
  const total = (approvedMct ?? 0) + (rejectedMct ?? 0)
  const remaining = selected?.balances.remaining ?? 0
  const exceedsRemaining = total > remaining
  const needsRate = (approvedMct ?? 0) > 0 && !finalRatePaise

  function handleApprovedChange(mct: number | null): void {
    setApprovedMct(mct)
    if (rejectedTouched) return
    setRejectedMct(mct === null || !selected ? null : Math.max(0, remaining - mct))
  }

  function handleRejectedChange(mct: number | null): void {
    setRejectedMct(mct)
    setRejectedTouched(mct !== null)
  }

  const mutation = useMutation({
    mutationFn: () =>
      unwrap(
        window.api.inspectionResults.create({
          inspection_id: inspectionId!,
          result_date: resultDate,
          approved_mct: approvedMct ?? 0,
          rejected_mct: rejectedMct ?? 0,
          final_rate_paise: finalRatePaise ?? 0,
          notes: notes || undefined
        })
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['batches'] })
      queryClient.invalidateQueries({ queryKey: ['batch'] })
      queryClient.invalidateQueries({ queryKey: ['inspections'] })
      toast.success('Result recorded')
      onOpenChange(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not record result')
  })

  const canSave = inspectionId && total > 0 && !exceedsRemaining && !needsRate && resultDate

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent widthClassName="w-[520px]">
        <SheetHeader>
          <SheetTitle>Record Inspection Result</SheetTitle>
          <SheetDescription>Trading</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-5">
          <div className="space-y-1.5">
            <Label>Inspection</Label>
            <DocumentPicker<InspectionWithBalances>
              items={inspections}
              value={inspectionId}
              getId={(i) => i.id}
              getLabel={(i) => `${i.inspection_no} · ${i.batch_no} · ${i.buyer_name} — ${formatCarats(i.balances.remaining)} remaining`}
              onChange={(id) => {
                if (lockedInspectionId) return
                setInspectionId(id)
                setApprovedMct(null)
                setRejectedMct(null)
                setRejectedTouched(false)
              }}
              emptyMessage="No open inspections"
            />
          </div>

          {selected && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-[10px] border border-border bg-surface-2 p-3 text-xs">
              <span className="text-text-muted">Buyer</span>
              <span className="text-right">{selected.buyer_name}</span>
              <span className="text-text-muted">Batch</span>
              <span className="text-right">{selected.batch_no}</span>
              <span className="text-text-muted">Sent</span>
              <span className="text-right tabular">{formatCarats(selected.carats_sent_mct)}</span>
              <span className="text-text-muted">Remaining</span>
              <span className="text-right tabular">{formatCarats(selected.balances.remaining)}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="ir-date">Result Date</Label>
            <DateInput id="ir-date" value={resultDate} onChange={setResultDate} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="ir-approved">Approved Carats</Label>
              <CaratInput id="ir-approved" value={approvedMct} onChange={handleApprovedChange} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ir-rejected">Rejected Carats</Label>
              <CaratInput id="ir-rejected" value={rejectedMct} onChange={handleRejectedChange} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ir-rate">Final Rate/ct {(approvedMct ?? 0) > 0 && '(required)'}</Label>
            <MoneyInput id="ir-rate" value={finalRatePaise} onChange={setFinalRatePaise} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Approved amount</Label>
              <div className="flex h-9 items-center rounded-[8px] border border-dashed border-accent/40 bg-accent/5 px-3 text-sm font-medium tabular text-accent">
                {formatINR(approvedAmount)}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Margin vs supplier rate</Label>
              <div className="flex h-9 items-center rounded-[8px] border border-dashed border-border bg-surface-2 px-3 text-sm font-medium tabular">
                {formatINR(marginPerCt)}/ct
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ir-notes">Notes</Label>
            <Input id="ir-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          {exceedsRemaining && (
            <p className="text-xs text-danger">Approved + rejected can't exceed the {formatCarats(remaining)} remaining.</p>
          )}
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
