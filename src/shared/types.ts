export type DiamondType = 'NATURAL' | 'LAB_GROWN'

export type ThemeSetting = 'light' | 'dark' | 'system'

export interface Settings {
  business_name: string
  business_phone: string
  theme: ThemeSetting
  last_backup_at: string | null
  schema_version: number
}

export type ApiErrorCode =
  | 'VALIDATION'
  | 'INVARIANT'
  | 'LOCKED'
  | 'NOT_FOUND'
  | 'AUTH'
  | 'STORAGE_LOST'
  | 'UNKNOWN'

export interface ApiError {
  code: ApiErrorCode
  message: string
  field?: string
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError }

// ===== Master options =====
export type MasterCategory = 'SHAPE' | 'SIZE' | 'COLOUR' | 'CLARITY' | 'STONE_TYPE' | 'REMARK'

export interface MasterOption {
  id: number
  category: MasterCategory
  value: string
  sort_order: number
  is_active: boolean
  created_at: string
}

// ===== Parties =====
export type PartyRole = 'SUPPLIER' | 'BUYER' | 'BOTH'

export interface Party {
  id: number
  diamond_type: DiamondType
  name: string
  role: PartyRole
  phone: string | null
  is_active: boolean
  created_at: string
  updated_at: string
  record_count: number
}

// ===== Owned stock =====
export interface StockLot {
  id: number
  lot_no: string
  diamond_type: DiamondType
  supplier_id: number
  supplier_name: string
  shape: string
  size: string
  colour: string | null
  clarity: string | null
  stone_type: string | null
  carats_mct: number
  pieces: number | null
  purchase_rate_paise: number
  purchase_amount_paise: number
  purchase_date: string
  invoice_no: string | null
  notes: string | null
  /** Set when this lot was created by a Keep on a trading batch. */
  source_action_id: number | null
  source_batch_no: string | null
  created_at: string
  updated_at: string
  voided_at: string | null
  void_reason: string | null
}

export type LotStatus = 'VOID' | 'ON_APPROVAL' | 'IN_STOCK' | 'SOLD_OUT'

export interface LotBalances {
  sent: number
  approved: number
  returned: number
  available: number
  in_approval: number
  sold: number
  profit_paise: number
  status: LotStatus
}

export interface StockLotWithBalances extends StockLot {
  balances: LotBalances
}

export interface Approval {
  id: number
  approval_no: string
  lot_id: number
  lot_no: string
  buyer_id: number
  buyer_name: string
  date_sent: string
  carats_sent_mct: number
  asking_rate_paise: number | null
  invoice_no: string | null
  notes: string | null
  created_at: string
  updated_at: string
  voided_at: string | null
  void_reason: string | null
}

export interface ApprovalBalances {
  approved: number
  returned: number
  remaining: number
  receivable_paise: number
  received_paise: number
  outstanding_paise: number
}

export interface ApprovalWithBalances extends Approval {
  balances: ApprovalBalances
}

export interface ApprovalResult {
  id: number
  approval_id: number
  result_date: string
  approved_mct: number
  returned_mct: number
  final_rate_paise: number
  approved_amount_paise: number
  notes: string | null
  created_at: string
  updated_at: string
  voided_at: string | null
  void_reason: string | null
}

// ===== Trading =====
export interface TradingBatch {
  id: number
  batch_no: string
  diamond_type: DiamondType
  supplier_id: number
  supplier_name: string
  shape: string
  size: string
  colour: string | null
  clarity: string | null
  total_mct: number
  supplier_rate_paise: number
  date_received: string
  invoice_no: string | null
  remarks: string | null
  created_at: string
  updated_at: string
  voided_at: string | null
  void_reason: string | null
}

export type BatchStatus =
  | 'VOID'
  | 'PAID'
  | 'IN_INSPECTION'
  | 'REJECTED_PENDING'
  | 'IN_HAND'
  | 'READY_FOR_PAYMENT'
  | 'CLOSED_RETURNED'

export interface BatchBalances {
  sent: number
  approved: number
  rejected: number
  /** Carats the client kept (not returned to the supplier) — now in Natural / Lab Grown stock. */
  kept: number
  /** Old-style Keeps recorded before migration 004: put back In Hand on the batch. */
  kept_back_in_hand: number
  returned_to_supplier: number
  in_hand: number
  in_inspection: number
  pending_rejected: number
  sold: number
  /** sold + kept: the carats the supplier is paid for. */
  payable_mct: number
  supplier_payable_paise: number
  buyer_receivable_paise: number
  buyer_received_paise: number
  buyer_outstanding_paise: number
  profit_paise: number
  status: BatchStatus
  is_paid: boolean
}

export interface TradingBatchWithBalances extends TradingBatch {
  balances: BatchBalances
  buyer_names: string[]
}

export interface Inspection {
  id: number
  inspection_no: string
  batch_id: number
  batch_no: string
  buyer_id: number
  buyer_name: string
  date_sent: string
  carats_sent_mct: number
  asking_rate_paise: number | null
  invoice_no: string | null
  notes: string | null
  created_at: string
  updated_at: string
  voided_at: string | null
  void_reason: string | null
}

export interface InspectionBalances {
  approved: number
  rejected: number
  kept: number
  returned: number
  remaining: number
  pending_rejected: number
  receivable_paise: number
  received_paise: number
  outstanding_paise: number
}

export interface InspectionWithBalances extends Inspection {
  balances: InspectionBalances
}

export interface InspectionResult {
  id: number
  inspection_id: number
  result_date: string
  approved_mct: number
  rejected_mct: number
  final_rate_paise: number
  approved_amount_paise: number
  notes: string | null
  created_at: string
  updated_at: string
  voided_at: string | null
  void_reason: string | null
}

export type RejectionDecision = 'KEEP' | 'RETURN_TO_SUPPLIER'

export type KeepMode = 'TO_STOCK' | 'BACK_IN_HAND'

export interface RejectionAction {
  id: number
  batch_id: number
  batch_no: string
  /** null = done straight from the batch's In Hand stock. */
  inspection_id: number | null
  inspection_no: string | null
  action_date: string
  decision: RejectionDecision
  /** Only for KEEP: TO_STOCK (into Natural / Lab Grown stock) or BACK_IN_HAND (old records). */
  keep_mode: KeepMode | null
  carats_mct: number
  /** The lot a TO_STOCK Keep created. */
  lot_id: number | null
  lot_no: string | null
  notes: string | null
  created_at: string
  updated_at: string
  voided_at: string | null
  void_reason: string | null
}

export interface RejectionActionCreated {
  action: RejectionAction
  batch: TradingBatchWithBalances
}

// ===== Payments =====
export interface SupplierPayment {
  id: number
  batch_id: number
  batch_no: string
  payment_date: string
  paid_mct: number
  rate_paise: number
  amount_paise: number
  notes: string | null
  created_at: string
  updated_at: string
  voided_at: string | null
  void_reason: string | null
}

export interface BuyerPayment {
  id: number
  approval_id: number | null
  inspection_id: number | null
  ref_no: string
  buyer_id: number
  buyer_name: string
  payment_date: string
  amount_paise: number
  notes: string | null
  created_at: string
  updated_at: string
  voided_at: string | null
  void_reason: string | null
}

// ===== Document pickers =====
export interface EligibleLot {
  id: number
  lot_no: string
  diamond_type: DiamondType
  shape: string
  size: string
  colour: string | null
  clarity: string | null
  available_mct: number
  purchase_rate_paise: number
  supplier_name: string
}

export interface EligibleBatch {
  id: number
  batch_no: string
  diamond_type: DiamondType
  shape: string
  size: string
  colour: string | null
  clarity: string | null
  in_hand_mct: number
  supplier_rate_paise: number
  supplier_name: string
}

export interface EligibleApproval {
  id: number
  approval_no: string
  lot_no: string
  buyer_name: string
  remaining_mct: number
}

export interface EligibleInspection {
  id: number
  inspection_no: string
  batch_no: string
  buyer_name: string
  remaining_mct: number
}

export interface PendingRejectedInspection {
  id: number
  inspection_no: string
  batch_id: number
  batch_no: string
  diamond_type: DiamondType
  buyer_name: string
  pending_mct: number
  last_rejected_date: string
}

export type PayableBatch = TradingBatchWithBalances

export interface OutstandingSource {
  kind: 'APPROVAL' | 'INSPECTION'
  id: number
  ref_no: string
  secondary_ref_no: string
  diamond_type: DiamondType
  buyer_id: number
  buyer_name: string
  approved_mct: number
  receivable_paise: number
  received_paise: number
  outstanding_paise: number
}

// ===== Audit =====
export type AuditAction = 'CREATE' | 'UPDATE' | 'VOID'

export interface AuditLogEntry {
  id: number
  at: string
  entity: string
  entity_id: number
  entity_label: string
  action: AuditAction
  before_json: string | null
  after_json: string | null
}

// ===== Events (All Transactions) =====
export type EventModule = 'NATURAL' | 'LAB_GROWN' | 'TRADING'

export interface EventRow {
  id: string
  date: string
  module: EventModule
  event: string
  ref_no: string
  party: string | null
  buyer: string | null
  supplier: string | null
  shape: string | null
  size: string | null
  colour: string | null
  clarity: string | null
  carats_mct: number | null
  rate_paise: number | null
  amount_paise: number | null
  invoice_no: string | null
  notes: string | null
  voided: boolean
}

export interface EventFilters {
  dateFrom?: string
  dateTo?: string
  module?: EventModule
  diamondType?: DiamondType
  eventTypes?: string[]
  party?: string
  buyer?: string
  supplier?: string
  invoiceNo?: string
  search?: string
  caratsMin?: number
  caratsMax?: number
  amountMin?: number
  amountMax?: number
  showVoided?: boolean
}

export interface EventPage {
  rows: EventRow[]
  total: number
  page: number
  pageSize: number
}

export interface MovementRow {
  date: string
  batchNo: string
  movement: string
  from: string
  to: string
  carats_mct: number | null
  rate_paise: number | null
  amount_paise: number | null
}

// ===== Dashboard =====
export interface SectionCardData {
  availableOrInHand: number
  onApprovalOrInInspection: number
  outstandingOrPayable: number
  balanceBar: { label: string; value: number; colorToken: string }[]
}

export interface NeedsAttentionItem {
  id: string
  kind: 'SUPPLIER_PAYMENT' | 'REJECTED_PENDING' | 'OPEN_RESULT' | 'BUYER_OUTSTANDING'
  description: string
  amountLabel: string
  ageDays: number
  refId: number
  refNo: string
}

export type MoneyPeriod = 'month' | 'year' | 'all'

export interface DashboardOverview {
  businessName: string
  natural: SectionCardData
  labGrown: SectionCardData
  trading: SectionCardData
  needsAttention: NeedsAttentionItem[]
  needsAttentionTotal: number
  money: {
    buyerOutstandingPaise: number
    supplierPayablePaise: number
    profitPaise: number
    period: MoneyPeriod
  }
  recentActivity: EventRow[]
}

// ===== Backup =====
export interface BackupInfo {
  fileName: string
  path: string
  sizeBytes: number
  createdAt: string
}

/** usb = pendrive kit, installed = PC install, portable = original pen-drive folder, dev = npm run dev */
export type AppLayoutMode = 'usb' | 'installed' | 'portable' | 'dev'

export interface AppInfo {
  version: string
  /** Folder holding diamond.db, backups and exports */
  dataDir: string
  mode: AppLayoutMode
}

export interface ImportSourceInfo {
  dir: string
  modifiedAt: string
  sizeBytes: number
}

export interface BackupStatus {
  lastBackupAt: string | null
  /** Second backup folder, or null when not set */
  mirrorDir: string | null
  /** False when the second folder is set but missing right now (e.g. USB drive unplugged) */
  mirrorAvailable: boolean
}

// ===== Ledgers =====
export type LedgerStatus = 'PAID' | 'PARTLY_PAID' | 'UNPAID' | 'NOTHING_DUE'

/** A date on which goods from a supplier invoice were taken: sold to a buyer or kept. */
export interface SupplierLedgerTake {
  date: string
  kind: 'SOLD' | 'KEPT'
  carats_mct: number
  /** Inspection number (sold) or the lot number the Keep created (kept). */
  ref_no: string
}

/** One supplier invoice = one trading batch. */
export interface SupplierLedgerInvoice {
  batch_id: number
  batch_no: string
  invoice_no: string | null
  supplier_id: number
  supplier_name: string
  diamond_type: DiamondType
  date: string
  shape: string
  size: string
  total_mct: number
  rate_paise: number
  invoice_amount_paise: number
  sold_mct: number
  kept_mct: number
  taken_mct: number
  pending_mct: number
  returned_mct: number
  /** Carats of the active Natural / Lab Grown lots created by this invoice's Keeps. */
  in_stock_mct: number
  takes: SupplierLedgerTake[]
  payable_paise: number
  paid_paise: number
  balance_paise: number
  paid_date: string | null
  status: LedgerStatus
  /** total − (taken + pending + returned). Must be 0. */
  tally_diff_mct: number
  /** kept − carats in the lots those Keeps created. Must be 0. */
  stock_diff_mct: number
}

/** A Natural / Lab Grown purchase (Add Stock). Paid for up front, so always Paid. */
export interface SupplierLedgerPurchase {
  lot_id: number
  lot_no: string
  invoice_no: string | null
  supplier_id: number
  supplier_name: string
  diamond_type: DiamondType
  date: string
  shape: string
  size: string
  carats_mct: number
  amount_paise: number
}

export interface SupplierLedger {
  invoices: SupplierLedgerInvoice[]
  purchases: SupplierLedgerPurchase[]
  purchase_totals: { carats_mct: number; amount_paise: number }
  totals: {
    total_mct: number
    taken_mct: number
    sold_mct: number
    kept_mct: number
    pending_mct: number
    returned_mct: number
    in_stock_mct: number
    invoice_amount_paise: number
    payable_paise: number
    paid_paise: number
    balance_paise: number
    tally_diff_mct: number
    stock_diff_mct: number
  }
}

export type PartyLedgerKind = 'APPROVAL' | 'INSPECTION'
export type LedgerModule = 'NATURAL' | 'LAB_GROWN' | 'TRADING'

export interface PartyLedgerRow {
  key: string
  date: string
  doc_no: string
  invoice_no: string | null
  kind: PartyLedgerKind
  side: 'BUYER'
  module: LedgerModule
  party_id: number
  party_name: string
  party_diamond_type: DiamondType
  carats_mct: number
  amount_paise: number
  paid_paise: number
  balance_paise: number
  /** Running balance for this party, in date order over the rows shown. */
  running_balance_paise: number
  status: LedgerStatus
  /** Which existing drawer opens for this row. */
  lot_id: number | null
  batch_id: number | null
  /** The row's own document (exactly one is set). */
  approval_id: number | null
  inspection_id: number | null
}

export interface PartyLedger {
  rows: PartyLedgerRow[]
  totals: {
    carats_mct: number
    amount_paise: number
    paid_paise: number
    balance_paise: number
    /** Owed to you by buyers. */
    receivable_balance_paise: number
  }
}
