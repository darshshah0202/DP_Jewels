import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronsUpDown, Plus, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { cn } from '../lib/utils'
import { unwrap, ApiCallError } from '../lib/api'
import type { DiamondType, PartyRole } from '@shared/types'

interface PartyPickerProps {
  diamondType: DiamondType
  role: 'SUPPLIER' | 'BUYER'
  value: number | null
  onChange: (partyId: number, partyName: string) => void
  id?: string
}

export function PartyPicker({ diamondType, role, value, onChange, id }: PartyPickerProps): React.JSX.Element {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [addingName, setAddingName] = useState<string | null>(null)
  const [newPhone, setNewPhone] = useState('')

  const partiesQuery = useQuery({
    queryKey: ['parties', diamondType, role],
    queryFn: () => unwrap(window.api.parties.list({ diamond_type: diamondType, role: role as PartyRole }))
  })

  const parties = partiesQuery.data ?? []
  const selected = useMemo(() => parties.find((p) => p.id === value) ?? null, [parties, value])

  const createMutation = useMutation({
    mutationFn: (input: { name: string; phone?: string }) =>
      unwrap(
        window.api.parties.create({
          diamond_type: diamondType,
          name: input.name,
          role: role as PartyRole,
          phone: input.phone
        })
      ),
    onSuccess: (party) => {
      queryClient.invalidateQueries({ queryKey: ['parties', diamondType] })
      onChange(party.id, party.name)
      setAddingName(null)
      setNewPhone('')
      setQuery('')
      setOpen(false)
      toast.success(`Added ${party.name}`)
    },
    onError: (error) => {
      toast.error(error instanceof ApiCallError ? error.message : 'Could not add party')
    }
  })

  function startAdd(name: string): void {
    setAddingName(name)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setAddingName(null)
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          className={cn(
            'flex h-9 w-full items-center justify-between rounded-[8px] border border-border bg-surface px-3 text-sm',
            'focus:outline-none focus:ring-2 focus:ring-accent/40',
            !selected && 'text-text-muted'
          )}
        >
          <span className="truncate">{selected ? selected.name : `Select ${role === 'SUPPLIER' ? 'supplier' : 'buyer'}…`}</span>
          <ChevronsUpDown size={14} className="shrink-0 text-text-muted" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
        {addingName !== null ? (
          <div className="space-y-3 p-3">
            <div className="flex items-center gap-2 text-sm font-medium">
              <UserPlus size={14} />
              Add party
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-party-name">Name</Label>
              <Input
                id="new-party-name"
                value={addingName}
                onChange={(e) => setAddingName(e.target.value)}
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-party-phone">Phone (optional)</Label>
              <Input id="new-party-phone" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" className="flex-1" onClick={() => setAddingName(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                className="flex-1"
                disabled={!addingName.trim() || createMutation.isPending}
                onClick={() => createMutation.mutate({ name: addingName.trim(), phone: newPhone.trim() })}
              >
                Save
              </Button>
            </div>
          </div>
        ) : (
          <Command>
            <CommandInput placeholder="Search parties…" value={query} onValueChange={setQuery} />
            <CommandList>
              <CommandEmpty>
                <button
                  type="button"
                  onClick={() => startAdd(query.trim())}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-accent hover:bg-surface-2"
                >
                  <Plus size={14} />
                  Add party{query.trim() ? ` "${query.trim()}"` : ''}
                </button>
              </CommandEmpty>
              <CommandGroup>
                {parties.map((party) => (
                  <CommandItem
                    key={party.id}
                    value={party.name}
                    onSelect={() => {
                      onChange(party.id, party.name)
                      setOpen(false)
                    }}
                  >
                    <Check size={14} className={cn('mr-2', party.id === value ? 'opacity-100' : 'opacity-0')} />
                    {party.name}
                  </CommandItem>
                ))}
              </CommandGroup>
              <div className="border-t border-border p-1">
                <button
                  type="button"
                  onClick={() => startAdd(query.trim())}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-accent hover:bg-surface-2"
                >
                  <Plus size={14} />
                  Add party
                </button>
              </div>
            </CommandList>
          </Command>
        )}
      </PopoverContent>
    </Popover>
  )
}
