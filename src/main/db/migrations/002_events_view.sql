CREATE VIEW v_events AS
-- ===== Owned stock =====
SELECT
  'lot-buy-' || sl.id AS id, sl.purchase_date AS date, sl.diamond_type AS module, sl.diamond_type AS diamond_type,
  'Buy' AS event, sl.lot_no AS ref_no, p.name AS party, NULL AS buyer, p.name AS supplier,
  sl.shape AS shape, sl.size AS size, sl.colour AS colour, sl.clarity AS clarity,
  sl.carats_mct AS carats_mct, sl.purchase_rate_paise AS rate_paise, sl.purchase_amount_paise AS amount_paise,
  sl.invoice_no AS invoice_no, sl.notes AS notes, (sl.voided_at IS NOT NULL) AS voided
FROM stock_lots sl JOIN parties p ON p.id = sl.supplier_id

UNION ALL
SELECT
  'approval-send-' || a.id, a.date_sent, sl.diamond_type, sl.diamond_type,
  'Send Approval', a.approval_no, p.name, p.name, NULL,
  sl.shape, sl.size, sl.colour, sl.clarity,
  a.carats_sent_mct, a.asking_rate_paise, NULL,
  NULL, a.notes, (a.voided_at IS NOT NULL)
FROM approvals a JOIN stock_lots sl ON sl.id = a.lot_id JOIN parties p ON p.id = a.buyer_id

UNION ALL
SELECT
  'approval-result-approved-' || ar.id, ar.result_date, sl.diamond_type, sl.diamond_type,
  'Approved', a.approval_no, p.name, p.name, NULL,
  sl.shape, sl.size, sl.colour, sl.clarity,
  ar.approved_mct, ar.final_rate_paise, ar.approved_amount_paise,
  NULL, ar.notes, (ar.voided_at IS NOT NULL)
FROM approval_results ar
  JOIN approvals a ON a.id = ar.approval_id
  JOIN stock_lots sl ON sl.id = a.lot_id
  JOIN parties p ON p.id = a.buyer_id
WHERE ar.approved_mct > 0

UNION ALL
SELECT
  'approval-result-returned-' || ar.id, ar.result_date, sl.diamond_type, sl.diamond_type,
  'Returned', a.approval_no, p.name, p.name, NULL,
  sl.shape, sl.size, sl.colour, sl.clarity,
  ar.returned_mct, NULL, NULL,
  NULL, ar.notes, (ar.voided_at IS NOT NULL)
FROM approval_results ar
  JOIN approvals a ON a.id = ar.approval_id
  JOIN stock_lots sl ON sl.id = a.lot_id
  JOIN parties p ON p.id = a.buyer_id
WHERE ar.returned_mct > 0

UNION ALL
SELECT
  'buyer-payment-approval-' || bp.id, bp.payment_date, sl.diamond_type, sl.diamond_type,
  'Buyer Payment', a.approval_no, p.name, p.name, NULL,
  sl.shape, sl.size, sl.colour, sl.clarity,
  NULL, NULL, bp.amount_paise,
  NULL, bp.notes, (bp.voided_at IS NOT NULL)
FROM buyer_payments bp
  JOIN approvals a ON a.id = bp.approval_id
  JOIN stock_lots sl ON sl.id = a.lot_id
  JOIN parties p ON p.id = bp.buyer_id
WHERE bp.approval_id IS NOT NULL

-- ===== Trading =====
UNION ALL
SELECT
  'batch-receive-' || tb.id, tb.date_received, 'TRADING', tb.diamond_type,
  'Received Stock', tb.batch_no, p.name, NULL, p.name,
  tb.shape, tb.size, tb.colour, tb.clarity,
  tb.total_mct, tb.supplier_rate_paise, CAST(ROUND(tb.total_mct * tb.supplier_rate_paise / 1000.0) AS INTEGER),
  NULL, tb.remarks, (tb.voided_at IS NOT NULL)
FROM trading_batches tb JOIN parties p ON p.id = tb.supplier_id

UNION ALL
SELECT
  'inspection-send-' || i.id, i.date_sent, 'TRADING', tb.diamond_type,
  'Sent for Inspection', i.inspection_no, p.name, p.name, NULL,
  tb.shape, tb.size, tb.colour, tb.clarity,
  i.carats_sent_mct, i.asking_rate_paise, NULL,
  NULL, i.notes, (i.voided_at IS NOT NULL)
FROM inspections i JOIN trading_batches tb ON tb.id = i.batch_id JOIN parties p ON p.id = i.buyer_id

UNION ALL
SELECT
  'inspection-result-approved-' || ir.id, ir.result_date, 'TRADING', tb.diamond_type,
  'Approved', i.inspection_no, p.name, p.name, NULL,
  tb.shape, tb.size, tb.colour, tb.clarity,
  ir.approved_mct, ir.final_rate_paise, ir.approved_amount_paise,
  NULL, ir.notes, (ir.voided_at IS NOT NULL)
FROM inspection_results ir
  JOIN inspections i ON i.id = ir.inspection_id
  JOIN trading_batches tb ON tb.id = i.batch_id
  JOIN parties p ON p.id = i.buyer_id
WHERE ir.approved_mct > 0

UNION ALL
SELECT
  'inspection-result-rejected-' || ir.id, ir.result_date, 'TRADING', tb.diamond_type,
  'Rejected', i.inspection_no, p.name, p.name, NULL,
  tb.shape, tb.size, tb.colour, tb.clarity,
  ir.rejected_mct, NULL, NULL,
  NULL, ir.notes, (ir.voided_at IS NOT NULL)
FROM inspection_results ir
  JOIN inspections i ON i.id = ir.inspection_id
  JOIN trading_batches tb ON tb.id = i.batch_id
  JOIN parties p ON p.id = i.buyer_id
WHERE ir.rejected_mct > 0

UNION ALL
SELECT
  'rejection-keep-' || ra.id, ra.action_date, 'TRADING', tb.diamond_type,
  'Kept', i.inspection_no, p.name, p.name, NULL,
  tb.shape, tb.size, tb.colour, tb.clarity,
  ra.carats_mct, NULL, NULL,
  NULL, ra.notes, (ra.voided_at IS NOT NULL)
FROM rejection_actions ra
  JOIN inspections i ON i.id = ra.inspection_id
  JOIN trading_batches tb ON tb.id = i.batch_id
  JOIN parties p ON p.id = i.buyer_id
WHERE ra.decision = 'KEEP'

UNION ALL
SELECT
  'rejection-return-' || ra.id, ra.action_date, 'TRADING', tb.diamond_type,
  'Returned to Supplier', i.inspection_no, sp.name, NULL, sp.name,
  tb.shape, tb.size, tb.colour, tb.clarity,
  ra.carats_mct, NULL, NULL,
  NULL, ra.notes, (ra.voided_at IS NOT NULL)
FROM rejection_actions ra
  JOIN inspections i ON i.id = ra.inspection_id
  JOIN trading_batches tb ON tb.id = i.batch_id
  JOIN parties sp ON sp.id = tb.supplier_id
WHERE ra.decision = 'RETURN_TO_SUPPLIER'

UNION ALL
SELECT
  'supplier-payment-' || sp.id, sp.payment_date, 'TRADING', tb.diamond_type,
  'Supplier Payment', tb.batch_no, p.name, NULL, p.name,
  tb.shape, tb.size, tb.colour, tb.clarity,
  sp.paid_mct, sp.rate_paise, sp.amount_paise,
  NULL, sp.notes, (sp.voided_at IS NOT NULL)
FROM supplier_payments sp JOIN trading_batches tb ON tb.id = sp.batch_id JOIN parties p ON p.id = tb.supplier_id

UNION ALL
SELECT
  'buyer-payment-inspection-' || bp.id, bp.payment_date, 'TRADING', tb.diamond_type,
  'Buyer Payment', i.inspection_no, p.name, p.name, NULL,
  tb.shape, tb.size, tb.colour, tb.clarity,
  NULL, NULL, bp.amount_paise,
  NULL, bp.notes, (bp.voided_at IS NOT NULL)
FROM buyer_payments bp
  JOIN inspections i ON i.id = bp.inspection_id
  JOIN trading_batches tb ON tb.id = i.batch_id
  JOIN parties p ON p.id = bp.buyer_id
WHERE bp.inspection_id IS NOT NULL;
