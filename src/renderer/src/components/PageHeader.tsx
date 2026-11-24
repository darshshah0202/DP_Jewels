import type { ReactNode } from 'react'

interface PageHeaderProps {
  title: string
  subtitle?: string
  actions?: ReactNode
}

export function PageHeader({ title, subtitle, actions }: PageHeaderProps): React.JSX.Element {
  return (
    <div className="mb-6 flex items-start justify-between gap-4">
      <div className="max-w-sm shrink-0">
        <h2 className="text-[22px] font-semibold leading-tight">{title}</h2>
        {subtitle && <p className="mt-1 text-sm text-text-muted">{subtitle}</p>}
      </div>
      {/* Wraps onto a second row on narrow (1366 px) screens instead of overflowing */}
      {actions && <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div>}
    </div>
  )
}
