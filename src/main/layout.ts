import path from 'node:path'

/**
 * Where the app keeps its data, decided once at startup from the exe's own folder.
 * Pure (no Electron, no fs) so it can be unit-tested; `exists` is injected.
 *
 * - `usb`: the pendrive kit (npm run usb-kit). The exe lives in
 *   `<root>\app - do not open\` next to a `usb.flag` file, and the data lives in
 *   `<root>\DP Jewels Data`. `<root>` is wherever the pendrive is mounted (E:\, F:\, ...).
 * - `installed`: installed to this PC by the setup kit (`installed.flag`); data in `<exe dir>\data`.
 * - `portable`: the original pen-drive layout (`<drive>:\DiamondInventory\`); data in `<exe dir>\data`.
 * - `dev`: `npm run dev`; data in `<cwd>\dev-data\data`.
 */
export type LayoutMode = 'usb' | 'installed' | 'portable' | 'dev'

export const USB_FLAG = 'usb.flag'
export const INSTALLED_FLAG = 'installed.flag'
export const USB_APP_FOLDER = 'app - do not open'
export const USB_DATA_FOLDER = 'DP Jewels Data'

export interface Layout {
  mode: LayoutMode
  /** Folder holding the exe (or dev-data in dev) */
  appRoot: string
  /** Folder holding diamond.db, backups\, exports\, electron\ */
  dataDir: string
}

export function resolveLayout(
  opts: { isPackaged: boolean; execPath: string; cwd: string },
  exists: (p: string) => boolean
): Layout {
  if (!opts.isPackaged) {
    const appRoot = path.join(opts.cwd, 'dev-data')
    return { mode: 'dev', appRoot, dataDir: path.join(appRoot, 'data') }
  }
  const appRoot = path.dirname(opts.execPath)
  if (exists(path.join(appRoot, USB_FLAG))) {
    return { mode: 'usb', appRoot, dataDir: path.join(path.dirname(appRoot), USB_DATA_FOLDER) }
  }
  if (exists(path.join(appRoot, INSTALLED_FLAG))) {
    return { mode: 'installed', appRoot, dataDir: path.join(appRoot, 'data') }
  }
  return { mode: 'portable', appRoot, dataDir: path.join(appRoot, 'data') }
}
