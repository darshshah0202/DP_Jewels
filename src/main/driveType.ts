import { exec } from 'node:child_process'
import { APP_ROOT } from './paths'

export type DriveTypeResult = 'removable' | 'non-removable' | 'unknown'

/**
 * Warning-only check: some genuine pen drives report as "Fixed" to Windows,
 * so this must never block startup — only inform the dismissible banner.
 */
export function checkDriveType(): Promise<DriveTypeResult> {
  return new Promise((resolve) => {
    const letter = APP_ROOT.slice(0, 1)
    if (!/[A-Za-z]/.test(letter)) {
      resolve('unknown')
      return
    }
    const cmd = `powershell -NoProfile -Command "(Get-Volume -DriveLetter ${letter}).DriveType"`
    exec(cmd, { timeout: 5000 }, (error, stdout) => {
      if (error) {
        resolve('unknown')
        return
      }
      const value = stdout.trim()
      resolve(value === 'Removable' ? 'removable' : 'non-removable')
    })
  })
}
