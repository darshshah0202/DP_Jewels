import { toast } from 'sonner'

/**
 * "Saved · Undo" toast per CLAUDE.md §5.6 — shown for 8s after any create.
 * Undo voids the record with reason "Undo".
 */
export function showUndoToast(message: string, onUndo: () => void): void {
  toast.success(message, {
    duration: 8000,
    action: {
      label: 'Undo',
      onClick: onUndo
    }
  })
}
