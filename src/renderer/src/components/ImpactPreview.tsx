import { Calculator } from 'lucide-react'

export interface ImpactRow {
  label: string
  before: string
  after: string
}

export function ImpactPreview({ rows }: { rows: ImpactRow[] }): React.JSX.Element {
  return (
    <div className="rounded-[10px] border border-accent/20 bg-accent/5 p-3">
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-accent">
        <Calculator size={13} />
        Impact preview
      </div>
      <div className="space-y-1">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between text-xs">
            <span className="text-text-muted">{row.label}</span>
            <span className="tabular">
              {row.before} <span className="text-text-muted">→</span> <span className="font-medium">{row.after}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
