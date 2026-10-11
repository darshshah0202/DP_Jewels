import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { Button } from '../../components/ui/button'
import { unwrap, ApiCallError } from '../../lib/api'

export function SecuritySettings(): React.JSX.Element {
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const mutation = useMutation({
    mutationFn: () => unwrap(window.api.auth.change({ old_password: oldPassword, new_password: newPassword })),
    onSuccess: () => {
      toast.success('Password changed')
      setOldPassword('')
      setNewPassword('')
      setConfirmPassword('')
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not change password')
  })

  const canSave = oldPassword && newPassword.length >= 6 && newPassword === confirmPassword

  return (
    <div className="max-w-md space-y-5">
      <h3 className="text-base font-semibold">Security</h3>
      <div className="space-y-1.5">
        <Label htmlFor="sec-old">Current password</Label>
        <Input id="sec-old" type="password" value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sec-new">New password</Label>
        <Input id="sec-new" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sec-confirm">Confirm new password</Label>
        <Input id="sec-confirm" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
        {confirmPassword && newPassword !== confirmPassword && (
          <p className="text-xs text-danger">Passwords don't match</p>
        )}
      </div>
      <Button disabled={!canSave || mutation.isPending} onClick={() => mutation.mutate()}>
        {mutation.isPending ? 'Saving…' : 'Change password'}
      </Button>
    </div>
  )
}
