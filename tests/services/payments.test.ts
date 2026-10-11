import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type Database from 'better-sqlite3'
import { createTestDb } from '../helpers/testDb'
import { createBatch, getBatchWithBalances } from '../../src/main/services/batches'
import { createInspection, createInspectionResult } from '../../src/main/services/inspections'
import { createParty } from '../../src/main/services/parties'
import { createLot } from '../../src/main/services/lots'
import { createApproval, createApprovalResult } from '../../src/main/services/approvals'
import {
  createSupplierPayment,
  voidSupplierPayment,
  createBuyerPayment,
  listOutstandingSources
} from '../../src/main/services/payments'

let db: Database.Database
let cleanup: () => void

beforeEach(() => {
  ;({ db, cleanup } = createTestDb())
})
afterEach(() => cleanup())

describe('createSupplierPayment', () => {
  it('is blocked until the batch is READY_FOR_PAYMENT, with a specific message', () => {
    const supplier = createParty(db, { diamond_type: 'LAB_GROWN', name: 'HK', role: 'SUPPLIER' })
    const batch = createBatch(db, {
      diamond_type: 'LAB_GROWN',
      supplier_id: supplier.id,
      shape: 'Round',
      size: '1/10',
      total_mct: 10000,
      supplier_rate_paise: 200000,
      date_received: '2026-06-25'
    })
    expect(() =>
      createSupplierPayment(db, { batch_id: batch.id, payment_date: '2026-06-26' })
    ).toThrow(/in hand/)
  })

  it('pays sold carats x supplier rate and locks the batch', () => {
    const supplier = createParty(db, { diamond_type: 'LAB_GROWN', name: 'HK', role: 'SUPPLIER' })
    const buyer = createParty(db, { diamond_type: 'LAB_GROWN', name: 'Buyer', role: 'BUYER' })
    const batch = createBatch(db, {
      diamond_type: 'LAB_GROWN',
      supplier_id: supplier.id,
      shape: 'Round',
      size: '1/10',
      total_mct: 10000,
      supplier_rate_paise: 200000,
      date_received: '2026-06-25'
    })
    const inspection = createInspection(db, {
      batch_id: batch.id,
      buyer_id: buyer.id,
      date_sent: '2026-06-26',
      carats_sent_mct: 10000
    })
    createInspectionResult(db, {
      inspection_id: inspection.id,
      result_date: '2026-06-27',
      approved_mct: 10000,
      rejected_mct: 0,
      final_rate_paise: 250000
    })

    const payment = createSupplierPayment(db, { batch_id: batch.id, payment_date: '2026-06-28' })
    expect(payment.paid_mct).toBe(10000)
    expect(payment.amount_paise).toBe(2000000) // 10ct x Rs2,000 = Rs20,000

    const paidBatch = getBatchWithBalances(db, batch.id)
    expect(paidBatch.balances.status).toBe('PAID')

    // A second payment is blocked by the unique-active-payment index
    expect(() => createSupplierPayment(db, { batch_id: batch.id, payment_date: '2026-06-29' })).toThrow()
  })

  it('unlocks the batch again once the payment is voided', () => {
    const supplier = createParty(db, { diamond_type: 'LAB_GROWN', name: 'HK', role: 'SUPPLIER' })
    const buyer = createParty(db, { diamond_type: 'LAB_GROWN', name: 'Buyer', role: 'BUYER' })
    const batch = createBatch(db, {
      diamond_type: 'LAB_GROWN',
      supplier_id: supplier.id,
      shape: 'Round',
      size: '1/10',
      total_mct: 5000,
      supplier_rate_paise: 100000,
      date_received: '2026-06-25'
    })
    const inspection = createInspection(db, {
      batch_id: batch.id,
      buyer_id: buyer.id,
      date_sent: '2026-06-26',
      carats_sent_mct: 5000
    })
    createInspectionResult(db, {
      inspection_id: inspection.id,
      result_date: '2026-06-27',
      approved_mct: 5000,
      rejected_mct: 0,
      final_rate_paise: 120000
    })
    const payment = createSupplierPayment(db, { batch_id: batch.id, payment_date: '2026-06-28' })
    voidSupplierPayment(db, payment.id, 'test')
    const unlockedBatch = getBatchWithBalances(db, batch.id)
    expect(unlockedBatch.balances.status).toBe('READY_FOR_PAYMENT')
    // can pay again now
    expect(() => createSupplierPayment(db, { batch_id: batch.id, payment_date: '2026-06-29' })).not.toThrow()
  })
})

describe('createBuyerPayment', () => {
  it('pays the full outstanding amount for an owned approval', () => {
    const supplier = createParty(db, { diamond_type: 'NATURAL', name: 'Sup', role: 'SUPPLIER' })
    const buyer = createParty(db, { diamond_type: 'NATURAL', name: 'Buy', role: 'BUYER' })
    const lot = createLot(db, {
      diamond_type: 'NATURAL',
      supplier_id: supplier.id,
      shape: 'Round',
      size: '0.03',
      carats_mct: 5000,
      purchase_rate_paise: 1000000,
      purchase_date: '2026-10-01'
    })
    const approval = createApproval(db, {
      lot_id: lot.id,
      buyer_id: buyer.id,
      date_sent: '2026-10-05',
      carats_sent_mct: 5000
    })
    createApprovalResult(db, {
      approval_id: approval.id,
      result_date: '2026-10-08',
      approved_mct: 3000,
      returned_mct: 2000,
      final_rate_paise: 1250000
    })

    const outstanding = listOutstandingSources(db)
    expect(outstanding).toHaveLength(1)
    expect(outstanding[0].outstanding_paise).toBe(3750000)

    const payment = createBuyerPayment(db, { approval_id: approval.id, payment_date: '2026-10-10' })
    expect(payment.amount_paise).toBe(3750000)

    expect(listOutstandingSources(db)).toHaveLength(0)
  })

  it('rejects paying an approval with nothing outstanding', () => {
    const supplier = createParty(db, { diamond_type: 'NATURAL', name: 'Sup', role: 'SUPPLIER' })
    const buyer = createParty(db, { diamond_type: 'NATURAL', name: 'Buy', role: 'BUYER' })
    const lot = createLot(db, {
      diamond_type: 'NATURAL',
      supplier_id: supplier.id,
      shape: 'Round',
      size: '0.03',
      carats_mct: 5000,
      purchase_rate_paise: 1000000,
      purchase_date: '2026-10-01'
    })
    const approval = createApproval(db, {
      lot_id: lot.id,
      buyer_id: buyer.id,
      date_sent: '2026-10-05',
      carats_sent_mct: 5000
    })
    expect(() => createBuyerPayment(db, { approval_id: approval.id, payment_date: '2026-10-06' })).toThrow()
  })
})
