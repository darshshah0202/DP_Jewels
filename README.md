# DP Jewels

An offline Windows desktop app for managing diamond stock in carats. It covers natural and lab-grown diamonds, owned stock sent on approval, and consignment trading with suppliers and buyers.

The app runs **directly from a USB pen drive** and keeps **all data on that drive**. Unplug the drive and nothing remains on the laptop. Plug it into another Windows PC and everything is there.

---

## Features

**Dashboard (home screen)**
- One card each for **Natural Diamonds**, **Lab Grown Diamonds** and **Trading**, showing key totals and quick action buttons. Click a card to open that section.
- **Needs attention:**
  - batches ready for supplier payment
  - rejected stock awaiting a decision
  - approvals or inspections open for more than 7 days
  - buyer payments due

  Each item has a one-click action.
- **Money snapshot:** buyer outstanding, supplier payable, and profit (this month / this year / all time).
- **Recent activity** across all sections, plus shortcuts.
- A sidebar on the left switches between Dashboard, the three sections, All Transactions, Parties and Settings.

**Natural Diamonds and Lab Grown Diamonds**
- Add stock you buy, with:
  - supplier
  - shape, size, colour, clarity and type
  - carats, rate per carat and invoice number
- Send stock to a buyer on approval.
- Record each result: the approved part becomes sold, the returned part goes back to available.
- Live totals: Available, On Approval, Sold, Buyer Outstanding, Profit.

**Trading (consignment)**
1. **Receive Stock** from a supplier. Each batch gets a number like `TRD-20261010-001`.
2. **Send for Inspection** to a buyer.
3. **Record Result.** Approved carats count as sold; rejected carats are set aside. Partial results are allowed.
4. **Handle Rejected.** **Keep** puts the stones back in hand so they can go to another buyer. **Return to Supplier** sends them back.
5. **Supplier Payment.** Made once per batch, after all stock is sold or returned:
   **sold carats × supplier rate**.
6. **Buyer Payment.** Records the full amount the buyer owes.
7. Profit per batch = buyer amount − supplier payable.

**Everything else**
- **All Transactions:** one searchable, filterable list of every movement and payment.
- **Parties:** separate supplier/buyer lists for Natural and Lab Grown, each with a phone number.
- **Your own dropdown lists:** type a new shape, size, colour, clarity or type once and it is saved for next time. Natural and Lab Grown share the same lists.
- **Edit and void** any entry. Every change is logged in Edit History, and you can undo right after saving.
- **PDF exports:**
  - batch statement
  - supplier payment voucher
  - lot statement
  - stock report
  - transactions report
  - movements report
- **Automatic backups** on the pen drive. Restore and Reset are password-protected.
- **Light and dark themes.**

---

## Where your data lives

```
E:\DiamondInventory\          (E: = your pen drive; any letter works)
  DP Jewels.exe               ← double-click to start
  data\
    diamond.db                ← all your records
    backups\                  ← automatic backups (last 30 kept)
    exports\                  ← PDFs you export
    electron\                 ← app cache and logs
```

- Nothing is saved to the laptop's AppData, Documents or registry.
- If you save a PDF or a backup copy **outside** the pen drive, that file will be on the laptop. The app warns you when this happens.

### Important rules
1. **Always close the app before removing the pen drive.** Then use Windows "Safely Remove Hardware".
2. If the drive is pulled while the app is open, the app locks itself and closes. Your data stays on the drive, and the last saved entry is safe.
3. Use a good-quality USB 3.0 drive and keep a second copy of a recent backup somewhere safe. A lost pen drive means lost data.

---

## Using it on a new computer

1. Plug in the pen drive.
2. Open the `DiamondInventory` folder and double-click **DP Jewels.exe**.
3. If Windows shows "Windows protected your PC" (the app isn't code-signed), click **More info → Run anyway**.

No installation is needed, and all your data appears.

### Pendrive kit (recommended for the client)

`npm run usb-kit -- E:` puts a clean layout on the pendrive root: a **DP Jewels** shortcut that works with any drive letter, a **DP Jewels Data** folder, a **READ ME.txt** and a hidden program folder. It also shows "Saved. You can now remove the pendrive." on close, and explains recovery after the drive was pulled out. See [PENDRIVE.md](PENDRIVE.md).

### Installing on one PC instead (desktop icon)

To run the app from a fixed PC rather than a pen drive, use the one-time setup. It installs to `C:\DP Jewels` and adds a **DP Jewels** icon to the Desktop and Start Menu. Data then lives in `C:\DP Jewels\data`. See [SETUP.md](SETUP.md).

---

## First launch

A short setup asks for:
1. **Business name** (shown on PDFs and in movements as the "You" side) and an optional phone number.
2. **Admin password.** It is needed for **Restore** and **Reset**.

> ⚠️ The password **cannot be recovered**. Write it down somewhere safe.

---

## Daily workflows

### Buying stock (Natural / Lab Grown tab)
1. **Add Stock:** choose the supplier, shape, size, colour, clarity and type, then enter carats and rate per carat. The total is calculated for you.
2. **Send Approval:** pick the lot, choose the buyer, and enter the carats sent.
3. **Record Result:** enter approved carats and the final rate, plus returned carats. Returned carats go back to Available.
4. **Buyer Payment:** when the buyer pays, record the full outstanding amount.

### Trading (Trading tab)
1. **Receive Stock:** choose Natural or Lab Grown, pick the supplier, and fill in the details and supplier rate.
2. **Send Inspection:** choose the batch and buyer, and enter the carats sent.
3. **Record Result:** enter approved carats with the final rate, and any rejected carats.
4. **Handle Rejected:** **Keep** (back in hand) or **Return to Supplier**. You can split the carats between the two.
5. **Supplier Payment:** this becomes available once nothing is left in hand, in inspection or awaiting a decision. The amount is fixed at **sold carats × supplier rate**.
6. **Buyer Payment:** record what the buyer paid.

**Tip:** click any row to open its detail panel. It shows the full history, quick actions, edit/void options and **Export PDF**.

### Formulas

| Item | Formula |
|---|---|
| Purchase amount | carats × rate per carat |
| Available (owned) | bought − sent on approval + returned |
| In hand (trading) | received − sent for inspection + kept |
| Supplier payable | sold carats × supplier rate |
| Buyer receivable | Σ (approved carats × final rate) |
| Profit (trading) | buyer receivable − supplier payable |
| Profit (owned) | Σ (approved × final rate) − sold carats × purchase rate |

Carats are shown to 3 decimals (`10.000 ct`) and money in Indian format (`₹1,23,456.00`).

---

## Backups, restore and reset

- **Automatic:**
  - a backup is made when the app starts (if the last one is more than a day old) and every time it closes;
  - the newest 30 are kept in `data\backups\`.
- **Backup now:** use the backup pill in the top bar, or `Ctrl+B`.
- **Restore** (Settings → Backup & Restore):
  1. Pick a backup.
  2. Enter the password.
  3. The current data is backed up first, so a restore can be undone.
- **Reset** (Settings → Danger Zone):
  - requires the password and typing `RESET`;
  - a final backup is taken automatically first.

---

## Keyboard shortcuts

| Keys | Action |
|---|---|
| `Ctrl+K` | Search / jump to any batch, lot, party or action |
| `Ctrl+N` | Main action of the current page (e.g. Receive Stock) |
| `Ctrl+B` | Backup now |
| `Ctrl+F` | Search the current table |
| `Esc` | Close panel / dialog |

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "Pen drive disconnected" screen | Reconnect the drive and start the app again. |
| "Database damaged" on startup | Choose **Restore from latest backup** and enter the password. |
| Yellow banner "running from a non-removable drive" | The app was started from the laptop's disk, so data is going there. Run it from the pen drive instead. Some pen drives trigger this falsely; check that the path shown in Settings → About is on the pen drive. |
| Forgot password | It can't be recovered. Your data still works normally; only Restore and Reset are blocked. |
| Windows SmartScreen warning | **More info → Run anyway**. The app is unsigned. |

---

## For developers

Built with Claude Code from the spec in **`CLAUDE.md`**, which is the source of truth for behaviour and UI.

**Stack:**
- Electron and electron-vite
- React 18 and TypeScript
- Tailwind CSS and shadcn/ui
- TanStack Table and TanStack Query
- react-hook-form and zod
- better-sqlite3 (SQLite)
- Vitest

### Requirements
- Windows 10/11 x64
- Node.js 20 LTS (or newer)
- Git

### Setup
```bash
npm install
npm run dev          # runs the app; data goes to ./dev-data (gitignored)
```

### Scripts
| Script | Purpose |
|---|---|
| `npm run dev` | Development with hot reload |
| `npm run test` | Unit and service tests (run under Electron's Node) |
| `npm run typecheck` / `npm run lint` | Type checking / linting |
| `npm run dist` | Production build → `release/win-unpacked/` |
| `npm run usb -- E:` | Copy the build to `E:\DiamondInventory\` (never touches `data\`) |

### Releasing an update to the pen drive
1. `npm run dist`
2. Close the app if it is running from the drive.
3. `npm run usb -- E:` replaces the program files and keeps `data\` untouched.
4. Start the app. Database migrations run automatically.

### Verification checklist before handing over
- [ ] Fresh drive → setup wizard → data appears only under `<drive>:\DiamondInventory\data`
- [ ] `%APPDATA%`, `%LOCALAPPDATA%` and `%TEMP%` contain nothing named "Diamond"
- [ ] Both workflows complete end-to-end; KPIs match the formulas
- [ ] Closing the app creates a backup in `data\backups`
- [ ] Drive moved to a second PC shows all data
- [ ] Pulling the drive while the app is open shows the overlay; data is intact after reinserting
- [ ] Light and dark themes look right at 1366×768 and 1920×1080
- [ ] All PDF exports open correctly

### Project layout
```
src/main       Electron main: paths, DB, migrations, services, backup, PDF, IPC
src/preload    Typed bridge (window.api)
src/shared     Types, zod schemas, unit/format helpers
src/renderer   React UI (features: owned, trading, transactions, parties, settings)
tests/         Vitest tests
scripts/       copy-to-usb.mjs
docs/          DECISIONS.md (choices made where the spec was silent)
```

### Not included (by design)
Bills/GST invoices, party ledger, analytics, WhatsApp, login PIN, cloud sync, multi-user, data import from the old app.
