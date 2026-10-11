import type { ReactNode } from 'react'
import { formatDate } from '@shared/format'

export interface TimelineEvent {
  id: string
  date: string
  title: string
  description?: string
  amountLabel?: string
  voided?: boolean
  actions?: ReactNode
}

export function Timeline({ events }: { events: TimelineEvent[] }): React.JSX.Element {
  if (events.length === 0) {
    return <p className="text-sm text-text-muted">No activity yet.</p>
  }

  return (
    <ol className="space-y-0">
      {events.map((event, index) => (
        <li key={event.id} className="relative flex gap-3 pb-5 pl-1 last:pb-0">
          {index !== events.length - 1 && (
            <span className="absolute left-[7px] top-4 h-full w-px bg-border" aria-hidden />
          )}
          <span
            className={
              'relative z-10 mt-1.5 h-[9px] w-[9px] shrink-0 rounded-full border-2 border-surface ' +
              (event.voided ? 'bg-text-muted' : 'bg-accent')
            }
          />
          <div className="flex-1 pb-1">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className={'text-sm font-medium ' + (event.voided ? 'text-text-muted line-through' : '')}>
                  {event.title}
                </p>
                <p className="text-xs text-text-muted">{formatDate(event.date)}</p>
                {event.description && <p className="mt-0.5 text-xs text-text-muted">{event.description}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {event.amountLabel && <span className="text-xs font-medium tabular">{event.amountLabel}</span>}
                {event.actions}
              </div>
            </div>
          </div>
        </li>
      ))}
    </ol>
  )
}
