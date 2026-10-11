import { forwardRef, useEffect, useState } from 'react'
import { cn } from '../lib/utils'

interface CaratInputProps {
  id?: string
  value: number | null // milli-carats
  onChange: (mct: number | null) => void
  max?: number
  autoFocus?: boolean
  className?: string
}

/** Edits a milli-carat integer as a decimal-ct string, up to 3 decimals, with a "ct" suffix. */
export const CaratInput = forwardRef<HTMLInputElement, CaratInputProps>(
  ({ id, value, onChange, max, autoFocus, className }, ref) => {
    const [text, setText] = useState(value !== null ? (value / 1000).toString() : '')

    useEffect(() => {
      setText(value !== null ? (value / 1000).toString() : '')
    }, [value])

    function handleChange(raw: string): void {
      setText(raw)
      const trimmed = raw.trim()
      if (!trimmed) {
        onChange(null)
        return
      }
      if (!/^\d*\.?\d{0,3}$/.test(trimmed)) return
      const parsed = Number(trimmed)
      if (Number.isNaN(parsed)) return
      let mct = Math.round(parsed * 1000)
      if (max !== undefined) mct = Math.min(mct, max)
      onChange(mct)
    }

    return (
      <div className="relative">
        <input
          ref={ref}
          id={id}
          autoFocus={autoFocus}
          inputMode="decimal"
          value={text}
          onChange={(e) => handleChange(e.target.value)}
          className={cn(
            'h-9 w-full rounded-[8px] border border-border bg-surface px-3 pr-10 text-sm tabular',
            'focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent',
            className
          )}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-text-muted">
          ct
        </span>
      </div>
    )
  }
)
CaratInput.displayName = 'CaratInput'
