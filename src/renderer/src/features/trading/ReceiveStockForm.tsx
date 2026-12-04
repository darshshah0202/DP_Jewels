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
import { CreatableCombobox } from '../../components/CreatableCombobox'
import { PartyPicker } from '../../components/PartyPicker'
import { RemarkSelect, EMPTY_REMARK, type RemarkValue } from '../../components/RemarkSelect'
import { todayIso } from '../../lib/dates'
import { unwrap, ApiCallError } from '../../lib/api'
import { showUndoToast } from '../../lib/undoToast'
import { formatINR } from '@shared/format'
import { amount } from '@shared/units'
import type { DiamondType } from '@shared/types'

export function ReceiveStockForm({
  open,
  onOpenChange,
  defaultDiamondType
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultDiamondType?: DiamondType
}): React.JSX.Element {
  const queryClient = useQueryClient()
  const [diamondType, setDiamondType] = useState<DiamondType>(defaultDiamondType ?? 'NATURAL')
  const [supplierId, setSupplierId] = useState<number | null>(null)
  const [shape, setShape] = useState('')
  const [size, setSize] = useState('')
  const [colour, setColour] = useState('')
  const [clarity, setClarity] = useState('')
  const [totalMct, setTotalMct] = useState<number | null>(null)
  const [date, setDate] = useState(todayIso())
  const [ratePaise, setRatePaise] = useState<number | null>(null)
  const [remark, setRemark] = useState<RemarkValue>(EMPTY_REMARK)
  const [invoiceNo, setInvoiceNo] = useState('')

  useEffect(() => {
    if (open) {
      setDiamondType(defaultDiamondType ?? 'NATURAL')
      setSupplierId(null)
      setShape('')
      setSize('')
      setColour('')
      setClarity('')
      setTotalMct(null)
      setDate(todayIso())
      setRatePaise(null)
      setRemark(EMPTY_REMARK)
      setInvoiceNo('')
    }
  }, [open, defaultDiamondType])

  const previewQuery = useQuery({
    queryKey: ['batches-preview-no', date],
    queryFn: () => unwrap(window.api.batches.previewNo({ date_received: date })),
    enabled: open && !!date
  })

  const estimate = totalMct && ratePaise ? amount(totalMct, ratePaise) : 0

  const mutation = useMutation({
    mutationFn: () =>
      unwrap(
        window.api.batches.create({
          diamond_type: diamondType,
          supplier_id: supplierId!,
          shape,
          size,
          colour: colour || undefined,
          clarity: clarity || undefined,
          total_mct: totalMct!,
          supplier_rate_paise: ratePaise!,
          date_received: date,
          invoice_no: invoiceNo.trim() || undefined,
          remarks: remark.text.trim() || undefined,
          save_remark_to_list: remark.saveToList
        })
      ),
    onSuccess: (batch) => {
      queryClient.invalidateQueries({ queryKey: ['batches'] })
      queryClient.invalidateQueries({ queryKey: ['batch'] })
      queryClient.invalidateQueries({ queryKey: ['masters'] })
      showUndoToast(`Saved · ${batch.batch_no}`, async () => {
        await unwrap(window.api.batches.void({ id: batch.id, reason: 'Undo' }))
        queryClient.invalidateQueries({ queryKey: ['batches'] })
      queryClient.invalidateQueries({ queryKey: ['batch'] })
        toast.message(`${batch.batch_no} undone`)
      })
      onOpenChange(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not receive stock')
  })

  const canSave = supplierId && shape && size && totalMct && ratePaise && date

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent widthClassName="w-[520px]">
        <SheetHeader>
          <SheetTitle>Receive Stock</SheetTitle>
          <SheetDescription>{previewQuery.data && `Will be saved as ${previewQuery.data}`}</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-5">
          <div className="space-y-1.5">
            <Label>Diamond Type</Label>
            <div className="flex gap-1 rounded-lg border border-border bg-surface-2 p-1">
              {(['NATURAL', 'LAB_GROWN'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setDiamondType(t)
                    setSupplierId(null)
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

          <div className="space-y-1.5">
            <Label htmlFor="receive-supplier">Supplier</Label>
            <PartyPicker id="receive-supplier" diamondType={diamondType} role="SUPPLIER" value={supplierId} onChange={setSupplierId} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Shape</Label>
              <CreatableCombobox category="SHAPE" value={shape} onChange={setShape} />
            </div>
            <div className="space-y-1.5">
              <Label>Size</Label>
              <CreatableCombobox category="SIZE" value={size} onChange={setSize} />
            </div>
            <div className="space-y-1.5">
              <Label>Colour</Label>
              <CreatableCombobox category="COLOUR" value={colour} onChange={setColour} />
            </div>
            <div className="space-y-1.5">
              <Label>Clarity</Label>
              <CreatableCombobox category="CLARITY" value={clarity} onChange={setClarity} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="receive-carats">Total Carats</Label>
            <CaratInput id="receive-carats" value={totalMct} onChange={setTotalMct} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="receive-rate">Supplier Rate/ct</Label>
              <MoneyInput id="receive-rate" value={ratePaise} onChange={setRatePaise} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="receive-date">Date Received</Label>
              <DateInput id="receive-date" value={date} onChange={setDate} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Supplier Amount (estimate)</Label>
            <div className="flex h-9 items-center rounded-[8px] border border-dashed border-accent/40 bg-accent/5 px-3 text-sm font-medium tabular text-accent">
              {formatINR(estimate)}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="receive-invoice">Supplier Invoice No (optional)</Label>
            <Input id="receive-invoice" value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="receive-remarks">Remarks (optional)</Label>
            <RemarkSelect id="receive-remarks" value={remark} onChange={setRemark} />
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
