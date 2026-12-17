import { contextBridge, ipcRenderer } from 'electron'
import type {
  ApprovalResult,
  ApprovalWithBalances,
  ApiResult,
  AuditLogEntry,
  BackupInfo,
  AppInfo,
  BackupStatus,
  ImportSourceInfo,
  BuyerPayment,
  DashboardOverview,
  DiamondType,
  EligibleBatch,
  EligibleLot,
  EventPage,
  InspectionResult,
  InspectionWithBalances,
  MasterOption,
  MovementRow,
  MoneyPeriod,
  OutstandingSource,
  Party,
  PayableBatch,
  PendingRejectedInspection,
  SupplierLedger,
  PartyLedger,
  RejectionAction,
  RejectionActionCreated,
  Settings,
  StockLotWithBalances,
  SupplierPayment,
  TradingBatchWithBalances
} from '@shared/types'
import type {
  ApprovalCreateInput,
  ApprovalResultCreateInput,
  ApprovalResultVoidInput,
  ApprovalUpdateInput,
  ApprovalVoidInput,
  AuthChangeInput,
  AuthSetupInput,
  BatchCreateInput,
  BatchListInput,
  BatchUpdateInput,
  BatchVoidInput,
  BuyerPaymentCreateInput,
  BuyerPaymentVoidInput,
  InspectionCreateInput,
  InspectionResultCreateInput,
  InspectionResultVoidInput,
  InspectionUpdateInput,
  InspectionVoidInput,
  LotCreateInput,
  LotListInput,
  LotUpdateInput,
  LotVoidInput,
  MasterCreateInput,
  MasterDeleteInput,
  MasterListInput,
  MasterRenameInput,
  MasterReorderInput,
  MasterSetActiveInput,
  PartyCreateInput,
  PartyDeleteInput,
  PartyListInput,
  PartySetActiveInput,
  PartyUpdateInput,
  PreviewBatchNoInput,
  PreviewLotNoInput,
  RejectionActionCreateInput,
  RejectionActionVoidInput,
  RejectionActionListInput,
  SupplierLedgerFilters,
  PartyLedgerFilters,
  BackupRestoreInput,
  DataResetInput,
  DataMoveInput,
  EventListInput,
  MovementsListInput,
  SettingsUpdateInput,
  SupplierPaymentCreateInput,
  SupplierPaymentVoidInput
} from '@shared/schemas'

const api = {
  app: {
    info: (): Promise<ApiResult<AppInfo>> =>
      ipcRenderer.invoke('app:info')
  },
  settings: {
    get: (): Promise<ApiResult<Settings>> => ipcRenderer.invoke('settings:get'),
    update: (payload: SettingsUpdateInput): Promise<ApiResult<Settings>> =>
      ipcRenderer.invoke('settings:update', payload)
  },
  auth: {
    isSetup: (): Promise<ApiResult<boolean>> => ipcRenderer.invoke('auth:isSetup'),
    setup: (payload: AuthSetupInput): Promise<ApiResult<Settings>> =>
      ipcRenderer.invoke('auth:setup', payload),
    change: (payload: AuthChangeInput): Promise<ApiResult<boolean>> =>
      ipcRenderer.invoke('auth:change', payload)
  },
  masters: {
    list: (payload?: MasterListInput): Promise<ApiResult<MasterOption[]>> =>
      ipcRenderer.invoke('masters:list', payload),
    create: (payload: MasterCreateInput): Promise<ApiResult<MasterOption>> =>
      ipcRenderer.invoke('masters:create', payload),
    rename: (payload: MasterRenameInput): Promise<ApiResult<MasterOption>> =>
      ipcRenderer.invoke('masters:rename', payload),
    reorder: (payload: MasterReorderInput): Promise<ApiResult<boolean>> =>
      ipcRenderer.invoke('masters:reorder', payload),
    setActive: (payload: MasterSetActiveInput): Promise<ApiResult<MasterOption>> =>
      ipcRenderer.invoke('masters:setActive', payload),
    delete: (payload: MasterDeleteInput): Promise<ApiResult<boolean>> =>
      ipcRenderer.invoke('masters:delete', payload)
  },
  parties: {
    list: (payload?: PartyListInput): Promise<ApiResult<Party[]>> =>
      ipcRenderer.invoke('parties:list', payload),
    create: (payload: PartyCreateInput): Promise<ApiResult<Party>> =>
      ipcRenderer.invoke('parties:create', payload),
    update: (payload: PartyUpdateInput): Promise<ApiResult<Party>> =>
      ipcRenderer.invoke('parties:update', payload),
    setActive: (payload: PartySetActiveInput): Promise<ApiResult<Party>> =>
      ipcRenderer.invoke('parties:setActive', payload),
    delete: (payload: PartyDeleteInput): Promise<ApiResult<boolean>> =>
      ipcRenderer.invoke('parties:delete', payload)
  },
  lots: {
    list: (payload: LotListInput): Promise<ApiResult<StockLotWithBalances[]>> =>
      ipcRenderer.invoke('lots:list', payload),
    get: (payload: { id: number }): Promise<ApiResult<StockLotWithBalances>> =>
      ipcRenderer.invoke('lots:get', payload),
    create: (payload: LotCreateInput): Promise<ApiResult<StockLotWithBalances>> =>
      ipcRenderer.invoke('lots:create', payload),
    update: (payload: LotUpdateInput): Promise<ApiResult<StockLotWithBalances>> =>
      ipcRenderer.invoke('lots:update', payload),
    void: (payload: LotVoidInput): Promise<ApiResult<boolean>> => ipcRenderer.invoke('lots:void', payload),
    previewNo: (payload: PreviewLotNoInput): Promise<ApiResult<string>> =>
      ipcRenderer.invoke('lots:previewNo', payload)
  },
  approvals: {
    list: (payload?: {
      diamondType?: DiamondType
      lotId?: number
      showVoided?: boolean
    }): Promise<ApiResult<ApprovalWithBalances[]>> => ipcRenderer.invoke('approvals:list', payload),
    listOpen: (payload?: { diamondType?: DiamondType }): Promise<ApiResult<ApprovalWithBalances[]>> =>
      ipcRenderer.invoke('approvals:listOpen', payload),
    listEligibleLots: (payload: { diamondType: DiamondType }): Promise<ApiResult<EligibleLot[]>> =>
      ipcRenderer.invoke('approvals:listEligibleLots', payload),
    create: (payload: ApprovalCreateInput): Promise<ApiResult<ApprovalWithBalances>> =>
      ipcRenderer.invoke('approvals:create', payload),
    update: (payload: ApprovalUpdateInput): Promise<ApiResult<ApprovalWithBalances>> =>
      ipcRenderer.invoke('approvals:update', payload),
    void: (payload: ApprovalVoidInput): Promise<ApiResult<boolean>> =>
      ipcRenderer.invoke('approvals:void', payload),
    listResults: (payload: { approvalId: number }): Promise<ApiResult<ApprovalResult[]>> =>
      ipcRenderer.invoke('approvals:listResults', payload)
  },
  approvalResults: {
    create: (payload: ApprovalResultCreateInput): Promise<ApiResult<ApprovalWithBalances>> =>
      ipcRenderer.invoke('approvalResults:create', payload),
    void: (payload: ApprovalResultVoidInput): Promise<ApiResult<boolean>> =>
      ipcRenderer.invoke('approvalResults:void', payload)
  },
  batches: {
    list: (payload: BatchListInput): Promise<ApiResult<TradingBatchWithBalances[]>> =>
      ipcRenderer.invoke('batches:list', payload),
    get: (payload: { id: number }): Promise<ApiResult<TradingBatchWithBalances>> =>
      ipcRenderer.invoke('batches:get', payload),
    create: (payload: BatchCreateInput): Promise<ApiResult<TradingBatchWithBalances>> =>
      ipcRenderer.invoke('batches:create', payload),
    update: (payload: BatchUpdateInput): Promise<ApiResult<TradingBatchWithBalances>> =>
      ipcRenderer.invoke('batches:update', payload),
    void: (payload: BatchVoidInput): Promise<ApiResult<boolean>> => ipcRenderer.invoke('batches:void', payload),
    previewNo: (payload: PreviewBatchNoInput): Promise<ApiResult<string>> =>
      ipcRenderer.invoke('batches:previewNo', payload)
  },
  inspections: {
    list: (payload?: {
      diamondType?: DiamondType
      batchId?: number
      showVoided?: boolean
    }): Promise<ApiResult<InspectionWithBalances[]>> => ipcRenderer.invoke('inspections:list', payload),
    listOpen: (payload?: { diamondType?: DiamondType }): Promise<ApiResult<InspectionWithBalances[]>> =>
      ipcRenderer.invoke('inspections:listOpen', payload),
    listPendingRejected: (payload?: { diamondType?: DiamondType }): Promise<ApiResult<PendingRejectedInspection[]>> =>
      ipcRenderer.invoke('inspections:listPendingRejected', payload),
    listEligibleBatches: (payload?: { diamondType?: DiamondType }): Promise<ApiResult<EligibleBatch[]>> =>
      ipcRenderer.invoke('inspections:listEligibleBatches', payload),
    create: (payload: InspectionCreateInput): Promise<ApiResult<InspectionWithBalances>> =>
      ipcRenderer.invoke('inspections:create', payload),
    update: (payload: InspectionUpdateInput): Promise<ApiResult<InspectionWithBalances>> =>
      ipcRenderer.invoke('inspections:update', payload),
    void: (payload: InspectionVoidInput): Promise<ApiResult<boolean>> =>
      ipcRenderer.invoke('inspections:void', payload),
    listResults: (payload: { inspectionId: number }): Promise<ApiResult<InspectionResult[]>> =>
      ipcRenderer.invoke('inspections:listResults', payload)
  },
  inspectionResults: {
    create: (payload: InspectionResultCreateInput): Promise<ApiResult<InspectionWithBalances>> =>
      ipcRenderer.invoke('inspectionResults:create', payload),
    void: (payload: InspectionResultVoidInput): Promise<ApiResult<boolean>> =>
      ipcRenderer.invoke('inspectionResults:void', payload)
  },
  rejectionActions: {
    create: (payload: RejectionActionCreateInput): Promise<ApiResult<RejectionActionCreated>> =>
      ipcRenderer.invoke('rejectionActions:create', payload),
    list: (payload: RejectionActionListInput): Promise<ApiResult<RejectionAction[]>> =>
      ipcRenderer.invoke('rejectionActions:list', payload),
    void: (payload: RejectionActionVoidInput): Promise<ApiResult<boolean>> =>
      ipcRenderer.invoke('rejectionActions:void', payload)
  },
  supplierPayments: {
    listPayable: (): Promise<ApiResult<PayableBatch[]>> => ipcRenderer.invoke('supplierPayments:listPayable'),
    get: (payload: { id: number }): Promise<ApiResult<SupplierPayment>> =>
      ipcRenderer.invoke('supplierPayments:get', payload),
    create: (payload: SupplierPaymentCreateInput): Promise<ApiResult<SupplierPayment>> =>
      ipcRenderer.invoke('supplierPayments:create', payload),
    void: (payload: SupplierPaymentVoidInput): Promise<ApiResult<boolean>> =>
      ipcRenderer.invoke('supplierPayments:void', payload)
  },
  buyerPayments: {
    listOutstanding: (): Promise<ApiResult<OutstandingSource[]>> =>
      ipcRenderer.invoke('buyerPayments:listOutstanding'),
    create: (payload: BuyerPaymentCreateInput): Promise<ApiResult<BuyerPayment>> =>
      ipcRenderer.invoke('buyerPayments:create', payload),
    void: (payload: BuyerPaymentVoidInput): Promise<ApiResult<boolean>> =>
      ipcRenderer.invoke('buyerPayments:void', payload)
  },
  events: {
    list: (payload: EventListInput): Promise<ApiResult<EventPage>> => ipcRenderer.invoke('events:list', payload),
    movements: (payload?: MovementsListInput): Promise<ApiResult<MovementRow[]>> =>
      ipcRenderer.invoke('events:movements', payload)
  },
  dashboard: {
    overview: (payload: { period: MoneyPeriod }): Promise<ApiResult<DashboardOverview>> =>
      ipcRenderer.invoke('dashboard:overview', payload)
  },
  audit: {
    list: (payload?: {
      entity?: string
      entityId?: number
      page?: number
      pageSize?: number
    }): Promise<ApiResult<{ rows: AuditLogEntry[]; total: number }>> => ipcRenderer.invoke('audit:list', payload)
  },
  backup: {
    status: (): Promise<ApiResult<BackupStatus>> => ipcRenderer.invoke('backup:status'),
    now: (): Promise<ApiResult<BackupInfo>> => ipcRenderer.invoke('backup:now'),
    list: (): Promise<ApiResult<BackupInfo[]>> => ipcRenderer.invoke('backup:list'),
    restore: (payload: BackupRestoreInput): Promise<ApiResult<boolean>> =>
      ipcRenderer.invoke('backup:restore', payload),
    saveCopyAs: (): Promise<ApiResult<string | null>> => ipcRenderer.invoke('backup:saveCopyAs'),
    chooseMirrorFolder: (): Promise<ApiResult<BackupStatus>> => ipcRenderer.invoke('backup:chooseMirrorFolder'),
    clearMirrorFolder: (): Promise<ApiResult<BackupStatus>> => ipcRenderer.invoke('backup:clearMirrorFolder')
  },
  data: {
    reset: (payload: DataResetInput): Promise<ApiResult<boolean>> => ipcRenderer.invoke('data:reset', payload),
    pcInstallInfo: (): Promise<ApiResult<ImportSourceInfo | null>> => ipcRenderer.invoke('data:pcInstallInfo'),
    chooseImportFolder: (): Promise<ApiResult<ImportSourceInfo | null>> => ipcRenderer.invoke('data:chooseImportFolder'),
    moveToThisDrive: (payload: DataMoveInput): Promise<ApiResult<boolean>> =>
      ipcRenderer.invoke('data:moveToThisDrive', payload)
  },
  pdf: {
    batchStatement: (payload: { batchId: number }): Promise<ApiResult<{ savedPath: string | null; outsideDrive: boolean }>> =>
      ipcRenderer.invoke('pdf:batchStatement', payload),
    supplierInvoice: (payload: { batchId: number }): Promise<ApiResult<{ savedPath: string | null; outsideDrive: boolean }>> =>
      ipcRenderer.invoke('pdf:supplierInvoice', payload),
    supplierVoucher: (payload: {
      paymentId: number
    }): Promise<ApiResult<{ savedPath: string | null; outsideDrive: boolean }>> =>
      ipcRenderer.invoke('pdf:supplierVoucher', payload),
    lotStatement: (payload: { lotId: number }): Promise<ApiResult<{ savedPath: string | null; outsideDrive: boolean }>> =>
      ipcRenderer.invoke('pdf:lotStatement', payload),
    stockReport: (payload: {
      diamondType: DiamondType
    }): Promise<ApiResult<{ savedPath: string | null; outsideDrive: boolean }>> =>
      ipcRenderer.invoke('pdf:stockReport', payload),
    transactionsReport: (payload?: {
      filters?: EventListInput['filters']
    }): Promise<ApiResult<{ savedPath: string | null; outsideDrive: boolean }>> =>
      ipcRenderer.invoke('pdf:transactionsReport', payload),
    movementsReport: (payload?: MovementsListInput): Promise<ApiResult<{ savedPath: string | null; outsideDrive: boolean }>> =>
      ipcRenderer.invoke('pdf:movementsReport', payload),
    supplierLedger: (payload: SupplierLedgerFilters): Promise<ApiResult<{ savedPath: string | null; outsideDrive: boolean }>> =>
      ipcRenderer.invoke('pdf:supplierLedger', payload),
    partyLedger: (payload: PartyLedgerFilters): Promise<ApiResult<{ savedPath: string | null; outsideDrive: boolean }>> =>
      ipcRenderer.invoke('pdf:partyLedger', payload)
  },
  ledgers: {
    supplier: (payload: SupplierLedgerFilters): Promise<ApiResult<SupplierLedger>> =>
      ipcRenderer.invoke('ledgers:supplier', payload),
    party: (payload: PartyLedgerFilters): Promise<ApiResult<PartyLedger>> => ipcRenderer.invoke('ledgers:party', payload)
  },
  system: {
    onStorageLost: (callback: () => void): (() => void) => {
      const listener = (): void => callback()
      ipcRenderer.on('storage:lost', listener)
      return () => ipcRenderer.removeListener('storage:lost', listener)
    },
    onDriveNonRemovable: (callback: () => void): (() => void) => {
      const listener = (): void => callback()
      ipcRenderer.on('drive:non-removable', listener)
      return () => ipcRenderer.removeListener('drive:non-removable', listener)
    },
    onBackupDone: (callback: () => void): (() => void) => {
      const listener = (): void => callback()
      ipcRenderer.on('backup:done', listener)
      return () => ipcRenderer.removeListener('backup:done', listener)
    }
  }
}

contextBridge.exposeInMainWorld('api', api)

export type Api = typeof api
