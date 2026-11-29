#!/usr/bin/env node
// Builds the pendrive kit. Copy the CONTENTS of release/DP Jewels USB/ to the root of a pendrive.
//
//   DP Jewels.lnk        <- shortcut shown as "DP Jewels": %windir%\explorer.exe with the app's
//                           RELATIVE path and an empty "Start in". It stores no drive letter,
//                           so it works whatever letter the pendrive gets (scripts/usb/lnk.mjs)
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
import { buildPendriveLauncher, findDrivePaths } from './usb/lnk.mjs'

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

// The same bytes go into the kit and onto the drive: nothing in it depends on a drive letter.
const LAUNCHER = buildPendriveLauncher({ appFolder: APP_FOLDER, appExe: APP_EXE })
const drivePaths = findDrivePaths(LAUNCHER)
if (drivePaths.length) fail(`The shortcut contains a drive path (${drivePaths.join(', ')}). It would break on another PC.`)

function writeShortcut(linkPath) {
  // A read-only or hidden old shortcut can't be overwritten in place.
  fs.rmSync(linkPath, { force: true })
  fs.writeFileSync(linkPath, LAUNCHER)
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
writeShortcut(path.join(KIT, SHORTCUT))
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
writeShortcut(path.join(dest, SHORTCUT))
const hadData = fs.existsSync(path.join(dest, DATA_FOLDER))
fs.mkdirSync(path.join(dest, DATA_FOLDER), { recursive: true })
try {
  execFileSync('attrib', ['+h', destApp], { windowsHide: true })
} catch {
  // the app hides it on first launch anyway
}
console.log(`✔ Copied to ${dest}`)
console.log(hadData ? `✔ Existing "${DATA_FOLDER}" folder left untouched` : `  New empty "${DATA_FOLDER}" folder created`)
