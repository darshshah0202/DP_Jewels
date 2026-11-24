#!/usr/bin/env node
// Builds the folder you carry to the client's PC:
//
//   release/DP Jewels Setup/
//     Setup DP Jewels.bat   <- double-click once on the client PC (and again for updates)
//     setup.ps1
//     SETUP.md
//     app/                  <- copy of release/win-unpacked (the built app)
//
// Run with `npm run setup-kit` (which runs `npm run dist` first).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const unpacked = path.join(ROOT, 'release', 'win-unpacked')
const kit = path.join(ROOT, 'release', 'DP Jewels Setup')

if (!fs.existsSync(path.join(unpacked, 'Diamond Inventory.exe'))) {
  console.error(`✖ ${unpacked} has no build. Run "npm run dist" first.`)
  process.exit(1)
}
if (fs.existsSync(path.join(unpacked, 'data'))) {
  // The app was launched from win-unpacked and created test data there; never ship it.
  console.error(`✖ ${path.join(unpacked, 'data')} exists (test data). Delete it, then run again.`)
  process.exit(1)
}

fs.rmSync(kit, { recursive: true, force: true })
fs.mkdirSync(kit, { recursive: true })
fs.cpSync(unpacked, path.join(kit, 'app'), { recursive: true })

const toCrlf = (text) => text.replace(/\r?\n/g, '\r\n')
for (const file of ['Setup DP Jewels.bat', 'setup.ps1']) {
  const text = fs.readFileSync(path.join(ROOT, 'scripts', 'client', file), 'utf8')
  fs.writeFileSync(path.join(kit, file), toCrlf(text))
}
fs.copyFileSync(path.join(ROOT, 'SETUP.md'), path.join(kit, 'SETUP.md'))

console.log(`✔ Setup kit ready: ${kit}`)
console.log('  Copy that whole folder to the client PC and double-click "Setup DP Jewels.bat".')
