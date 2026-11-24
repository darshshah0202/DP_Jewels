import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { copyBackupToMirror } from '../../src/main/services/backupMirror'

let root: string
let source: string
let mirror: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'dpj-mirror-'))
  source = path.join(root, 'backups')
  mirror = path.join(root, 'usb')
  fs.mkdirSync(source)
  fs.mkdirSync(mirror)
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

function makeBackup(name: string): string {
  const p = path.join(source, name)
  fs.writeFileSync(p, name)
  return p
}

describe('second backup folder', () => {
  it('copies the backup file into the folder', () => {
    const file = makeBackup('diamond-20261124-101500.db')
    expect(copyBackupToMirror(file, mirror)).toBe('copied')
    expect(fs.readFileSync(path.join(mirror, 'diamond-20261124-101500.db'), 'utf8')).toBe('diamond-20261124-101500.db')
  })

  it('skips quietly when the folder is not set or missing', () => {
    const file = makeBackup('diamond-20261124-101500.db')
    expect(copyBackupToMirror(file, null)).toBe('skipped')
    expect(copyBackupToMirror(file, '')).toBe('skipped')
    expect(copyBackupToMirror(file, path.join(root, 'unplugged-drive'))).toBe('skipped')
  })

  it('keeps only the newest app backups and never touches other files', () => {
    fs.writeFileSync(path.join(mirror, 'my-photos.jpg'), 'x')
    fs.writeFileSync(path.join(mirror, 'notes.db'), 'x')
    for (let i = 1; i <= 4; i++) copyBackupToMirror(makeBackup(`diamond-20261124-10000${i}.db`), mirror, 2)
    expect(fs.readdirSync(mirror).sort()).toEqual([
      'diamond-20261124-100003.db',
      'diamond-20261124-100004.db',
      'my-photos.jpg',
      'notes.db'
    ])
  })
})
