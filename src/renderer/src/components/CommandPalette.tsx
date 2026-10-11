import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeftRight,
  FlaskConical,
  Gem,
  LayoutDashboard,
  List,
  Settings as SettingsIcon,
  Users
} from 'lucide-react'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command'
import { unwrap } from '../lib/api'
import { formatCarats } from '@shared/format'
import type { PageId } from '../lib/nav'

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onNavigate: (page: PageId) => void
}

const PAGE_RESULTS: { id: PageId; label: string; icon: typeof Gem }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'natural', label: 'Natural Diamonds', icon: Gem },
  { id: 'lab_grown', label: 'Lab Grown Diamonds', icon: FlaskConical },
  { id: 'trading', label: 'Trading', icon: ArrowLeftRight },
  { id: 'transactions', label: 'All Transactions', icon: List },
  { id: 'parties', label: 'Parties', icon: Users },
  { id: 'settings', label: 'Settings', icon: SettingsIcon }
]

export function CommandPalette({ open, onOpenChange, onNavigate }: CommandPaletteProps): React.JSX.Element {
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (!open) setQuery('')
  }, [open])

  const lotsQuery = useQuery({
    queryKey: ['palette-lots'],
    queryFn: () => unwrap(window.api.lots.list({ diamond_type: 'NATURAL' })),
    enabled: open
  })
  const labLotsQuery = useQuery({
    queryKey: ['palette-lab-lots'],
    queryFn: () => unwrap(window.api.lots.list({ diamond_type: 'LAB_GROWN' })),
    enabled: open
  })
  const batchesQuery = useQuery({
    queryKey: ['palette-batches'],
    queryFn: () => unwrap(window.api.batches.list({})),
    enabled: open
  })
  const partiesQuery = useQuery({
    queryKey: ['palette-parties'],
    queryFn: () => unwrap(window.api.parties.list({ showInactive: true })),
    enabled: open
  })

  const allLots = [...(lotsQuery.data ?? []), ...(labLotsQuery.data ?? [])]
  const batches = batchesQuery.data ?? []
  const parties = partiesQuery.data ?? []

  function go(page: PageId): void {
    onNavigate(page)
    onOpenChange(false)
  }

  if (!open) return <></>

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/40 pt-[12vh]" onClick={() => onOpenChange(false)}>
      <div
        className="anim-dialog w-full max-w-lg overflow-hidden rounded-[12px] border border-border bg-surface shadow-[var(--shadow-card)]"
        onClick={(e) => e.stopPropagation()}
      >
        <Command shouldFilter={true}>
          <CommandInput placeholder="Search or jump…" value={query} onValueChange={setQuery} autoFocus />
          <CommandList className="max-h-96">
            <CommandEmpty>
              <span className="block px-3 py-6 text-center text-sm text-text-muted">No results</span>
            </CommandEmpty>

            <CommandGroup heading="Pages">
              {PAGE_RESULTS.map((p) => (
                <CommandItem key={p.id} value={p.label} onSelect={() => go(p.id)}>
                  <p.icon size={14} className="mr-2 text-text-muted" />
                  {p.label}
                </CommandItem>
              ))}
            </CommandGroup>

            {allLots.length > 0 && (
              <CommandGroup heading="Lots">
                {allLots.slice(0, 50).map((lot) => (
                  <CommandItem
                    key={lot.id}
                    value={`${lot.lot_no} ${lot.supplier_name} ${lot.shape}`}
                    onSelect={() => go(lot.diamond_type === 'NATURAL' ? 'natural' : 'lab_grown')}
                  >
                    <Gem size={14} className="mr-2 text-text-muted" />
                    {lot.lot_no} <span className="ml-2 text-xs text-text-muted">{lot.supplier_name} · {formatCarats(lot.carats_mct)}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {batches.length > 0 && (
              <CommandGroup heading="Trading batches">
                {batches.slice(0, 50).map((batch) => (
                  <CommandItem
                    key={batch.id}
                    value={`${batch.batch_no} ${batch.supplier_name} ${batch.shape}`}
                    onSelect={() => go('trading')}
                  >
                    <ArrowLeftRight size={14} className="mr-2 text-text-muted" />
                    {batch.batch_no} <span className="ml-2 text-xs text-text-muted">{batch.supplier_name} · {formatCarats(batch.total_mct)}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {parties.length > 0 && (
              <CommandGroup heading="Parties">
                {parties.slice(0, 50).map((party) => (
                  <CommandItem key={party.id} value={party.name} onSelect={() => go('parties')}>
                    <Users size={14} className="mr-2 text-text-muted" />
                    {party.name} <span className="ml-2 text-xs text-text-muted">{party.role.toLowerCase()}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </div>
    </div>
  )
}
