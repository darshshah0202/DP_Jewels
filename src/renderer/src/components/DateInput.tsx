import { useState } from 'react'
import { DayPicker } from 'react-day-picker'
import { CalendarDays } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'
import { Input } from './ui/input'
import { formatDate } from '@shared/format'
import 'react-day-picker/style.css'

interface DateInputProps {
  id?: string
  value: string | null // ISO 'YYYY-MM-DD'
  onChange: (iso: string) => void
  min?: string
}

function isoToDisplay(iso: string | null): string {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

function displayToIso(display: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(display.trim())
  if (!match) return null
  const [, d, m, y] = match
  const day = d.padStart(2, '0')
  const month = m.padStart(2, '0')
  const iso = `${y}-${month}-${day}`
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return iso
}

function isoToDate(iso: string | null): Date | undefined {
  if (!iso) return undefined
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function dateToIso(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function DateInput({ id, value, onChange, min }: DateInputProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState(isoToDisplay(value))

  function syncFromValue(): void {
    setText(isoToDisplay(value))
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) syncFromValue()
      }}
    >
      <div className="relative">
        <Input
          id={id}
          value={text}
          placeholder="DD/MM/YYYY"
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            const iso = displayToIso(text)
            if (iso) onChange(iso)
            else syncFromValue()
          }}
          className="pr-9"
        />
        <PopoverTrigger asChild>
          <button
            type="button"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text"
          >
            <CalendarDays size={15} />
          </button>
        </PopoverTrigger>
      </div>
      <PopoverContent className="w-auto p-2">
        <DayPicker
          mode="single"
          selected={isoToDate(value)}
          onSelect={(date) => {
            if (!date) return
            const iso = dateToIso(date)
            onChange(iso)
            setText(isoToDisplay(iso))
            setOpen(false)
          }}
          disabled={min ? { before: isoToDate(min)! } : undefined}
          footer={value ? formatDate(value) : undefined}
        />
      </PopoverContent>
    </Popover>
  )
}
