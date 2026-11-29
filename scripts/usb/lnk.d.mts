export interface LauncherOptions {
  target: string
  args: string
  description: string
  iconPath: string
  iconIndex: number
}

export interface ParsedLauncher {
  flags: number
  hasIdList: boolean
  hasLinkInfo: boolean
  iconIndex: number
  name?: string
  relativePath?: string
  workingDir?: string
  args?: string
  iconPath?: string
  blocks: { signature: number; size: number; value?: string }[]
}

export const LAUNCHER_ICON: { path: string; index: number }
export function buildLauncherLnk(o: LauncherOptions): Buffer
export function buildPendriveLauncher(o: { appFolder: string; appExe: string }): Buffer
export function findDrivePaths(buf: Buffer): string[]
export function parseLauncherLnk(buf: Buffer): ParsedLauncher
