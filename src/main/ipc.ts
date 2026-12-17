import { app, type BrowserWindow } from 'electron'
import type Database from 'better-sqlite3'
import { handle, IpcError } from './ipcResult'
import { getSettings, updateSettings } from './services/settings'
import { isAuthSetup, setupPassword, changePassword, verifyStoredPassword } from './auth'
import {
  settingsUpdateSchema,
  authSetupSchema,
  authChangeSchema,
  masterListSchema,
  masterCreateSchema,
  masterRenameSchema,
  masterReorderSchema,
  masterSetActiveSchema,
  masterDeleteSchema,
  partyListSchema,
  partyCreateSchema,
  partyUpdateSchema,
  partySetActiveSchema,
  partyDeleteSchema,
  lotCreateSchema,
  lotUpdateSchema,
  lotVoidSchema,
  lotListSchema,
  previewLotNoSchema,
  approvalCreateSchema,
  approvalUpdateSchema,
  approvalVoidSchema,
  approvalResultCreateSchema,
  approvalResultVoidSchema,
  batchCreateSchema,
  batchUpdateSchema,
  batchVoidSchema,
  batchListSchema,
  previewBatchNoSchema,
  inspectionCreateSchema,
  inspectionUpdateSchema,
  inspectionVoidSchema,
  inspectionResultCreateSchema,
  inspectionResultVoidSchema,
  rejectionActionCreateSchema,
  rejectionActionVoidSchema,
  rejectionActionListSchema,
  supplierLedgerFiltersSchema,
  partyLedgerFiltersSchema,
  supplierPaymentCreateSchema,
  supplierPaymentVoidSchema,
  buyerPaymentCreateSchema,
  buyerPaymentVoidSchema,
  eventListSchema,
  eventFiltersSchema,
  movementsListSchema,
  backupRestoreSchema,
  dataResetSchema,
  dataMoveSchema,
  type SettingsUpdateInput,
  type AuthSetupInput,
  type AuthChangeInput,
  type MasterListInput,
  type MasterCreateInput,
  type MasterRenameInput,
  type MasterReorderInput,
  type MasterSetActiveInput,
  type MasterDeleteInput,
  type PartyListInput,
  type PartyCreateInput,
  type PartyUpdateInput,
  type PartySetActiveInput,
  type PartyDeleteInput,
  type LotCreateInput,
  type LotUpdateInput,
  type LotVoidInput,
  type LotListInput,
  type PreviewLotNoInput,
  type ApprovalCreateInput,
  type ApprovalUpdateInput,
  type ApprovalVoidInput,
  type ApprovalResultCreateInput,
  type ApprovalResultVoidInput,
  type BatchCreateInput,
  type BatchUpdateInput,
  type BatchVoidInput,
  type BatchListInput,
  type PreviewBatchNoInput,
  type InspectionCreateInput,
  type InspectionUpdateInput,
  type InspectionVoidInput,
  type InspectionResultCreateInput,
  type InspectionResultVoidInput,
  type RejectionActionCreateInput,
  type RejectionActionVoidInput,
  type RejectionActionListInput,
  type SupplierPaymentCreateInput,
  type SupplierPaymentVoidInput,
  type BuyerPaymentCreateInput,
  type BuyerPaymentVoidInput,
  type EventListInput,
  type EventFiltersInput,
  type MovementsListInput,
  type BackupRestoreInput,
  type DataResetInput,
  type DataMoveInput
} from '@shared/schemas'
import { DATA_DIR, LAYOUT_MODE } from './paths'
import { chooseImportFolder, findPcInstallData, moveDataToThisDrive } from './moveData'
import {
  listMasterOptions,
  createMasterOption,
  renameMasterOption,
  reorderMasterOptions,
  setMasterOptionActive,
  deleteMasterOption
} from './services/masters'
import { listParties, createParty, updateParty, setPartyActive, deleteParty } from './services/parties'
import { listLots, createLot, updateLot, voidLot, previewLotNo, getLotWithBalances } from './services/lots'
import {
  listApprovals,
  listOpenApprovals,
  listEligibleLots,
  createApproval,
  updateApproval,
  voidApproval,
  createApprovalResult,
  voidApprovalResult,
  listApprovalResults
} from './services/approvals'
import { listBatches, createBatch, updateBatch, voidBatch, previewBatchNo, getBatchWithBalances } from './services/batches'
import {
  listInspections,
  listOpenInspections,
  listEligibleBatches,
  listPendingRejectedInspections,
  createInspection,
  updateInspection,
  voidInspection,
  createInspectionResult,
  voidInspectionResult,
  listInspectionResults,
} from './services/inspections'
import { createRejectionAction, listRejectionActions, voidRejectionAction } from './services/rejectionActions'
import { getPartyLedger, getSupplierLedger } from './services/ledgers'
import {
  listPayableBatches,
  getSupplierPayment,
  createSupplierPayment,
  voidSupplierPayment,
  listOutstandingSources,
  createBuyerPayment,
  voidBuyerPayment
} from './services/payments'
import { listEvents, listMovements, listOwnedMovements } from './services/events'
import { getDashboardOverview } from './services/dashboard'
import { listAuditLog } from './services/audit'
import {
  backupNow,
  chooseMirrorFolder,
  clearMirrorFolder,
  getBackupStatus,
  listBackups,
  restoreFromBackup,
  saveCopyAs
} from './backup'
import { resetData } from './services/reset'
import {
  exportBatchStatement,
  exportLotStatement,
  exportMovementsReport,
  exportStockReport,
  exportSupplierVoucher,
  exportSupplierInvoice,
  exportTransactionsReport,
  exportPartyLedger,
  exportSupplierLedger
} from './services/pdfExport'

export function registerIpcHandlers(db: Database.Database, mainWindow: BrowserWindow): void {
  handle('app:info', () => ({
    version: app.getVersion(),
    dataDir: DATA_DIR,
    mode: LAYOUT_MODE
  }))

  handle('settings:get', () => getSettings(db))

  handle('settings:update', (payload: SettingsUpdateInput) => {
    const input = settingsUpdateSchema.parse(payload)
    return updateSettings(db, input)
  })

  handle('auth:isSetup', () => isAuthSetup(db))

  handle('auth:setup', (payload: AuthSetupInput) => {
    if (isAuthSetup(db)) {
      throw new IpcError('VALIDATION', 'Setup has already been completed')
    }
    const input = authSetupSchema.parse(payload)
    updateSettings(db, { business_name: input.business_name, business_phone: input.business_phone })
    setupPassword(db, input.password)
    return getSettings(db)
  })

  handle('auth:change', (payload: AuthChangeInput) => {
    const input = authChangeSchema.parse(payload)
    const changed = changePassword(db, input.old_password, input.new_password)
    if (!changed) {
      throw new IpcError('AUTH', 'Current password is incorrect', 'old_password')
    }
    return true
  })

  // ===== Masters =====
  handle('masters:list', (payload: MasterListInput) => {
    const input = masterListSchema.parse(payload ?? {})
    return listMasterOptions(db, input.category)
  })

  handle('masters:create', (payload: MasterCreateInput) => {
    const input = masterCreateSchema.parse(payload)
    return createMasterOption(db, input.category, input.value)
  })

  handle('masters:rename', (payload: MasterRenameInput) => {
    const input = masterRenameSchema.parse(payload)
    return renameMasterOption(db, input.id, input.value, input.alsoUpdateRecords)
  })

  handle('masters:reorder', (payload: MasterReorderInput) => {
    const input = masterReorderSchema.parse(payload)
    reorderMasterOptions(db, input.category, input.orderedIds)
    return true
  })

  handle('masters:setActive', (payload: MasterSetActiveInput) => {
    const input = masterSetActiveSchema.parse(payload)
    return setMasterOptionActive(db, input.id, input.isActive)
  })

  handle('masters:delete', (payload: MasterDeleteInput) => {
    const input = masterDeleteSchema.parse(payload)
    deleteMasterOption(db, input.id)
    return true
  })

  // ===== Parties =====
  handle('parties:list', (payload: PartyListInput) => {
    const input = partyListSchema.parse(payload ?? {})
    return listParties(db, input)
  })

  handle('parties:create', (payload: PartyCreateInput) => {
    const input = partyCreateSchema.parse(payload)
    return createParty(db, input)
  })

  handle('parties:update', (payload: PartyUpdateInput) => {
    const input = partyUpdateSchema.parse(payload)
    return updateParty(db, input.id, input)
  })

  handle('parties:setActive', (payload: PartySetActiveInput) => {
    const input = partySetActiveSchema.parse(payload)
    return setPartyActive(db, input.id, input.isActive)
  })

  handle('parties:delete', (payload: PartyDeleteInput) => {
    const input = partyDeleteSchema.parse(payload)
    deleteParty(db, input.id)
    return true
  })

  // ===== Stock lots =====
  handle('lots:list', (payload: LotListInput) => {
    const input = lotListSchema.parse(payload)
    return listLots(db, input)
  })

  handle('lots:get', (payload: { id: number }) => getLotWithBalances(db, payload.id))

  handle('lots:create', (payload: LotCreateInput) => {
    const input = lotCreateSchema.parse(payload)
    return createLot(db, input)
  })

  handle('lots:update', (payload: LotUpdateInput) => {
    const input = lotUpdateSchema.parse(payload)
    return updateLot(db, input)
  })

  handle('lots:void', (payload: LotVoidInput) => {
    const input = lotVoidSchema.parse(payload)
    voidLot(db, input.id, input.reason)
    return true
  })

  handle('lots:previewNo', (payload: PreviewLotNoInput) => {
    const input = previewLotNoSchema.parse(payload)
    return previewLotNo(db, input.diamond_type, input.purchase_date)
  })

  // ===== Approvals =====
  handle('approvals:list', (payload: { diamondType?: 'NATURAL' | 'LAB_GROWN'; lotId?: number; showVoided?: boolean }) =>
    listApprovals(db, payload ?? {})
  )

  handle('approvals:listOpen', (payload: { diamondType?: 'NATURAL' | 'LAB_GROWN' }) =>
    listOpenApprovals(db, payload?.diamondType)
  )

  handle('approvals:listEligibleLots', (payload: { diamondType: 'NATURAL' | 'LAB_GROWN' }) =>
    listEligibleLots(db, payload.diamondType)
  )

  handle('approvals:create', (payload: ApprovalCreateInput) => {
    const input = approvalCreateSchema.parse(payload)
    return createApproval(db, input)
  })

  handle('approvals:update', (payload: ApprovalUpdateInput) => {
    const input = approvalUpdateSchema.parse(payload)
    return updateApproval(db, input)
  })

  handle('approvals:void', (payload: ApprovalVoidInput) => {
    const input = approvalVoidSchema.parse(payload)
    voidApproval(db, input.id, input.reason)
    return true
  })

  handle('approvals:listResults', (payload: { approvalId: number }) => listApprovalResults(db, payload.approvalId))

  handle('approvalResults:create', (payload: ApprovalResultCreateInput) => {
    const input = approvalResultCreateSchema.parse(payload)
    return createApprovalResult(db, input)
  })

  handle('approvalResults:void', (payload: ApprovalResultVoidInput) => {
    const input = approvalResultVoidSchema.parse(payload)
    voidApprovalResult(db, input.id, input.reason)
    return true
  })

  // ===== Trading batches =====
  handle('batches:list', (payload: BatchListInput) => {
    const input = batchListSchema.parse(payload)
    return listBatches(db, input)
  })

  handle('batches:get', (payload: { id: number }) => getBatchWithBalances(db, payload.id))

  handle('batches:create', (payload: BatchCreateInput) => {
    const input = batchCreateSchema.parse(payload)
    return createBatch(db, input)
  })

  handle('batches:update', (payload: BatchUpdateInput) => {
    const input = batchUpdateSchema.parse(payload)
    return updateBatch(db, input)
  })

  handle('batches:void', (payload: BatchVoidInput) => {
    const input = batchVoidSchema.parse(payload)
    voidBatch(db, input.id, input.reason)
    return true
  })

  handle('batches:previewNo', (payload: PreviewBatchNoInput) => {
    const input = previewBatchNoSchema.parse(payload)
    return previewBatchNo(db, input.date_received)
  })

  // ===== Inspections =====
  handle('inspections:list', (payload: { diamondType?: 'NATURAL' | 'LAB_GROWN'; batchId?: number; showVoided?: boolean }) =>
    listInspections(db, payload ?? {})
  )

  handle('inspections:listOpen', (payload: { diamondType?: 'NATURAL' | 'LAB_GROWN' }) =>
    listOpenInspections(db, payload?.diamondType)
  )

  handle('inspections:listPendingRejected', (payload: { diamondType?: 'NATURAL' | 'LAB_GROWN' }) =>
    listPendingRejectedInspections(db, payload?.diamondType)
  )

  handle('inspections:listEligibleBatches', (payload?: { diamondType?: 'NATURAL' | 'LAB_GROWN' }) =>
    listEligibleBatches(db, payload?.diamondType)
  )

  handle('inspections:create', (payload: InspectionCreateInput) => {
    const input = inspectionCreateSchema.parse(payload)
    return createInspection(db, input)
  })

  handle('inspections:update', (payload: InspectionUpdateInput) => {
    const input = inspectionUpdateSchema.parse(payload)
    return updateInspection(db, input)
  })

  handle('inspections:void', (payload: InspectionVoidInput) => {
    const input = inspectionVoidSchema.parse(payload)
    voidInspection(db, input.id, input.reason)
    return true
  })

  handle('inspections:listResults', (payload: { inspectionId: number }) => listInspectionResults(db, payload.inspectionId))

  handle('inspectionResults:create', (payload: InspectionResultCreateInput) => {
    const input = inspectionResultCreateSchema.parse(payload)
    return createInspectionResult(db, input)
  })

  handle('inspectionResults:void', (payload: InspectionResultVoidInput) => {
    const input = inspectionResultVoidSchema.parse(payload)
    voidInspectionResult(db, input.id, input.reason)
    return true
  })

  // ===== Rejection actions =====
  handle('rejectionActions:create', (payload: RejectionActionCreateInput) => {
    const input = rejectionActionCreateSchema.parse(payload)
    return createRejectionAction(db, input)
  })

  handle('rejectionActions:list', (payload: RejectionActionListInput) => {
    const input = rejectionActionListSchema.parse(payload)
    return listRejectionActions(db, input.batchId)
  })

  handle('rejectionActions:void', (payload: RejectionActionVoidInput) => {
    const input = rejectionActionVoidSchema.parse(payload)
    voidRejectionAction(db, input.id, input.reason)
    return true
  })

  // ===== Supplier payments =====
  handle('supplierPayments:listPayable', () => listPayableBatches(db))

  handle('supplierPayments:get', (payload: { id: number }) => getSupplierPayment(db, payload.id))

  handle('supplierPayments:create', (payload: SupplierPaymentCreateInput) => {
    const input = supplierPaymentCreateSchema.parse(payload)
    return createSupplierPayment(db, input)
  })

  handle('supplierPayments:void', (payload: SupplierPaymentVoidInput) => {
    const input = supplierPaymentVoidSchema.parse(payload)
    voidSupplierPayment(db, input.id, input.reason)
    return true
  })

  // ===== Buyer payments =====
  handle('buyerPayments:listOutstanding', () => listOutstandingSources(db))

  handle('buyerPayments:create', (payload: BuyerPaymentCreateInput) => {
    const input = buyerPaymentCreateSchema.parse(payload)
    return createBuyerPayment(db, input)
  })

  handle('buyerPayments:void', (payload: BuyerPaymentVoidInput) => {
    const input = buyerPaymentVoidSchema.parse(payload)
    voidBuyerPayment(db, input.id, input.reason)
    return true
  })

  // ===== Events (All Transactions / Movements) =====
  handle('events:list', (payload: EventListInput) => {
    const input = eventListSchema.parse(payload)
    return listEvents(db, input.filters, input.page, input.pageSize)
  })

  handle('events:movements', (payload: MovementsListInput) => {
    const input = movementsListSchema.parse(payload ?? {})
    if (input.diamondType) return listOwnedMovements(db, input.diamondType)
    return listMovements(db, input.batchId ?? null)
  })

  // ===== Dashboard =====
  handle('dashboard:overview', (payload: { period?: 'month' | 'year' | 'all' }) =>
    getDashboardOverview(db, payload?.period ?? 'month')
  )

  // ===== Audit =====
  handle('audit:list', (payload: { entity?: string; entityId?: number; page?: number; pageSize?: number }) =>
    listAuditLog(db, {
      entity: payload?.entity,
      entityId: payload?.entityId,
      page: payload?.page ?? 1,
      pageSize: payload?.pageSize ?? 50
    })
  )

  // ===== Backup / Restore / Reset =====
  handle('backup:status', () => getBackupStatus(db))

  handle('backup:now', async () => {
    const info = await backupNow(db)
    if (!mainWindow.isDestroyed()) mainWindow.webContents.send('backup:done')
    return info
  })

  handle('backup:list', () => listBackups())

  handle('backup:restore', async (payload: BackupRestoreInput) => {
    const input = backupRestoreSchema.parse(payload)
    await restoreFromBackup(db, input.fileName, input.password)
    return true
  })

  handle('backup:chooseMirrorFolder', async () => {
    await chooseMirrorFolder(db)
    return getBackupStatus(db)
  })

  handle('backup:clearMirrorFolder', () => {
    clearMirrorFolder(db)
    return getBackupStatus(db)
  })

  handle('backup:saveCopyAs', async () => {
    const savedPath = await saveCopyAs(db)
    return savedPath
  })

  handle('data:pcInstallInfo', () => findPcInstallData())
  handle('data:chooseImportFolder', () => chooseImportFolder())
  handle('data:moveToThisDrive', async (payload: DataMoveInput) => {
    const input = dataMoveSchema.parse(payload)
    await moveDataToThisDrive(db, input.sourceDir, input.password)
    return true
  })

  handle('data:reset', async (payload: DataResetInput) => {
    const input = dataResetSchema.parse(payload)
    if (!verifyStoredPassword(db, input.password)) {
      throw new IpcError('AUTH', 'Incorrect password', 'password')
    }
    await backupNow(db)
    resetData(db, { alsoClearMasterLists: input.alsoClearMasterLists })
    return true
  })

  // ===== PDF exports =====
  handle('pdf:supplierLedger', (payload: unknown) => exportSupplierLedger(db, supplierLedgerFiltersSchema.parse(payload ?? {})))
  handle('pdf:partyLedger', (payload: unknown) => exportPartyLedger(db, partyLedgerFiltersSchema.parse(payload ?? {})))

  // ===== Ledgers (read-only) =====
  handle('ledgers:supplier', (payload: unknown) => getSupplierLedger(db, supplierLedgerFiltersSchema.parse(payload ?? {})))
  handle('ledgers:party', (payload: unknown) => getPartyLedger(db, partyLedgerFiltersSchema.parse(payload ?? {})))

  handle('pdf:batchStatement', (payload: { batchId: number }) => exportBatchStatement(db, payload.batchId))
  handle('pdf:supplierInvoice', (payload: { batchId: number }) => exportSupplierInvoice(db, payload.batchId))
  handle('pdf:supplierVoucher', (payload: { paymentId: number }) => exportSupplierVoucher(db, payload.paymentId))
  handle('pdf:lotStatement', (payload: { lotId: number }) => exportLotStatement(db, payload.lotId))
  handle('pdf:stockReport', (payload: { diamondType: 'NATURAL' | 'LAB_GROWN' }) =>
    exportStockReport(db, payload.diamondType)
  )
  handle('pdf:transactionsReport', (payload: { filters?: EventFiltersInput }) =>
    exportTransactionsReport(db, eventFiltersSchema.parse(payload?.filters ?? {}))
  )
  handle('pdf:movementsReport', (payload: MovementsListInput) => {
    const input = movementsListSchema.parse(payload ?? {})
    return exportMovementsReport(db, input.batchId ?? null, input.diamondType)
  })
}
