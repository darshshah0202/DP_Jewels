import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast, Toaster } from 'sonner'
import { Sidebar } from './components/Sidebar'
import { TopBar } from './components/TopBar'
import { StorageLostOverlay } from './components/StorageLostOverlay'
import { DriveBanner } from './components/DriveBanner'
import { CommandPalette } from './components/CommandPalette'
import { HelpDialog } from './components/HelpDialog'
import { SetupWizard } from './features/setup/SetupWizard'
import { applyTheme, getStoredTheme, type ThemeSetting } from './lib/theme'
import { unwrap } from './lib/api'
import { PRIMARY_ACTION_EVENT, FOCUS_SEARCH_EVENT } from './lib/shortcutBus'
import type { PageId } from './lib/nav'
import { DashboardPage } from './features/dashboard/DashboardPage'
import { OwnedStockPage } from './features/owned/OwnedStockPage'
import { TradingPage } from './features/trading/TradingPage'
import { TransactionsPage } from './features/transactions/TransactionsPage'
import { PartiesPage } from './features/parties/PartiesPage'
import { SupplierLedgerPage } from './features/ledgers/SupplierLedgerPage'
import { PartyLedgerPage } from './features/ledgers/PartyLedgerPage'
import { SettingsPage } from './features/settings/SettingsPage'

const TITLES: Record<PageId, string> = {
  dashboard: 'Dashboard',
  natural: 'Natural Diamonds',
  lab_grown: 'Lab Grown Diamonds',
  trading: 'Trading',
  transactions: 'All Transactions',
  supplier_ledger: 'Supplier Ledger',
  party_ledger: 'Party Ledger',
  parties: 'Parties',
  settings: 'Settings'
}

function PageContent({ page, onNavigate }: { page: PageId; onNavigate: (page: PageId) => void }): React.JSX.Element {
  switch (page) {
    case 'dashboard':
      return <DashboardPage onNavigate={onNavigate} />
    case 'natural':
      return <OwnedStockPage diamondType="NATURAL" />
    case 'lab_grown':
      return <OwnedStockPage diamondType="LAB_GROWN" />
    case 'trading':
      return <TradingPage />
    case 'transactions':
      return <TransactionsPage />
    case 'supplier_ledger':
      return <SupplierLedgerPage />
    case 'party_ledger':
      return <PartyLedgerPage />
    case 'parties':
      return <PartiesPage />
    case 'settings':
      return <SettingsPage />
  }
}

function MainShell(): React.JSX.Element {
  const queryClient = useQueryClient()
  const [page, setPage] = useState<PageId>('dashboard')
  const [collapsed, setCollapsed] = useState(false)
  const [theme, setTheme] = useState<ThemeSetting>(getStoredTheme())
  const [storageLost, setStorageLost] = useState(false)
  const [showDriveBanner, setShowDriveBanner] = useState(false)
  const [driveLabel, setDriveLabel] = useState('Data on drive —')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: () => unwrap(window.api.settings.get())
  })

  const infoQuery = useQuery({
    queryKey: ['app-info'],
    queryFn: () => unwrap(window.api.app.info())
  })

  const updateThemeMutation = useMutation({
    mutationFn: (next: ThemeSetting) => unwrap(window.api.settings.update({ theme: next })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['settings'] })
  })

  const backupStatusQuery = useQuery({
    queryKey: ['backup-status'],
    queryFn: () => unwrap(window.api.backup.status())
  })

  const backupNowMutation = useMutation({
    mutationFn: () => unwrap(window.api.backup.now()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['backup-status'] })
      queryClient.invalidateQueries({ queryKey: ['backup-list'] })
      toast.success('Backed up')
    },
    onError: () => toast.error('Backup failed')
  })

  useEffect(() => {
    return window.api.system.onBackupDone(() => {
      queryClient.invalidateQueries({ queryKey: ['backup-status'] })
      queryClient.invalidateQueries({ queryKey: ['backup-list'] })
    })
  }, [queryClient])

  // Reconcile the instant-paint cached theme with the database once it loads.
  useEffect(() => {
    if (!settingsQuery.data) return
    const dbTheme = settingsQuery.data.theme
    setTheme(dbTheme)
    applyTheme(dbTheme)
  }, [settingsQuery.data])

  useEffect(() => {
    if (!infoQuery.data) return
    const letter = infoQuery.data.dataDir.slice(0, 1).toUpperCase()
    setDriveLabel(`Data on drive ${letter}:`)
  }, [infoQuery.data])

  useEffect(() => {
    const offStorageLost = window.api.system.onStorageLost(() => {
      setStorageLost(true)
      queryClient.clear()
    })
    const offDriveBanner = window.api.system.onDriveNonRemovable(() => setShowDriveBanner(true))
    return () => {
      offStorageLost()
      offDriveBanner()
    }
  }, [queryClient])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      const ctrl = e.ctrlKey || e.metaKey
      if (ctrl && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((o) => !o)
      } else if (ctrl && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        backupNowMutation.mutate()
      } else if (ctrl && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        window.dispatchEvent(new CustomEvent(PRIMARY_ACTION_EVENT))
      } else if (ctrl && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        window.dispatchEvent(new CustomEvent(FOCUS_SEARCH_EVENT))
      } else if (e.key === 'Escape' && paletteOpen) {
        setPaletteOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [backupNowMutation, paletteOpen])

  function handleThemeChange(next: ThemeSetting): void {
    setTheme(next)
    applyTheme(next)
    updateThemeMutation.mutate(next)
  }

  if (storageLost) return <StorageLostOverlay />

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-bg text-text">
      {showDriveBanner && <DriveBanner onDismiss={() => setShowDriveBanner(false)} />}
      <div className="flex min-h-0 flex-1">
        <Sidebar
          current={page}
          onNavigate={setPage}
          collapsed={collapsed}
          onToggleCollapsed={() => setCollapsed((c) => !c)}
          driveLabel={driveLabel}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar
            title={TITLES[page]}
            theme={theme}
            onThemeChange={handleThemeChange}
            lastBackupAt={backupStatusQuery.data?.lastBackupAt}
            onBackupNow={() => backupNowMutation.mutate()}
            backupPending={backupNowMutation.isPending}
            onOpenPalette={() => setPaletteOpen(true)}
            onOpenHelp={() => setHelpOpen(true)}
          />
          <main className="flex flex-1 flex-col overflow-y-auto p-6">
            <PageContent page={page} onNavigate={setPage} />
          </main>
        </div>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} onNavigate={setPage} />
      <HelpDialog open={helpOpen} onOpenChange={setHelpOpen} />
      <Toaster theme={theme} position="bottom-right" />
    </div>
  )
}

export default function App(): React.JSX.Element {
  const queryClient = useQueryClient()
  const isSetupQuery = useQuery({
    queryKey: ['auth-is-setup'],
    queryFn: () => unwrap(window.api.auth.isSetup())
  })

  if (isSetupQuery.isLoading) {
    return <div className="flex h-screen w-screen items-center justify-center bg-bg text-text-muted">Loading…</div>
  }

  if (isSetupQuery.isError) {
    toast.error('Could not reach the local database')
    return (
      <>
        <div className="flex h-screen w-screen items-center justify-center bg-bg text-danger">
          Could not reach the local database.
        </div>
        <Toaster theme="system" position="bottom-right" />
      </>
    )
  }

  if (!isSetupQuery.data) {
    return (
      <>
        <SetupWizard onComplete={() => queryClient.invalidateQueries({ queryKey: ['auth-is-setup'] })} />
        <Toaster theme="system" position="bottom-right" />
      </>
    )
  }

  return <MainShell />
}
