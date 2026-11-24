import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Gem } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { unwrap, ApiCallError } from '../../lib/api'
import { APP_NAME } from '@shared/appName'

const setupFormSchema = z
  .object({
    business_name: z.string().trim().min(1, 'Business name is required'),
    business_phone: z.string().trim().optional(),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    confirm_password: z.string()
  })
  .refine((data) => data.password === data.confirm_password, {
    message: 'Passwords do not match',
    path: ['confirm_password']
  })

type SetupFormValues = z.infer<typeof setupFormSchema>

export function SetupWizard({ onComplete }: { onComplete: () => void }): React.JSX.Element {
  const [step, setStep] = useState<1 | 2>(1)
  const [submitting, setSubmitting] = useState(false)

  const {
    register,
    trigger,
    handleSubmit,
    formState: { errors }
  } = useForm<SetupFormValues>({
    resolver: zodResolver(setupFormSchema),
    defaultValues: { business_name: '', business_phone: '', password: '', confirm_password: '' }
  })

  async function goToStep2(): Promise<void> {
    const valid = await trigger(['business_name', 'business_phone'])
    if (valid) setStep(2)
  }

  async function onSubmit(values: SetupFormValues): Promise<void> {
    setSubmitting(true)
    try {
      await unwrap(
        window.api.auth.setup({
          business_name: values.business_name,
          business_phone: values.business_phone ?? '',
          password: values.password
        })
      )
      toast.success('Setup complete')
      onComplete()
    } catch (error) {
      toast.error(error instanceof ApiCallError ? error.message : 'Setup failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-bg">
      <div className="w-full max-w-md rounded-[12px] border border-border bg-surface p-8 shadow-[var(--shadow-card)]">
        <div className="mb-6 flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-fg">
            <Gem size={18} />
          </div>
          <div>
            <p className="text-[15px] font-semibold">{APP_NAME}</p>
            <p className="text-xs text-text-muted">Step {step} of 2</p>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {step === 1 && (
            <>
              <h2 className="text-base font-semibold">Your business</h2>
              <div className="space-y-1.5">
                <Label htmlFor="business_name">Business name</Label>
                <Input id="business_name" autoFocus {...register('business_name')} />
                {errors.business_name && (
                  <p className="text-xs text-danger">{errors.business_name.message}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="business_phone">Phone (optional)</Label>
                <Input id="business_phone" {...register('business_phone')} />
              </div>
              <Button type="button" className="w-full" onClick={goToStep2}>
                Continue
              </Button>
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="text-base font-semibold">Create an admin password</h2>
              <p className="text-xs text-text-muted">
                Needed only for Restore and Reset. It cannot be recovered — write it down somewhere
                safe.
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input id="password" type="password" autoFocus {...register('password')} />
                {errors.password && <p className="text-xs text-danger">{errors.password.message}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm_password">Confirm password</Label>
                <Input id="confirm_password" type="password" {...register('confirm_password')} />
                {errors.confirm_password && (
                  <p className="text-xs text-danger">{errors.confirm_password.message}</p>
                )}
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" className="flex-1" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button type="submit" className="flex-1" disabled={submitting}>
                  {submitting ? 'Setting up…' : 'Finish setup'}
                </Button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  )
}
