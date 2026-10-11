import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'
import { Check, ChevronsUpDown, Plus } from 'lucide-react'
import { cn } from '../lib/utils'
import { unwrap } from '../lib/api'
import type { MasterCategory } from '@shared/types'

interface CreatableComboboxProps {
  category: MasterCategory
  value: string
  onChange: (value: string) => void
  placeholder?: string
  id?: string
}

export function CreatableCombobox({
  category,
  value,
  onChange,
  placeholder,
  id
}: CreatableComboboxProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const optionsQuery = useQuery({
    queryKey: ['masters', category],
    queryFn: () => unwrap(window.api.masters.list({ category }))
  })

  const options = useMemo(
    () => (optionsQuery.data ?? []).filter((o) => o.is_active),
    [optionsQuery.data]
  )

  const trimmedQuery = query.trim()
  const hasExactMatch = options.some((o) => o.value.toLowerCase() === trimmedQuery.toLowerCase())

  function select(next: string): void {
    onChange(next)
    setQuery('')
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          className={cn(
            'flex h-9 w-full items-center justify-between rounded-[8px] border border-border bg-surface px-3 text-sm',
            'focus:outline-none focus:ring-2 focus:ring-accent/40',
            !value && 'text-text-muted'
          )}
        >
          <span className="truncate">{value || placeholder || 'Select…'}</span>
          <ChevronsUpDown size={14} className="shrink-0 text-text-muted" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
        <Command>
          <CommandInput placeholder="Type to search or add…" value={query} onValueChange={setQuery} />
          <CommandList>
            <CommandEmpty>
              <span className="px-3 py-2 text-sm text-text-muted">No options yet</span>
            </CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem key={option.id} value={option.value} onSelect={() => select(option.value)}>
                  <Check
                    size={14}
                    className={cn(
                      'mr-2',
                      value.toLowerCase() === option.value.toLowerCase() ? 'opacity-100' : 'opacity-0'
                    )}
                  />
                  {option.value}
                </CommandItem>
              ))}
              {trimmedQuery && !hasExactMatch && (
                <CommandItem value={trimmedQuery} onSelect={() => select(trimmedQuery)}>
                  <Plus size={14} className="mr-2 text-accent" />
                  Add "{trimmedQuery}"
                </CommandItem>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
