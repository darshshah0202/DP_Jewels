import { z } from 'zod'

export const themeSettingSchema = z.enum(['light', 'dark', 'system'])
export const diamondTypeSchema = z.enum(['NATURAL', 'LAB_GROWN'])
export const masterCategorySchema = z.enum(['SHAPE', 'SIZE', 'COLOUR', 'CLARITY', 'STONE_TYPE', 'REMARK'])
export const partyRoleSchema = z.enum(['SUPPLIER', 'BUYER', 'BOTH'])
export const rejectionDecisionSchema = z.enum(['KEEP', 'RETURN_TO_SUPPLIER'])

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a date in YYYY-MM-DD format')
const mct = z.number().int().positive()
const mctNonNegative = z.number().int().nonnegative()
const paise = z.number().int().positive()
const paiseNonNegative = z.number().int().nonnegative()
const notes = z.string().trim().max(2000).optional()
const voidReason = z.string().trim().min(1).max(500)

// ===== Settings =====
export const settingsUpdateSchema = z.object({
  business_name: z.string().trim().min(1).max(200).optional(),
  business_phone: z.string().trim().max(50).optional(),
  theme: themeSettingSchema.optional()
})
export type SettingsUpdateInput = z.input<typeof settingsUpdateSchema>

// ===== Auth =====
export const authSetupSchema = z.object({
  business_name: z.string().trim().min(1).max(200),
  business_phone: z.string().trim().max(50).optional().default(''),
  password: z.string().min(6).max(200)
})
export type AuthSetupInput = z.input<typeof authSetupSchema>

export const authChangeSchema = z.object({
  old_password: z.string().min(1),
  new_password: z.string().min(6).max(200)
})
export type AuthChangeInput = z.input<typeof authChangeSchema>

// ===== Masters =====
export const masterCreateSchema = z.object({
  category: masterCategorySchema,
  value: z.string().trim().min(1).max(100)
})
export type MasterCreateInput = z.input<typeof masterCreateSchema>

export const masterRenameSchema = z.object({
  id: z.number().int(),
  value: z.string().trim().min(1).max(100),
  alsoUpdateRecords: z.boolean().optional().default(false)
})
export type MasterRenameInput = z.input<typeof masterRenameSchema>

export const masterReorderSchema = z.object({
  category: masterCategorySchema,
  orderedIds: z.array(z.number().int()).min(1)
})
export type MasterReorderInput = z.input<typeof masterReorderSchema>

export const masterSetActiveSchema = z.object({
  id: z.number().int(),
  isActive: z.boolean()
})
export type MasterSetActiveInput = z.input<typeof masterSetActiveSchema>

export const masterDeleteSchema = z.object({ id: z.number().int() })
export type MasterDeleteInput = z.input<typeof masterDeleteSchema>

export const masterListSchema = z.object({ category: masterCategorySchema.optional() })
export type MasterListInput = z.input<typeof masterListSchema>

// ===== Parties =====
export const partyCreateSchema = z.object({
  diamond_type: diamondTypeSchema,
  name: z.string().trim().min(1).max(200),
  role: partyRoleSchema,
  phone: z.string().trim().max(50).optional()
})
export type PartyCreateInput = z.input<typeof partyCreateSchema>

export const partyUpdateSchema = z.object({
  id: z.number().int(),
  name: z.string().trim().min(1).max(200).optional(),
  role: partyRoleSchema.optional(),
  phone: z.string().trim().max(50).optional()
})
export type PartyUpdateInput = z.input<typeof partyUpdateSchema>

export const partySetActiveSchema = z.object({ id: z.number().int(), isActive: z.boolean() })
export type PartySetActiveInput = z.input<typeof partySetActiveSchema>

export const partyDeleteSchema = z.object({ id: z.number().int() })
export type PartyDeleteInput = z.input<typeof partyDeleteSchema>

export const partyListSchema = z.object({
  diamond_type: diamondTypeSchema.optional(),
  role: partyRoleSchema.optional(),
  showInactive: z.boolean().optional().default(false)
})
export type PartyListInput = z.input<typeof partyListSchema>

// ===== Stock lots =====
export const lotCreateSchema = z.object({
  diamond_type: diamondTypeSchema,
  supplier_id: z.number().int(),
  shape: z.string().trim().min(1),
  size: z.string().trim().min(1),
  colour: z.string().trim().optional(),
  clarity: z.string().trim().optional(),
  stone_type: z.string().trim().optional(),
  carats_mct: mct,
  pieces: z.number().int().nonnegative().nullable().optional(),
  purchase_rate_paise: paise,
  purchase_date: isoDate,
  invoice_no: z.string().trim().max(100).optional(),
  notes,
  // true → the remark (notes) is also saved to the REMARK master list on save.
  // false/absent → "Custom" one-off remark, stored on this lot only.
  save_remark_to_list: z.boolean().optional()
})
export type LotCreateInput = z.input<typeof lotCreateSchema>

export const lotUpdateSchema = lotCreateSchema.partial().extend({
  id: z.number().int(),
  editReason: z.string().trim().max(500).optional()
})
export type LotUpdateInput = z.input<typeof lotUpdateSchema>

export const lotVoidSchema = z.object({ id: z.number().int(), reason: voidReason })
export type LotVoidInput = z.input<typeof lotVoidSchema>

export const lotListSchema = z.object({
  diamond_type: diamondTypeSchema,
  search: z.string().trim().optional(),
  status: z.enum(['ALL', 'IN_STOCK', 'ON_APPROVAL', 'SOLD_OUT']).optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
  showVoided: z.boolean().optional().default(false)
})
export type LotListInput = z.input<typeof lotListSchema>

export const previewLotNoSchema = z.object({
  diamond_type: diamondTypeSchema,
  purchase_date: isoDate
})
export type PreviewLotNoInput = z.input<typeof previewLotNoSchema>

// ===== Approvals =====
export const approvalCreateSchema = z.object({
  lot_id: z.number().int(),
  buyer_id: z.number().int(),
  date_sent: isoDate,
  carats_sent_mct: mct,
  asking_rate_paise: paiseNonNegative.optional(),
  notes
})
export type ApprovalCreateInput = z.input<typeof approvalCreateSchema>

export const approvalUpdateSchema = z.object({
  id: z.number().int(),
  date_sent: isoDate.optional(),
  carats_sent_mct: mct.optional(),
  asking_rate_paise: paiseNonNegative.optional(),
  /** Reference only. An empty string removes it. */
  invoice_no: z.string().trim().max(100).optional(),
  notes,
  editReason: z.string().trim().max(500).optional()
})
export type ApprovalUpdateInput = z.input<typeof approvalUpdateSchema>

export const approvalVoidSchema = z.object({ id: z.number().int(), reason: voidReason })
export type ApprovalVoidInput = z.input<typeof approvalVoidSchema>

export const approvalResultCreateSchema = z
  .object({
    approval_id: z.number().int(),
    result_date: isoDate,
    approved_mct: mctNonNegative.default(0),
    returned_mct: mctNonNegative.default(0),
    final_rate_paise: paiseNonNegative.default(0),
    notes
  })
  .refine((d) => d.approved_mct + d.returned_mct > 0, {
    message: 'Enter approved and/or returned carats',
    path: ['approved_mct']
  })
  .refine((d) => d.approved_mct === 0 || d.final_rate_paise > 0, {
    message: 'Final rate is required when carats are approved',
    path: ['final_rate_paise']
  })
export type ApprovalResultCreateInput = z.input<typeof approvalResultCreateSchema>
/** Post-.parse() shape (defaults applied) — use this for service function parameters. */
export type ApprovalResultCreateParsed = z.infer<typeof approvalResultCreateSchema>

export const approvalResultVoidSchema = z.object({ id: z.number().int(), reason: voidReason })
export type ApprovalResultVoidInput = z.input<typeof approvalResultVoidSchema>

// ===== Trading batches =====
export const batchCreateSchema = z.object({
  diamond_type: diamondTypeSchema,
  supplier_id: z.number().int(),
  shape: z.string().trim().min(1),
  size: z.string().trim().min(1),
  colour: z.string().trim().optional(),
  clarity: z.string().trim().optional(),
  total_mct: mct,
  supplier_rate_paise: paise,
  date_received: isoDate,
  /** The supplier's invoice number (optional). */
  invoice_no: z.string().trim().max(100).optional(),
  remarks: notes,
  // Same meaning as on lots: add the remark to the saved REMARK list on save.
  save_remark_to_list: z.boolean().optional()
})
export type BatchCreateInput = z.input<typeof batchCreateSchema>

export const batchUpdateSchema = batchCreateSchema.partial().extend({
  id: z.number().int(),
  editReason: z.string().trim().max(500).optional()
})
export type BatchUpdateInput = z.input<typeof batchUpdateSchema>

export const batchVoidSchema = z.object({ id: z.number().int(), reason: voidReason })
export type BatchVoidInput = z.input<typeof batchVoidSchema>

export const batchListSchema = z.object({
  search: z.string().trim().optional(),
  status: z
    .enum([
      'ALL',
      'IN_HAND',
      'IN_INSPECTION',
      'REJECTED_PENDING',
      'READY_FOR_PAYMENT',
      'PAID',
      'CLOSED_RETURNED'
    ])
    .optional(),
  diamondType: z.enum(['ALL', 'NATURAL', 'LAB_GROWN']).optional(),
  supplierId: z.number().int().optional(),
  buyerId: z.number().int().optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
  showVoided: z.boolean().optional().default(false)
})
export type BatchListInput = z.input<typeof batchListSchema>

export const previewBatchNoSchema = z.object({ date_received: isoDate })
export type PreviewBatchNoInput = z.input<typeof previewBatchNoSchema>

// ===== Inspections =====
export const inspectionCreateSchema = z.object({
  batch_id: z.number().int(),
  buyer_id: z.number().int(),
  date_sent: isoDate,
  carats_sent_mct: mct,
  asking_rate_paise: paiseNonNegative.optional(),
  notes
})
export type InspectionCreateInput = z.input<typeof inspectionCreateSchema>

export const inspectionUpdateSchema = z.object({
  id: z.number().int(),
  date_sent: isoDate.optional(),
  carats_sent_mct: mct.optional(),
  asking_rate_paise: paiseNonNegative.optional(),
  /** Reference only. An empty string removes it. */
  invoice_no: z.string().trim().max(100).optional(),
  notes,
  editReason: z.string().trim().max(500).optional()
})
export type InspectionUpdateInput = z.input<typeof inspectionUpdateSchema>

export const inspectionVoidSchema = z.object({ id: z.number().int(), reason: voidReason })
export type InspectionVoidInput = z.input<typeof inspectionVoidSchema>

export const inspectionResultCreateSchema = z
  .object({
    inspection_id: z.number().int(),
    result_date: isoDate,
    approved_mct: mctNonNegative.default(0),
    rejected_mct: mctNonNegative.default(0),
    final_rate_paise: paiseNonNegative.default(0),
    notes
  })
  .refine((d) => d.approved_mct + d.rejected_mct > 0, {
    message: 'Enter approved and/or rejected carats',
    path: ['approved_mct']
  })
  .refine((d) => d.approved_mct === 0 || d.final_rate_paise > 0, {
    message: 'Final rate is required when carats are approved',
    path: ['final_rate_paise']
  })
export type InspectionResultCreateInput = z.input<typeof inspectionResultCreateSchema>
/** Post-.parse() shape (defaults applied) — use this for service function parameters. */
export type InspectionResultCreateParsed = z.infer<typeof inspectionResultCreateSchema>

export const inspectionResultVoidSchema = z.object({ id: z.number().int(), reason: voidReason })
export type InspectionResultVoidInput = z.input<typeof inspectionResultVoidSchema>

/**
 * Keep / Return to supplier. Give `inspection_id` to act on carats a buyer rejected, or only
 * `batch_id` to act straight on the batch's In Hand stock.
 */
export const rejectionActionCreateSchema = z
  .object({
    inspection_id: z.number().int().optional(),
    batch_id: z.number().int().optional(),
    action_date: isoDate,
    decision: rejectionDecisionSchema,
    carats_mct: mct,
    notes
  })
  .refine((v) => v.inspection_id !== undefined || v.batch_id !== undefined, {
    message: 'Pick an inspection or a batch',
    path: ['inspection_id']
  })
export type RejectionActionCreateInput = z.input<typeof rejectionActionCreateSchema>

export const rejectionActionVoidSchema = z.object({ id: z.number().int(), reason: voidReason })
export type RejectionActionVoidInput = z.input<typeof rejectionActionVoidSchema>

export const rejectionActionListSchema = z.object({ batchId: z.number().int() })
export type RejectionActionListInput = z.input<typeof rejectionActionListSchema>

// ===== Payments =====
export const supplierPaymentCreateSchema = z.object({
  batch_id: z.number().int(),
  payment_date: isoDate,
  notes
})
export type SupplierPaymentCreateInput = z.input<typeof supplierPaymentCreateSchema>

export const supplierPaymentVoidSchema = z.object({ id: z.number().int(), reason: voidReason })
export type SupplierPaymentVoidInput = z.input<typeof supplierPaymentVoidSchema>

export const buyerPaymentCreateSchema = z
  .object({
    approval_id: z.number().int().optional(),
    inspection_id: z.number().int().optional(),
    payment_date: isoDate,
    notes
  })
  .refine((d) => (d.approval_id ? 1 : 0) + (d.inspection_id ? 1 : 0) === 1, {
    message: 'Pick exactly one approval or inspection',
    path: ['approval_id']
  })
export type BuyerPaymentCreateInput = z.input<typeof buyerPaymentCreateSchema>

export const buyerPaymentVoidSchema = z.object({ id: z.number().int(), reason: voidReason })
export type BuyerPaymentVoidInput = z.input<typeof buyerPaymentVoidSchema>

// ===== Events =====
export const eventFiltersSchema = z.object({
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
  module: z.enum(['NATURAL', 'LAB_GROWN', 'TRADING']).optional(),
  diamondType: diamondTypeSchema.optional(),
  eventTypes: z.array(z.string()).optional(),
  party: z.string().optional(),
  buyer: z.string().optional(),
  supplier: z.string().optional(),
  invoiceNo: z.string().optional(),
  search: z.string().optional(),
  caratsMin: z.number().optional(),
  caratsMax: z.number().optional(),
  amountMin: z.number().optional(),
  amountMax: z.number().optional(),
  showVoided: z.boolean().optional().default(false)
})
export type EventFiltersInput = z.input<typeof eventFiltersSchema>

export const eventListSchema = z.object({
  filters: eventFiltersSchema.optional().default(() => ({ showVoided: false })),
  page: z.number().int().positive().default(1),
  pageSize: z.number().int().positive().max(500).default(100)
})
export type EventListInput = z.input<typeof eventListSchema>

// batchId → one trading batch; diamondType → owned-stock (lot) movements of that type;
// neither → all trading batches.
export const movementsListSchema = z.object({
  batchId: z.number().int().optional(),
  diamondType: diamondTypeSchema.optional()
})
export type MovementsListInput = z.input<typeof movementsListSchema>

// ===== Dashboard =====
export const dashboardOverviewSchema = z.object({
  period: z.enum(['month', 'year', 'all']).default('month')
})
export type DashboardOverviewInput = z.input<typeof dashboardOverviewSchema>

// ===== Audit =====
export const auditListSchema = z.object({
  entity: z.string().optional(),
  entityId: z.number().int().optional(),
  page: z.number().int().positive().default(1),
  pageSize: z.number().int().positive().max(200).default(50)
})
export type AuditListInput = z.input<typeof auditListSchema>

// ===== Backup =====
export const backupRestoreSchema = z.object({
  fileName: z.string().min(1),
  password: z.string().min(1)
})
export type BackupRestoreInput = z.input<typeof backupRestoreSchema>

export const dataResetSchema = z.object({
  password: z.string().min(1),
  confirmation: z.literal('RESET'),
  alsoClearMasterLists: z.boolean().optional().default(false)
})
export type DataResetInput = z.input<typeof dataResetSchema>

// Settings > "Move my data to this pendrive"
export const dataMoveSchema = z.object({
  sourceDir: z.string().min(1).max(1000),
  password: z.string().min(1)
})
export type DataMoveInput = z.input<typeof dataMoveSchema>

// ===== Ledgers =====
const ledgerStatusFilter = z.enum(['ALL', 'PAID', 'PARTLY_PAID', 'UNPAID', 'NOTHING_DUE']).optional()

export const supplierLedgerFiltersSchema = z.object({
  supplierId: z.number().int().optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
  status: ledgerStatusFilter
})
export type SupplierLedgerFilters = z.infer<typeof supplierLedgerFiltersSchema>

export const partyLedgerFiltersSchema = z.object({
  status: ledgerStatusFilter,
  /** IN_INVOICE = the document carries an invoice number; NOT_IN_INVOICE = it doesn't. */
  invoice: z.enum(['ALL', 'IN_INVOICE', 'NOT_IN_INVOICE']).optional(),
  module: z.enum(['ALL', 'NATURAL', 'LAB_GROWN', 'TRADING']).optional(),
  partyId: z.number().int().optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional()
})
export type PartyLedgerFilters = z.infer<typeof partyLedgerFiltersSchema>
