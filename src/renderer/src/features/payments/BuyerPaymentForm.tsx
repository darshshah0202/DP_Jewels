import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Check, ChevronsUpDown } from 'lucide-react'
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../../components/ui/sheet'
import { Button } from '../../components/ui/button'
import { Label } from '../../components/ui/label'
import { Input } from '../../components/ui/input'
import { DateInput } from '../../components/DateInput'
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '../../components/ui/command'
import { todayIso } from '../../lib/dates'
import { unwrap, ApiCallError } from '../../lib/api'
import { formatCarats, formatINR } from '@shared/format'
import { cn } from '../../lib/utils'
import type { OutstandingSource } from '@shared/types'

export type BuyerPaymentScope = 'NATURAL' | 'LAB_GROWN' | 'TRADING'

interface BuyerPaymentFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  scope?: BuyerPaymentScope
}

function groupLabel(source: OutstandingSource): string {
  if (source.kind === 'INSPECTION') return 'Trading inspections'
  return source.diamond_type === 'NATURAL' ? 'Natural approvals' : 'Lab Grown approvals'
}

function matchesScope(source: OutstandingSource, scope?: BuyerPaymentScope): boolean {
  if (!scope) return true
  if (scope === 'TRADING') return source.kind === 'INSPECTION'
  return source.kind === 'APPROVAL' && source.diamond_type === scope
}

export function BuyerPaymentForm({ open, onOpenChange, scope }: BuyerPaymentFormProps): React.JSX.Element {
  const queryClient = useQueryClient()
  const [pickerOpen, setPickerOpen] = useState(false)
  const [sourceKey, setSourceKey] = useState<string | null>(null)
  const [paymentDate, setPaymentDate] = useState(todayIso())
  const [notes, setNotes] = useState('')

  const sourcesQuery = useQuery({
    queryKey: ['buyer-payment-sources'],
    queryFn: () => unwrap(window.api.buyerPayments.listOutstanding()),
    enabled: open
  })

  const sources = useMemo(
    () => (sourcesQuery.data ?? []).filter((s) => matchesScope(s, scope)),
    [sourcesQuery.data, scope]
  )
  const grouped = useMemo(() => {
    const groups = new Map<string, OutstandingSource[]>()
    for (const s of sources) {
      const key = groupLabel(s)
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(s)
    }
    return groups
  }, [sources])

  const selected = sources.find((s) => `${s.kind}:${s.id}` === sourceKey) ?? null

  useEffect(() => {
    if (open) {
      setSourceKey(null)
      setPaymentDate(todayIso())
      setNotes('')
    }
  }, [open, scope])

  const mutation = useMutation({
    mutationFn: () =>
      unwrap(
        window.api.buyerPayments.create({
          approval_id: selected!.kind === 'APPROVAL' ? selected!.id : undefined,
          inspection_id: selected!.kind === 'INSPECTION' ? selected!.id : undefined,
          payment_date: paymentDate,
          notes: notes || undefined
        })
      ),
    onSuccess: (payment) => {
      queryClient.invalidateQueries({ queryKey: ['approvals'] })
      queryClient.invalidateQueries({ queryKey: ['inspections'] })
      queryClient.invalidateQueries({ queryKey: ['buyer-payment-sources'] })
      queryClient.invalidateQueries({ queryKey: ['batches'] })
      queryClient.invalidateQueries({ queryKey: ['batch'] })
      queryClient.invalidateQueries({ queryKey: ['lots'] })
      queryClient.invalidateQueries({ queryKey: ['lot'] })
      toast.success(`Received ${formatINR(payment.amount_paise)}`)
      onOpenChange(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not record payment')
  })

  const canSave = selected && paymentDate

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent widthClassName="w-[520px]">
        <SheetHeader>
          <SheetTitle>Buyer Payment</SheetTitle>
          <SheetDescription>Records the full amount the buyer owes.</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-5">
          <div className="space-y-1.5">
            <Label>Source</Label>
            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    'flex h-9 w-full items-center justify-between rounded-[8px] border border-border bg-surface px-3 text-sm',
                    !selected && 'text-text-muted'
                  )}
                >
                  <span className="truncate">
                    {selected ? `${selected.ref_no} · ${selected.buyer_name} — ${formatINR(selected.outstanding_paise)}` : 'Select…'}
                  </span>
                  <ChevronsUpDown size={14} className="shrink-0 text-text-muted" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
                <Command>
                  <CommandInput placeholder="Search…" />
                  <CommandList>
                    <CommandEmpty>
                      <span className="block px-3 py-2 text-sm text-text-muted">Nothing outstanding right now</span>
                    </CommandEmpty>
                    {[...grouped.entries()].map(([label, items]) => (
                      <CommandGroup key={label} heading={label}>
                        {items.map((item) => {
                          const key = `${item.kind}:${item.id}`
                          return (
                            <CommandItem
                              key={key}
                              value={`${item.ref_no} ${item.buyer_name}`}
                              onSelect={() => {
                                setSourceKey(key)
                                setPickerOpen(false)
                              }}
                            >
                              <Check size={14} className={cn('mr-2 shrink-0', sourceKey === key ? 'opacity-100' : 'opacity-0')} />
                              <span className="truncate">
                                {item.ref_no} · {item.secondary_ref_no} · {item.buyer_name} — {formatINR(item.outstanding_paise)}
                              </span>
                            </CommandItem>
                          )
                        })}
                      </CommandGroup>
                    ))}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>

          {selected && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-[10px] border border-border bg-surface-2 p-3 text-xs">
              <span className="text-text-muted">Buyer</span>
              <span className="text-right">{selected.buyer_name}</span>
              <span className="text-text-muted">Reference</span>
              <span className="text-right">{selected.ref_no} · {selected.secondary_ref_no}</span>
              <span className="text-text-muted">Approved</span>
              <span className="text-right tabular">{formatCarats(selected.approved_mct)}</span>
              <span className="text-text-muted">Receivable</span>
              <span className="text-right tabular">{formatINR(selected.receivable_paise)}</span>
              <span className="text-text-muted">Already received</span>
              <span className="text-right tabular">{formatINR(selected.received_paise)}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Amount</Label>
            <div className="flex h-9 items-center rounded-[8px] border border-dashed border-accent/40 bg-accent/5 px-3 text-sm font-medium tabular text-accent">
              {selected ? formatINR(selected.outstanding_paise) : '—'}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="bp-date">Payment Date</Label>
            <DateInput id="bp-date" value={paymentDate} onChange={setPaymentDate} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="bp-notes">Notes</Label>
            <Input id="bp-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </SheetBody>
        <SheetFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!canSave || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? 'Recording…' : 'Record payment'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
