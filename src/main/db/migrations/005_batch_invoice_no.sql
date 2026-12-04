-- Optional supplier invoice number on a trading batch (Supplier Ledger). Existing batches get
-- NULL and show their TRD number instead. No other data changes.
ALTER TABLE trading_batches ADD COLUMN invoice_no TEXT;
CREATE INDEX ix_trading_batches_invoice_no ON trading_batches(invoice_no);
