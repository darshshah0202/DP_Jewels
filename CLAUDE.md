# CLAUDE.md — Diamond Inventory Management (rebuild)

This file is the complete build spec. Read it fully before writing code. When something here is unclear or missing, choose the simplest option consistent with this spec, implement it, and record it in `docs/DECISIONS.md`. Do **not** add features that are not listed.

---

## 0. Mission

Build an **offline, single-user Windows desktop app** for a diamond trader to manage stock in carats. It replaces an older app (Tkinter-style UI). The rebuild must have:

- the **same workflows** as the old app (described below),
- a **modern, clean UI** with light and dark themes,
- **correct integer math** (the old app showed bugs like `-0.000 ct`),
- **all data stored only on the USB pen drive** the app runs from.

### Hard rules (non-negotiable)

1. **Pen-drive-only storage.** The app and *all* of its data (database, backups, exports, Electron cache/logs) live in the app's folder on the pen drive. Nothing is written to the laptop's `AppData`, registry, or `Documents`. If the pen drive is removed, no data is left on the laptop. Plugging the drive into another Windows PC and launching the exe shows the complete data.
2. **Integer storage.** Carats are stored as integer **milli-carats** (`mct`, 1 ct = 1000 mct). Money is stored as integer **paise** (₹1 = 100 paise). Never store floats.
3. **Fully offline.** No network calls, telemetry, auto-updater, CDN fonts, or remote content.
4. **Every write** runs in one SQLite transaction, followed by an invariant check. If the check fails, roll back and show a clear message.
5. **Scope is fixed.** The following are **NOT** being built: Bills / invoicing / GST, an "All Stock" tab, Analytics/charts, WhatsApp, startup PIN/login, cloud sync, multi-user, or data import from the old app.

---

## 1. Glossary

| Term | Meaning |
|---|---|
| **Diamond type** | `NATURAL` or `LAB_GROWN`. These are just two categories of diamond. The only differences: each type has its **own tab** and its **own party list**. All master options (shapes, sizes, etc.) are **shared** between the two types. |
| **You / Business** | The app's owner. The old app labelled this "MIDDLEMAN". Display the **business name** from Settings (default `"Self"`). |
| **Party** | A supplier, buyer, or both. Each party belongs to one diamond type. |
| **Lot** (owned stock) | Diamonds bought outright via **Add Stock** on the Natural / Lab Grown tabs. |
| **Approval** | Owned stock sent to a buyer on memo for approval. |
| **Batch** (trading / consignment) | Stock received from a supplier **without paying upfront**. The supplier is paid only for carats that sell. |
| **Inspection** | Batch stock sent to a buyer for inspection. |
| **mct** | Milli-carat (integer). `10.000 ct` = `10000` mct. |
| **Master options** | User-entered dropdown values: Shape, Size, Colour, Clarity, Stone Type. |

---

## 2. Tech stack (fixed)

- **Electron** (latest stable) + **electron-vite**
  - Scaffold: `npm create @quick-start/electron@latest diamond-inventory -- --template react-ts`
- **React 18 + TypeScript (strict)**
- **Tailwind CSS** + **shadcn/ui** (Radix primitives), **lucide-react** icons
- **TanStack Table** (tables) and **TanStack Query** (data fetching and cache invalidation)
- **react-hook-form + zod** (forms). Zod schemas live in `src/shared` and are reused for IPC validation in main.
- **sonner** (toasts), **cmdk** (command palette and creatable combobox), **react-day-picker** (dates)
- **better-sqlite3** in the **main process only**
- **Inter** font, bundled locally via `@fontsource/inter` (no Google Fonts)
- **electron-builder**, target `dir` (unpacked folder), Windows x64
- **Vitest** for tests

### Electron security

- Renderer settings: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- Use a strict CSP with no remote origins.
- Block `will-navigate` and `window.open`.
- The renderer reaches the DB only through the typed preload API.

---

## 3. Portable storage (critical — build this first)

### 3.1 Folder layout on the pen drive

```
E:\DiamondInventory\               ← copied from release/win-unpacked
  DP Jewels.exe
  resources\ … (Electron runtime files)
  data\
    diamond.db                     ← the database
    backups\                       ← automatic + manual backups
    exports\                       ← PDFs (default save location)
    electron\                      ← Electron userData/cache/logs/temp
```

Drive letters can change between PCs. Always resolve paths **relative to the exe**, never hard-code a letter.

### 3.2 `src/main/paths.ts`

This file must be the **first import** in `src/main/index.ts`, before anything touches `app`.

```ts
import { app } from 'electron'
import path from 'node:path'
import fs from 'node:fs'

export const APP_ROOT = app.isPackaged
  ? path.dirname(process.execPath)              // e.g. E:\DiamondInventory
  : path.join(process.cwd(), 'dev-data')        // dev only (gitignored)
export const DATA_DIR = path.join(APP_ROOT, 'data')
export const DB_PATH = path.join(DATA_DIR, 'diamond.db')
export const BACKUP_DIR = path.join(DATA_DIR, 'backups')
export const EXPORT_DIR = path.join(DATA_DIR, 'exports')
export const ELECTRON_DIR = path.join(DATA_DIR, 'electron')

for (const d of [DATA_DIR, BACKUP_DIR, EXPORT_DIR, ELECTRON_DIR]) fs.mkdirSync(d, { recursive: true })

// Keep ALL Chromium/Electron state on the drive
app.setPath('userData', ELECTRON_DIR)
app.setPath('sessionData', ELECTRON_DIR)
app.setPath('logs', path.join(ELECTRON_DIR, 'logs'))
app.setPath('crashDumps', path.join(ELECTRON_DIR, 'crashDumps'))
app.setPath('temp', path.join(ELECTRON_DIR, 'temp'))
app.commandLine.appendSwitch('disk-cache-dir', path.join(ELECTRON_DIR, 'cache'))
```

### 3.3 Other rules

- If `DATA_DIR` is not writable (for example, a read-only drive), show a native error dialog and quit.
- Never call `app.addRecentDocument`. Never write to the registry. Don't start `crashReporter`. No auto-updater.
- Use `app.requestSingleInstanceLock()`. If a second instance starts, focus the existing window.
- **Removable-drive check (warning only).**
  - On startup (packaged builds), run `powershell -NoProfile -Command "(Get-Volume -DriveLetter X).DriveType"` asynchronously.
  - If the result is not `Removable`, show a dismissible amber banner: "The app is running from a non-removable drive (C:). Data is being stored on this computer."
  - Some pen drives report as `Fixed`, so never block startup on this check.
- **Drive-removal watcher** (`src/main/driveWatch.ts`):
  - Every 2 s, check `fs.accessSync(DB_PATH, R_OK | W_OK)`.
  - On failure: stop timers, try `db.close()`, and send `storage:lost` to the renderer.
  - The renderer clears the React Query cache and shows a full-screen blocking overlay: "Pen drive disconnected. Your data is not on this computer. Reconnect the drive and start the app again." It has one **Quit** button.
  - The app also auto-quits after 15 s.

### 3.4 SQLite settings

These settings prioritise safety on removable media:

```
PRAGMA journal_mode = DELETE;   -- single file at rest, no -wal left behind
PRAGMA synchronous = FULL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
```

- On startup, run `PRAGMA quick_check`. If it fails, show a "Database damaged" screen that offers **Restore from latest backup** (password required).
- Migrations: numbered SQL files in `src/main/db/migrations/NNN_name.sql`. Apply them in a transaction and track the version in `settings.schema_version`.

---

## 4. Data model

Conventions:
- Dates are `TEXT 'YYYY-MM-DD'`. Timestamps are `TEXT` ISO local time.
- Every business table has `created_at`, `updated_at`, `voided_at` (NULL = active), and `void_reason`.
- Descriptive diamond attributes are stored as **text snapshots** (not FKs to `master_options`).

```sql
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- keys: business_name, business_phone, theme ('light'|'dark'|'system'),
--       password_hash, last_backup_at, schema_version, window_bounds

CREATE TABLE master_options (
  id INTEGER PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('SHAPE','SIZE','COLOUR','CLARITY','STONE_TYPE')),
  value TEXT NOT NULL COLLATE NOCASE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  UNIQUE (category, value)
);
-- No seed data. The user types values; new values are saved for reuse.

CREATE TABLE parties (
  id INTEGER PRIMARY KEY,
  diamond_type TEXT NOT NULL CHECK (diamond_type IN ('NATURAL','LAB_GROWN')),
  name TEXT NOT NULL COLLATE NOCASE,
  role TEXT NOT NULL CHECK (role IN ('SUPPLIER','BUYER','BOTH')),
  phone TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE (diamond_type, name)
);

-- ===== Owned stock (Natural / Lab Grown tabs) =====
CREATE TABLE stock_lots (
  id INTEGER PRIMARY KEY,
  lot_no TEXT NOT NULL UNIQUE,                 -- NAT-YYYYMMDD-NNN / LAB-YYYYMMDD-NNN
  diamond_type TEXT NOT NULL CHECK (diamond_type IN ('NATURAL','LAB_GROWN')),
  supplier_id INTEGER NOT NULL REFERENCES parties(id),
  shape TEXT NOT NULL, size TEXT NOT NULL, colour TEXT, clarity TEXT, stone_type TEXT,
  carats_mct INTEGER NOT NULL CHECK (carats_mct > 0),
  pieces INTEGER CHECK (pieces IS NULL OR pieces >= 0),
  purchase_rate_paise INTEGER NOT NULL CHECK (purchase_rate_paise > 0),
  purchase_amount_paise INTEGER NOT NULL,      -- computed on write
  purchase_date TEXT NOT NULL,
  invoice_no TEXT, notes TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, voided_at TEXT, void_reason TEXT
);

CREATE TABLE approvals (
  id INTEGER PRIMARY KEY,
  approval_no TEXT NOT NULL UNIQUE,            -- APR-YYYYMMDD-NNN
  lot_id INTEGER NOT NULL REFERENCES stock_lots(id),
  buyer_id INTEGER NOT NULL REFERENCES parties(id),
  date_sent TEXT NOT NULL,
  carats_sent_mct INTEGER NOT NULL CHECK (carats_sent_mct > 0),
  asking_rate_paise INTEGER,                   -- optional
  notes TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, voided_at TEXT, void_reason TEXT
);

CREATE TABLE approval_results (
  id INTEGER PRIMARY KEY,
  approval_id INTEGER NOT NULL REFERENCES approvals(id),
  result_date TEXT NOT NULL,
  approved_mct INTEGER NOT NULL DEFAULT 0 CHECK (approved_mct >= 0),
  returned_mct INTEGER NOT NULL DEFAULT 0 CHECK (returned_mct >= 0),  -- back to available
  final_rate_paise INTEGER NOT NULL DEFAULT 0,
  approved_amount_paise INTEGER NOT NULL DEFAULT 0,                    -- computed
  notes TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, voided_at TEXT, void_reason TEXT,
  CHECK (approved_mct + returned_mct > 0)
);

-- ===== Trading (consignment) =====
CREATE TABLE trading_batches (
  id INTEGER PRIMARY KEY,
  batch_no TEXT NOT NULL UNIQUE,               -- TRD-YYYYMMDD-NNN
  diamond_type TEXT NOT NULL CHECK (diamond_type IN ('NATURAL','LAB_GROWN')),
  supplier_id INTEGER NOT NULL REFERENCES parties(id),
  shape TEXT NOT NULL, size TEXT NOT NULL, colour TEXT, clarity TEXT,
  total_mct INTEGER NOT NULL CHECK (total_mct > 0),
  supplier_rate_paise INTEGER NOT NULL CHECK (supplier_rate_paise > 0),
  date_received TEXT NOT NULL,
  remarks TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, voided_at TEXT, void_reason TEXT
);

CREATE TABLE inspections (
  id INTEGER PRIMARY KEY,
  inspection_no TEXT NOT NULL UNIQUE,          -- INS-YYYYMMDD-NNN
  batch_id INTEGER NOT NULL REFERENCES trading_batches(id),
  buyer_id INTEGER NOT NULL REFERENCES parties(id),
  date_sent TEXT NOT NULL,
  carats_sent_mct INTEGER NOT NULL CHECK (carats_sent_mct > 0),
  asking_rate_paise INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, voided_at TEXT, void_reason TEXT
);

CREATE TABLE inspection_results (
  id INTEGER PRIMARY KEY,
  inspection_id INTEGER NOT NULL REFERENCES inspections(id),
  result_date TEXT NOT NULL,
  approved_mct INTEGER NOT NULL DEFAULT 0 CHECK (approved_mct >= 0),
  rejected_mct INTEGER NOT NULL DEFAULT 0 CHECK (rejected_mct >= 0),
  final_rate_paise INTEGER NOT NULL DEFAULT 0,
  approved_amount_paise INTEGER NOT NULL DEFAULT 0,   -- computed
  notes TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, voided_at TEXT, void_reason TEXT,
  CHECK (approved_mct + rejected_mct > 0)
);

CREATE TABLE rejection_actions (
  id INTEGER PRIMARY KEY,
  inspection_id INTEGER NOT NULL REFERENCES inspections(id),
  action_date TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('KEEP','RETURN_TO_SUPPLIER')),
  carats_mct INTEGER NOT NULL CHECK (carats_mct > 0),
  notes TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, voided_at TEXT, void_reason TEXT
);

CREATE TABLE supplier_payments (
  id INTEGER PRIMARY KEY,
  batch_id INTEGER NOT NULL REFERENCES trading_batches(id),
  payment_date TEXT NOT NULL,
  paid_mct INTEGER NOT NULL,            -- = sold carats at time of payment
  rate_paise INTEGER NOT NULL,          -- = batch supplier rate
  amount_paise INTEGER NOT NULL,        -- = amount(paid_mct, rate_paise)
  notes TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, voided_at TEXT, void_reason TEXT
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
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, voided_at TEXT, void_reason TEXT,
  CHECK ((approval_id IS NULL) <> (inspection_id IS NULL))
);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  entity TEXT NOT NULL, entity_id INTEGER NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('CREATE','UPDATE','VOID')),
  before_json TEXT, after_json TEXT
);
```

Add indexes on every FK column and on all date columns.

---

## 5. Business logic

All rules below exclude voided rows unless stated otherwise.

### 5.1 Units and formatting (`src/shared/units.ts`, `format.ts`)

- `parseCarats("10.5") → 10500`. Accept up to 3 decimals; reject more.
- `formatCarats(10500) → "10.500 ct"`. **Never output `-0.000`.** Normalise `0` and guard so `-0` cannot occur.
- `parseRupees("2000") → 200000`. Accept up to 2 decimals.
- `formatINR(1400000) → "₹14,000.00"` using `Intl.NumberFormat('en-IN')` (Indian grouping: ₹1,23,456.00).
- `amount(mct, ratePaise) = Math.round(mct * ratePaise / 1000)`. Use this helper everywhere an amount is computed.
- Display dates as `10 Oct 2026`. Inputs accept typed `DD/MM/YYYY` or a picker; storage is ISO.
- All numbers in tables are right-aligned with `font-variant-numeric: tabular-nums`.

### 5.2 Document numbers

- Formats: `NAT-` / `LAB-` (lots), `APR-` (approvals), `TRD-` (batches), `INS-` (inspections), each followed by `YYYYMMDD-NNN`.
- `YYYYMMDD` is the document's date (purchase / sent / received date).
- `NNN` = (max existing suffix for that prefix+date, **including voided rows**) + 1, zero-padded to 3. Numbers are never reused.
- Numbers are **immutable**. Editing the date later does not renumber.
- The Receive Stock and Add Stock forms show a live preview, e.g. "Will be saved as TRD-20261010-002".
- Everywhere a batch or lot is referenced (tables, movements, PDFs), show the **document number**, never the internal id.

### 5.3 Owned stock math (per lot)

```
sent        = Σ approvals.carats_sent_mct
approved    = Σ approval_results.approved_mct
returned    = Σ approval_results.returned_mct
available   = carats_mct − sent + returned
in_approval = sent − approved − returned
sold        = approved
```

Per approval:
```
remaining   = carats_sent − Σ approved − Σ returned
receivable  = Σ approved_amount_paise
received    = Σ buyer_payments.amount_paise (approval_id = this)
outstanding = receivable − received
```

Profit per lot = `Σ approved_amount_paise − amount(sold, purchase_rate_paise)`.

Lot status (derived, in priority order):
1. `VOID`
2. `ON_APPROVAL` (in_approval > 0) → shown as "On Approval"
3. `IN_STOCK` (available > 0)
4. `SOLD_OUT`

KPIs per diamond type (Natural tab / Lab Grown tab):
- Available ct
- On Approval ct
- Sold ct
- Buyer Outstanding ₹
- Profit ₹

### 5.4 Trading math (per batch)

```
sent             = Σ inspections.carats_sent_mct
approved         = Σ inspection_results.approved_mct
rejected         = Σ inspection_results.rejected_mct
returned         = Σ rejection_actions.carats_mct WHERE decision='RETURN_TO_SUPPLIER'

-- Dec 2026 change: KEEP = not returned to the supplier. The kept carats become a
-- Natural / Lab Grown lot (stock_lots.source_action_id) and the supplier is owed for them.
-- Keep / Return can also act straight on In Hand stock (rejection_actions.inspection_id NULL).
-- Keeps recorded before migration 004 have keep_mode='BACK_IN_HAND' (old meaning, unchanged).
kept             = Σ KEEP (TO_STOCK)
in_hand          = total − sent + Σ KEEP(BACK_IN_HAND) − Σ actions straight from in hand
in_inspection    = sent − approved − rejected
pending_rejected = rejected − Σ actions on rejected carats
sold             = approved
returned_to_sup  = returned

INVARIANT: total = in_hand + in_inspection + pending_rejected + sold + kept + returned_to_sup
           and every term ≥ 0

supplier_payable  = amount(sold + kept, supplier_rate_paise)   -- the ONLY supplier formula
buyer_receivable  = Σ inspection_results.approved_amount_paise
buyer_received    = Σ buyer_payments for this batch's inspections
buyer_outstanding = buyer_receivable − buyer_received
profit            = buyer_receivable − amount(sold, supplier_rate_paise)   -- kept carats earn profit on their lot
```

Per inspection: `remaining = sent − approved − rejected` and `pending_rejected = rejected − kept − returned`. Receivable, received and outstanding are computed the same way as for approvals.

Batch status (derived, in priority order):
1. `VOID`
2. `PAID` (an active supplier payment exists) → "Paid"
3. `IN_INSPECTION` (in_inspection > 0)
4. `REJECTED_PENDING` (pending_rejected > 0) → "Rejected – decision pending"
5. `IN_HAND` (in_hand > 0)
6. `READY_FOR_PAYMENT` (all of the above are 0 and sold + kept > 0) → "Ready for supplier payment"
7. `CLOSED_RETURNED` (everything returned, sold + kept = 0) → "Closed – all returned"

Trading KPIs:
- **Stock row:** In Hand ct, In Inspection ct, Sold ct, Returned to Supplier ct. The old app showed 0 here even after a return; it must show Σ returned.
- **Money row:**
  - Supplier Payable ₹ (unpaid batches only, plus a "N batches" subtitle)
  - Buyer Outstanding ₹
  - Profit ₹

### 5.5 Payments

**Supplier payment (trading only).** One per batch, no partial payments.

- Allowed only when the batch is `READY_FOR_PAYMENT`.
- Otherwise the dialog shows a callout listing what is still open, e.g. "2.000 ct still in hand, 1.000 ct rejected awaiting decision". Save stays disabled.
- Fields:
  - `paid_mct` = sold (read-only)
  - `rate` = supplier rate (read-only)
  - `amount` = `amount(sold, rate)` (read-only)
  - payment date
  - notes
- After payment the batch is **locked**: no new inspections/results/actions and no edits to the batch or its children. To change anything, first void the payment.

**Buyer payment (owned approvals and trading inspections).**

- Pick the source: an approval or an inspection with outstanding > 0.
- The amount is always the **full current outstanding** (read-only). No partial amounts.
- If the buyer later approves more carats, a new outstanding appears and can be paid separately.
- While an active buyer payment exists for an approval/inspection, editing its results in a way that changes the receivable is blocked ("Void the buyer payment first").

### 5.6 Edit, void and audit (safety)

- Every record can be **edited** or **voided** (soft delete with a required reason) from its detail drawer or the row "⋯" menu.
- **Edits** recompute stored amounts, then run the invariant check (5.7). If anything would go negative, roll back with a specific message, e.g. "Can't reduce total to 5.000 ct — 7.000 ct has already been sent for inspection."
- **Voids** are allowed only when the record has no active dependants. Otherwise show what blocks it, e.g. "Void the 2 results under INS-20261010-001 first."
- **Payments** cannot be edited, only voided and re-recorded, because their amounts are formula-derived.
- **Immutable fields:** a record's diamond type and its document number.
- **Date order:** a child's date must be ≥ its parent's date (result ≥ sent ≥ received/purchased). Block with a message otherwise.
- **Audit log:** every CREATE / UPDATE / VOID writes an `audit_log` row with before/after JSON. Viewer: Settings → Edit History.
- **Undo:** after any create, show a toast "Saved · **Undo**" for 8 s. Undo voids the record with reason "Undo".
- Voided rows are hidden by default. Each table has a "Show voided" toggle; voided rows display struck through with a "Voided" chip.

### 5.7 Invariant check

Implement `assertLotInvariants(lotId)` and `assertBatchInvariants(batchId)` in `src/main/services/balances.ts`. Call one at the end of **every** write transaction that touches a lot or batch. Each function recomputes from rows and throws `InvariantError` (→ rollback) if any of the following is negative or the total doesn't add up:

- available / in_hand
- in_approval / in_inspection
- remaining per approval/inspection
- pending_rejected per inspection
- outstanding per approval/inspection

Also check that the lot/batch's party and buyers have the same diamond type as the lot/batch. Keep the balance math in **pure functions** (`computeBatchBalances(rows)`) so they are unit-testable without a DB.

### 5.8 Master options (manual, remembered)

- Shape, Size, Colour, Clarity and Stone Type inputs are **creatable comboboxes**:
  - typing filters the saved values;
  - if there is no match, the last option is `+ Add "xyz"`.
- New values are inserted into `master_options` **when the form is saved successfully**, not when typed, so cancelled forms leave no junk.
- Matching is case-insensitive and trims whitespace. Reuse the existing value's spelling.
- The same lists are shared by Natural, Lab Grown and Trading.
- Settings → Master Lists, one tab per category:
  - add, rename, drag to reorder, and hide (inactive) values;
  - delete only if a value is unused;
  - rename offers a checkbox "Also update existing records".
- Size is free text (e.g. `0.03`, `1/10`, `+11-2`), ordered by `sort_order`.

### 5.9 Parties

- There are separate lists per diamond type. Roles: Supplier / Buyer / Both. Fields: name (unique within its type, case-insensitive), role, phone (optional).
- Supplier pickers show `SUPPLIER|BOTH` parties of the relevant diamond type; buyer pickers show `BUYER|BOTH`.
- Every party picker has `+ Add party` at the bottom. It opens a small inline form with the typed name pre-filled and the diamond type locked. Saving selects the new party.
- A party that is referenced anywhere can only be deactivated, not deleted. Inactive parties are hidden from pickers but still shown in history.

---

## 6. UI specification

### 6.1 Design system

Define tokens as CSS variables in `globals.css`, mapped into the Tailwind theme.

| Token | Light | Dark |
|---|---|---|
| `--bg` | `#F6F7F9` | `#0D1117` |
| `--surface` | `#FFFFFF` | `#151B23` |
| `--surface-2` | `#F1F3F6` | `#1C232D` |
| `--border` | `#E3E6EB` | `#2A323D` |
| `--text` | `#0F172A` | `#E6EAF0` |
| `--text-muted` | `#5B6474` | `#9AA4B2` |
| `--accent` (sapphire) | `#3157D5` | `#6E8BFF` |
| `--success` | `#16A34A` | `#22C55E` |
| `--warning` | `#D97706` | `#F59E0B` |
| `--danger` | `#DC2626` | `#F87171` |
| `--natural` (chip) | `#B7791F` | `#E0A84F` |
| `--lab` (chip) | `#7C3AED` | `#A78BFA` |

- **Theme:** Light / Dark / System, toggled from the top bar and stored in `settings.theme`. Apply it before first paint to avoid a flash.
- **Type:** Inter. Page title 22/600, section title 16/600, body 14/400, table 13/400, KPI value 26/600 tabular.
- **Shape and spacing:** radius 12 px for cards, 8 px for inputs/buttons. 4-pt spacing grid. Subtle shadows in light mode; borders only in dark mode.
- **Target screen:** 1366×768 laptops must work without horizontal page scroll (tables may scroll internally). Minimum window size 1280×720. Remember the window size/position.
- **Status chips** (soft background + text colour):
  - In Hand / In Stock = accent
  - In Inspection / On Approval = warning
  - Rejected pending = danger
  - Ready for payment = info blue
  - Paid / Sold out = success
  - Closed / Voided = muted
- **Movement-type chips** replace the old app's red/blue row colouring. Stock movements use a neutral chip; money movements use a green ₹ chip.

### 6.2 App shell

- **Left sidebar** (collapsible to icons, 232 px expanded):
  - **Dashboard** (layout-dashboard icon) — the **landing page** on every launch
  - Natural Diamonds (gem icon, natural chip colour)
  - Lab Grown Diamonds (flask icon)
  - Trading (arrow-left-right icon)
  - All Transactions (list icon)
  - divider
  - Parties
  - Settings
  - Footer: app version and "Data on drive E:".
- **Top bar:**
  - page title
  - search button "Search or jump… Ctrl K" (command palette: jump to any lot/batch/approval/inspection by number, open any party, run any action)
  - backup status pill ("Backed up 12 min ago", click → Backup now)
  - theme toggle
  - Help (?) button
- **Help dialog:** short illustrated step lists for both workflows, the formulas from §5, where the data lives, and the rule "close the app before removing the pen drive".
- **First run:** a setup wizard with two steps.
  1. Business name and phone (optional).
  2. Create the admin password (min 6 chars, entered twice). Explain that it is needed for Reset and Restore and **cannot be recovered**.

### 6.2b Dashboard (home page)

The old app put each section in a top tab. The new app gathers them on **one dashboard** and also lists them in the sidebar. The dashboard must look like a polished, modern admin dashboard: it's the first impression of the app.

Layout (12-column grid, 24 px gaps, max content width 1440 px, centred):

**Header row**
- Left: "Good evening, {business name}" (greeting changes with the time of day) with the date below in muted text.
- Right:
  - backup status pill;
  - **New ▾** primary button, a menu grouped by section that lists every create action:
    - Natural: Add Stock / Send Approval / Record Result
    - Lab Grown: same three actions
    - Trading: Receive Stock / Send Inspection / Record Result / Handle Rejected
    - Payments: Supplier Payment / Buyer Payment
    - Add Party

**Row 1 — Section cards.** These replace the old tabs: 3 equal cards for Natural Diamonds, Lab Grown Diamonds and Trading. Each card has:
- a 4 px top accent strip in the section colour (natural amber / lab violet / trading sapphire);
- an icon in a tinted circle, the section name, and an "Open →" link (the whole card is clickable and lifts on hover);
- 3 headline numbers:
  - Natural / Lab Grown: Available ct · On Approval ct · Buyer Outstanding ₹
  - Trading: In Hand ct · In Inspection ct · Supplier Payable ₹
- a slim stacked **BalanceBar** of the section's stock split, with a legend on hover;
- two ghost buttons for the most common actions:
  - Natural / Lab Grown: Add Stock · Send Approval
  - Trading: Receive Stock · Send Inspection

**Row 2**
- **Needs attention** (8 cols): a list of actionable items, each with an icon, one-line description, amount/carats, age, and an **inline action button** that opens the right form pre-filled. Sorted by priority:
  1. Batches **ready for supplier payment** → "Pay supplier"
  2. Rejected stock **awaiting a decision** → "Decide"
  3. Approvals / inspections **open for more than 7 days** → "Record result"
  4. **Buyer outstanding** items → "Record payment"

  Show the top 8 with "Show all (N)". The empty state is a green check: "All caught up".
- **Money snapshot** (4 cols): Buyer Outstanding ₹, Supplier Payable ₹, and **Profit** with a segmented period toggle (This month / This year / All time). Profit is counted by result date.

**Row 3**
- **Recent activity** (8 cols): the last 10 events across all modules (same columns as All Transactions, trimmed to Date, Module chip, Event, Ref No, Party, Carats, Amount), with "View all → All Transactions".
- **Shortcuts** (4 cols): small tiles for All Transactions, Parties, Settings and Backup now.

Below 1280 px width, stack the section cards 1 per row and rows 2–3 full width. Everything updates automatically after any save.

IPC: add `dashboard:overview({ period })`. It returns the section card numbers, the needs-attention items and the money snapshot in **one call**, so the dashboard renders without waterfalls.

### 6.3 Natural Diamonds / Lab Grown Diamonds pages

One component parameterised by `diamondType`.

- **Header:** title + type chip. Primary button **Add Stock**. Secondary buttons: **Send Approval**, **Record Result**, **Buyer Payment**, **Add Party**.
- **KPI row (5 cards):** Available, On Approval, Sold, Buyer Outstanding, Profit. Each card has a tiny muted subtitle, e.g. "across 4 lots". Do not duplicate the cards (the old app showed them twice).
- **Segmented tabs:**
  - **Stock** (lots table):
    - columns: Lot No, Date, Supplier, Shape, Size, Colour, Clarity, Type, Pieces, Total, Available, On Approval, Sold, Rate/ct, Amount, Invoice, Status
    - filters: search box, status (All / In stock / On approval / Sold out), date range, "Show voided"
  - **Approvals:** Approval No, Date, Lot No, Buyer, Sent, Approved, Returned, Remaining, Asking rate, Receivable, Received, Outstanding.
  - **Recent Activity:** the event feed for this diamond type (same columns as §6.5) with a search box.
- **Row click** opens a **right detail drawer** (560 px) containing:
  - summary card;
  - balance bar (stacked: available / on approval / sold);
  - a timeline of every event with per-event ⋯ menu (Edit, Void);
  - contextual buttons (e.g. Send Approval pre-filled with this lot);
  - **Export PDF**.

### 6.4 Trading page

- **Header:** title. Action buttons: **Receive Stock** (primary), **Send Inspection**, **Record Result**, **Handle Rejected**, **Buyer Payment**, **Supplier Payment**, **Movements**.
- **KPI rows:** see §5.4.
- **Filters bar:** search (batch no, supplier, buyer, shape…), Status (all statuses from §5.4 + All), Diamond type (All/Natural/Lab Grown), Supplier, Buyer, Date from/to, Show voided.
- **Batches table** (column-visibility menu; the default visible columns are marked \*):
  - Batch No\*, Status\*, Type\*, Supplier\*, Buyer(s)\* (comma-joined), Shape\*, Size\*, Colour, Clarity
  - Total\*, In Hand\*, In Inspection\*, Rejected Pending, Sold\*, Returned
  - Supplier Rate, Supplier Payable\*, Buyer Receivable, Profit\*, Date Received\*
- **Row click** opens the batch detail drawer. It has the same layout as the lot drawer, with a stacked balance bar (in hand / in inspection / rejected pending / sold / returned), a timeline, contextual pre-filled actions, and Export PDF.
- **Movements dialog** (the old "View All Transactions"), a wide dialog. Columns:
  - Date, Batch No (**the TRD number**), Movement, From, To, Carats, Rate, Amount.
  - From/To use the business name in place of "MIDDLEMAN".
  - Movements: Received Stock (Supplier → You), Sent for Inspection (You → Buyer), Approved / Sold (at Buyer), Rejected (Buyer → You), Kept (back in hand), Returned to Supplier (You → Supplier), Supplier Payment ₹ (You → Supplier), Buyer Payment ₹ (Buyer → You).
  - Filter by batch; Export PDF.

### 6.5 All Transactions page

A unified event feed across Natural, Lab Grown and Trading.

- Build a SQL view `v_events` (UNION ALL over all tables). A result row yields an "approved" event and/or a "rejected/returned" event, only for parts > 0.
- **Columns:** Date, Module (Natural / Lab Grown / Trading chip), Event, Ref No (lot/batch/approval/inspection no), Party, Buyer, Supplier, Shape, Size, Colour, Clarity, Carats, Rate, Amount, Invoice, Notes.
  - **Never show internal table names.** The old app showed `ledger_entries`.
- **Filters:** date range, module, diamond type, event type (multi-select), party, buyer, supplier, invoice, text search, carats min/max, amount min/max, show voided.
- **Pagination:** page size 100 with "Rows 1–100 of 1,234", Previous/Next. Server-side via LIMIT/OFFSET.
- **Export PDF** exports the **current filtered result**, not just the current page.

### 6.6 Parties page

- Two tabs: Natural / Lab Grown.
- Table columns: Name, Role, Phone, # records, Active.
- Add / edit in a side sheet; deactivate/reactivate; delete only if unused.

### 6.7 Settings page (sections in a left sub-nav)

1. **General:** business name, phone, theme.
2. **Master Lists:** §5.8.
3. **Backup & Restore:** §7.
4. **Security:** change password (old + new ×2).
5. **Edit History:** audit log table (time, entity + number, action, a changed-fields diff view).
6. **Danger Zone:** Reset (§7).
7. **About:** version, data folder path, drive type, DB size, record counts.

### 6.8 Forms catalogue

**Shared behaviour for all forms:**
- Workflow forms open as **right side sheets** (520 px) so the table stays visible.
- Each form has a sticky **"Impact preview"** card at the bottom showing before → after balances, e.g. "In Hand 10.000 → 0.000 ct · In Inspection 0.000 → 10.000 ct".
- Required fields are marked. Validation errors appear inline on blur and on submit.
- `Enter` submits; `Esc` closes (asking to confirm if the form is dirty).
- Dropdowns of documents list **only eligible items**. The old app listed batches with 0 available; that must not happen.
- When opened from a drawer, the document is pre-selected and locked.

#### A. Add Stock (Natural or Lab Grown — type fixed by page)

- **Stock details:**
  - Supplier\* (party picker)
  - Shape\*, Size\*, Colour, Clarity, Type (all creatable)
  - Total Carats\*, Pieces (optional integer)
- **Purchase details:**
  - Date\* (today)
  - Rate per Carat\*
  - Total Amount (read-only, live: carats × rate)
  - Invoice No
  - Notes
- Shows the lot number preview. Save creates the lot ("Buy" event).

#### B. Send Approval (owned)

- Lot\* — lists lots of this type with available > 0. Label: `NAT-20261010-001 · Round · 0.03 · D · IF — 4.500 ct available`.
- Info card: type, shape, size, colour, clarity, available, purchase rate.
- Buyer\*
- Date Sent\* (today)
- Carats Sent\* (defaults to available, max = available)
- Asking Rate/ct (optional)
- Notes

#### C. Record Result (owned)

- Approval\* — open approvals (remaining > 0).
- Info card: buyer, lot no, shape/size, sent, processed, remaining.
- Result Date\*
- Approved Carats
- Returned Carats (label: "Returned / Rejected — goes back to available stock")
- Final Rate/ct (required if approved > 0)
- Notes
- Validation: approved + returned > 0 and ≤ remaining. Live "Approved amount" display.

#### D. Receive Stock (trading)

- Diamond Type\* (segmented Natural / Lab Grown, chosen first; filters suppliers)
- Supplier\*
- Shape\*, Size\*, Colour, Clarity
- Total Carats\*
- Supplier Rate/ct\*
- Supplier Amount (read-only estimate = carats × rate)
- Date Received\* (today)
- Remarks
- Batch number preview.

#### E. Send for Inspection

- Batch\* — batches with in_hand > 0 and not locked.
- Info card: batch no, type, shape, size, colour, clarity, **in hand**, supplier rate.
- Buyer\* (same diamond type)
- Date Sent\*
- Carats Sent\* (default = in hand, max = in hand)
- Asking Rate/ct (optional)
- Notes

#### F. Record Inspection Result

- Inspection\* — inspections with remaining > 0. Label: `INS-20261010-001 · TRD-20261010-001 · B ARUNKUMAR — 10.000 ct remaining`.
- Info card: buyer, batch, type, shape, total sent, processed, remaining.
- Result Date\*
- Approved Carats
- Rejected Carats
- Final Rate/ct (required if approved > 0)
- Notes
- Validation: approved + rejected > 0 and ≤ remaining. Show the live approved amount and margin vs supplier rate.
- Multiple partial results per inspection are allowed.

#### G. Handle Rejected

- Inspection\* — inspections with pending_rejected > 0.
- Info card: batch, buyer, type, shape, rejected total, pending, last rejected date.
- Decision\* (segmented: **Keep** — "back to In Hand, can be sent to another buyer" / **Return to Supplier**)
- Action Date\*
- Carats\* (default = pending, max = pending; splitting is allowed, e.g. keep 2, return 1)
- Notes

#### H. Supplier Payment

- Batch\* — batches with status `READY_FOR_PAYMENT`.
- A summary grid like the old screen: Batch, Supplier, Buyer(s), Type, Shape, Size, Total, In Hand, In Inspection, Sold, Rejected Pending, Returned to Supplier, Supplier Rate, Supplier Payable, Status.
- Paid Carats (read-only = sold)
- Price per Carat (read-only = supplier rate)
- Amount (read-only)
- Payment Date\*
- Notes
- Formula line shown under the amount: "7.000 ct × ₹2,000.00 = ₹14,000.00".
- No WhatsApp button.

#### I. Buyer Payment

- Source\* — a single picker grouped by Natural approvals / Lab Grown approvals / Trading inspections, listing only items with outstanding > 0. When opened from a page, filter to that page's scope.
- Info: buyer, ref nos, approved ct, receivable, already received, outstanding.
- Amount (read-only = outstanding)
- Payment Date\*
- Notes

#### J. Add / Edit Party

- Name\*
- Role\* (Supplier / Buyer / Both)
- Phone
- The diamond type is shown as a locked chip.

**Edit forms** reuse the create forms in "edit mode". The title reads e.g. "Edit TRD-20261010-001", the document number and type are locked, and the reason for the edit is optional.

### 6.9 Shared components to build

- `CaratInput` — "ct" suffix, max 3 decimals.
- `MoneyInput` — "₹" prefix, Indian grouping on blur.
- `DateInput`
- `CreatableCombobox` (masters)
- `PartyPicker`
- `DocumentPicker` (eligible docs with rich labels)
- `KpiCard`
- `StatusChip`
- `BalanceBar`
- `DataTable` (TanStack: sorting, column visibility, sticky header, row ⋯ menu, empty state)
- `DetailDrawer`
- `Timeline`
- `ImpactPreview`
- `ConfirmDialog` (with optional "type RESET" and password modes)

### 6.10 States and polish

- **Empty states** have an icon, one line of text and a CTA, e.g. "No trading batches yet — Receive Stock".
- Skeleton loaders. All mutations show a toast.
- Errors from main are surfaced as friendly messages, never stack traces.
- **Keyboard shortcuts:**
  - `Ctrl+K` palette
  - `Ctrl+N` primary action of the current page
  - `Ctrl+B` backup now
  - `Ctrl+F` focus table search
  - `Esc` close
- Data refreshes automatically after every mutation via query invalidation, so there is **no Refresh button**.

### 6.11 Visual quality rules (the UI must look professionally designed)

**Same page template everywhere**
- `PageHeader` (title, muted one-line subtitle, actions on the right).
- KPI row.
- Filter bar.
- Content card.
- Same paddings: 24 px page, 20 px card.

**Section colour identity**
- Natural = amber, Lab Grown = violet, Trading = sapphire.
- Use these consistently in the sidebar icons, page-header icon badges, dashboard cards, module chips and PDF headers.
- Use them nowhere else, so colour always means "which section".

**Sidebar**
- The active item gets a tinted pill background plus a 3 px accent indicator on the left.
- Hovering an item gives a soft background.
- The app logo/name sits at the top; a small "drive" status sits at the bottom.

**KPI cards**
- Label: 12 px, uppercase, letter-spaced, muted.
- Value: large and tabular.
- Unit: "ct" / "₹" in smaller muted text next to the value.
- Icon in a tinted circle at the top-right.
- Optional muted subtitle.

**Tables**
- Comfortable 40 px rows, row hover tint, sticky header, sticky first column (document number) on wide tables.
- Numbers right-aligned, with units muted.
- A **totals footer row** for carat/amount columns.
- No zebra stripes and no heavy grid lines; use 1 px horizontal separators only.

**Forms (side sheets)**
- Grouped into titled sections ("Stone details", "Pricing", "Notes").
- Short fields in a 2-column grid.
- Computed fields (amounts) appear as tinted read-only display boxes with a calculator icon, never as editable-looking inputs.

**Motion**
- 150–200 ms ease-out for sheet/dialog open, card hover lift and tab switches.
- Respect `prefers-reduced-motion`.

**Avoid**
- pure black or pure white text on dark mode;
- more than one saturated colour per view, apart from status chips;
- default browser controls (scrollbars and date inputs must be styled);
- ALL-CAPS headings, except tiny labels;
- cramped spacing;
- Windows-95 grey panels like the old app.

**Visual check before finishing each phase**
- Run the app, take screenshots of every page in **both themes** at 1366×768 and 1920×1080, and fix alignment, overflow, contrast (WCAG AA) and spacing issues before moving on.

---

## 7. Backup, restore, reset and password

- **Password:** scrypt (N=16384, r=8, p=1, 16-byte random salt), stored as `scrypt$N$r$p$saltHex$hashHex` in settings. Verify with `timingSafeEqual`. It is required for **Reset** and **Restore** only. There is no startup lock.
- **Automatic backup** (better-sqlite3 `db.backup()` → `data/backups/diamond-YYYYMMDD-HHmmss.db`):
  - on startup if the last backup is older than 24 h;
  - on every app quit (block quit until done, max ~5 s);
  - after any Restore (a safety copy is taken first).
- Keep the newest **30**; delete older ones. Update `settings.last_backup_at`. Send `backup:done` to the renderer for the status pill.
- **Backup now:** same as automatic.
- **"Save a copy to…"** opens a folder picker. Show a warning: "This copy will be stored outside the pen drive."
- **Restore:**
  1. Choose from the backup list (date, size, record counts).
  2. Enter the password.
  3. Take a safety backup.
  4. Close the DB, copy the chosen file to `diamond.db.tmp`, run `quick_check` on it, and atomically rename it over `diamond.db`.
  5. Reopen the DB, run migrations, and reload the renderer.
- **Reset** (Danger Zone):
  - requires the password **and** typing `RESET`;
  - a checkbox "Also clear master lists" (off by default);
  - takes a final backup first, then deletes all business rows in one transaction (keeping settings and password), and resets document numbering.
- Startup integrity failure → Restore flow (§3.4).

---

## 8. PDF exports

- Render in main: an HTML template string → hidden `BrowserWindow` (`show:false`, `javascript:false`) → `loadURL('data:text/html;charset=utf-8,…')` → `webContents.printToPDF({ pageSize:'A4', printBackground:true })`.
  - Embed Inter as base64 `@font-face` so PDFs work offline.
  - The template is light-theme only.
- **Save dialog** defaults to `data/exports/<name>.pdf` and opens the file afterwards. If the user saves outside the app's drive, show a toast warning that the file is on this computer.
- **Common header:** business name, report title, generated date/time. **Footer:** page X of Y.
- **Reports:**
  1. **Batch Statement:** batch details, balances, movement timeline, supplier payable, buyer receivable, profit.
  2. **Supplier Payment Voucher:** batch, supplier, sold ct × rate = amount, date, signature lines.
  3. **Lot Statement** (owned).
  4. **Stock Report:** current lots for Natural or Lab Grown, with totals.
  5. **Transactions Report:** the current All Transactions filter, with totals for carats and amount.
  6. **Movements Report:** trading movements, optionally for one batch.

---

## 9. IPC surface (`src/preload/index.ts` exposes `window.api`)

- Every call is `ipcRenderer.invoke('<domain>:<action>', payload)`.
- Main validates `payload` with the zod schema from `src/shared/schemas.ts`.
- Result type: `{ ok: true, data } | { ok: false, error: { code: 'VALIDATION'|'INVARIANT'|'LOCKED'|'NOT_FOUND'|'AUTH'|'STORAGE_LOST'|'UNKNOWN', message, field? } }`.
- Renderer hooks live in `src/renderer/src/lib/api.ts`, built on TanStack Query.

| Domain | Actions |
|---|---|
| `app` | `info` |
| `settings` | `get`, `update` |
| `auth` | `setup`, `change`, `isSetup` |
| `masters` | `list`, `create`, `rename`, `reorder`, `setActive`, `delete` |
| `parties` | `list`, `create`, `update`, `setActive`, `delete` |
| `lots` | `list`, `get`, `create`, `update`, `void`, `previewNo` |
| `approvals` | `list`, `listOpen`, `create`, `update`, `void` |
| `approvalResults` | `create`, `update`, `void` |
| `batches` | `list`, `get`, `create`, `update`, `void`, `previewNo` |
| `inspections` | `list`, `listOpen`, `listPendingRejected`, `create`, `update`, `void` |
| `inspectionResults` | `create`, `update`, `void` |
| `rejectionActions` | `create`, `update`, `void` |
| `supplierPayments` | `listPayable`, `get`, `create`, `void` |
| `buyerPayments` | `listOutstanding`, `create`, `void` |
| `dashboard` | `overview({ period })`, `ownedKpis(diamondType)`, `tradingKpis(filters)` |
| `events` | `list(filters, page)`, `movements(batchId?)` |
| `audit` | `list` |
| `backup` | `status`, `now`, `list`, `restore`, `saveCopyAs` |
| `data` | `reset` |
| `pdf` | `batchStatement`, `supplierVoucher`, `lotStatement`, `stockReport`, `transactionsReport`, `movementsReport` |

Main → renderer events: `storage:lost`, `backup:done`.

---

## 10. Project structure

```
diamond-inventory/
  CLAUDE.md  README.md  docs/DECISIONS.md
  package.json  electron.vite.config.ts  electron-builder.yml  tsconfig*.json
  scripts/copy-to-usb.mjs            # node scripts/copy-to-usb.mjs E:
  src/
    main/
      index.ts                       # imports ./paths FIRST
      paths.ts  driveWatch.ts  auth.ts  backup.ts  ipc.ts
      db/ connection.ts  migrate.ts  migrations/001_init.sql  views.sql
      services/ masters.ts parties.ts lots.ts approvals.ts batches.ts inspections.ts
                payments.ts events.ts audit.ts balances.ts numbering.ts reset.ts
      pdf/ render.ts  templates/*.ts
    preload/ index.ts  index.d.ts
    shared/ types.ts  schemas.ts  units.ts  format.ts  labels.ts
    renderer/
      index.html
      src/ main.tsx  App.tsx  styles/globals.css
        components/ui/ (shadcn)   components/ (shared, §6.9)
        features/ owned/  trading/  transactions/  parties/  settings/  setup/  help/
        lib/ api.ts  theme.ts  hotkeys.ts
  tests/  units.test.ts  balances.test.ts  services/*.test.ts
```

---

## 11. Testing

- **Run tests under Electron's Node.** better-sqlite3 is rebuilt for Electron's ABI, so plain Node won't load it:
  `"test": "cross-env ELECTRON_RUN_AS_NODE=1 electron ./node_modules/vitest/vitest.mjs run"`
- **Service tests** use a temp-file DB with the real migrations.
- **Required unit tests:**
  - units/format: rounding, `-0` never shown, Indian grouping, parse limits
  - document numbering, including voided-number non-reuse
  - every balance formula and status derivation
  - invariant failures roll back
  - edit and void rules
  - payment eligibility and locking

### Acceptance scenarios (these mirror the old app's screenshots)

**Scenario 1 — batch with partial results, return, then payment.**
- Lab Grown supplier `HK`, Round, size `1/10`, **60.000 ct @ ₹4,500** → `TRD-20260625-001`.
- Send 60.000 ct to buyer `B ARUNKUMAR`.
- Result 1: approved 51.670 @ ₹5,000 + rejected 5.000. Result 2: approved 3.330 @ ₹5,000.
- Return 5.000 to the supplier.
- Expect: in hand 0, in inspection 0, pending 0, **sold 55.000**, **returned 5.000**, status `READY_FOR_PAYMENT`, **supplier payable ₹2,47,500.00**.
- Pay → status `PAID`, batch locked, the "Returned to Supplier" KPI shows 5.000 ct.

**Scenario 2 — the old app's second batch, plus buyer payment.**
- Lab Grown supplier `dddd`, Emerald, 0.03, G, VS2, **10.000 ct @ ₹2,000** (estimate ₹20,000).
- Send 10 → approved 7.000 @ ₹2,600, rejected 3.000 → return 3.000.
- Expect: **supplier payable ₹14,000.00**, buyer receivable ₹18,200.00, **profit ₹4,200.00**.
- Buyer payment of ₹18,200.00 → outstanding 0.

**Scenario 3 — KEEP moves stock into own stock** (changed Dec 2026).
- Reject 3.000, KEEP 2.000 → kept 2.000 (a new lot in Natural / Lab Grown), pending 1.000, status `REJECTED_PENDING`.
- The kept 2.000 can be sent to another buyer from the Natural / Lab Grown page (Send Approval).
- Supplier payment is blocked until pending = 0 and in hand = 0.

**Scenario 4 — owned stock.**
- Add 5.000 ct Natural @ ₹10,000.
- Send 5 on approval → approved 3 @ ₹12,500, returned 2.
- Expect: available 2.000, sold 3.000, profit ₹7,500.00.

**Scenario 5 — invariant failure on edit.**
- Editing Scenario 2's total to 6.000 is rejected with a clear message and nothing changes.

**Scenario 6 — removing the data folder at runtime.**
- Shows the storage-lost overlay.

---

## 12. Build and packaging for the pen drive

`electron-builder.yml`:

```yaml
appId: com.diamondinventory.app
productName: DP Jewels
directories: { output: release }
win: { target: [ { target: dir, arch: [x64] } ] }
asar: true
asarUnpack: ["**/*.node"]
npmRebuild: true
files: ["out/**", "package.json"]
```

**Scripts:**

| Script | Command / purpose |
|---|---|
| `dev` | `electron-vite dev` |
| `build` | `electron-vite build` |
| `dist` | `npm run build && electron-builder --win dir` → `release/win-unpacked/` |
| `usb` | `node scripts/copy-to-usb.mjs <DriveLetter>` |
| `test` | see §11 |
| `typecheck` | type checking |
| `lint` | linting |

**What `copy-to-usb.mjs` does:**
- copies `release/win-unpacked` to `<drive>:\DiamondInventory\`;
- **never overwrites or deletes `data\`**, so updates keep the data;
- prints the result.

**Manual verification checklist (put it in README):**
1. Fresh drive → setup wizard → data appears only under `E:\DiamondInventory\data`.
2. Search `%APPDATA%`, `%LOCALAPPDATA%` and `%TEMP%` for "Diamond" → nothing.
3. Run both workflows → quit → backup created.
4. Move the drive to a second PC → all data shows.
5. Pull the drive while the app is open → overlay appears; on reinsertion the data is intact.

---

## 13. Build order (stop and run tests at each ✅)

1. Scaffold, Tailwind, shadcn, theme tokens, app shell + sidebar + theme toggle.
2. `paths.ts`, drive watcher, DB connection, migrations, settings, first-run wizard + password. ✅
3. `units` / `format` / `numbering` + tests. ✅
4. Masters + `CreatableCombobox`; Parties page + `PartyPicker`.
5. Owned stock: Add Stock, Send Approval, Record Result, balances, KPIs, tables, lot drawer. ✅
6. Trading: Receive, Send Inspection, Record Result, Handle Rejected, balances/status, KPIs, table, drawer. ✅ (scenarios 1–3)
7. Supplier Payment + Buyer Payment + locking. ✅
8. `v_events`, All Transactions page, Movements dialog, **Dashboard home** (§6.2b). ✅
9. Edit / void / audit log / undo toast. ✅ (scenario 5)
10. Backup / restore / reset. ✅
11. PDF exports.
12. Command palette, shortcuts, Help dialog, empty states, 1366×768 pass, dark-mode pass.
13. `dist` + `usb` script + run the README manual checklist. ✅

---

## 14. Old-app bugs that must not reappear

- `-0.000 ct` anywhere.
- The Movements "Batch No" column showing internal ids (1, 2) instead of `TRD-…`.
- Internal table names (`ledger_entries`, `rejected_stock_actions`…) shown in the UI.
- The "Rejected Returned" KPI showing 0 after stock was returned.
- Inconsistent number formats (`0`, `0.0`, `0.000 ct`). Always `0.000 ct` / `₹0.00`.
- Duplicated KPI cards on the Natural / Lab Grown pages.
- Pickers listing documents that have nothing left to act on (a batch with 0 available in Send Inspection).
- Misspelt hard-coded options ("Buget"). There are no hard-coded options at all now.
- Editable-looking "Supplier Amount" fields. Computed values are always read-only and visibly styled as such.

## 14b. Client additions (Dec 2026)

Requested by the client after the original build, so they are in scope now. See docs/DECISIONS.md.
- **Supplier Ledger** page: one supplier invoice = one trading batch (optional `invoice_no`); taken vs pending per invoice; totals must tally.
- **Party Ledger** page: every document with a buyer or supplier, amount / paid / balance, running balance per party, PDF export.
- Profit is hidden on the Trading page only.

## 15. Out of scope (do not build unless asked)

Bills/GST invoices, All Stock tab, Analytics/charts, WhatsApp, startup PIN, cloud/sync, multi-user, DB encryption, auto-update, importing data from the old app, macOS/Linux builds.
