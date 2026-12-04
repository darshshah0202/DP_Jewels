import {
  LayoutDashboard,
  Gem,
  FlaskConical,
  ArrowLeftRight,
  List,
  BookOpen,
  BookUser,
  Users,
  Settings,
  ChevronsLeft,
  ChevronsRight,
  HardDrive,
  type LucideIcon
} from 'lucide-react'
import { cn } from '../lib/utils'
import { PRIMARY_NAV, SECONDARY_NAV, type PageId } from '../lib/nav'
import { APP_NAME } from '@shared/appName'

const ICONS: Record<PageId, LucideIcon> = {
  dashboard: LayoutDashboard,
  natural: Gem,
  lab_grown: FlaskConical,
  trading: ArrowLeftRight,
  transactions: List,
  supplier_ledger: BookOpen,
  party_ledger: BookUser,
  parties: Users,
  settings: Settings
}

const ACCENT_CLASS: Partial<Record<PageId, string>> = {
  natural: 'text-natural',
  lab_grown: 'text-lab',
  trading: 'text-trading'
}

interface SidebarProps {
  current: PageId
  onNavigate: (page: PageId) => void
  collapsed: boolean
  onToggleCollapsed: () => void
  driveLabel: string
}

function NavRow({
  item,
  active,
  collapsed,
  onClick
}: {
  item: { id: PageId; label: string }
  active: boolean
  collapsed: boolean
  onClick: () => void
}): React.JSX.Element {
  const Icon = ICONS[item.id]
  return (
    <button
      type="button"
      onClick={onClick}
      title={collapsed ? item.label : undefined}
      className={cn(
        'group relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
        active
          ? 'bg-accent/10 text-accent font-medium'
          : 'text-text-muted hover:bg-surface-2 hover:text-text'
      )}
    >
      {active && (
        <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-accent" />
      )}
      <Icon size={18} className={cn('shrink-0', active && ACCENT_CLASS[item.id])} />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </button>
  )
}

export function Sidebar({
  current,
  onNavigate,
  collapsed,
  onToggleCollapsed,
  driveLabel
}: SidebarProps): React.JSX.Element {
  return (
    <aside
      className={cn(
        'flex h-full flex-col border-r border-border bg-surface transition-[width] duration-200',
        collapsed ? 'w-[72px]' : 'w-[232px]'
      )}
    >
      <div className="flex items-center gap-2 px-4 py-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg">
          <Gem size={18} />
        </div>
        {!collapsed && <span className="truncate text-[15px] font-semibold">{APP_NAME}</span>}
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        {PRIMARY_NAV.map((item) => (
          <NavRow
            key={item.id}
            item={item}
            active={current === item.id}
            collapsed={collapsed}
            onClick={() => onNavigate(item.id)}
          />
        ))}
        <div className="my-2 border-t border-border" />
        {SECONDARY_NAV.map((item) => (
          <NavRow
            key={item.id}
            item={item}
            active={current === item.id}
            collapsed={collapsed}
            onClick={() => onNavigate(item.id)}
          />
        ))}
      </nav>

      <div className="space-y-2 border-t border-border px-3 py-3">
        <button
          type="button"
          onClick={onToggleCollapsed}
          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-text-muted hover:bg-surface-2 hover:text-text"
        >
          {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
          {!collapsed && <span>Collapse</span>}
        </button>
        <div className="flex items-center gap-2 px-2 text-xs text-text-muted">
          <HardDrive size={14} className="shrink-0" />
          {!collapsed && <span className="truncate">{driveLabel}</span>}
        </div>
      </div>
    </aside>
  )
}
