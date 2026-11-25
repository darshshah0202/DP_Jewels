import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import Database from 'better-sqlite3'
import { createTestDb } from '../helpers/testDb'
import { createParty } from '../../src/main/services/parties'
import { copyMissingFiles, describeImportSource, snapshotDatabase } from '../../src/main/services/dataImport'

let root: string
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'dpj-import-'))
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

describe('move data to this pendrive', () => {
  it('copies a healthy DP Jewels database without changing the source', async () => {
    const { db: source, cleanup } = createTestDb()
    try {
      createParty(source, { diamond_type: 'NATURAL', name: 'Ramesh', role: 'SUPPLIER' })
      const sourcePath = source.name
      const before = fs.readFileSync(sourcePath)
      const dest = path.join(root, 'diamond.db.incoming')
      await snapshotDatabase(sourcePath, dest)
      const copy = new Database(dest, { readonly: true })
      expect(copy.prepare('SELECT name FROM parties').all()).toEqual([{ name: 'Ramesh' }])
      copy.close()
      expect(fs.readFileSync(sourcePath).equals(before)).toBe(true)
    } finally {
      cleanup()
    }
  })

  it('refuses a database that is not DP Jewels data', async () => {
    const other = path.join(root, 'other.db')
    const db = new Database(other)
    db.exec('CREATE TABLE photos (id INTEGER)')
    db.close()
    const dest = path.join(root, 'incoming.db')
    await expect(snapshotDatabase(other, dest)).rejects.toThrow(/doesn't contain DP Jewels data/)
    expect(fs.existsSync(dest)).toBe(false)
  })

  it('describes a data folder only when it has diamond.db', () => {
    expect(describeImportSource(root)).toBeNull()
    fs.writeFileSync(path.join(root, 'diamond.db'), 'x')
    expect(describeImportSource(root)).toMatchObject({ dir: root, sizeBytes: 1 })
  })

  it('copies backups/exports that are missing and never overwrites', () => {
    const src = path.join(root, 'src')
    const dest = path.join(root, 'dest')
    fs.mkdirSync(src)
    fs.mkdirSync(dest)
    fs.writeFileSync(path.join(src, 'a.pdf'), 'from pc')
    fs.writeFileSync(path.join(src, 'b.pdf'), 'from pc')
    fs.writeFileSync(path.join(dest, 'b.pdf'), 'on pendrive')
    expect(copyMissingFiles(src, dest)).toBe(1)
    expect(fs.readFileSync(path.join(dest, 'b.pdf'), 'utf8')).toBe('on pendrive')
    expect(copyMissingFiles(path.join(root, 'missing'), dest)).toBe(0)
  })
})
