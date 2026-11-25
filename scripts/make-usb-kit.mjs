#!/usr/bin/env node
// Builds the pendrive kit. Copy the CONTENTS of release/DP Jewels USB/ to the root of a pendrive.
//
//   DP Jewels.lnk        <- shortcut shown as "DP Jewels"; opens the app by a relative path,
//                           so it works whatever drive letter the pendrive gets
//   DP Jewels Data\      <- the client's data (empty in the kit; filled on first launch)
//   READ ME.txt
//   app - do not open\   <- the real app (release/win-unpacked + usb.flag). The app hides
//                           this folder on first launch so the pendrive root stays clean.
//
// Usage (via package.json):
//   npm run usb-kit            build the kit only
//   npm run usb-kit -- E:      build it, then copy it to the root of drive E:
//                              (replaces the program files; never touches "DP Jewels Data")
//
// Always build on the laptop's internal drive. Building on a pendrive fails with
// "unable to update lock within the stale threshold".
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const UNPACKED = path.join(ROOT, 'release', 'win-unpacked')
const KIT = path.join(ROOT, 'release', 'DP Jewels USB')
const APP_FOLDER = 'app - do not open'
const DATA_FOLDER = 'DP Jewels Data'
const APP_EXE = 'DP Jewels.exe'
const SHORTCUT = 'DP Jewels.lnk'
const README = 'READ ME.txt'

const README_TEXT =
  [
    'To open the app, double-click "DP Jewels".',
    'Your records are in the "DP Jewels Data" folder. Do not delete, move or rename it.',
    'Before removing the pendrive, close the app and wait for "Saved. You can now remove the pendrive."',
    'For extra safety, in the app go to Settings > Backup & Restore and choose a Second backup folder on your computer.',
    'Do not change anything in the hidden "app - do not open" folder.'
  ].join('\r\n') + '\r\n'

function fail(message) {
  console.error(`✖ ${message}`)
  process.exit(1)
}

function makeShortcut(linkPath, target) {
  execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'usb', 'make-shortcut.ps1'), '-LinkPath', linkPath, '-Target', target],
    { stdio: 'inherit', windowsHide: true }
  )
}

// ---------- 1. Build the kit ----------
if (!fs.existsSync(path.join(UNPACKED, APP_EXE))) fail(`${UNPACKED} has no build. Run "npm run dist" first.`)
if (fs.existsSync(path.join(UNPACKED, 'data'))) fail(`${path.join(UNPACKED, 'data')} exists (test data). Delete it, then run again.`)

fs.rmSync(KIT, { recursive: true, force: true })
fs.mkdirSync(path.join(KIT, DATA_FOLDER), { recursive: true })
fs.cpSync(UNPACKED, path.join(KIT, APP_FOLDER), { recursive: true })
// Tells the app it runs from the pendrive kit: data goes to ..\DP Jewels Data (src/main/layout.ts)
fs.writeFileSync(path.join(KIT, APP_FOLDER, 'usb.flag'), 'DP Jewels pendrive kit\r\n')
fs.writeFileSync(path.join(KIT, README), README_TEXT)
// Placeholder absolute target on B:\ so the kit's shortcut never opens the copy on this
// laptop; it always resolves through its relative path on the pendrive.
makeShortcut(path.join(KIT, SHORTCUT), `B:\\${APP_FOLDER}\\${APP_EXE}`)
console.log(`✔ Pendrive kit ready: ${KIT}`)

// ---------- 2. Optionally copy it to a drive ----------
const driveArg = process.argv[2]
if (!driveArg) {
  console.log('  Copy everything inside that folder to the ROOT of the pendrive, or run: npm run usb-kit -- E:')
  process.exit(0)
}
const letter = driveArg.replace(/[:\\/]+$/, '')
if (!/^[A-Za-z]$/.test(letter)) fail(`"${driveArg}" doesn't look like a drive letter. Example: npm run usb-kit -- E:`)
const dest = `${letter.toUpperCase()}:\\`
if (!fs.existsSync(dest)) fail(`Drive ${dest} isn't available. Is the pendrive plugged in?`)

const destApp = path.join(dest, APP_FOLDER)
try {
  // Replace the program files completely (removes files from older versions).
  fs.rmSync(destApp, { recursive: true, force: true })
} catch {
  fail(`Couldn't replace ${destApp}. Close DP Jewels if it is open from this pendrive, then try again.`)
}
fs.cpSync(path.join(KIT, APP_FOLDER), destApp, { recursive: true })
fs.copyFileSync(path.join(KIT, README), path.join(dest, README))
// Made on the drive itself so it shows the diamond icon straight away.
makeShortcut(path.join(dest, SHORTCUT), path.join(destApp, APP_EXE))
const hadData = fs.existsSync(path.join(dest, DATA_FOLDER))
fs.mkdirSync(path.join(dest, DATA_FOLDER), { recursive: true })
try {
  execFileSync('attrib', ['+h', destApp], { windowsHide: true })
} catch {
  // the app hides it on first launch anyway
}
console.log(`✔ Copied to ${dest}`)
console.log(hadData ? `✔ Existing "${DATA_FOLDER}" folder left untouched` : `  New empty "${DATA_FOLDER}" folder created`)
