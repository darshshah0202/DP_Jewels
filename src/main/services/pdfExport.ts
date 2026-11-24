import fs from 'node:fs'
import path from 'node:path'
import { dialog, shell } from 'electron'
import type Database from 'better-sqlite3'
import { EXPORT_DIR } from '../paths'
import { renderHtmlToPdf } from '../pdf/render'
import {
  buildBatchStatementHtml,
  buildLotStatementHtml,
  buildMovementsReportHtml,
  buildStockReportHtml,
  buildSupplierVoucherHtml,
  buildTransactionsReportHtml
} from '../pdf/templates/reports'
import { getSettings } from './settings'
import { getLotWithBalances, listLots } from './lots'
import { getBatchWithBalances } from './batches'
import { listInspections } from './inspections'
import { listAllEvents, listMovements, listOwnedMovements } from './events'
import { getSupplierPayment } from './payments'
import type { DiamondType, EventFilters } from '@shared/types'

interface SaveResult {
  savedPath: string | null
  outsideDrive: boolean
}

async function saveAndOpenPdf(buffer: Buffer, defaultName: string): Promise<SaveResult> {
  const defaultPath = path.join(EXPORT_DIR, defaultName)
  const result = await dialog.showSaveDialog({
    title: 'Export PDF',
    defaultPath,
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  })
  if (result.canceled || !result.filePath) return { savedPath: null, outsideDrive: false }

  fs.writeFileSync(result.filePath, buffer)
  shell.openPath(result.filePath)

  const outsideDrive = path.resolve(path.dirname(result.filePath)) !== path.resolve(EXPORT_DIR)
  return { savedPath: result.filePath, outsideDrive }
}

export async function exportBatchStatement(db: Database.Database, batchId: number): Promise<SaveResult> {
  const settings = getSettings(db)
  const batch = getBatchWithBalances(db, batchId)
  const inspections = listInspections(db, { batchId })
  const html = buildBatchStatementHtml(settings.business_name, batch, inspections)
  const buffer = await renderHtmlToPdf(html)
  return saveAndOpenPdf(buffer, `${batch.batch_no}-statement.pdf`)
}

export async function exportSupplierVoucher(db: Database.Database, paymentId: number): Promise<SaveResult> {
  const settings = getSettings(db)
  const payment = getSupplierPayment(db, paymentId)
  const batch = getBatchWithBalances(db, payment.batch_id)
  const html = buildSupplierVoucherHtml(settings.business_name, payment, batch)
  const buffer = await renderHtmlToPdf(html)
  return saveAndOpenPdf(buffer, `${batch.batch_no}-supplier-voucher.pdf`)
}

export async function exportLotStatement(db: Database.Database, lotId: number): Promise<SaveResult> {
  const settings = getSettings(db)
  const lot = getLotWithBalances(db, lotId)
  const html = buildLotStatementHtml(settings.business_name, lot)
  const buffer = await renderHtmlToPdf(html)
  return saveAndOpenPdf(buffer, `${lot.lot_no}-statement.pdf`)
}

export async function exportStockReport(db: Database.Database, diamondType: DiamondType): Promise<SaveResult> {
  const settings = getSettings(db)
  const lots = listLots(db, { diamond_type: diamondType, showVoided: false })
  const html = buildStockReportHtml(settings.business_name, diamondType, lots)
  const buffer = await renderHtmlToPdf(html)
  return saveAndOpenPdf(buffer, `${diamondType === 'NATURAL' ? 'natural' : 'lab-grown'}-stock-report.pdf`)
}

export async function exportTransactionsReport(db: Database.Database, filters: EventFilters): Promise<SaveResult> {
  const settings = getSettings(db)
  const events = listAllEvents(db, filters)
  const summaryParts: string[] = []
  if (filters.module) summaryParts.push(filters.module)
  if (filters.dateFrom) summaryParts.push(`from ${filters.dateFrom}`)
  if (filters.dateTo) summaryParts.push(`to ${filters.dateTo}`)
  if (filters.search) summaryParts.push(`"${filters.search}"`)
  const html = buildTransactionsReportHtml(settings.business_name, events, summaryParts.join(' · ') || 'All')
  const buffer = await renderHtmlToPdf(html)
  return saveAndOpenPdf(buffer, 'transactions-report.pdf')
}

export async function exportMovementsReport(
  db: Database.Database,
  batchId: number | null,
  diamondType?: DiamondType
): Promise<SaveResult> {
  const settings = getSettings(db)
  if (diamondType) {
    const label = diamondType === 'NATURAL' ? 'Natural lots' : 'Lab Grown lots'
    const html = buildMovementsReportHtml(settings.business_name, listOwnedMovements(db, diamondType), label, 'Lot No')
    const buffer = await renderHtmlToPdf(html)
    return saveAndOpenPdf(buffer, `${diamondType === 'NATURAL' ? 'natural' : 'lab-grown'}-movements.pdf`)
  }
  const movements = listMovements(db, batchId)
  const batchNo = batchId ? getBatchWithBalances(db, batchId).batch_no : undefined
  const html = buildMovementsReportHtml(settings.business_name, movements, batchNo)
  const buffer = await renderHtmlToPdf(html)
  return saveAndOpenPdf(buffer, batchNo ? `${batchNo}-movements.pdf` : 'movements-report.pdf')
}
