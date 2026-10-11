import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Label } from './ui/label'

interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  confirmLabel?: string
  destructive?: boolean
  requireText?: string
  requirePassword?: boolean
  requireReason?: boolean
  onConfirm: (input: { reason?: string; password?: string }) => void
  loading?: boolean
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive,
  requireText,
  requirePassword,
  requireReason,
  onConfirm,
  loading
}: ConfirmDialogProps): React.JSX.Element {
  const [typedText, setTypedText] = useState('')
  const [password, setPassword] = useState('')
  const [reason, setReason] = useState('')

  const textOk = !requireText || typedText === requireText
  const passwordOk = !requirePassword || password.length > 0
  const reasonOk = !requireReason || reason.trim().length > 0

  function handleConfirm(): void {
    onConfirm({ reason: reason.trim() || undefined, password: password || undefined })
  }

  function handleOpenChange(next: boolean): void {
    if (!next) {
      setTypedText('')
      setPassword('')
      setReason('')
    }
    onOpenChange(next)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>

        <div className="space-y-3">
          {requireReason && (
            <div className="space-y-1.5">
              <Label htmlFor="confirm-reason">Reason</Label>
              <Input id="confirm-reason" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
            </div>
          )}
          {requirePassword && (
            <div className="space-y-1.5">
              <Label htmlFor="confirm-password">Password</Label>
              <Input
                id="confirm-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus={!requireReason}
              />
            </div>
          )}
          {requireText && (
            <div className="space-y-1.5">
              <Label htmlFor="confirm-text">Type "{requireText}" to confirm</Label>
              <Input id="confirm-text" value={typedText} onChange={(e) => setTypedText(e.target.value)} />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="secondary" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant={destructive ? 'destructive' : 'primary'}
            disabled={!textOk || !passwordOk || !reasonOk || loading}
            onClick={handleConfirm}
          >
            {loading ? 'Please wait…' : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
