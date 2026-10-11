import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { Button } from '../../components/ui/button'
import { unwrap, ApiCallError } from '../../lib/api'

export function GeneralSettings(): React.JSX.Element {
  const queryClient = useQueryClient()
  const settingsQuery = useQuery({ queryKey: ['settings'], queryFn: () => unwrap(window.api.settings.get()) })

  const [businessName, setBusinessName] = useState('')
  const [businessPhone, setBusinessPhone] = useState('')

  useEffect(() => {
    if (settingsQuery.data) {
      setBusinessName(settingsQuery.data.business_name)
      setBusinessPhone(settingsQuery.data.business_phone)
    }
  }, [settingsQuery.data])

  const mutation = useMutation({
    mutationFn: () => unwrap(window.api.settings.update({ business_name: businessName, business_phone: businessPhone })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] })
      toast.success('Settings saved')
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not save settings')
  })

  const dirty =
    settingsQuery.data &&
    (businessName !== settingsQuery.data.business_name || businessPhone !== settingsQuery.data.business_phone)

  return (
    <div className="max-w-md space-y-5">
      <h3 className="text-base font-semibold">General</h3>
      <div className="space-y-1.5">
        <Label htmlFor="settings-business-name">Business name</Label>
        <Input id="settings-business-name" value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
        <p className="text-xs text-text-muted">Shown on PDFs and in place of "MIDDLEMAN" in movements.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="settings-business-phone">Phone</Label>
        <Input id="settings-business-phone" value={businessPhone} onChange={(e) => setBusinessPhone(e.target.value)} />
      </div>
      <Button disabled={!dirty || mutation.isPending} onClick={() => mutation.mutate()}>
        {mutation.isPending ? 'Saving…' : 'Save changes'}
      </Button>
    </div>
  )
}
