import { useQuery } from '@tanstack/react-query'
import { unwrap } from '../../lib/api'
import { APP_NAME } from '@shared/appName'

export function AboutSettings(): React.JSX.Element {
  const infoQuery = useQuery({ queryKey: ['app-info'], queryFn: () => unwrap(window.api.app.info()) })

  return (
    <div className="max-w-md space-y-4">
      <h3 className="text-base font-semibold">About</h3>
      <div className="space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-text-muted">App</span>
          <span>{APP_NAME}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-text-muted">Version</span>
          <span className="tabular">{infoQuery.data?.version ?? '—'}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-text-muted">Data folder</span>
          <span className="max-w-[60%] truncate text-right" title={infoQuery.data?.dataDir}>
            {infoQuery.data?.dataDir ?? '—'}
          </span>
        </div>
      </div>
    </div>
  )
}
