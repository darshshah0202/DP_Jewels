import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronsUpDown, PencilLine, Plus } from 'lucide-react'
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'
import { Input } from './ui/input'
import { cn } from '../lib/utils'
import { unwrap } from '../lib/api'

/**
 * Remark chosen in a stock form.
 * - `saveToList`: a new remark the user added; it joins the saved list when the form saves.
 * - `custom`: a one-off remark typed in the "Custom" box; stored on this record only.
 */
export interface RemarkValue {
  text: string
  saveToList: boolean
  custom: boolean
}

export const EMPTY_REMARK: RemarkValue = { text: '', saveToList: false, custom: false }

/** Builds the initial value for an existing record's stored remark text. */
export function remarkFromStored(text: string | null | undefined): RemarkValue {
  return { text: text ?? '', saveToList: false, custom: false }
}

const CUSTOM_ITEM = '__custom_remark__'
const NONE_ITEM = '__no_remark__'

export function RemarkSelect({
  value,
  onChange,
  id
}: {
  value: RemarkValue
  onChange: (value: RemarkValue) => void
  id?: string
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const optionsQuery = useQuery({
    queryKey: ['masters', 'REMARK'],
    queryFn: () => unwrap(window.api.masters.list({ category: 'REMARK' }))
  })
  const options = useMemo(() => (optionsQuery.data ?? []).filter((o) => o.is_active), [optionsQuery.data])
  const loaded = optionsQuery.isSuccess

  const text = value.text.trim()
  const inList = options.some((o) => o.value.toLowerCase() === text.toLowerCase())
  // A stored remark that isn't in the saved list (including every remark written
  // before this list existed) opens as "Custom" with its text pre-filled.
  const mode: 'none' | 'list' | 'new' | 'custom' = value.custom
    ? 'custom'
    : !text
      ? 'none'
      : value.saveToList
        ? 'new'
        : inList || !loaded
          ? 'list'
          : 'custom'

  const trimmedQuery = query.trim()
  // Filtering is done here (shouldFilter={false}) so the order stays fixed:
  // No remark, saved remarks, Add remark, Custom. cmdk's own scoring would reorder them.
  const visibleOptions = trimmedQuery
    ? options.filter((o) => o.value.toLowerCase().includes(trimmedQuery.toLowerCase()))
    : options
  const hasExactMatch = options.some((o) => o.value.toLowerCase() === trimmedQuery.toLowerCase())

  function pick(next: RemarkValue): void {
    onChange(next)
    setQuery('')
    setOpen(false)
  }

  const triggerLabel =
    mode === 'none' ? 'No remark' : mode === 'custom' ? 'Custom' : value.text

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            id={id}
            className={cn(
              'flex h-9 w-full items-center justify-between rounded-[8px] border border-border bg-surface px-3 text-sm',
              'focus:outline-none focus:ring-2 focus:ring-accent/40',
              mode === 'none' && 'text-text-muted'
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate">{triggerLabel}</span>
              {mode === 'new' && <span className="shrink-0 text-xs text-accent">new · saved to list</span>}
            </span>
            <ChevronsUpDown size={14} className="shrink-0 text-text-muted" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
          <Command shouldFilter={false}>
            <CommandInput placeholder="Type to search or add a remark…" value={query} onValueChange={setQuery} />
            <CommandList>
              <CommandGroup>
                {!trimmedQuery && (
                  <CommandItem value={NONE_ITEM} onSelect={() => pick(EMPTY_REMARK)} className="text-text-muted">
                    <Check size={14} className={cn('mr-2', mode === 'none' ? 'opacity-100' : 'opacity-0')} />
                    No remark
                  </CommandItem>
                )}
                {visibleOptions.map((option) => (
                  <CommandItem
                    key={option.id}
                    value={option.value}
                    onSelect={() => pick({ text: option.value, saveToList: false, custom: false })}
                  >
                    <Check
                      size={14}
                      className={cn(
                        'mr-2',
                        mode === 'list' && text.toLowerCase() === option.value.toLowerCase() ? 'opacity-100' : 'opacity-0'
                      )}
                    />
                    {option.value}
                  </CommandItem>
                ))}
                {trimmedQuery && !hasExactMatch && (
                  <CommandItem
                    value={`add:${trimmedQuery}`}
                    onSelect={() => pick({ text: trimmedQuery, saveToList: true, custom: false })}
                  >
                    <Plus size={14} className="mr-2 text-accent" />
                    Add remark "{trimmedQuery}"
                  </CommandItem>
                )}
                <CommandItem
                  value={CUSTOM_ITEM}
                  onSelect={() =>
                    // Keep the current text when switching to Custom so nothing typed is lost
                    pick({ text: mode === 'none' ? '' : value.text, saveToList: false, custom: true })
                  }
                  className="mt-1 border-t border-border pt-2"
                >
                  <PencilLine size={14} className="mr-2 text-text-muted" />
                  Custom…
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {mode === 'custom' && (
        <div className="space-y-1">
          <Input
            aria-label="Custom remark"
            placeholder="Type a remark for this item only"
            value={value.text}
            onChange={(e) => onChange({ text: e.target.value, saveToList: false, custom: true })}
            autoFocus={value.custom && !value.text}
          />
          <p className="text-xs text-text-muted">Saved on this item only — not added to the remarks list.</p>
        </div>
      )}
    </div>
  )
}
