import fs from 'node:fs'
import { DB_PATH, SESSION_MARKER } from './paths'

/**
 * True when the previous session did not close cleanly: the session marker is still there
 * (app killed, PC lost power, pendrive pulled out), or SQLite left a "hot" rollback journal
 * behind (a write was interrupted half-way). Must be called BEFORE the database is opened:
 * opening it rolls the journal back and deletes it.
 */
export function lastSessionWasUnclean(): boolean {
  return fs.existsSync(SESSION_MARKER) || fs.existsSync(`${DB_PATH}-journal`)
}

/** Marks the session as open. Called once the database has opened and passed its checks. */
export function beginSession(): void {
  try {
    fs.writeFileSync(SESSION_MARKER, new Date().toISOString())
  } catch {
    // best effort: losing the marker only loses the "not closed properly" notice
  }
}

/**
 * Marks the session as closed cleanly. Call only after the database is closed (or handed
 * over to a relaunch): a missing marker means "nothing was left half-written".
 */
export function endSession(): void {
  try {
    fs.rmSync(SESSION_MARKER, { force: true })
  } catch {
    // drive already gone: next launch will show the recovery notice, which is correct
  }
}
