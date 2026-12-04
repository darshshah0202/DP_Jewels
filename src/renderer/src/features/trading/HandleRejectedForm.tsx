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
import { formatCarats, formatDate, formatINR } from '@shared/format'
import { amount } from '@shared/units'
import type { DiamondType, EligibleBatch, PendingRejectedInspection, RejectionDecision } from '@shared/types'

type Source = 'REJECTED' | 'IN_HAND'

const TYPE_LABEL: Record<DiamondType, string> = { NATURAL: 'Natural', LAB_GROWN: 'Lab Grown' }

function Segmented<T extends string>({
  value,
  options,
  onChange
}: {
  value: T
  options: { value: T; label: string; disabled?: boolean }[]
  onChange: (value: T) => void
}): React.JSX.Element {
  return (
    <div className="flex gap-1 rounded-lg border border-border bg-surface-2 p-1">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          disabled={opt.disabled}
          onClick={() => onChange(opt.value)}
          className={
            'flex-1 rounded-md py-1.5 text-sm font-medium transition-colors disabled:opacity-40 ' +
            (value === opt.value ? 'bg-surface text-accent shadow-sm' : 'text-text-muted hover:text-text')
          }
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

/**
 * Return / Keep on a trading batch. Carats can come from a buyer's rejection (pending
 * decision) or straight from the batch's In Hand stock. Keep = not returned to the supplier:
 * the carats move into Natural / Lab Grown stock as a new lot.
 */
export function HandleRejectedForm({
  open,
  onOpenChange,
  lockedInspectionId,
  lockedBatchId
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  lockedInspectionId?: number
  /** Opened from a batch drawer: only that batch's carats are offered. */
  lockedBatchId?: number
}): React.JSX.Element {
  const queryClient = useQueryClient()
  const [source, setSource] = useState<Source>('REJECTED')
  const [inspectionId, setInspectionId] = useState<number | null>(lockedInspectionId ?? null)
  const [batchId, setBatchId] = useState<number | null>(null)
  const [decision, setDecision] = useState<RejectionDecision>('KEEP')
  const [actionDate, setActionDate] = useState(todayIso())
  const [caratsMct, setCaratsMct] = useState<number | null>(null)
  const [notes, setNotes] = useState('')

  const pendingQuery = useQuery({
    queryKey: ['inspections-pending-rejected'],
    queryFn: () => unwrap(window.api.inspections.listPendingRejected()),
    enabled: open
  })
  const inHandQuery = useQuery({
    queryKey: ['batches', 'in-hand'],
    queryFn: () => unwrap(window.api.inspections.listEligibleBatches()),
    enabled: open
  })
  const rejectedItems = (pendingQuery.data ?? []).filter((i) => !lockedBatchId || i.batch_id === lockedBatchId)
  const inHandItems = (inHandQuery.data ?? []).filter((b) => !lockedBatchId || b.id === lockedBatchId)

  const selectedInspection = source === 'REJECTED' ? (rejectedItems.find((i) => i.id === inspectionId) ?? null) : null
  const selectedBatch = source === 'IN_HAND' ? (inHandItems.find((b) => b.id === batchId) ?? null) : null
  const maxMct = selectedInspection?.pending_mct ?? selectedBatch?.in_hand_mct ?? 0
  const diamondType = selectedInspection?.diamond_type ?? selectedBatch?.diamond_type ?? null

  useEffect(() => {
    if (!open) return
    setInspectionId(lockedInspectionId ?? null)
    setBatchId(lockedBatchId ?? null)
    setDecision('KEEP')
    setActionDate(todayIso())
    setNotes('')
    setCaratsMct(null)
  }, [open, lockedInspectionId, lockedBatchId])

  // Default to whichever source has something to act on.
  useEffect(() => {
    if (!open || lockedInspectionId) return
    if (rejectedItems.length === 0 && inHandItems.length > 0) setSource('IN_HAND')
    else setSource('REJECTED')
  }, [open, pendingQuery.data, inHandQuery.data])

  // A locked batch with a single rejected inspection: pick it.
  useEffect(() => {
    if (open && lockedBatchId && source === 'REJECTED' && rejectedItems.length === 1) setInspectionId(rejectedItems[0].id)
  }, [open, lockedBatchId, source, pendingQuery.data])

  useEffect(() => {
    setCaratsMct(maxMct > 0 ? maxMct : null)
  }, [selectedInspection?.id, selectedBatch?.id, source])

  const mutation = useMutation({
    mutationFn: () =>
      unwrap(
        window.api.rejectionActions.create({
          ...(source === 'REJECTED' ? { inspection_id: inspectionId! } : { batch_id: batchId! }),
          action_date: actionDate,
          decision,
          carats_mct: caratsMct!,
          notes: notes || undefined
        })
      ),
    onSuccess: (result) => {
      for (const key of ['batches', 'batch', 'inspections', 'inspections-pending-rejected', 'lots', 'lot', 'events', 'dashboard', 'rejection-actions']) {
        queryClient.invalidateQueries({ queryKey: [key] })
      }
      toast.success(
        result.action.decision === 'KEEP' && result.action.lot_no
          ? `Kept ${formatCarats(result.action.carats_mct)} — added to ${TYPE_LABEL[result.batch.diamond_type]} stock as ${result.action.lot_no}`
          : `Returned ${formatCarats(result.action.carats_mct)} to ${result.batch.supplier_name}`
      )
      onOpenChange(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not save')
  })

  const hasSource = source === 'REJECTED' ? !!selectedInspection : !!selectedBatch
  const canSave = hasSource && caratsMct && caratsMct > 0 && caratsMct <= maxMct && actionDate
  const rate = selectedBatch?.supplier_rate_paise ?? null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent widthClassName="w-[520px]">
        <SheetHeader>
          <SheetTitle>Return / Keep</SheetTitle>
          <SheetDescription>Trading — return carats to the supplier, or keep them as your own stock.</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-5">
          {!lockedInspectionId && (
            <div className="space-y-1.5">
              <Label>Carats from</Label>
              <Segmented<Source>
                value={source}
                onChange={setSource}
                options={[
                  { value: 'REJECTED', label: 'Rejected by buyer' },
                  { value: 'IN_HAND', label: 'In hand (not sent)' }
                ]}
              />
            </div>
          )}

          {source === 'REJECTED' ? (
            <div className="space-y-1.5">
              <Label>Inspection</Label>
              <DocumentPicker<PendingRejectedInspection>
                items={rejectedItems}
                value={inspectionId}
                getId={(i) => i.id}
                getLabel={(i) => `${i.inspection_no} · ${i.batch_no} · ${i.buyer_name} — ${formatCarats(i.pending_mct)} pending`}
                onChange={(id) => !lockedInspectionId && setInspectionId(id)}
                emptyMessage="Nothing awaiting a decision"
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label>Batch</Label>
              <DocumentPicker<EligibleBatch>
                items={inHandItems}
                value={batchId}
                getId={(b) => b.id}
                getLabel={(b) => `${b.batch_no} · ${b.supplier_name} · ${b.shape} · ${b.size} — ${formatCarats(b.in_hand_mct)} in hand`}
                onChange={(id) => !lockedBatchId && setBatchId(id)}
                emptyMessage="No batch has carats in hand"
              />
            </div>
          )}

          {selectedInspection && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-[10px] border border-border bg-surface-2 p-3 text-xs">
              <span className="text-text-muted">Batch</span>
              <span className="text-right">{selectedInspection.batch_no}</span>
              <span className="text-text-muted">Type</span>
              <span className="text-right">{TYPE_LABEL[selectedInspection.diamond_type]}</span>
              <span className="text-text-muted">Buyer</span>
              <span className="text-right">{selectedInspection.buyer_name}</span>
              <span className="text-text-muted">Pending</span>
              <span className="text-right tabular">{formatCarats(selectedInspection.pending_mct)}</span>
              <span className="text-text-muted">Last rejected</span>
              <span className="text-right">{formatDate(selectedInspection.last_rejected_date)}</span>
            </div>
          )}
          {selectedBatch && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-[10px] border border-border bg-surface-2 p-3 text-xs">
              <span className="text-text-muted">Supplier</span>
              <span className="text-right">{selectedBatch.supplier_name}</span>
              <span className="text-text-muted">Type</span>
              <span className="text-right">{TYPE_LABEL[selectedBatch.diamond_type]}</span>
              <span className="text-text-muted">Shape / Size</span>
              <span className="text-right">{selectedBatch.shape} / {selectedBatch.size}</span>
              <span className="text-text-muted">In hand</span>
              <span className="text-right tabular">{formatCarats(selectedBatch.in_hand_mct)}</span>
              <span className="text-text-muted">Supplier rate</span>
              <span className="text-right tabular">{formatINR(selectedBatch.supplier_rate_paise)}/ct</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Decision</Label>
            <Segmented<RejectionDecision>
              value={decision}
              onChange={setDecision}
              options={[
                { value: 'KEEP', label: 'Keep' },
                { value: 'RETURN_TO_SUPPLIER', label: 'Return to Supplier' }
              ]}
            />
            <p className="text-[11px] text-text-muted">
              {decision === 'KEEP'
                ? `Not returned — added to ${diamondType ? TYPE_LABEL[diamondType] : 'Natural / Lab Grown'} stock as a new lot at the supplier rate. The supplier is paid for these carats.`
                : 'Sent back to the supplier, out of your stock. Nothing is owed for these carats.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="rejected-date">Date</Label>
              <DateInput id="rejected-date" value={actionDate} onChange={setActionDate} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rejected-carats">Carats</Label>
              <CaratInput id="rejected-carats" value={caratsMct} onChange={setCaratsMct} max={maxMct || undefined} />
            </div>
          </div>

          {decision === 'KEEP' && rate !== null && caratsMct ? (
            <p className="text-[11px] text-text-muted">
              Owed to supplier for this keep: {formatCarats(caratsMct)} × {formatINR(rate)} = {formatINR(amount(caratsMct, rate))}
            </p>
          ) : null}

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
