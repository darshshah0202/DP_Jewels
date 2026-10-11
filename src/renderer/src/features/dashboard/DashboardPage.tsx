import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  Gem,
  List,
  Settings as SettingsIcon,
  Users
} from 'lucide-react'
import { BalanceBar } from '../../components/BalanceBar'
import { Button } from '../../components/ui/button'
import { unwrap } from '../../lib/api'
import { formatCarats, formatDate, formatINR } from '@shared/format'
import type { MoneyPeriod, SectionCardData } from '@shared/types'
import type { PageId } from '../../lib/nav'

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function SectionCard({
  title,
  icon: Icon,
  colorVar,
  data,
  headline,
  onOpen
}: {
  title: string
  icon: typeof Gem
  colorVar: string
  data: SectionCardData
  headline: [string, string][]
  onOpen: () => void
}): React.JSX.Element {
  return (
    <div className="group relative overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--shadow-card)] transition-transform hover:-translate-y-0.5">
      <div className="h-1" style={{ backgroundColor: colorVar }} />
      <div className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full" style={{ backgroundColor: `color-mix(in srgb, ${colorVar} 15%, transparent)`, color: colorVar }}>
              <Icon size={16} />
            </div>
            <span className="font-semibold">{title}</span>
          </div>
          <button type="button" onClick={onOpen} className="flex items-center gap-1 text-xs font-medium text-text-muted hover:text-text">
            Open <ArrowRight size={12} />
          </button>
        </div>
        <div className="mb-4 grid grid-cols-3 gap-2">
          {headline.map(([label, value]) => (
            <div key={label}>
              <p className="text-[10px] uppercase tracking-wide text-text-muted">{label}</p>
              <p className="text-base font-semibold tabular">{value}</p>
            </div>
          ))}
        </div>
        <BalanceBar segments={data.balanceBar.map((s) => ({ label: s.label, mct: s.value, colorVar: s.colorToken }))} />
      </div>
    </div>
  )
}

export function DashboardPage({ onNavigate }: { onNavigate: (page: PageId) => void }): React.JSX.Element {
  const [period, setPeriod] = useState<MoneyPeriod>('month')

  const overviewQuery = useQuery({
    queryKey: ['dashboard-overview', period],
    queryFn: () => unwrap(window.api.dashboard.overview({ period }))
  })
  const overview = overviewQuery.data

  return (
    <div className="mx-auto w-full max-w-[1440px] flex-1">
      <div className="mb-6 flex items-start justify-between">
        <div>
          <h2 className="text-[22px] font-semibold">
            {greeting()}, {overview?.businessName ?? '—'}
          </h2>
          <p className="text-sm text-text-muted">{formatDate(new Date().toISOString().slice(0, 10))}</p>
        </div>
      </div>

      {overview && (
        <>
          <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
            <SectionCard
              title="Natural Diamonds"
              icon={Gem}
              colorVar="var(--natural)"
              data={overview.natural}
              headline={[
                ['Available', `${formatCarats(overview.natural.availableOrInHand).replace(' ct', '')} ct`],
                ['On Approval', `${formatCarats(overview.natural.onApprovalOrInInspection).replace(' ct', '')} ct`],
                ['Outstanding', formatINR(overview.natural.outstandingOrPayable)]
              ]}
              onOpen={() => onNavigate('natural')}
            />
            <SectionCard
              title="Lab Grown Diamonds"
              icon={FlaskConical}
              colorVar="var(--lab)"
              data={overview.labGrown}
              headline={[
                ['Available', `${formatCarats(overview.labGrown.availableOrInHand).replace(' ct', '')} ct`],
                ['On Approval', `${formatCarats(overview.labGrown.onApprovalOrInInspection).replace(' ct', '')} ct`],
                ['Outstanding', formatINR(overview.labGrown.outstandingOrPayable)]
              ]}
              onOpen={() => onNavigate('lab_grown')}
            />
            <SectionCard
              title="Trading"
              icon={ArrowLeftRight}
              colorVar="var(--trading)"
              data={overview.trading}
              headline={[
                ['In Hand', `${formatCarats(overview.trading.availableOrInHand).replace(' ct', '')} ct`],
                ['In Inspection', `${formatCarats(overview.trading.onApprovalOrInInspection).replace(' ct', '')} ct`],
                ['Payable', formatINR(overview.trading.outstandingOrPayable)]
              ]}
              onOpen={() => onNavigate('trading')}
            />
          </div>

          <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-card)] lg:col-span-8">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Needs attention</h3>
                {overview.needsAttentionTotal > overview.needsAttention.length && (
                  <span className="text-xs text-text-muted">Show all ({overview.needsAttentionTotal})</span>
                )}
              </div>
              {overview.needsAttention.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-10 text-center">
                  <CheckCircle2 size={28} className="text-success" />
                  <p className="text-sm font-medium">All caught up</p>
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {overview.needsAttention.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <p className="truncate">{item.description}</p>
                        <p className="text-xs text-text-muted">{item.ageDays} days</p>
                      </div>
                      <span className="shrink-0 tabular font-medium">{item.amountLabel}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-card)] lg:col-span-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Money snapshot</h3>
                <div className="flex gap-1 rounded-lg border border-border bg-surface-2 p-0.5">
                  {(['month', 'year', 'all'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPeriod(p)}
                      className={
                        'rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ' +
                        (period === p ? 'bg-surface text-accent shadow-sm' : 'text-text-muted hover:text-text')
                      }
                    >
                      {p === 'month' ? 'Month' : p === 'year' ? 'Year' : 'All'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-text-muted">Buyer Outstanding</p>
                  <p className="text-xl font-semibold tabular">{formatINR(overview.money.buyerOutstandingPaise)}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-text-muted">Supplier Payable</p>
                  <p className="text-xl font-semibold tabular">{formatINR(overview.money.supplierPayablePaise)}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-text-muted">Profit</p>
                  <p className="text-xl font-semibold tabular text-success">{formatINR(overview.money.profitPaise)}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-card)] lg:col-span-8">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Recent activity</h3>
                <button type="button" onClick={() => onNavigate('transactions')} className="flex items-center gap-1 text-xs font-medium text-accent">
                  View all <ArrowRight size={12} />
                </button>
              </div>
              {overview.recentActivity.length === 0 ? (
                <p className="py-8 text-center text-sm text-text-muted">Nothing yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {overview.recentActivity.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <p className="truncate">
                          {e.event} · {e.ref_no}
                        </p>
                        <p className="text-xs text-text-muted">{formatDate(e.date)}</p>
                      </div>
                      <span className="shrink-0 tabular">
                        {e.amount_paise !== null ? formatINR(e.amount_paise) : e.carats_mct !== null ? formatCarats(e.carats_mct) : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-card)] lg:col-span-4">
              <h3 className="mb-3 text-sm font-semibold">Shortcuts</h3>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" size="sm" onClick={() => onNavigate('transactions')}>
                  <List size={14} /> Transactions
                </Button>
                <Button variant="secondary" size="sm" onClick={() => onNavigate('parties')}>
                  <Users size={14} /> Parties
                </Button>
                <Button variant="secondary" size="sm" onClick={() => onNavigate('settings')}>
                  <SettingsIcon size={14} /> Settings
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

