import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../../components/ui/sheet'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { CaratInput } from '../../components/CaratInput'
import { MoneyInput } from '../../components/MoneyInput'
import { DateInput } from '../../components/DateInput'
import { CreatableCombobox } from '../../components/CreatableCombobox'
import { PartyPicker } from '../../components/PartyPicker'
import { RemarkSelect, EMPTY_REMARK, remarkFromStored, type RemarkValue } from '../../components/RemarkSelect'
import { todayIso } from '../../lib/dates'
import { unwrap, ApiCallError } from '../../lib/api'
import { showUndoToast } from '../../lib/undoToast'
import { formatINR } from '@shared/format'
import { amount } from '@shared/units'
import type { DiamondType, StockLotWithBalances } from '@shared/types'

interface AddStockFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  diamondType: DiamondType
  lot?: StockLotWithBalances | null
}

export function AddStockForm({ open, onOpenChange, diamondType, lot = null }: AddStockFormProps): React.JSX.Element {
  const queryClient = useQueryClient()
  const isEdit = lot !== null

  const [supplierId, setSupplierId] = useState<number | null>(null)
  const [shape, setShape] = useState('')
  const [size, setSize] = useState('')
  const [colour, setColour] = useState('')
  const [clarity, setClarity] = useState('')
  const [stoneType, setStoneType] = useState('')
  const [caratsMct, setCaratsMct] = useState<number | null>(null)
  const [pieces, setPieces] = useState('')
  const [date, setDate] = useState(todayIso())
  const [ratePaise, setRatePaise] = useState<number | null>(null)
  const [invoiceNo, setInvoiceNo] = useState('')
  const [remark, setRemark] = useState<RemarkValue>(EMPTY_REMARK)

  useEffect(() => {
    if (open) {
      setSupplierId(lot?.supplier_id ?? null)
      setShape(lot?.shape ?? '')
      setSize(lot?.size ?? '')
      setColour(lot?.colour ?? '')
      setClarity(lot?.clarity ?? '')
      setStoneType(lot?.stone_type ?? '')
      setCaratsMct(lot?.carats_mct ?? null)
      setPieces(lot?.pieces ? String(lot.pieces) : '')
      setDate(lot?.purchase_date ?? todayIso())
      setRatePaise(lot?.purchase_rate_paise ?? null)
      setInvoiceNo(lot?.invoice_no ?? '')
      setRemark(remarkFromStored(lot?.notes))
    }
  }, [open, lot])

  const previewQuery = useQuery({
    queryKey: ['lots-preview-no', diamondType, date],
    queryFn: () => unwrap(window.api.lots.previewNo({ diamond_type: diamondType, purchase_date: date })),
    enabled: open && !isEdit && !!date
  })

  const totalAmount = caratsMct && ratePaise ? amount(caratsMct, ratePaise) : 0

  const mutation = useMutation({
    mutationFn: () =>
      isEdit
        ? unwrap(
            window.api.lots.update({
              id: lot!.id,
              supplier_id: supplierId!,
              shape,
              size,
              colour: colour || undefined,
              clarity: clarity || undefined,
              stone_type: stoneType || undefined,
              carats_mct: caratsMct!,
              pieces: pieces ? Number(pieces) : undefined,
              purchase_rate_paise: ratePaise!,
              purchase_date: date,
              invoice_no: invoiceNo || undefined,
              notes: remark.text.trim(),
              save_remark_to_list: remark.saveToList
            })
          )
        : unwrap(
            window.api.lots.create({
              diamond_type: diamondType,
              supplier_id: supplierId!,
              shape,
              size,
              colour: colour || undefined,
              clarity: clarity || undefined,
              stone_type: stoneType || undefined,
              carats_mct: caratsMct!,
              pieces: pieces ? Number(pieces) : undefined,
              purchase_rate_paise: ratePaise!,
              purchase_date: date,
              invoice_no: invoiceNo || undefined,
              notes: remark.text.trim() || undefined,
              save_remark_to_list: remark.saveToList
            })
          ),
    onSuccess: (savedLot) => {
      queryClient.invalidateQueries({ queryKey: ['lots'] })
      queryClient.invalidateQueries({ queryKey: ['lot'] })
      queryClient.invalidateQueries({ queryKey: ['masters'] })
      if (isEdit) {
        toast.success(`${savedLot.lot_no} updated`)
      } else {
        showUndoToast(`Saved · ${savedLot.lot_no}`, async () => {
          await unwrap(window.api.lots.void({ id: savedLot.id, reason: 'Undo' }))
          queryClient.invalidateQueries({ queryKey: ['lots'] })
      queryClient.invalidateQueries({ queryKey: ['lot'] })
          toast.message(`${savedLot.lot_no} undone`)
        })
      }
      onOpenChange(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not save stock')
  })

  const canSave = supplierId && shape && size && caratsMct && ratePaise && date

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent widthClassName="w-[520px]">
        <SheetHeader>
          <SheetTitle>{isEdit ? `Edit ${lot!.lot_no}` : 'Add Stock'}</SheetTitle>
          <SheetDescription>
            {diamondType === 'NATURAL' ? 'Natural Diamonds' : 'Lab Grown Diamonds'}
            {!isEdit && previewQuery.data && ` · Will be saved as ${previewQuery.data}`}
          </SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-6">
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Stock details</h4>
            <div className="space-y-1.5">
              <Label htmlFor="add-stock-supplier">Supplier</Label>
              <PartyPicker
                id="add-stock-supplier"
                diamondType={diamondType}
                role="SUPPLIER"
                value={supplierId}
                onChange={(id) => setSupplierId(id)}
              />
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
              <div className="space-y-1.5 col-span-2">
                <Label>Type</Label>
                <CreatableCombobox category="STONE_TYPE" value={stoneType} onChange={setStoneType} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="add-stock-carats">Total Carats</Label>
                <CaratInput id="add-stock-carats" value={caratsMct} onChange={setCaratsMct} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="add-stock-pieces">Pieces (optional)</Label>
                <Input
                  id="add-stock-pieces"
                  inputMode="numeric"
                  value={pieces}
                  onChange={(e) => setPieces(e.target.value.replace(/\D/g, ''))}
                />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Purchase details</h4>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="add-stock-date">Date</Label>
                <DateInput id="add-stock-date" value={date} onChange={setDate} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="add-stock-rate">Rate per Carat</Label>
                <MoneyInput id="add-stock-rate" value={ratePaise} onChange={setRatePaise} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Total Amount</Label>
              <div className="flex h-9 items-center rounded-[8px] border border-dashed border-accent/40 bg-accent/5 px-3 text-sm font-medium tabular text-accent">
                {formatINR(totalAmount)}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="add-stock-invoice">Invoice No</Label>
              <Input id="add-stock-invoice" value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="add-stock-remarks">Remarks (optional)</Label>
              <RemarkSelect id="add-stock-remarks" value={remark} onChange={setRemark} />
            </div>
          </div>
        </SheetBody>
        <SheetFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!canSave || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Save'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
