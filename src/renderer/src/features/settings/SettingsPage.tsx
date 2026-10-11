import { useState } from 'react'
import { PageHeader } from '../../components/PageHeader'
import { cn } from '../../lib/utils'
import { GeneralSettings } from './GeneralSettings'
import { MasterListsSettings } from './MasterListsSettings'
import { EditHistorySettings } from './EditHistorySettings'
import { BackupRestoreSettings } from './BackupRestoreSettings'
import { SecuritySettings } from './SecuritySettings'
import { DangerZoneSettings } from './DangerZoneSettings'
import { AboutSettings } from './AboutSettings'

type SettingsSection = 'general' | 'masters' | 'backup' | 'security' | 'history' | 'danger' | 'about'

const SECTIONS: { id: SettingsSection; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'masters', label: 'Master Lists' },
  { id: 'backup', label: 'Backup & Restore' },
  { id: 'security', label: 'Security' },
  { id: 'history', label: 'Edit History' },
  { id: 'danger', label: 'Danger Zone' },
  { id: 'about', label: 'About' }
]

const SECTION_CONTENT: Record<SettingsSection, React.ComponentType> = {
  general: GeneralSettings,
  masters: MasterListsSettings,
  backup: BackupRestoreSettings,
  security: SecuritySettings,
  history: EditHistorySettings,
  danger: DangerZoneSettings,
  about: AboutSettings
}

export function SettingsPage(): React.JSX.Element {
  const [section, setSection] = useState<SettingsSection>('general')
  const Content = SECTION_CONTENT[section]

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader title="Settings" subtitle="Business details, master lists, backups and security." />
      <div className="flex flex-1 gap-6">
        <nav className="w-48 shrink-0 space-y-1">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              className={cn(
                'flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm',
                section === s.id ? 'bg-accent/10 font-medium text-accent' : 'text-text-muted hover:bg-surface-2 hover:text-text'
              )}
            >
              {s.label}
            </button>
          ))}
        </nav>
        <div className="flex-1 rounded-xl border border-border bg-surface p-6">
          <Content />
        </div>
      </div>
    </div>
  )
}
