import type { LucideIcon } from 'lucide-react'
import { cn } from '../lib/utils'

interface KpiCardProps {
  label: string
  value: string
  unit?: string
  subtitle?: string
  icon?: LucideIcon
  tone?: 'accent' | 'natural' | 'lab' | 'trading' | 'success' | 'warning'
}

const TONE_CLASSES: Record<NonNullable<KpiCardProps['tone']>, string> = {
  accent: 'bg-accent/10 text-accent',
  natural: 'bg-natural/10 text-natural',
  lab: 'bg-lab/10 text-lab',
  trading: 'bg-trading/10 text-trading',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning'
}

export function KpiCard({ label, value, unit, subtitle, icon: Icon, tone = 'accent' }: KpiCardProps): React.JSX.Element {
  return (
    <div className="relative rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
      {Icon && (
        <div className={cn('absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full', TONE_CLASSES[tone])}>
          <Icon size={15} />
        </div>
      )}
      <p className="text-[11px] font-medium uppercase tracking-wide text-text-muted">{label}</p>
      <p className="mt-2 text-[26px] font-semibold leading-none tabular">
        {value}
        {unit && <span className="ml-1 text-sm font-normal text-text-muted">{unit}</span>}
      </p>
      {subtitle && <p className="mt-1.5 text-xs text-text-muted">{subtitle}</p>}
    </div>
  )
}
