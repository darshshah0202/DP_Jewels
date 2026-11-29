# DP Jewels on a pendrive

The client keeps the app and all of his data on a pendrive. He plugs it into any Windows PC, double-clicks **DP Jewels**, and the app opens. Nothing is installed, no terminal opens, no admin rights are needed, and the app writes nothing to the PC's C: drive.

To install the app on one PC instead, see [SETUP.md](SETUP.md).

## 1. Build the kit (on the laptop's internal drive)

Always build on the laptop's own drive, never on the pendrive. Building on a USB drive fails with "unable to update lock within the stale threshold".

```
npm ci --ignore-scripts
node node_modules/electron/install.js
npm run usb-kit
```

This creates `release\DP Jewels USB\`.

## 2. Put it on the pendrive

**Option A (recommended):** plug in the pendrive and run the command with its drive letter:

```
npm run usb-kit -- E:
```

This copies the kit to the root of `E:`. Updates use the same command: it replaces the program files and never touches `DP Jewels Data`.

**Option B:** open `release\DP Jewels USB\`, select everything, and paste it at the root of the pendrive.

## 3. What the client sees on the pendrive

```
E:\
  DP Jewels            ← shortcut with a gold star icon: double-click to open
  DP Jewels Data\      ← all of his data
  READ ME.txt          ← 5 plain-language lines
  app - do not open\   ← the program; hidden after the first launch
```

`DP Jewels` is a Windows shortcut that runs `%windir%\explorer.exe "app - do not open\DP Jewels.exe"` with **Start in** left empty. It stores no drive letter, so it works whatever letter the pendrive gets (E:, F:, G: …), on any PC.

- **Open it from the pendrive's window in File Explorer** (double-click, or select it and press Enter). Explorer then looks for the app next to the shortcut.
- It does **not** work when copied to the Desktop, pinned to the taskbar or Start, or opened from Recent files or the Run box. In those cases Windows opens the Documents folder instead. The client only needs the shortcut on the pendrive.
- The icon is a gold star from Windows itself. A shortcut can't take its icon from a relative path, so the app's diamond icon can't be used without a drive letter.

## 4. Where the data lives

Everything is inside `DP Jewels Data` on the pendrive:

| What | Location |
|---|---|
| Database | `DP Jewels Data\diamond.db` |
| Automatic backups (newest 30) | `DP Jewels Data\backups\` |
| PDF exports | `DP Jewels Data\exports\` |
| App settings, cache, logs, temp files | `DP Jewels Data\electron\` |

The app finds this folder from its own location. Nothing goes to the PC's AppData, Documents, Temp or registry. Windows itself still records that a program ran, as it does for any program: Prefetch, the Explorer icon cache, and the folder history of the open/save dialogs.

## 5. Safe removal and recovery

- **Closing:** closing the window makes a backup and closes the database. The app then shows **"Saved. You can now remove the pendrive."** It is safe to pull the drive after clicking OK.
- **Pulled out while open:** the app shows "Pen drive disconnected" and closes itself. On the next launch it checks the data, undoes any save that was only half written, and tells the client in plain language that it was not closed properly. Everything saved before that moment is kept.
- **Damaged data file:** if the check fails, the app offers to restore the latest backup. The damaged file is kept, renamed, next to it.
- **Lost pendrive:** in **Settings → Backup & Restore → Second backup folder**, choose a folder on the PC or in OneDrive / Google Drive. Every backup is then also copied there.

## 6. Moving data from a PC install

If the client used the PC install (`C:\DP Jewels`) before:

1. Close DP Jewels on the PC.
2. Open DP Jewels from the pendrive, go to **Settings → Backup & Restore → Move my data to this pendrive**, and enter the password.

The app backs up the pendrive's current data first. Then it copies the PC's database, backups and exported PDFs, and restarts. The copy on the PC is not changed. After the move, use the password from the PC copy. If the data is somewhere else, use **Choose a different data folder…**.
