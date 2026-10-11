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
import type { DiamondType, EligibleLot } from '@shared/types'

interface SendApprovalFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  diamondType: DiamondType
  lockedLotId?: number
}

export function SendApprovalForm({ open, onOpenChange, diamondType, lockedLotId }: SendApprovalFormProps): React.JSX.Element {
  const queryClient = useQueryClient()
  const [lotId, setLotId] = useState<number | null>(lockedLotId ?? null)
  const [buyerId, setBuyerId] = useState<number | null>(null)
  const [date, setDate] = useState(todayIso())
  const [caratsMct, setCaratsMct] = useState<number | null>(null)
  const [askingRatePaise, setAskingRatePaise] = useState<number | null>(null)
  const [notes, setNotes] = useState('')

  const lotsQuery = useQuery({
    queryKey: ['eligible-lots', diamondType],
    queryFn: () => unwrap(window.api.approvals.listEligibleLots({ diamondType })),
    enabled: open
  })

  const lots = lotsQuery.data ?? []
  const selectedLot = lots.find((l) => l.id === lotId) ?? null

  useEffect(() => {
    if (open) {
      setLotId(lockedLotId ?? null)
      setBuyerId(null)
      setDate(todayIso())
      setAskingRatePaise(null)
      setNotes('')
    }
  }, [open, lockedLotId])

  useEffect(() => {
    if (selectedLot) setCaratsMct(selectedLot.available_mct)
  }, [selectedLot?.id])

  const mutation = useMutation({
    mutationFn: () =>
      unwrap(
        window.api.approvals.create({
          lot_id: lotId!,
          buyer_id: buyerId!,
          date_sent: date,
          carats_sent_mct: caratsMct!,
          asking_rate_paise: askingRatePaise ?? undefined,
          notes: notes || undefined
        })
      ),
    onSuccess: (approval) => {
      queryClient.invalidateQueries({ queryKey: ['lots'] })
      queryClient.invalidateQueries({ queryKey: ['lot'] })
      queryClient.invalidateQueries({ queryKey: ['approvals'] })
      queryClient.invalidateQueries({ queryKey: ['eligible-lots'] })
      showUndoToast(`Saved · ${approval.approval_no}`, async () => {
        await unwrap(window.api.approvals.void({ id: approval.id, reason: 'Undo' }))
        queryClient.invalidateQueries({ queryKey: ['lots'] })
      queryClient.invalidateQueries({ queryKey: ['lot'] })
        queryClient.invalidateQueries({ queryKey: ['approvals'] })
        toast.message(`${approval.approval_no} undone`)
      })
      onOpenChange(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not send approval')
  })

  const canSave = lotId && buyerId && caratsMct && caratsMct > 0 && date

  const availableBefore = selectedLot?.available_mct ?? 0
  const sentNow = caratsMct ?? 0
  const availableAfter = Math.max(availableBefore - sentNow, 0)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent widthClassName="w-[520px]">
        <SheetHeader>
          <SheetTitle>Send Approval</SheetTitle>
          <SheetDescription>{diamondType === 'NATURAL' ? 'Natural Diamonds' : 'Lab Grown Diamonds'}</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-5">
          <div className="space-y-1.5">
            <Label>Lot</Label>
            <DocumentPicker<EligibleLot>
              items={lots}
              value={lotId}
              getId={(l) => l.id}
              getLabel={(l) =>
                `${l.lot_no} · ${l.shape} · ${l.size}${l.colour ? ' · ' + l.colour : ''}${l.clarity ? ' · ' + l.clarity : ''} — ${formatCarats(l.available_mct)} available`
              }
              onChange={(id) => !lockedLotId && setLotId(id)}
              emptyMessage="No lots with available stock"
            />
          </div>

          {selectedLot && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-[10px] border border-border bg-surface-2 p-3 text-xs">
              <span className="text-text-muted">Shape / Size</span>
              <span className="text-right">{selectedLot.shape} / {selectedLot.size}</span>
              <span className="text-text-muted">Colour / Clarity</span>
              <span className="text-right">{selectedLot.colour ?? '—'} / {selectedLot.clarity ?? '—'}</span>
              <span className="text-text-muted">Available</span>
              <span className="text-right tabular">{formatCarats(selectedLot.available_mct)}</span>
              <span className="text-text-muted">Purchase rate</span>
              <span className="text-right tabular">₹{(selectedLot.purchase_rate_paise / 100).toFixed(2)}/ct</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="approval-buyer">Buyer</Label>
            <PartyPicker id="approval-buyer" diamondType={diamondType} role="BUYER" value={buyerId} onChange={setBuyerId} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="approval-date">Date Sent</Label>
              <DateInput id="approval-date" value={date} onChange={setDate} min={undefined} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="approval-carats">Carats Sent</Label>
              <CaratInput id="approval-carats" value={caratsMct} onChange={setCaratsMct} max={selectedLot?.available_mct} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="approval-asking-rate">Asking Rate/ct (optional)</Label>
            <MoneyInput id="approval-asking-rate" value={askingRatePaise} onChange={setAskingRatePaise} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="approval-notes">Notes</Label>
            <Input id="approval-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          {selectedLot && (
            <ImpactPreview
              rows={[
                { label: 'Available', before: formatCarats(availableBefore), after: formatCarats(availableAfter) },
                { label: 'On Approval', before: formatCarats(0), after: formatCarats(sentNow) }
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
