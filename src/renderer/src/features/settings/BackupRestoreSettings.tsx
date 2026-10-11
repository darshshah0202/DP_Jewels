import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Clock, Download, HardDriveDownload, RefreshCw } from 'lucide-react'
import { Button } from '../../components/ui/button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { unwrap, ApiCallError } from '../../lib/api'
import { formatDate } from '@shared/format'
import type { BackupInfo } from '@shared/types'

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function BackupRestoreSettings(): React.JSX.Element {
  const queryClient = useQueryClient()
  const [restoreTarget, setRestoreTarget] = useState<BackupInfo | null>(null)

  const statusQuery = useQuery({ queryKey: ['backup-status'], queryFn: () => unwrap(window.api.backup.status()) })
  const listQuery = useQuery({ queryKey: ['backup-list'], queryFn: () => unwrap(window.api.backup.list()) })

  const backupNowMutation = useMutation({
    mutationFn: () => unwrap(window.api.backup.now()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['backup-status'] })
      queryClient.invalidateQueries({ queryKey: ['backup-list'] })
      toast.success('Backed up')
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Backup failed')
  })

  const saveCopyMutation = useMutation({
    mutationFn: () => unwrap(window.api.backup.saveCopyAs()),
    onSuccess: (savedPath) => {
      if (savedPath) toast.warning(`Copy saved to ${savedPath} — this file is now on this computer, not the pen drive.`)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not save a copy')
  })

  const restoreMutation = useMutation({
    mutationFn: (password: string) =>
      unwrap(window.api.backup.restore({ fileName: restoreTarget!.fileName, password })),
    onSuccess: () => {
      toast.success('Restoring — the app will restart')
      setRestoreTarget(null)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Restore failed')
  })

  const backups = listQuery.data ?? []
  const lastBackupAt = statusQuery.data?.lastBackupAt

  return (
    <div className="max-w-2xl space-y-5">
      <h3 className="text-base font-semibold">Backup & Restore</h3>

      <div className="flex items-center justify-between rounded-xl border border-border bg-surface-2 p-4">
        <div className="flex items-center gap-2 text-sm">
          <Clock size={15} className="text-text-muted" />
          {lastBackupAt ? (
            <span>Last backup: {formatDate(lastBackupAt.slice(0, 10))}</span>
          ) : (
            <span className="text-text-muted">No backup yet</span>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => saveCopyMutation.mutate()} disabled={saveCopyMutation.isPending}>
            <Download size={14} /> Save a copy to…
          </Button>
          <Button size="sm" onClick={() => backupNowMutation.mutate()} disabled={backupNowMutation.isPending}>
            <RefreshCw size={14} /> Backup now
          </Button>
        </div>
      </div>

      <div>
        <h4 className="mb-2 text-sm font-semibold">Backups on this drive</h4>
        <div className="divide-y divide-border rounded-xl border border-border">
          {backups.length === 0 && <p className="p-4 text-sm text-text-muted">No backups yet.</p>}
          {backups.map((b) => (
            <div key={b.fileName} className="flex items-center justify-between px-4 py-2.5 text-sm">
              <div>
                <p className="font-medium">{formatDate(b.createdAt.slice(0, 10))}</p>
                <p className="text-xs text-text-muted">{b.fileName}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-text-muted">{formatSize(b.sizeBytes)}</span>
                <Button variant="secondary" size="sm" onClick={() => setRestoreTarget(b)}>
                  <HardDriveDownload size={13} /> Restore
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <ConfirmDialog
        open={restoreTarget !== null}
        onOpenChange={(open) => !open && setRestoreTarget(null)}
        title={`Restore ${restoreTarget?.fileName}?`}
        description="Your current data will be backed up first, so this can be undone. The app will restart after restoring."
        confirmLabel="Restore"
        requirePassword
        loading={restoreMutation.isPending}
        onConfirm={({ password }) => password && restoreMutation.mutate(password)}
      />
    </div>
  )
}
