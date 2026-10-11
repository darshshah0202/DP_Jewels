import { Search, HelpCircle, Sun, Moon, Monitor, Cloud } from 'lucide-react'
import { cn } from '../lib/utils'
import { formatRelativeTime } from '../lib/relativeTime'
import type { ThemeSetting } from '../lib/theme'

interface TopBarProps {
  title: string
  subtitle?: string
  theme: ThemeSetting
  onThemeChange: (theme: ThemeSetting) => void
  lastBackupAt?: string | null
  onBackupNow?: () => void
  backupPending?: boolean
  onOpenPalette?: () => void
  onOpenHelp?: () => void
}

const THEME_OPTIONS: { value: ThemeSetting; icon: typeof Sun; label: string }[] = [
  { value: 'light', icon: Sun, label: 'Light theme' },
  { value: 'dark', icon: Moon, label: 'Dark theme' },
  { value: 'system', icon: Monitor, label: 'Match system' }
]

export function TopBar({
  title,
  subtitle,
  theme,
  onThemeChange,
  lastBackupAt,
  onBackupNow,
  backupPending,
  onOpenPalette,
  onOpenHelp
}: TopBarProps): React.JSX.Element {
  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-surface px-6">
      <div>
        <h1 className="text-[22px] font-semibold leading-tight">{title}</h1>
        {subtitle && <p className="text-xs text-text-muted">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenPalette}
          className="flex items-center gap-2 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-sm text-text-muted hover:text-text"
        >
          <Search size={15} />
          <span>Search or jump…</span>
          <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 text-[11px]">Ctrl K</kbd>
        </button>

        <button
          type="button"
          onClick={onBackupNow}
          disabled={backupPending}
          className="flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 py-1.5 text-xs text-text-muted hover:text-text disabled:opacity-60"
          title="Click to back up now"
        >
          <Cloud size={14} />
          {backupPending ? 'Backing up…' : lastBackupAt ? `Backed up ${formatRelativeTime(lastBackupAt)}` : 'Not backed up yet'}
        </button>

        <div className="flex items-center rounded-lg border border-border bg-surface-2 p-0.5">
          {THEME_OPTIONS.map(({ value, icon: Icon, label }) => (
            <button
              key={value}
              type="button"
              title={label}
              aria-pressed={theme === value}
              onClick={() => onThemeChange(value)}
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded-md transition-colors',
                theme === value ? 'bg-surface text-accent shadow-sm' : 'text-text-muted hover:text-text'
              )}
            >
              <Icon size={14} />
            </button>
          ))}
        </div>

        <button
          type="button"
          title="Help"
          onClick={onOpenHelp}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-text-muted hover:text-text"
        >
          <HelpCircle size={16} />
        </button>
      </div>
    </header>
  )
}
