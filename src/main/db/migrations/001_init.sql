CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE master_options (
  id INTEGER PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('SHAPE','SIZE','COLOUR','CLARITY','STONE_TYPE')),
  value TEXT NOT NULL COLLATE NOCASE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  UNIQUE (category, value)
);

CREATE TABLE parties (
  id INTEGER PRIMARY KEY,
  diamond_type TEXT NOT NULL CHECK (diamond_type IN ('NATURAL','LAB_GROWN')),
  name TEXT NOT NULL COLLATE NOCASE,
  role TEXT NOT NULL CHECK (role IN ('SUPPLIER','BUYER','BOTH')),
  phone TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (diamond_type, name)
);

-- ===== Owned stock (Natural / Lab Grown tabs) =====
CREATE TABLE stock_lots (
  id INTEGER PRIMARY KEY,
  lot_no TEXT NOT NULL UNIQUE,
  diamond_type TEXT NOT NULL CHECK (diamond_type IN ('NATURAL','LAB_GROWN')),
  supplier_id INTEGER NOT NULL REFERENCES parties(id),
  shape TEXT NOT NULL,
  size TEXT NOT NULL,
  colour TEXT,
  clarity TEXT,
  stone_type TEXT,
  carats_mct INTEGER NOT NULL CHECK (carats_mct > 0),
  pieces INTEGER CHECK (pieces IS NULL OR pieces >= 0),
  purchase_rate_paise INTEGER NOT NULL CHECK (purchase_rate_paise > 0),
  purchase_amount_paise INTEGER NOT NULL,
  purchase_date TEXT NOT NULL,
  invoice_no TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  voided_at TEXT,
  void_reason TEXT
);

CREATE TABLE approvals (
  id INTEGER PRIMARY KEY,
  approval_no TEXT NOT NULL UNIQUE,
  lot_id INTEGER NOT NULL REFERENCES stock_lots(id),
  buyer_id INTEGER NOT NULL REFERENCES parties(id),
  date_sent TEXT NOT NULL,
  carats_sent_mct INTEGER NOT NULL CHECK (carats_sent_mct > 0),
  asking_rate_paise INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  voided_at TEXT,
  void_reason TEXT
);

CREATE TABLE approval_results (
  id INTEGER PRIMARY KEY,
  approval_id INTEGER NOT NULL REFERENCES approvals(id),
  result_date TEXT NOT NULL,
  approved_mct INTEGER NOT NULL DEFAULT 0 CHECK (approved_mct >= 0),
  returned_mct INTEGER NOT NULL DEFAULT 0 CHECK (returned_mct >= 0),
  final_rate_paise INTEGER NOT NULL DEFAULT 0,
  approved_amount_paise INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  voided_at TEXT,
  void_reason TEXT,
  CHECK (approved_mct + returned_mct > 0)
);

-- ===== Trading (consignment) =====
CREATE TABLE trading_batches (
  id INTEGER PRIMARY KEY,
  batch_no TEXT NOT NULL UNIQUE,
  diamond_type TEXT NOT NULL CHECK (diamond_type IN ('NATURAL','LAB_GROWN')),
  supplier_id INTEGER NOT NULL REFERENCES parties(id),
  shape TEXT NOT NULL,
  size TEXT NOT NULL,
  colour TEXT,
  clarity TEXT,
  total_mct INTEGER NOT NULL CHECK (total_mct > 0),
  supplier_rate_paise INTEGER NOT NULL CHECK (supplier_rate_paise > 0),
  date_received TEXT NOT NULL,
  remarks TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  voided_at TEXT,
  void_reason TEXT
);

CREATE TABLE inspections (
  id INTEGER PRIMARY KEY,
  inspection_no TEXT NOT NULL UNIQUE,
  batch_id INTEGER NOT NULL REFERENCES trading_batches(id),
  buyer_id INTEGER NOT NULL REFERENCES parties(id),
  date_sent TEXT NOT NULL,
  carats_sent_mct INTEGER NOT NULL CHECK (carats_sent_mct > 0),
  asking_rate_paise INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  voided_at TEXT,
  void_reason TEXT
);

CREATE TABLE inspection_results (
  id INTEGER PRIMARY KEY,
  inspection_id INTEGER NOT NULL REFERENCES inspections(id),
  result_date TEXT NOT NULL,
  approved_mct INTEGER NOT NULL DEFAULT 0 CHECK (approved_mct >= 0),
  rejected_mct INTEGER NOT NULL DEFAULT 0 CHECK (rejected_mct >= 0),
  final_rate_paise INTEGER NOT NULL DEFAULT 0,
  approved_amount_paise INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  voided_at TEXT,
  void_reason TEXT,
  CHECK (approved_mct + rejected_mct > 0)
);

CREATE TABLE rejection_actions (
  id INTEGER PRIMARY KEY,
  inspection_id INTEGER NOT NULL REFERENCES inspections(id),
  action_date TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('KEEP','RETURN_TO_SUPPLIER')),
  carats_mct INTEGER NOT NULL CHECK (carats_mct > 0),
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  voided_at TEXT,
  void_reason TEXT
);

CREATE TABLE supplier_payments (
  id INTEGER PRIMARY KEY,
  batch_id INTEGER NOT NULL REFERENCES trading_batches(id),
  payment_date TEXT NOT NULL,
  paid_mct INTEGER NOT NULL,
  rate_paise INTEGER NOT NULL,
  amount_paise INTEGER NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  voided_at TEXT,
  void_reason TEXT
);
CREATE UNIQUE INDEX ux_supplier_payment_active ON supplier_payments(batch_id) WHERE voided_at IS NULL;

-- ===== Buyer payments (owned approvals AND trading inspections) =====
CREATE TABLE buyer_payments (
  id INTEGER PRIMARY KEY,
  approval_id INTEGER REFERENCES approvals(id),
  inspection_id INTEGER REFERENCES inspections(id),
  buyer_id INTEGER NOT NULL REFERENCES parties(id),
  payment_date TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  voided_at TEXT,
  void_reason TEXT,
  CHECK ((approval_id IS NULL) <> (inspection_id IS NULL))
);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('CREATE','UPDATE','VOID')),
  before_json TEXT,
  after_json TEXT
);

-- Indexes on FK columns and date columns
CREATE INDEX ix_parties_diamond_type ON parties(diamond_type);

CREATE INDEX ix_stock_lots_supplier ON stock_lots(supplier_id);
CREATE INDEX ix_stock_lots_diamond_type ON stock_lots(diamond_type);
CREATE INDEX ix_stock_lots_purchase_date ON stock_lots(purchase_date);
CREATE INDEX ix_stock_lots_voided ON stock_lots(voided_at);

CREATE INDEX ix_approvals_lot ON approvals(lot_id);
CREATE INDEX ix_approvals_buyer ON approvals(buyer_id);
CREATE INDEX ix_approvals_date_sent ON approvals(date_sent);
CREATE INDEX ix_approvals_voided ON approvals(voided_at);

CREATE INDEX ix_approval_results_approval ON approval_results(approval_id);
CREATE INDEX ix_approval_results_date ON approval_results(result_date);
CREATE INDEX ix_approval_results_voided ON approval_results(voided_at);

CREATE INDEX ix_trading_batches_supplier ON trading_batches(supplier_id);
CREATE INDEX ix_trading_batches_diamond_type ON trading_batches(diamond_type);
CREATE INDEX ix_trading_batches_date_received ON trading_batches(date_received);
CREATE INDEX ix_trading_batches_voided ON trading_batches(voided_at);

CREATE INDEX ix_inspections_batch ON inspections(batch_id);
CREATE INDEX ix_inspections_buyer ON inspections(buyer_id);
CREATE INDEX ix_inspections_date_sent ON inspections(date_sent);
CREATE INDEX ix_inspections_voided ON inspections(voided_at);

CREATE INDEX ix_inspection_results_inspection ON inspection_results(inspection_id);
CREATE INDEX ix_inspection_results_date ON inspection_results(result_date);
CREATE INDEX ix_inspection_results_voided ON inspection_results(voided_at);

CREATE INDEX ix_rejection_actions_inspection ON rejection_actions(inspection_id);
CREATE INDEX ix_rejection_actions_date ON rejection_actions(action_date);
CREATE INDEX ix_rejection_actions_voided ON rejection_actions(voided_at);

CREATE INDEX ix_supplier_payments_batch ON supplier_payments(batch_id);
CREATE INDEX ix_supplier_payments_date ON supplier_payments(payment_date);
CREATE INDEX ix_supplier_payments_voided ON supplier_payments(voided_at);

CREATE INDEX ix_buyer_payments_approval ON buyer_payments(approval_id);
CREATE INDEX ix_buyer_payments_inspection ON buyer_payments(inspection_id);
CREATE INDEX ix_buyer_payments_buyer ON buyer_payments(buyer_id);
CREATE INDEX ix_buyer_payments_date ON buyer_payments(payment_date);
CREATE INDEX ix_buyer_payments_voided ON buyer_payments(voided_at);

CREATE INDEX ix_audit_log_entity ON audit_log(entity, entity_id);
CREATE INDEX ix_audit_log_at ON audit_log(at);
