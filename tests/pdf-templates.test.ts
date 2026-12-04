import { describe, it, expect } from 'vitest'
import {
  buildBatchStatementHtml,
  buildLotStatementHtml,
  buildMovementsReportHtml,
  buildStockReportHtml,
  buildSupplierVoucherHtml,
  buildTransactionsReportHtml
} from '../src/main/pdf/templates/reports'
import type {
  EventRow,
  MovementRow,
  StockLotWithBalances,
  SupplierPayment,
  TradingBatchWithBalances
} from '../src/shared/types'

const batch: TradingBatchWithBalances = {
  id: 1,
  batch_no: 'TRD-20260625-001',
  diamond_type: 'LAB_GROWN',
  supplier_id: 1,
  supplier_name: 'HK',
  shape: 'Round',
  size: '1/10',
  colour: null,
  clarity: null,
  total_mct: 60000,
  supplier_rate_paise: 450000,
  date_received: '2026-06-25',
  invoice_no: null,
  remarks: null,
  created_at: '',
  updated_at: '',
  voided_at: null,
  void_reason: null,
  buyer_names: ['B ARUNKUMAR'],
  balances: {
    sent: 60000,
    approved: 55000,
    rejected: 5000,
    kept: 0,
    kept_back_in_hand: 0,
    returned_to_supplier: 5000,
    in_hand: 0,
    in_inspection: 0,
    pending_rejected: 0,
    sold: 55000,
    payable_mct: 55000,
    supplier_payable_paise: 24750000,
    buyer_receivable_paise: 27500000,
    buyer_received_paise: 0,
    buyer_outstanding_paise: 27500000,
    profit_paise: 2750000,
    status: 'READY_FOR_PAYMENT',
    is_paid: false
  }
}

describe('PDF report templates', () => {
  it('batch statement embeds business name, batch number and figures without leaking raw HTML from names', () => {
    const html = buildBatchStatementHtml('DP <Jewels>', batch, [])
    expect(html).toContain('DP &lt;Jewels&gt;') // escaped, not injected raw
    expect(html).toContain('TRD-20260625-001')
    expect(html).toContain('55.000 ct')
    expect(html).toContain('₹2,47,500.00') // Indian grouping preserved in PDF output too
  })

  it('never includes an internal table name', () => {
    const html = buildBatchStatementHtml('DP Jewels', batch, [])
    expect(html).not.toMatch(/trading_batches|inspection_results|ledger/)
  })

  it('supplier voucher shows the amount = carats x rate formula', () => {
    const payment: SupplierPayment = {
      id: 1,
      batch_id: 1,
      batch_no: batch.batch_no,
      payment_date: '2026-06-28',
      paid_mct: 55000,
      rate_paise: 450000,
      amount_paise: 24750000,
      notes: null,
      created_at: '',
      updated_at: '',
      voided_at: null,
      void_reason: null
    }
    const html = buildSupplierVoucherHtml('DP Jewels', payment, batch)
    expect(html).toContain('55.000 ct')
    expect(html).toContain('₹4,500.00')
    expect(html).toContain('₹2,47,500.00')
  })

  it('lot statement renders available/sold/profit', () => {
    const lot: StockLotWithBalances = {
      id: 1,
      lot_no: 'NAT-20261011-001',
      diamond_type: 'NATURAL',
      supplier_id: 1,
      supplier_name: 'Supplier A',
      shape: 'Round',
      size: '0.03',
      colour: null,
      clarity: null,
      stone_type: null,
      carats_mct: 5000,
      pieces: null,
      purchase_rate_paise: 1000000,
      purchase_amount_paise: 5000000,
      purchase_date: '2026-10-01',
      invoice_no: null,
      notes: null,
      source_action_id: null,
      source_batch_no: null,
      created_at: '',
      updated_at: '',
      voided_at: null,
      void_reason: null,
      balances: {
        sent: 5000,
        approved: 3000,
        returned: 2000,
        available: 2000,
        in_approval: 0,
        sold: 3000,
        profit_paise: 750000,
        status: 'IN_STOCK'
      }
    }
    const html = buildLotStatementHtml('DP Jewels', lot)
    expect(html).toContain('2.000 ct')
    expect(html).toContain('₹7,500.00')
  })

  it('stock report totals the listed lots correctly', () => {
    const lot: StockLotWithBalances = {
      id: 1,
      lot_no: 'NAT-1',
      diamond_type: 'NATURAL',
      supplier_id: 1,
      supplier_name: 'A',
      shape: 'Round',
      size: '0.03',
      colour: null,
      clarity: null,
      stone_type: null,
      carats_mct: 1000,
      pieces: null,
      purchase_rate_paise: 100000,
      purchase_amount_paise: 100000,
      purchase_date: '2026-01-01',
      invoice_no: null,
      notes: null,
      source_action_id: null,
      source_batch_no: null,
      created_at: '',
      updated_at: '',
      voided_at: null,
      void_reason: null,
      balances: { sent: 0, approved: 0, returned: 0, available: 1000, in_approval: 0, sold: 0, profit_paise: 0, status: 'IN_STOCK' }
    }
    const html = buildStockReportHtml('DP Jewels', 'NATURAL', [lot, lot])
    expect(html).toContain('2.000 ct') // total carats across both rows
    expect(html).toContain('₹2,000.00') // total amount
  })

  it('stock report, lot statement and batch statement show remarks (escaped)', () => {
    const lot = {
      id: 1, lot_no: 'NAT-1', diamond_type: 'NATURAL', supplier_id: 1, supplier_name: 'A', shape: 'Round',
      size: '0.03', colour: null, clarity: null, stone_type: null, carats_mct: 1000, pieces: null,
      purchase_rate_paise: 100000, purchase_amount_paise: 100000, purchase_date: '2026-01-01', invoice_no: null,
      notes: 'Good <lustre>', created_at: '', updated_at: '', voided_at: null, void_reason: null,
      balances: { sent: 0, approved: 0, returned: 0, available: 1000, in_approval: 0, sold: 0, profit_paise: 0, status: 'IN_STOCK' }
    } as StockLotWithBalances
    const stock = buildStockReportHtml('DP Jewels', 'NATURAL', [lot])
    expect(stock).toContain('<th>Remarks</th>')
    expect(stock).toContain('Good &lt;lustre&gt;')
    expect(buildLotStatementHtml('DP Jewels', lot)).toContain('Good &lt;lustre&gt;')
    expect(buildBatchStatementHtml('DP Jewels', { ...batch, remarks: 'On memo' }, [])).toContain('On memo')
  })

  it('transactions report never shows an internal event id or table name', () => {
    const event: EventRow = {
      id: 'lot-buy-1',
      date: '2026-01-01',
      module: 'NATURAL',
      event: 'Buy',
      ref_no: 'NAT-20260101-001',
      party: 'Supplier A',
      buyer: null,
      supplier: 'Supplier A',
      shape: 'Round',
      size: '0.03',
      colour: null,
      clarity: null,
      carats_mct: 1000,
      rate_paise: 100000,
      amount_paise: 100000,
      invoice_no: null,
      notes: null,
      voided: false
    }
    const html = buildTransactionsReportHtml('DP Jewels', [event], 'Natural')
    expect(html).toContain('NAT-20260101-001')
    expect(html).not.toContain('lot-buy-1')
    expect(html).not.toMatch(/stock_lots/)
  })

  it('movements report shows the real batch number, not an internal id', () => {
    const movement: MovementRow = {
      date: '2026-06-25',
      batchNo: 'TRD-20260625-001',
      movement: 'Received Stock',
      from: 'HK',
      to: 'DP Jewels',
      carats_mct: 60000,
      rate_paise: 450000,
      amount_paise: 27000000
    }
    const html = buildMovementsReportHtml('DP Jewels', [movement])
    expect(html).toContain('TRD-20260625-001')
    expect(html).toContain('₹2,70,000.00')
  })
})
