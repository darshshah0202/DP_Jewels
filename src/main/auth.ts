import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type Database from 'better-sqlite3'
import { getSetting, setSetting } from './services/settings'

const SCRYPT_N = 16384
const SCRYPT_R = 8
const SCRYPT_P = 1
const KEY_LENGTH = 64

function hashPassword(password: string): string {
  const salt = randomBytes(16)
  const hash = scryptSync(password, salt, KEY_LENGTH, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P })
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${hash.toString('hex')}`
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false
  const [, nStr, rStr, pStr, saltHex, hashHex] = parts
  const n = Number(nStr)
  const r = Number(rStr)
  const p = Number(pStr)
  const salt = Buffer.from(saltHex, 'hex')
  const expected = Buffer.from(hashHex, 'hex')
  const actual = scryptSync(password, salt, expected.length, { N: n, r, p })
  if (actual.length !== expected.length) return false
  return timingSafeEqual(actual, expected)
}

export function isAuthSetup(db: Database.Database): boolean {
  return getSetting(db, 'password_hash') !== null
}

export function setupPassword(db: Database.Database, password: string): void {
  setSetting(db, 'password_hash', hashPassword(password))
}

export function verifyStoredPassword(db: Database.Database, password: string): boolean {
  const stored = getSetting(db, 'password_hash')
  if (!stored) return false
  return verifyPassword(password, stored)
}

export function changePassword(db: Database.Database, oldPassword: string, newPassword: string): boolean {
  if (!verifyStoredPassword(db, oldPassword)) return false
  setSetting(db, 'password_hash', hashPassword(newPassword))
  return true
}
