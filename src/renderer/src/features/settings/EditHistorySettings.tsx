import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { StatusChip, type ChipTone } from '../../components/StatusChip'
import { unwrap } from '../../lib/api'
import { formatDate } from '@shared/format'
import type { AuditAction, AuditLogEntry } from '@shared/types'

const ACTION_TONE: Record<AuditAction, ChipTone> = {
  CREATE: 'success',
  UPDATE: 'info',
  VOID: 'danger'
}

const HIDDEN_FIELDS = new Set(['id', 'created_at', 'updated_at', 'balances'])

function diffFields(before: unknown, after: unknown): { key: string; before: string; after: string }[] {
  const b = (before ?? {}) as Record<string, unknown>
  const a = (after ?? {}) as Record<string, unknown>
  const keys = new Set([...Object.keys(b), ...Object.keys(a)])
  const rows: { key: string; before: string; after: string }[] = []
  for (const key of keys) {
    if (HIDDEN_FIELDS.has(key)) continue
    const bv = JSON.stringify(b[key] ?? null)
    const av = JSON.stringify(a[key] ?? null)
    if (bv !== av) rows.push({ key, before: bv, after: av })
  }
  return rows
}

function AuditRow({ entry }: { entry: AuditLogEntry }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const before = entry.before_json ? JSON.parse(entry.before_json) : null
  const after = entry.after_json ? JSON.parse(entry.after_json) : null
  const changes = diffFields(before, after)

  return (
    <div className="border-b border-border last:border-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-surface-2"
      >
        {changes.length > 0 ? (
          open ? <ChevronDown size={14} className="text-text-muted" /> : <ChevronRight size={14} className="text-text-muted" />
        ) : (
          <span className="w-[14px]" />
        )}
        <span className="w-36 shrink-0 text-xs text-text-muted">{formatDate(entry.at.slice(0, 10))}</span>
        <StatusChip label={entry.action} tone={ACTION_TONE[entry.action]} />
        <span className="font-medium">{entry.entity_label}</span>
        <span className="text-xs text-text-muted">{entry.entity.replace(/_/g, ' ')}</span>
      </button>
      {open && changes.length > 0 && (
        <div className="bg-surface-2 px-3 py-2 pl-10">
          <table className="w-full text-xs">
            <tbody>
              {changes.map((c) => (
                <tr key={c.key}>
                  <td className="py-0.5 pr-3 font-medium text-text-muted">{c.key}</td>
                  <td className="py-0.5 pr-3 tabular text-text-muted line-through">{c.before}</td>
                  <td className="py-0.5 tabular">{c.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function EditHistorySettings(): React.JSX.Element {
  const [page, setPage] = useState(1)
  const auditQuery = useQuery({
    queryKey: ['audit', page],
    queryFn: () => unwrap(window.api.audit.list({ page, pageSize: 50 }))
  })
  const rows = auditQuery.data?.rows ?? []
  const total = auditQuery.data?.total ?? 0

  return (
    <div className="max-w-3xl space-y-4">
      <h3 className="text-base font-semibold">Edit History</h3>
      <p className="text-sm text-text-muted">Every create, edit and void is logged here. Click a row to see what changed.</p>
      <div className="rounded-xl border border-border">
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-text-muted">No activity yet.</p>
        ) : (
          rows.map((entry) => <AuditRow key={entry.id} entry={entry} />)
        )}
      </div>
      {total > 50 && (
        <div className="flex justify-end gap-2 text-xs">
          <button
            type="button"
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded px-2 py-1 text-text-muted hover:bg-surface-2 disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page * 50 >= total}
            onClick={() => setPage((p) => p + 1)}
            className="rounded px-2 py-1 text-text-muted hover:bg-surface-2 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  )
}
