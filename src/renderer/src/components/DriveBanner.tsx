import { TriangleAlert, X } from 'lucide-react'

export function DriveBanner({ onDismiss }: { onDismiss: () => void }): React.JSX.Element {
  return (
    <div className="flex items-center justify-between gap-3 bg-warning/15 px-4 py-2 text-sm text-warning">
      <div className="flex items-center gap-2">
        <TriangleAlert size={15} className="shrink-0" />
        <span>
          The app is running from a non-removable drive. Data is being stored on this computer.
        </span>
      </div>
      <button type="button" onClick={onDismiss} className="shrink-0 rounded p-1 hover:bg-warning/20">
        <X size={14} />
      </button>
    </div>
  )
}
