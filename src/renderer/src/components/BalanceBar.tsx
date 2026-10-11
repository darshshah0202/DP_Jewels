import { useState } from 'react'
import { formatCarats } from '@shared/format'
import { cn } from '../lib/utils'

export interface BalanceBarSegment {
  label: string
  mct: number
  colorVar: string // e.g. 'var(--accent)'
}

export function BalanceBar({ segments }: { segments: BalanceBarSegment[] }): React.JSX.Element {
  const [hovered, setHovered] = useState<number | null>(null)
  const total = segments.reduce((sum, s) => sum + s.mct, 0)
  const visible = segments.filter((s) => s.mct > 0)

  return (
    <div className="space-y-1.5">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
        {total === 0 ? (
          <div className="h-full w-full bg-surface-2" />
        ) : (
          visible.map((segment, i) => (
            <div
              key={segment.label}
              style={{ width: `${(segment.mct / total) * 100}%`, backgroundColor: segment.colorVar }}
              className={cn('h-full transition-opacity', hovered !== null && hovered !== i && 'opacity-40')}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              title={`${segment.label}: ${formatCarats(segment.mct)}`}
            />
          ))
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {segments.map((segment) => (
          <div key={segment.label} className="flex items-center gap-1.5 text-xs text-text-muted">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: segment.colorVar }} />
            {segment.label}: <span className="tabular text-text">{formatCarats(segment.mct)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
