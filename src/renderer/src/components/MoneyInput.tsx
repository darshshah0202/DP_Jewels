import { forwardRef, useEffect, useState } from 'react'
import { cn } from '../lib/utils'

interface MoneyInputProps {
  id?: string
  value: number | null // paise
  onChange: (paise: number | null) => void
  autoFocus?: boolean
  className?: string
}

/** Edits a paise integer as a rupee string, up to 2 decimals, with a "₹" prefix. */
export const MoneyInput = forwardRef<HTMLInputElement, MoneyInputProps>(
  ({ id, value, onChange, autoFocus, className }, ref) => {
    const [text, setText] = useState(value !== null ? (value / 100).toString() : '')

    useEffect(() => {
      setText(value !== null ? (value / 100).toString() : '')
    }, [value])

    function handleChange(raw: string): void {
      setText(raw)
      const trimmed = raw.trim()
      if (!trimmed) {
        onChange(null)
        return
      }
      if (!/^\d*\.?\d{0,2}$/.test(trimmed)) return
      const parsed = Number(trimmed)
      if (Number.isNaN(parsed)) return
      onChange(Math.round(parsed * 100))
    }

    return (
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-text-muted">
          ₹
        </span>
        <input
          ref={ref}
          id={id}
          autoFocus={autoFocus}
          inputMode="decimal"
          value={text}
          onChange={(e) => handleChange(e.target.value)}
          className={cn(
            'h-9 w-full rounded-[8px] border border-border bg-surface pl-7 pr-3 text-sm tabular',
            'focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent',
            className
          )}
        />
      </div>
    )
  }
)
MoneyInput.displayName = 'MoneyInput'
