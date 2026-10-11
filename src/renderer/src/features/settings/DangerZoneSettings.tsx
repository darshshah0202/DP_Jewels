import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle } from 'lucide-react'
import { Button } from '../../components/ui/button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { unwrap, ApiCallError } from '../../lib/api'

export function DangerZoneSettings(): React.JSX.Element {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [alsoClearMasterLists, setAlsoClearMasterLists] = useState(false)

  const resetMutation = useMutation({
    mutationFn: (password: string) => unwrap(window.api.data.reset({ password, confirmation: 'RESET', alsoClearMasterLists })),
    onSuccess: () => {
      queryClient.invalidateQueries()
      toast.success('All data has been reset')
      setOpen(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Reset failed')
  })

  return (
    <div className="max-w-2xl space-y-5">
      <h3 className="text-base font-semibold">Danger Zone</h3>
      <div className="rounded-xl border border-danger/30 bg-danger/5 p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-medium text-danger">
          <AlertTriangle size={15} />
          Reset all data
        </div>
        <p className="mb-3 text-sm text-text-muted">
          Deletes every lot, batch, approval, inspection, result, payment and party — a final backup is taken
          automatically first. Business name, theme and your password are kept.
        </p>
        <label className="mb-3 flex items-center gap-2 text-xs text-text-muted">
          <input type="checkbox" checked={alsoClearMasterLists} onChange={(e) => setAlsoClearMasterLists(e.target.checked)} />
          Also clear master lists (shapes, sizes, colours, clarities, types)
        </label>
        <Button variant="destructive" size="sm" onClick={() => setOpen(true)}>
          Reset all data
        </Button>
      </div>

      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Reset all data?"
        description='This cannot be undone from here. Type "RESET" and enter your password to confirm.'
        destructive
        confirmLabel="Reset"
        requireText="RESET"
        requirePassword
        loading={resetMutation.isPending}
        onConfirm={({ password }) => password && resetMutation.mutate(password)}
      />
    </div>
  )
}
