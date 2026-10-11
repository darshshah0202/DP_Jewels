export type PageId =
  | 'dashboard'
  | 'natural'
  | 'lab_grown'
  | 'trading'
  | 'transactions'
  | 'parties'
  | 'settings'

export interface NavItem {
  id: PageId
  label: string
}

export const PRIMARY_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'natural', label: 'Natural Diamonds' },
  { id: 'lab_grown', label: 'Lab Grown Diamonds' },
  { id: 'trading', label: 'Trading' },
  { id: 'transactions', label: 'All Transactions' }
]

export const SECONDARY_NAV: NavItem[] = [
  { id: 'parties', label: 'Parties' },
  { id: 'settings', label: 'Settings' }
]
