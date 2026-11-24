#!/usr/bin/env node
// Copies release/win-unpacked to <drive>:\DiamondInventory\, without ever touching an
// existing data\ folder there, so re-running this after an update keeps the user's database,
// backups and exports intact.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PROJECT_ROOT = path.join(__dirname, '..')

function fail(message) {
  console.error(`✖ ${message}`)
  process.exit(1)
}

const driveArg = process.argv[2]
if (!driveArg) {
  fail('Usage: node scripts/copy-to-usb.mjs <DriveLetter>   (example: node scripts/copy-to-usb.mjs E:)')
}

const driveLetter = driveArg.replace(/[:\\/]+$/, '')
if (!/^[A-Za-z]$/.test(driveLetter)) {
  fail(`"${driveArg}" doesn't look like a drive letter. Example: node scripts/copy-to-usb.mjs E:`)
}

const sourceDir = path.join(PROJECT_ROOT, 'release', 'win-unpacked')
if (!fs.existsSync(sourceDir)) {
  fail(`${sourceDir} doesn't exist yet. Run "npm run dist" first.`)
}

const destRoot = `${driveLetter}:\\DiamondInventory`
const destDataDir = path.join(destRoot, 'data')

if (!fs.existsSync(`${driveLetter}:\\`)) {
  fail(`Drive ${driveLetter}: isn't available. Is the pen drive plugged in?`)
}

fs.mkdirSync(destRoot, { recursive: true })

const hadExistingData = fs.existsSync(destDataDir)

// Copy everything from win-unpacked except a data\ folder, which never exists in a build
// output anyway — this guard just makes the "never touch data\" rule explicit and future-proof.
for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
  if (entry.name === 'data') continue
  const from = path.join(sourceDir, entry.name)
  const to = path.join(destRoot, entry.name)
  fs.rmSync(to, { recursive: true, force: true })
  fs.cpSync(from, to, { recursive: true })
}

// Builds before the rename shipped "Diamond Inventory.exe". Remove it so only one exe is left.
fs.rmSync(path.join(destRoot, 'Diamond Inventory.exe'), { force: true })

console.log(`✔ Copied build to ${destRoot}`)
console.log(hadExistingData ? `✔ Existing data\\ folder left untouched` : `  (no existing data\\ folder — a fresh one will be created on first launch)`)
console.log(`\nDone. Run "${destRoot}\\DP Jewels.exe" from the pen drive.`)
