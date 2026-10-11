import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle, SheetDescription } from '../../components/ui/sheet'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { unwrap, ApiCallError } from '../../lib/api'
import type { DiamondType, Party, PartyRole } from '@shared/types'

interface PartyFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  diamondType: DiamondType
  party: Party | null
  defaultName?: string
}

const ROLE_OPTIONS: { value: PartyRole; label: string }[] = [
  { value: 'SUPPLIER', label: 'Supplier' },
  { value: 'BUYER', label: 'Buyer' },
  { value: 'BOTH', label: 'Both' }
]

export function PartyForm({ open, onOpenChange, diamondType, party, defaultName }: PartyFormProps): React.JSX.Element {
  const queryClient = useQueryClient()
  const isEdit = party !== null

  const [name, setName] = useState('')
  const [role, setRole] = useState<PartyRole>('SUPPLIER')
  const [phone, setPhone] = useState('')

  useEffect(() => {
    if (open) {
      setName(party?.name ?? defaultName ?? '')
      setRole(party?.role ?? 'SUPPLIER')
      setPhone(party?.phone ?? '')
    }
  }, [open, party, defaultName])

  const mutation = useMutation({
    mutationFn: () =>
      isEdit
        ? unwrap(window.api.parties.update({ id: party!.id, name, role, phone }))
        : unwrap(window.api.parties.create({ diamond_type: diamondType, name, role, phone })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['parties'] })
      toast.success(isEdit ? 'Party updated' : 'Party added')
      onOpenChange(false)
    },
    onError: (error) => {
      toast.error(error instanceof ApiCallError ? error.message : 'Could not save party')
    }
  })

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent widthClassName="w-[480px]">
        <SheetHeader>
          <SheetTitle>{isEdit ? `Edit ${party!.name}` : 'Add party'}</SheetTitle>
          <SheetDescription>{diamondType === 'NATURAL' ? 'Natural Diamonds' : 'Lab Grown Diamonds'}</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="party-name">Name</Label>
            <Input id="party-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label>Role</Label>
            <div className="flex gap-1 rounded-lg border border-border bg-surface-2 p-1">
              {ROLE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRole(opt.value)}
                  className={
                    'flex-1 rounded-md py-1.5 text-sm font-medium transition-colors ' +
                    (role === opt.value ? 'bg-surface text-accent shadow-sm' : 'text-text-muted hover:text-text')
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="party-phone">Phone (optional)</Label>
            <Input id="party-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        </SheetBody>
        <SheetFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!name.trim() || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? 'Saving…' : 'Save'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
