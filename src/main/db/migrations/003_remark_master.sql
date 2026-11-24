-- Adds the REMARK category to master_options (saved remarks for stock lots and
-- trading batches). SQLite can't alter a CHECK constraint in place, so the table is
-- rebuilt and every existing row is copied across unchanged (ids included).
-- Nothing references master_options by foreign key, and existing remarks/notes on
-- lots and batches are plain text columns, so no record data changes.

CREATE TABLE master_options_new (
  id INTEGER PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('SHAPE','SIZE','COLOUR','CLARITY','STONE_TYPE','REMARK')),
  value TEXT NOT NULL COLLATE NOCASE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  UNIQUE (category, value)
);

INSERT INTO master_options_new (id, category, value, sort_order, is_active, created_at)
  SELECT id, category, value, sort_order, is_active, created_at FROM master_options;

DROP TABLE master_options;
ALTER TABLE master_options_new RENAME TO master_options;
