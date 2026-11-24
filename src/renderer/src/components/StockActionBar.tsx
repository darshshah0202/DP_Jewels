import type { LucideIcon } from 'lucide-react'
import { ClipboardCheck, History, IndianRupee, Plus, RefreshCcw, Send, UserPlus, Wallet } from 'lucide-react'
import { Button } from './ui/button'

/**
 * One slot per top-bar action. The order and icons live here, so the Trading,
 * Natural and Lab Grown pages always show their actions in the same order and style.
 * A page fills only the slots that apply to it; empty slots are not rendered.
 */
export type StockActionKey =
  | 'addParty'
  | 'supplierPayment'
  | 'buyerPayment'
  | 'handleRejected'
  | 'recordResult'
  | 'send'
  | 'movements'
  | 'create'

const SLOTS: Array<{ key: StockActionKey; icon: LucideIcon; defaultLabel: string; primary?: boolean }> = [
  { key: 'addParty', icon: UserPlus, defaultLabel: 'Add Party' },
  { key: 'supplierPayment', icon: Wallet, defaultLabel: 'Supplier Payment' },
  { key: 'buyerPayment', icon: IndianRupee, defaultLabel: 'Buyer Payment' },
  { key: 'handleRejected', icon: RefreshCcw, defaultLabel: 'Handle Rejected' },
  { key: 'recordResult', icon: ClipboardCheck, defaultLabel: 'Record Result' },
  { key: 'send', icon: Send, defaultLabel: 'Send' },
  { key: 'movements', icon: History, defaultLabel: 'Movements' },
  { key: 'create', icon: Plus, defaultLabel: 'Add', primary: true }
]

export type StockActionConfig = Partial<Record<StockActionKey, { onClick: () => void; label?: string }>>

export function StockActionBar({ actions }: { actions: StockActionConfig }): React.JSX.Element {
  return (
    <>
      {SLOTS.map(({ key, icon: Icon, defaultLabel, primary }) => {
        const action = actions[key]
        if (!action) return null
        return (
          <Button key={key} variant={primary ? 'primary' : 'secondary'} onClick={action.onClick}>
            <Icon size={15} /> {action.label ?? defaultLabel}
          </Button>
        )
      })}
    </>
  )
}
