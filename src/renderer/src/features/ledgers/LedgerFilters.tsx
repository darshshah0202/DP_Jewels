import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { DocumentPicker } from '../../components/DocumentPicker'
import { DateInput } from '../../components/DateInput'
import { StatusChip, type ChipTone } from '../../components/StatusChip'
import { unwrap } from '../../lib/api'
import type { LedgerModule, LedgerStatus, Party, PartyRole } from '@shared/types'

export const STATUS_LABEL: Record<LedgerStatus, string> = {
  PAID: 'Paid',
  PARTLY_PAID: 'Partly paid',
  UNPAID: 'Unpaid',
  NOTHING_DUE: 'Nothing due'
}
const STATUS_TONE: Record<LedgerStatus, ChipTone> = {
  PAID: 'success',
  PARTLY_PAID: 'warning',
  UNPAID: 'danger',
  NOTHING_DUE: 'muted'
}
export function LedgerStatusChip({ status }: { status: LedgerStatus }): React.JSX.Element {
  return <StatusChip label={STATUS_LABEL[status]} tone={STATUS_TONE[status]} />
}

export const MODULE_LABEL: Record<LedgerModule, string> = { NATURAL: 'Natural', LAB_GROWN: 'Lab Grown', TRADING: 'Trading' }
const MODULE_TONE: Record<LedgerModule, ChipTone> = { NATURAL: 'warning', LAB_GROWN: 'info', TRADING: 'accent' }
export function ModuleChip({ module }: { module: LedgerModule }): React.JSX.Element {
  return <StatusChip label={MODULE_LABEL[module]} tone={MODULE_TONE[module]} />
}

export type StatusFilter = 'ALL' | LedgerStatus

export function Segmented<T extends string>({
  value,
  options,
  onChange
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}): React.JSX.Element {
  return (
    <div className="flex gap-1 rounded-lg border border-border bg-surface-2 p-1">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={
            'whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors ' +
            (value === opt.value ? 'bg-surface text-accent shadow-sm' : 'text-text-muted hover:text-text')
          }
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

export const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'PAID', label: 'Paid' },
  { value: 'PARTLY_PAID', label: 'Partly paid' },
  { value: 'UNPAID', label: 'Unpaid' }
]

/** Searchable party dropdown across both diamond types, with an "All" reset. */
export function PartyFilter({
  value,
  onChange,
  role,
  placeholder
}: {
  value: number | null
  onChange: (id: number | null) => void
  role?: PartyRole
  placeholder: string
}): React.JSX.Element {
  const partiesQuery = useQuery({
    queryKey: ['parties', 'ledger-filter', role ?? 'ALL'],
    queryFn: () => unwrap(window.api.parties.list({ role, showInactive: true }))
  })
  const parties = partiesQuery.data ?? []
  return (
    <div className="flex w-72 items-center gap-1">
      <div className="flex-1">
        <DocumentPicker<Party>
          items={parties}
          value={value}
          getId={(p) => p.id}
          getLabel={(p) => `${p.name} · ${p.diamond_type === 'NATURAL' ? 'Natural' : 'Lab Grown'}`}
          getSearchText={(p) => p.name}
          onChange={onChange}
          placeholder={placeholder}
          emptyMessage="No parties"
        />
      </div>
      {value !== null && (
        <button type="button" onClick={() => onChange(null)} className="rounded p-1.5 text-text-muted hover:bg-surface-2 hover:text-text" aria-label="Clear party">
          <X size={14} />
        </button>
      )}
    </div>
  )
}

export function DateRangeFilter({
  from,
  to,
  onChange
}: {
  from: string | null
  to: string | null
  onChange: (from: string | null, to: string | null) => void
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-2 text-xs text-text-muted">
      <div className="w-36">
        <DateInput value={from} onChange={(v) => onChange(v || null, to)} />
      </div>
      <span>to</span>
      <div className="w-36">
        <DateInput value={to} onChange={(v) => onChange(from, v || null)} min={from ?? undefined} />
      </div>
      {(from || to) && (
        <button type="button" onClick={() => onChange(null, null)} className="rounded p-1.5 hover:bg-surface-2 hover:text-text" aria-label="Clear dates">
          <X size={14} />
        </button>
      )}
    </div>
  )
}

/** Totals row for DataTable's footer slot: one cell per visible column, by column id. */
export function TotalsFooter({ columnIds, values }: { columnIds: string[]; values: Record<string, React.ReactNode> }): React.JSX.Element {
  return (
    <tfoot>
      <tr className="h-10 border-t-2 border-border bg-surface-2/60 font-semibold">
        {columnIds.map((id, index) => (
          <td key={id} className="whitespace-nowrap px-3 py-2 tabular">
            {values[id] ?? (index === 0 ? 'Total' : '')}
          </td>
        ))}
      </tr>
    </tfoot>
  )
}
