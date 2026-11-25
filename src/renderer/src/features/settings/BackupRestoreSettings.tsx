import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, Clock, Download, FolderInput, FolderSync, HardDriveDownload, RefreshCw, X } from 'lucide-react'
import { Button } from '../../components/ui/button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { unwrap, ApiCallError } from '../../lib/api'
import { formatDate } from '@shared/format'
import type { BackupInfo, ImportSourceInfo } from '@shared/types'

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function BackupRestoreSettings(): React.JSX.Element {
  const queryClient = useQueryClient()
  const [restoreTarget, setRestoreTarget] = useState<BackupInfo | null>(null)
  const [moveSource, setMoveSource] = useState<ImportSourceInfo | null>(null)
  const [moveConfirmOpen, setMoveConfirmOpen] = useState(false)

  const infoQuery = useQuery({ queryKey: ['app-info'], queryFn: () => unwrap(window.api.app.info()) })
  const onPendrive = infoQuery.data?.mode === 'usb'
  const pcInstallQuery = useQuery({
    queryKey: ['pc-install-data'],
    queryFn: () => unwrap(window.api.data.pcInstallInfo()),
    enabled: onPendrive
  })
  const importSource = moveSource ?? pcInstallQuery.data ?? null

  const chooseImportMutation = useMutation({
    mutationFn: () => unwrap(window.api.data.chooseImportFolder()),
    onSuccess: (info) => info && setMoveSource(info),
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not use that folder')
  })

  const moveMutation = useMutation({
    mutationFn: (password: string) =>
      unwrap(window.api.data.moveToThisDrive({ sourceDir: importSource!.dir, password })),
    onSuccess: () => {
      setMoveConfirmOpen(false)
      toast.success('Data copied to this pendrive — the app will restart')
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not move the data')
  })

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

  const chooseMirrorMutation = useMutation({
    mutationFn: () => unwrap(window.api.backup.chooseMirrorFolder()),
    onSuccess: (status) => {
      queryClient.setQueryData(['backup-status'], status)
      if (status.mirrorDir) toast.success('Second backup folder set. The next backup will be copied there too.')
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not set the folder')
  })

  const clearMirrorMutation = useMutation({
    mutationFn: () => unwrap(window.api.backup.clearMirrorFolder()),
    onSuccess: (status) => {
      queryClient.setQueryData(['backup-status'], status)
      toast.success('Second backup folder removed')
    }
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
  const mirrorDir = statusQuery.data?.mirrorDir ?? null
  const mirrorAvailable = statusQuery.data?.mirrorAvailable ?? false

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

      <div className="space-y-3 rounded-xl border border-border p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h4 className="text-sm font-semibold">Second backup folder</h4>
            <p className="mt-0.5 text-xs text-text-muted">
              {onPendrive
                ? 'Recommended: choose a folder on this PC or in OneDrive / Google Drive, so you still have your data if the pendrive is lost or damaged. '
                : 'Every backup is also copied here, for example to a USB drive or a OneDrive / Google Drive folder. '}
              If the folder is missing, that copy is skipped. The newest 30 copies are kept.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="shrink-0"
            onClick={() => chooseMirrorMutation.mutate()}
            disabled={chooseMirrorMutation.isPending}
          >
            <FolderSync size={14} /> {mirrorDir ? 'Change…' : 'Choose folder…'}
          </Button>
        </div>
        {mirrorDir ? (
          <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-2 px-3 py-2 text-sm">
            <span className="min-w-0 truncate" title={mirrorDir}>
              {mirrorDir}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              {!mirrorAvailable && (
                <span className="flex items-center gap-1 text-xs text-warning">
                  <AlertTriangle size={13} /> Folder not found, copies skipped
                </span>
              )}
              <button
                type="button"
                aria-label="Remove second backup folder"
                onClick={() => clearMirrorMutation.mutate()}
                className="rounded p-1 text-text-muted hover:bg-surface hover:text-text"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-text-muted">Not set.</p>
        )}
        {mirrorDir && (
          <p className="text-xs text-text-muted">These copies are stored outside the app&apos;s own folder.</p>
        )}
      </div>

      {onPendrive && (
        <div className="space-y-3 rounded-xl border border-border p-4">
          <div>
            <h4 className="text-sm font-semibold">Move my data to this pendrive</h4>
            <p className="mt-0.5 text-xs text-text-muted">
              Copies the data from DP Jewels installed on this computer (C:\DP Jewels) onto this pendrive. The data
              now on the pendrive is backed up first. The copy on the computer is not changed. Close DP Jewels on the
              computer before you start.
            </p>
          </div>
          {importSource ? (
            <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-2 px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="truncate" title={importSource.dir}>
                  {importSource.dir}
                </p>
                <p className="text-xs text-text-muted">
                  Last saved {formatDate(importSource.modifiedAt.slice(0, 10))} · {formatSize(importSource.sizeBytes)}
                </p>
              </div>
              <Button size="sm" className="shrink-0" onClick={() => setMoveConfirmOpen(true)}>
                <FolderInput size={14} /> Move to this pendrive…
              </Button>
            </div>
          ) : (
            <p className="text-xs text-text-muted">DP Jewels data was not found at C:\DP Jewels on this computer.</p>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => chooseImportMutation.mutate()}
            disabled={chooseImportMutation.isPending}
          >
            <FolderSync size={14} /> Choose a different data folder…
          </Button>
        </div>
      )}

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
        open={moveConfirmOpen}
        onOpenChange={setMoveConfirmOpen}
        title="Replace the data on this pendrive?"
        description={`The data on this pendrive will be replaced by the data from ${importSource?.dir ?? ''}. A backup of the pendrive's current data is made first, so you can undo this with Restore. After the move, use the password from the computer's copy.`}
        confirmLabel="Move data"
        requirePassword
        loading={moveMutation.isPending}
        onConfirm={({ password }) => password && moveMutation.mutate(password)}
      />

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
