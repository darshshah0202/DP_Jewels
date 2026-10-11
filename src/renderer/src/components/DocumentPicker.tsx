import { useState } from 'react'
import { Check, ChevronsUpDown } from 'lucide-react'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'
import { cn } from '../lib/utils'

interface DocumentPickerProps<T> {
  id?: string
  items: T[]
  value: number | null
  getId: (item: T) => number
  getLabel: (item: T) => string
  getSearchText?: (item: T) => string
  onChange: (id: number) => void
  placeholder?: string
  emptyMessage?: string
}

export function DocumentPicker<T>({
  id,
  items,
  value,
  getId,
  getLabel,
  getSearchText,
  onChange,
  placeholder = 'Select…',
  emptyMessage = 'Nothing eligible right now'
}: DocumentPickerProps<T>): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const selected = items.find((item) => getId(item) === value) ?? null

  return (
    <Popover open={open} onOpenChange={setOpen}>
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
          <span className="truncate">{selected ? getLabel(selected) : placeholder}</span>
          <ChevronsUpDown size={14} className="shrink-0 text-text-muted" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
        <Command>
          <CommandInput placeholder="Search…" />
          <CommandList>
            <CommandEmpty>
              <span className="block px-3 py-2 text-sm text-text-muted">{emptyMessage}</span>
            </CommandEmpty>
            <CommandGroup>
              {items.map((item) => {
                const itemId = getId(item)
                return (
                  <CommandItem
                    key={itemId}
                    value={getSearchText ? getSearchText(item) : getLabel(item)}
                    onSelect={() => {
                      onChange(itemId)
                      setOpen(false)
                    }}
                  >
                    <Check size={14} className={cn('mr-2 shrink-0', itemId === value ? 'opacity-100' : 'opacity-0')} />
                    <span className="truncate">{getLabel(item)}</span>
                  </CommandItem>
                )
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
