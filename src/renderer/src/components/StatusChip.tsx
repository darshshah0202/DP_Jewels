import { cn } from '../lib/utils'

export type ChipTone = 'accent' | 'warning' | 'danger' | 'info' | 'success' | 'muted'

const TONE_CLASSES: Record<ChipTone, string> = {
  accent: 'bg-accent/10 text-accent',
  warning: 'bg-warning/15 text-warning',
  danger: 'bg-danger/15 text-danger',
  info: 'bg-info/15 text-info',
  success: 'bg-success/15 text-success',
  muted: 'bg-surface-2 text-text-muted'
}

export function StatusChip({ label, tone }: { label: string; tone: ChipTone }): React.JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
        TONE_CLASSES[tone]
      )}
    >
      {label}
    </span>
  )
}
