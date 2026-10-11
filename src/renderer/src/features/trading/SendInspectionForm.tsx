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
import { PartyPicker } from '../../components/PartyPicker'
import { DocumentPicker } from '../../components/DocumentPicker'
import { ImpactPreview } from '../../components/ImpactPreview'
import { todayIso } from '../../lib/dates'
import { unwrap, ApiCallError } from '../../lib/api'
import { showUndoToast } from '../../lib/undoToast'
import { formatCarats } from '@shared/format'
import type { DiamondType, EligibleBatch } from '@shared/types'

interface SendInspectionFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  lockedBatchId?: number
  lockedDiamondType?: DiamondType
}

export function SendInspectionForm({ open, onOpenChange, lockedBatchId, lockedDiamondType }: SendInspectionFormProps): React.JSX.Element {
  const queryClient = useQueryClient()
  const [diamondType, setDiamondType] = useState<DiamondType>(lockedDiamondType ?? 'NATURAL')
  const [batchId, setBatchId] = useState<number | null>(lockedBatchId ?? null)
  const [buyerId, setBuyerId] = useState<number | null>(null)
  const [date, setDate] = useState(todayIso())
  const [caratsMct, setCaratsMct] = useState<number | null>(null)
  const [askingRatePaise, setAskingRatePaise] = useState<number | null>(null)
  const [notes, setNotes] = useState('')

  const natBatches = useQuery({
    queryKey: ['eligible-batches', 'NATURAL'],
    queryFn: () => unwrap(window.api.inspections.listEligibleBatches({ diamondType: 'NATURAL' })),
    enabled: open
  })
  const labBatches = useQuery({
    queryKey: ['eligible-batches', 'LAB_GROWN'],
    queryFn: () => unwrap(window.api.inspections.listEligibleBatches({ diamondType: 'LAB_GROWN' })),
    enabled: open
  })
  const batches = diamondType === 'NATURAL' ? natBatches.data ?? [] : labBatches.data ?? []
  const selectedBatch = batches.find((b) => b.id === batchId) ?? null

  useEffect(() => {
    if (open) {
      setDiamondType(lockedDiamondType ?? 'NATURAL')
      setBatchId(lockedBatchId ?? null)
      setBuyerId(null)
      setDate(todayIso())
      setAskingRatePaise(null)
      setNotes('')
    }
  }, [open, lockedBatchId, lockedDiamondType])

  useEffect(() => {
    if (selectedBatch) setCaratsMct(selectedBatch.in_hand_mct)
  }, [selectedBatch?.id])

  const mutation = useMutation({
    mutationFn: () =>
      unwrap(
        window.api.inspections.create({
          batch_id: batchId!,
          buyer_id: buyerId!,
          date_sent: date,
          carats_sent_mct: caratsMct!,
          asking_rate_paise: askingRatePaise ?? undefined,
          notes: notes || undefined
        })
      ),
    onSuccess: (inspection) => {
      queryClient.invalidateQueries({ queryKey: ['batches'] })
      queryClient.invalidateQueries({ queryKey: ['batch'] })
      queryClient.invalidateQueries({ queryKey: ['inspections'] })
      queryClient.invalidateQueries({ queryKey: ['eligible-batches'] })
      showUndoToast(`Saved · ${inspection.inspection_no}`, async () => {
        await unwrap(window.api.inspections.void({ id: inspection.id, reason: 'Undo' }))
        queryClient.invalidateQueries({ queryKey: ['batches'] })
      queryClient.invalidateQueries({ queryKey: ['batch'] })
        queryClient.invalidateQueries({ queryKey: ['inspections'] })
        toast.message(`${inspection.inspection_no} undone`)
      })
      onOpenChange(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not send inspection')
  })

  const canSave = batchId && buyerId && caratsMct && caratsMct > 0 && date
  const inHandBefore = selectedBatch?.in_hand_mct ?? 0
  const sentNow = caratsMct ?? 0

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent widthClassName="w-[520px]">
        <SheetHeader>
          <SheetTitle>Send for Inspection</SheetTitle>
          <SheetDescription>Trading</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-5">
          {!lockedBatchId && (
            <div className="space-y-1.5">
              <Label>Diamond Type</Label>
              <div className="flex gap-1 rounded-lg border border-border bg-surface-2 p-1">
                {(['NATURAL', 'LAB_GROWN'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setDiamondType(t)
                      setBatchId(null)
                      setBuyerId(null)
                    }}
                    className={
                      'flex-1 rounded-md py-1.5 text-sm font-medium transition-colors ' +
                      (diamondType === t ? 'bg-surface text-accent shadow-sm' : 'text-text-muted hover:text-text')
                    }
                  >
                    {t === 'NATURAL' ? 'Natural' : 'Lab Grown'}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Batch</Label>
            <DocumentPicker<EligibleBatch>
              items={batches}
              value={batchId}
              getId={(b) => b.id}
              getLabel={(b) => `${b.batch_no} · ${b.shape} · ${b.size} — ${formatCarats(b.in_hand_mct)} in hand`}
              onChange={(id) => !lockedBatchId && setBatchId(id)}
              emptyMessage="No batches with stock in hand"
            />
          </div>

          {selectedBatch && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-[10px] border border-border bg-surface-2 p-3 text-xs">
              <span className="text-text-muted">Shape / Size</span>
              <span className="text-right">{selectedBatch.shape} / {selectedBatch.size}</span>
              <span className="text-text-muted">In hand</span>
              <span className="text-right tabular">{formatCarats(selectedBatch.in_hand_mct)}</span>
              <span className="text-text-muted">Supplier rate</span>
              <span className="text-right tabular">₹{(selectedBatch.supplier_rate_paise / 100).toFixed(2)}/ct</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="inspection-buyer">Buyer</Label>
            <PartyPicker id="inspection-buyer" diamondType={diamondType} role="BUYER" value={buyerId} onChange={setBuyerId} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="inspection-date">Date Sent</Label>
              <DateInput id="inspection-date" value={date} onChange={setDate} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inspection-carats">Carats Sent</Label>
              <CaratInput id="inspection-carats" value={caratsMct} onChange={setCaratsMct} max={selectedBatch?.in_hand_mct} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inspection-asking-rate">Asking Rate/ct (optional)</Label>
            <MoneyInput id="inspection-asking-rate" value={askingRatePaise} onChange={setAskingRatePaise} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inspection-notes">Notes</Label>
            <Input id="inspection-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          {selectedBatch && (
            <ImpactPreview
              rows={[
                { label: 'In Hand', before: formatCarats(inHandBefore), after: formatCarats(Math.max(inHandBefore - sentNow, 0)) },
                { label: 'In Inspection', before: formatCarats(0), after: formatCarats(sentNow) }
              ]}
            />
          )}
        </SheetBody>
        <SheetFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!canSave || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? 'Sending…' : 'Send'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
