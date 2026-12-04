import { describe, it, expect } from 'vitest'
import {
  computeLotBalances,
  computeApprovalBalances,
  computeBatchBalances,
  computeInspectionBalances,
  assertBatchInvariants,
  assertLotInvariants
} from '../src/main/services/balances'
import { amount } from '../src/shared/units'

describe('computeLotBalances — scenario 4 (owned stock)', () => {
  it('matches the spec example exactly', () => {
    // Add 5.000 ct Natural @ Rs10,000
    const purchaseRatePaise = 1000000
    // Send 5 on approval -> approved 3 @ Rs12,500, returned 2
    const b = computeLotBalances({
      caratsMct: 5000,
      purchaseRatePaise,
      isVoided: false,
      approvals: [{ caratsSentMct: 5000 }],
      approvalResults: [
        { approvedMct: 3000, returnedMct: 2000, approvedAmountPaise: amount(3000, 1250000) }
      ]
    })

    expect(b.available).toBe(2000) // 2.000 ct
    expect(b.sold).toBe(3000) // 3.000 ct
    expect(b.in_approval).toBe(0)
    expect(b.profit_paise).toBe(750000) // Rs7,500.00
    expect(b.status).toBe('IN_STOCK') // 2.000 ct still available
  })
})

describe('computeLotBalances — status derivation', () => {
  const base = {
    caratsMct: 10000,
    purchaseRatePaise: 500000,
    approvals: [] as { caratsSentMct: number }[],
    approvalResults: [] as { approvedMct: number; returnedMct: number; approvedAmountPaise: number }[]
  }

  it('is IN_STOCK when nothing has been sent', () => {
    expect(computeLotBalances({ ...base, isVoided: false }).status).toBe('IN_STOCK')
  })

  it('is ON_APPROVAL while carats are out and unresolved', () => {
    const b = computeLotBalances({
      ...base,
      isVoided: false,
      approvals: [{ caratsSentMct: 4000 }]
    })
    expect(b.status).toBe('ON_APPROVAL')
  })

  it('is SOLD_OUT when fully approved and nothing available', () => {
    const b = computeLotBalances({
      ...base,
      isVoided: false,
      approvals: [{ caratsSentMct: 10000 }],
      approvalResults: [{ approvedMct: 10000, returnedMct: 0, approvedAmountPaise: amount(10000, 600000) }]
    })
    expect(b.available).toBe(0)
    expect(b.status).toBe('SOLD_OUT')
  })

  it('VOID takes priority over everything else', () => {
    expect(computeLotBalances({ ...base, isVoided: true }).status).toBe('VOID')
  })
})

describe('computeApprovalBalances', () => {
  it('tracks remaining, receivable, received, outstanding', () => {
    const b = computeApprovalBalances({
      caratsSentMct: 5000,
      results: [{ approvedMct: 3000, returnedMct: 2000, approvedAmountPaise: 3750000 }],
      buyerPaymentsPaise: [1000000]
    })
    expect(b.remaining).toBe(0)
    expect(b.receivable_paise).toBe(3750000)
    expect(b.received_paise).toBe(1000000)
    expect(b.outstanding_paise).toBe(2750000)
  })
})

describe('computeBatchBalances — scenario 1 (partial results, return, payment)', () => {
  it('matches the spec example exactly', () => {
    const supplierRatePaise = 450000 // Rs4,500/ct
    const b = computeBatchBalances({
      totalMct: 60000,
      supplierRatePaise,
      isVoided: false,
      hasActiveSupplierPayment: false,
      inspections: [{ caratsSentMct: 60000 }],
      inspectionResults: [
        { approvedMct: 51670, rejectedMct: 5000, approvedAmountPaise: amount(51670, 500000) },
        { approvedMct: 3330, rejectedMct: 0, approvedAmountPaise: amount(3330, 500000) }
      ],
      rejectionActions: [{ decision: 'RETURN_TO_SUPPLIER', caratsMct: 5000 }],
      buyerPaymentsPaise: []
    })

    expect(b.in_hand).toBe(0)
    expect(b.in_inspection).toBe(0)
    expect(b.pending_rejected).toBe(0)
    expect(b.sold).toBe(55000) // 55.000 ct
    expect(b.returned_to_supplier).toBe(5000) // 5.000 ct
    expect(b.status).toBe('READY_FOR_PAYMENT')
    expect(b.supplier_payable_paise).toBe(24750000) // Rs2,47,500.00

    assertBatchInvariants(60000, b)

    const paid = computeBatchBalances({
      totalMct: 60000,
      supplierRatePaise,
      isVoided: false,
      hasActiveSupplierPayment: true,
      inspections: [{ caratsSentMct: 60000 }],
      inspectionResults: [
        { approvedMct: 51670, rejectedMct: 5000, approvedAmountPaise: amount(51670, 500000) },
        { approvedMct: 3330, rejectedMct: 0, approvedAmountPaise: amount(3330, 500000) }
      ],
      rejectionActions: [{ decision: 'RETURN_TO_SUPPLIER', caratsMct: 5000 }],
      buyerPaymentsPaise: []
    })
    expect(paid.status).toBe('PAID')
    expect(paid.returned_to_supplier).toBe(5000)
  })
})

describe('computeBatchBalances — scenario 2 (second batch + buyer payment)', () => {
  it('matches the spec example exactly', () => {
    const supplierRatePaise = 200000 // Rs2,000/ct
    const b = computeBatchBalances({
      totalMct: 10000,
      supplierRatePaise,
      isVoided: false,
      hasActiveSupplierPayment: false,
      inspections: [{ caratsSentMct: 10000 }],
      inspectionResults: [{ approvedMct: 7000, rejectedMct: 3000, approvedAmountPaise: amount(7000, 260000) }],
      rejectionActions: [{ decision: 'RETURN_TO_SUPPLIER', caratsMct: 3000 }],
      buyerPaymentsPaise: [1820000]
    })

    expect(b.supplier_payable_paise).toBe(1400000) // Rs14,000.00
    expect(b.buyer_receivable_paise).toBe(1820000) // Rs18,200.00
    expect(b.profit_paise).toBe(420000) // Rs4,200.00
    expect(b.buyer_outstanding_paise).toBe(0) // fully paid
  })
})

describe('computeBatchBalances — scenario 3 (KEEP = not returned, into own stock)', () => {
  const base = {
    totalMct: 10000,
    supplierRatePaise: 200000,
    isVoided: false,
    hasActiveSupplierPayment: false,
    inspections: [{ caratsSentMct: 10000 }],
    inspectionResults: [{ approvedMct: 7000, rejectedMct: 3000, approvedAmountPaise: amount(7000, 260000) }],
    buyerPaymentsPaise: []
  }

  it('moves kept carats out of the batch into "kept" and leaves the rest pending', () => {
    const b = computeBatchBalances({ ...base, rejectionActions: [{ decision: 'KEEP', caratsMct: 2000 }] })
    expect(b.in_hand).toBe(0) // kept carats are not back in hand any more
    expect(b.kept).toBe(2000)
    expect(b.pending_rejected).toBe(1000)
    expect(b.status).toBe('REJECTED_PENDING')
  })

  it('is ready for payment once nothing is open, and the supplier is paid for sold + kept', () => {
    const b = computeBatchBalances({
      ...base,
      rejectionActions: [
        { decision: 'KEEP', caratsMct: 2000 },
        { decision: 'RETURN_TO_SUPPLIER', caratsMct: 1000 }
      ]
    })
    expect(b.pending_rejected).toBe(0)
    expect(b.payable_mct).toBe(9000)
    expect(b.supplier_payable_paise).toBe(1800000) // 9.000 ct x Rs2,000
    expect(b.profit_paise).toBe(amount(7000, 260000) - amount(7000, 200000)) // profit on sold only
    expect(b.status).toBe('READY_FOR_PAYMENT')
  })

  it('keeps old "back in hand" Keeps (recorded before migration 004) exactly as they were', () => {
    const b = computeBatchBalances({
      ...base,
      rejectionActions: [{ decision: 'KEEP', caratsMct: 2000, keepMode: 'BACK_IN_HAND' }]
    })
    expect(b.in_hand).toBe(2000)
    expect(b.kept).toBe(0)
    expect(b.kept_back_in_hand).toBe(2000)
    expect(b.pending_rejected).toBe(1000)
    expect(b.supplier_payable_paise).toBe(amount(7000, 200000))
  })

  it('handles keep / return straight from In Hand without any inspection', () => {
    const b = computeBatchBalances({
      ...base,
      inspections: [],
      inspectionResults: [],
      rejectionActions: [
        { decision: 'RETURN_TO_SUPPLIER', caratsMct: 4000, fromInspection: false },
        { decision: 'KEEP', caratsMct: 6000, fromInspection: false }
      ]
    })
    expect(b.in_hand).toBe(0)
    expect(b.returned_to_supplier).toBe(4000)
    expect(b.kept).toBe(6000)
    expect(b.supplier_payable_paise).toBe(1200000)
    expect(b.status).toBe('READY_FOR_PAYMENT')
  })
})

describe('assertBatchInvariants', () => {
  it('throws if a component would go negative', () => {
    expect(() =>
      assertBatchInvariants(1000, {
        sent: 0,
        approved: 0,
        rejected: 0,
        kept: 0,
        kept_back_in_hand: 0,
        returned_to_supplier: 0,
        in_hand: -500,
        in_inspection: 0,
        pending_rejected: 0,
        sold: 0,
        payable_mct: 0,
        supplier_payable_paise: 0,
        buyer_receivable_paise: 0,
        buyer_received_paise: 0,
        buyer_outstanding_paise: 0,
        profit_paise: 0,
        status: 'IN_HAND',
        is_paid: false
      })
    ).toThrow()
  })
})

describe('assertLotInvariants', () => {
  it('throws if available would go negative', () => {
    expect(() =>
      assertLotInvariants({
        sent: 0,
        approved: 0,
        returned: 0,
        available: -100,
        in_approval: 0,
        sold: 0,
        profit_paise: 0,
        status: 'IN_STOCK'
      })
    ).toThrow()
  })
})

describe('computeInspectionBalances', () => {
  it('tracks remaining and pending_rejected independent of other inspections', () => {
    const b = computeInspectionBalances({
      caratsSentMct: 10000,
      results: [{ approvedMct: 7000, rejectedMct: 3000, approvedAmountPaise: 1820000 }],
      rejectionActions: [{ decision: 'KEEP', caratsMct: 2000 }],
      buyerPaymentsPaise: []
    })
    expect(b.remaining).toBe(0)
    expect(b.pending_rejected).toBe(1000)
  })
})
