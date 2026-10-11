import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '../../lib/utils'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'h-9 w-full rounded-[8px] border border-border bg-surface px-3 text-sm text-text placeholder:text-text-muted',
        'focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent',
        className
      )}
      {...props}
    />
  )
)
Input.displayName = 'Input'
