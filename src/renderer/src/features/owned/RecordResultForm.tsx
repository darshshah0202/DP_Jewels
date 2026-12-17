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
import type { ApprovalWithBalances, DiamondType } from '@shared/types'

interface RecordResultFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  diamondType: DiamondType
  lockedApprovalId?: number
}

export function RecordResultForm({ open, onOpenChange, diamondType, lockedApprovalId }: RecordResultFormProps): React.JSX.Element {
  const queryClient = useQueryClient()
  const [approvalId, setApprovalId] = useState<number | null>(lockedApprovalId ?? null)
  const [resultDate, setResultDate] = useState(todayIso())
  const [approvedMct, setApprovedMct] = useState<number | null>(null)
  const [returnedMct, setReturnedMct] = useState<number | null>(null)
  // Returned follows "remaining − approved" until the user types in it themselves.
  const [returnedTouched, setReturnedTouched] = useState(false)
  const [finalRatePaise, setFinalRatePaise] = useState<number | null>(null)
  const [notes, setNotes] = useState('')

  const approvalsQuery = useQuery({
    queryKey: ['approvals-open', diamondType],
    queryFn: () => unwrap(window.api.approvals.listOpen({ diamondType })),
    enabled: open
  })

  const approvals = approvalsQuery.data ?? []
  const selected = approvals.find((a) => a.id === approvalId) ?? null

  useEffect(() => {
    if (open) {
      setApprovalId(lockedApprovalId ?? null)
      setResultDate(todayIso())
      setApprovedMct(null)
      setReturnedMct(null)
      setReturnedTouched(false)
      setFinalRatePaise(null)
      setNotes('')
    }
  }, [open, lockedApprovalId])

  const approvedAmount = approvedMct && finalRatePaise ? amount(approvedMct, finalRatePaise) : 0
  const total = (approvedMct ?? 0) + (returnedMct ?? 0)
  const remaining = selected?.balances.remaining ?? 0
  const exceedsRemaining = total > remaining
  const needsRate = (approvedMct ?? 0) > 0 && !finalRatePaise

  function handleApprovalChange(id: number): void {
    if (lockedApprovalId) return
    setApprovalId(id)
    if (returnedTouched) return
    const next = approvals.find((a) => a.id === id)
    setReturnedMct(approvedMct === null || !next ? null : Math.max(0, next.balances.remaining - approvedMct))
  }

  function handleApprovedChange(mct: number | null): void {
    setApprovedMct(mct)
    if (returnedTouched) return
    setReturnedMct(mct === null || !selected ? null : Math.max(0, remaining - mct))
  }

  function handleReturnedChange(mct: number | null): void {
    setReturnedMct(mct)
    setReturnedTouched(mct !== null)
  }

  const mutation = useMutation({
    mutationFn: () =>
      unwrap(
        window.api.approvalResults.create({
          approval_id: approvalId!,
          result_date: resultDate,
          approved_mct: approvedMct ?? 0,
          returned_mct: returnedMct ?? 0,
          final_rate_paise: finalRatePaise ?? 0,
          notes: notes || undefined
        })
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lots'] })
      queryClient.invalidateQueries({ queryKey: ['lot'] })
      queryClient.invalidateQueries({ queryKey: ['approvals'] })
      toast.success('Result recorded')
      onOpenChange(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not record result')
  })

  const canSave = approvalId && total > 0 && !exceedsRemaining && !needsRate && resultDate

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent widthClassName="w-[520px]">
        <SheetHeader>
          <SheetTitle>Record Result</SheetTitle>
          <SheetDescription>{diamondType === 'NATURAL' ? 'Natural Diamonds' : 'Lab Grown Diamonds'}</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-5">
          <div className="space-y-1.5">
            <Label>Approval</Label>
            <DocumentPicker<ApprovalWithBalances>
              items={approvals}
              value={approvalId}
              getId={(a) => a.id}
              getLabel={(a) => `${a.approval_no} · ${a.lot_no} · ${a.buyer_name} — ${formatCarats(a.balances.remaining)} remaining`}
              onChange={handleApprovalChange}
              emptyMessage="No open approvals"
            />
          </div>

          {selected && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-[10px] border border-border bg-surface-2 p-3 text-xs">
              <span className="text-text-muted">Buyer</span>
              <span className="text-right">{selected.buyer_name}</span>
              <span className="text-text-muted">Lot</span>
              <span className="text-right">{selected.lot_no}</span>
              <span className="text-text-muted">Sent</span>
              <span className="text-right tabular">{formatCarats(selected.carats_sent_mct)}</span>
              <span className="text-text-muted">Processed</span>
              <span className="text-right tabular">{formatCarats(selected.balances.approved + selected.balances.returned)}</span>
              <span className="text-text-muted">Remaining</span>
              <span className="text-right tabular">{formatCarats(selected.balances.remaining)}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="result-date">Result Date</Label>
            <DateInput id="result-date" value={resultDate} onChange={setResultDate} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="result-approved">Approved Carats</Label>
              <CaratInput id="result-approved" value={approvedMct} onChange={handleApprovedChange} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="result-returned">Returned / Rejected</Label>
              <CaratInput id="result-returned" value={returnedMct} onChange={handleReturnedChange} />
              <p className="text-[11px] text-text-muted">Goes back to available stock</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="result-rate">Final Rate/ct {(approvedMct ?? 0) > 0 && '(required)'}</Label>
            <MoneyInput id="result-rate" value={finalRatePaise} onChange={setFinalRatePaise} />
          </div>

          <div className="space-y-1.5">
            <Label>Approved amount</Label>
            <div className="flex h-9 items-center rounded-[8px] border border-dashed border-accent/40 bg-accent/5 px-3 text-sm font-medium tabular text-accent">
              {formatINR(approvedAmount)}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="result-notes">Notes</Label>
            <Input id="result-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          {exceedsRemaining && (
            <p className="text-xs text-danger">Approved + returned can't exceed the {formatCarats(remaining)} remaining.</p>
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
