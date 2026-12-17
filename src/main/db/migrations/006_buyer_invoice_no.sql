-- Optional invoice number on buyer documents (Party Ledger): approvals and inspections.
-- A reference only, no billing. Existing rows get NULL ("Not in invoice"). No other data changes.
ALTER TABLE approvals ADD COLUMN invoice_no TEXT;
ALTER TABLE inspections ADD COLUMN invoice_no TEXT;
CREATE INDEX ix_approvals_invoice_no ON approvals(invoice_no);
CREATE INDEX ix_inspections_invoice_no ON inspections(invoice_no);
