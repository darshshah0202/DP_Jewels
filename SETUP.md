# DP Jewels: setup on the client's PC

DP Jewels is a Windows desktop app. It needs no internet, no Node.js and no administrator rights on the client's PC. The app opens in its own window, with no browser or terminal.

## 1. Build the setup kit (on your development PC)

```
npm ci --ignore-scripts
node node_modules/electron/install.js
npm run setup-kit
```

The second command downloads the Electron runtime, which `--ignore-scripts` skips. The kit is created in `release\DP Jewels Setup\`:

```
DP Jewels Setup\
  Setup DP Jewels.bat   <- the client never needs this; you run it once
  setup.ps1
  SETUP.md
  app\                  <- the built app
```

## 2. Install on the client's PC (once)

1. Copy the whole `DP Jewels Setup` folder to the client's PC, for example with a pen drive. Copy the folder, not only the `.bat` file.
2. Double-click **`Setup DP Jewels.bat`**.
3. Setup copies the app to `C:\DP Jewels` and creates a **DP Jewels** icon on the Desktop and in the Start Menu. When it finishes, it asks whether to open the app.
4. On first launch the app asks for the business name and an admin password. Write the password down for the owner. It is needed for Restore and Reset and **cannot be recovered**.
5. You can delete the `DP Jewels Setup` folder from the client's PC afterwards.

If Windows shows a blue "Windows protected your PC" screen, click **More info → Run anyway**. The app is not code-signed, so this can appear once.

You can send the kit as a zip download. Extract it first, then run the `.bat` from the extracted folder. The `.bat` clears Windows' "downloaded from the internet" mark from every file in the kit (`Unblock-File`). It also runs `setup.ps1` with `-ExecutionPolicy Bypass`, so Windows' script policy does not block it.

## 3. Daily use (the client)

- Double-click the **DP Jewels** icon on the Desktop, or open it from the Start Menu.
- Double-clicking again while it is open brings the open window to the front. It never starts a second copy.
- Close the app with the window's **X**. Closing makes an automatic backup.

## 4. Update the app later

1. Close DP Jewels on the client's PC.
2. On your PC, pull the new code and run `npm run setup-kit` again.
3. Copy the new `DP Jewels Setup` folder to the client's PC and double-click **`Setup DP Jewels.bat`** again.

Setup replaces only the program files. The `C:\DP Jewels\data` folder is **never overwritten or deleted**, so every record, backup and export stays. Database changes in a new version, such as the new Remarks list, are applied automatically the first time the new version opens.

If the app is still open, setup stops and asks you to close it first.

## 5. Where the data is (back this up)

| What | Location |
|---|---|
| **Everything to back up** | `C:\DP Jewels\data\` |
| Database | `C:\DP Jewels\data\diamond.db` |
| Automatic backups (newest 30) | `C:\DP Jewels\data\backups\` |
| PDF exports | `C:\DP Jewels\data\exports\` |
| Error log (for you, if startup fails) | `C:\DP Jewels\data\electron\logs\error.log` |

**Second backup folder (recommended):** in the app, open **Settings → Backup & Restore → Second backup folder → Choose folder…**. Pick a USB drive or a OneDrive / Google Drive folder. Every backup is then also copied there, and the newest 30 copies are kept. If the folder is missing, for example because the USB drive is unplugged, the copy is skipped without an error and Settings shows "Folder not found".

To back up by hand, close the app and copy the whole `C:\DP Jewels\data` folder somewhere safe. Inside the app, **Settings → Backup & Restore → Save a copy to…** saves a copy of the database to any folder, such as a pen drive.

To move to a new PC, run setup there, then close the app and copy your saved `data` folder over `C:\DP Jewels\data`.

## 6. If something goes wrong

- **The app won't open:** it shows a plain message box. Details are written to `C:\DP Jewels\data\electron\logs\error.log`.
- **"Setup could not finish":** the message says why, for example that the `app` folder is missing or the disk is full.
- **Uninstall:** close the app, copy `C:\DP Jewels\data` somewhere safe if needed, then delete `C:\DP Jewels` and the two **DP Jewels** shortcuts (Desktop, and Start Menu → Programs). Setup writes nothing else to the PC: no registry entries and no AppData files.
