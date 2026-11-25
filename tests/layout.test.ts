import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { resolveLayout } from '../src/main/layout'

const has = (...files: string[]) => (p: string) => files.includes(p)

describe('data location (layout)', () => {
  it('pendrive kit: data sits next to the program folder, on whatever drive letter', () => {
    for (const drive of ['E:', 'F:', 'G:']) {
      const exe = path.join(`${drive}\\`, 'app - do not open', 'DP Jewels.exe')
      const flag = path.join(path.dirname(exe), 'usb.flag')
      const layout = resolveLayout({ isPackaged: true, execPath: exe, cwd: 'C:\\' }, has(flag))
      expect(layout.mode).toBe('usb')
      expect(layout.dataDir).toBe(path.join(`${drive}\\`, 'DP Jewels Data'))
    }
  })

  it('PC install keeps C:\\DP Jewels\\data', () => {
    const exe = 'C:\\DP Jewels\\DP Jewels.exe'
    const layout = resolveLayout(
      { isPackaged: true, execPath: exe, cwd: 'C:\\' },
      has(path.join('C:\\DP Jewels', 'installed.flag'))
    )
    expect(layout).toMatchObject({ mode: 'installed', dataDir: path.join('C:\\DP Jewels', 'data') })
  })

  it('original pen-drive folder keeps <folder>\\data', () => {
    const layout = resolveLayout(
      { isPackaged: true, execPath: 'E:\\DiamondInventory\\DP Jewels.exe', cwd: 'C:\\' },
      has()
    )
    expect(layout).toMatchObject({ mode: 'portable', dataDir: path.join('E:\\DiamondInventory', 'data') })
  })

  it('dev uses dev-data in the project', () => {
    const layout = resolveLayout({ isPackaged: false, execPath: 'x', cwd: 'C:\\proj' }, has())
    expect(layout).toMatchObject({ mode: 'dev', dataDir: path.join('C:\\proj', 'dev-data', 'data') })
  })
})
