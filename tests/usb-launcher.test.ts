import { describe, it, expect } from 'vitest'
import { buildPendriveLauncher, buildLauncherLnk, findDrivePaths, parseLauncherLnk, LAUNCHER_ICON } from '../scripts/usb/lnk.mjs'

const SIG_ENVIRONMENT = 0xa0000001
const SIG_ICON_ENVIRONMENT = 0xa0000007

describe('pendrive launcher shortcut (DP Jewels.lnk)', () => {
  const buf = buildPendriveLauncher({ appFolder: 'app - do not open', appExe: 'DP Jewels.exe' })
  const lnk = parseLauncherLnk(buf)

  it('runs explorer.exe with the app path relative to the shortcut', () => {
    expect(lnk.args).toBe('"app - do not open\\DP Jewels.exe"')
    expect(lnk.blocks.find((b) => b.signature === SIG_ENVIRONMENT)?.value).toBe('%windir%\\explorer.exe')
  })

  it('leaves "Start in" empty so Explorer uses the folder the shortcut is in', () => {
    expect(lnk.workingDir).toBeUndefined()
    expect(lnk.relativePath).toBeUndefined()
  })

  it('stores no drive letter, ID list or volume info', () => {
    expect(lnk.hasIdList).toBe(false)
    expect(lnk.hasLinkInfo).toBe(false)
    expect(findDrivePaths(buf)).toEqual([])
  })

  it('uses a Windows system icon through an environment variable', () => {
    expect(lnk.iconPath).toBe(LAUNCHER_ICON.path)
    expect(lnk.iconIndex).toBe(LAUNCHER_ICON.index)
    expect(lnk.blocks.find((b) => b.signature === SIG_ICON_ENVIRONMENT)?.value).toBe(LAUNCHER_ICON.path)
  })

  it('is byte-for-byte reproducible', () => {
    expect(buildPendriveLauncher({ appFolder: 'app - do not open', appExe: 'DP Jewels.exe' }).equals(buf)).toBe(true)
  })

  it('the drive-letter check catches an absolute path', () => {
    const bad = buildLauncherLnk({ target: '%windir%\\explorer.exe', args: '"E:\\app\\x.exe"', description: 'x', iconPath: 'x.ico', iconIndex: 0 })
    expect(findDrivePaths(bad)).toContain('E:\\')
  })

  it('refuses a target that is not an environment-variable path', () => {
    expect(() =>
      buildLauncherLnk({ target: 'C:\\Windows\\explorer.exe', args: '', description: 'x', iconPath: '%x%', iconIndex: 0 })
    ).toThrow()
  })
})
