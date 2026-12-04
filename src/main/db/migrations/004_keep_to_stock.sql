-- Keep = carats NOT returned to the supplier. From now on they become the client's own
-- stock: a Keep creates a Natural / Lab Grown lot (stock_lots.source_action_id points back
-- at the Keep) and the supplier is owed for them.
--
-- Existing Keep rows were recorded under the old meaning ("back in hand on the batch, can be
-- re-sent to another buyer"). They are marked keep_mode = 'BACK_IN_HAND' so every old
-- record keeps exactly the balances it had. New Keeps are 'TO_STOCK'.
--
-- Keep / Return can now also be done straight from a batch's In Hand stock, without a
-- buyer inspection, so inspection_id becomes nullable and batch_id is stored directly.
-- SQLite can't change those columns in place, so the table is rebuilt; every row is copied
-- with its id. v_events reads this table, so it is dropped first and recreated at the end.

DROP VIEW IF EXISTS v_events;

CREATE TABLE rejection_actions_new (
  id INTEGER PRIMARY KEY,
  batch_id INTEGER NOT NULL REFERENCES trading_batches(id),
  inspection_id INTEGER REFERENCES inspections(id),
  action_date TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('KEEP','RETURN_TO_SUPPLIER')),
  keep_mode TEXT CHECK (keep_mode IN ('TO_STOCK','BACK_IN_HAND')),
  carats_mct INTEGER NOT NULL CHECK (carats_mct > 0),
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  voided_at TEXT,
  void_reason TEXT,
  CHECK ((decision = 'KEEP') = (keep_mode IS NOT NULL)),
  CHECK (keep_mode IS NOT 'BACK_IN_HAND' OR inspection_id IS NOT NULL)
);

INSERT INTO rejection_actions_new
  (id, batch_id, inspection_id, action_date, decision, keep_mode, carats_mct, notes,
   created_at, updated_at, voided_at, void_reason)
SELECT ra.id, i.batch_id, ra.inspection_id, ra.action_date, ra.decision,
       CASE WHEN ra.decision = 'KEEP' THEN 'BACK_IN_HAND' END,
       ra.carats_mct, ra.notes, ra.created_at, ra.updated_at, ra.voided_at, ra.void_reason
FROM rejection_actions ra JOIN inspections i ON i.id = ra.inspection_id;

DROP TABLE rejection_actions;
ALTER TABLE rejection_actions_new RENAME TO rejection_actions;

CREATE INDEX ix_rejection_actions_batch ON rejection_actions(batch_id);
CREATE INDEX ix_rejection_actions_inspection ON rejection_actions(inspection_id);
CREATE INDEX ix_rejection_actions_date ON rejection_actions(action_date);
CREATE INDEX ix_rejection_actions_voided ON rejection_actions(voided_at);

-- The lot a Keep created (NULL for lots added by hand with Add Stock).
ALTER TABLE stock_lots ADD COLUMN source_action_id INTEGER REFERENCES rejection_actions(id);
CREATE UNIQUE INDEX ux_stock_lots_source_action ON stock_lots(source_action_id) WHERE source_action_id IS NOT NULL;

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
  CASE WHEN ra.keep_mode = 'BACK_IN_HAND' THEN 'Kept' ELSE 'Kept into Stock' END,
  COALESCE(i.inspection_no, tb.batch_no),
  CASE WHEN ra.keep_mode = 'BACK_IN_HAND' THEN bp.name ELSE sp.name END, bp.name, sp.name,
  tb.shape, tb.size, tb.colour, tb.clarity,
  ra.carats_mct,
  CASE WHEN ra.keep_mode = 'TO_STOCK' THEN tb.supplier_rate_paise END,
  CASE WHEN ra.keep_mode = 'TO_STOCK' THEN CAST(ROUND(ra.carats_mct * tb.supplier_rate_paise / 1000.0) AS INTEGER) END,
  NULL, ra.notes, (ra.voided_at IS NOT NULL)
FROM rejection_actions ra
  JOIN trading_batches tb ON tb.id = ra.batch_id
  JOIN parties sp ON sp.id = tb.supplier_id
  LEFT JOIN inspections i ON i.id = ra.inspection_id
  LEFT JOIN parties bp ON bp.id = i.buyer_id
WHERE ra.decision = 'KEEP'

UNION ALL
SELECT
  'rejection-return-' || ra.id, ra.action_date, 'TRADING', tb.diamond_type,
  'Returned to Supplier', COALESCE(i.inspection_no, tb.batch_no), sp.name, NULL, sp.name,
  tb.shape, tb.size, tb.colour, tb.clarity,
  ra.carats_mct, NULL, NULL,
  NULL, ra.notes, (ra.voided_at IS NOT NULL)
FROM rejection_actions ra
  JOIN trading_batches tb ON tb.id = ra.batch_id
  JOIN parties sp ON sp.id = tb.supplier_id
  LEFT JOIN inspections i ON i.id = ra.inspection_id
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
