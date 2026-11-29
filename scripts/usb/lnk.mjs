// Writes the pendrive's "DP Jewels.lnk" byte by byte (format: [MS-SHLLINK]).
//
// The shortcut runs   %windir%\explorer.exe "app - do not open\DP Jewels.exe"   with "Start in"
// left empty. When the client double-clicks it in an Explorer window, Explorer uses the folder
// being viewed (the pendrive root) as the working directory, so the relative path resolves to
// the pendrive whatever letter it has.
//
// Why bytes instead of WScript.Shell / IShellLink: those always store an ID list and a LinkInfo
// block with an absolute path and the volume's serial number. That stored drive is what broke
// the earlier shortcut on a real pendrive ("The drive or network connection that the shortcut
// refers to is unavailable"). This file stores only:
//   - the target as the environment string %windir%\explorer.exe (no ID list, no LinkInfo),
//   - the arguments (a relative path),
//   - the icon location, and a description.
// So it holds no drive letter at all.

const CLSID_SHELL_LINK = Buffer.from('0114020000000000c000000000000046', 'hex')

// LinkFlags
const HAS_NAME = 0x4
const HAS_ARGUMENTS = 0x20
const HAS_ICON_LOCATION = 0x40
const IS_UNICODE = 0x80
const FORCE_NO_LINK_INFO = 0x100
const HAS_EXP_STRING = 0x200
const HAS_EXP_ICON = 0x4000
const FORCE_NO_LINK_TRACK = 0x40000
const DISABLE_LINK_PATH_TRACKING = 0x100000
const PREFER_ENVIRONMENT_PATH = 0x2000000

const SW_SHOWNORMAL = 1
const ENV_BLOCK_SIZE = 0x314
const SIG_ENVIRONMENT = 0xa0000001
const SIG_ICON_ENVIRONMENT = 0xa0000007

function stringData(text) {
  const chars = Buffer.from(text, 'utf16le')
  const len = Buffer.alloc(2)
  len.writeUInt16LE(text.length)
  return Buffer.concat([len, chars])
}

// EnvironmentVariableDataBlock / IconEnvironmentDataBlock: a 260-byte ANSI copy and a 520-byte
// UTF-16 copy of the same unexpanded path, each NUL-terminated.
function envBlock(signature, value) {
  if (value.length >= 260) throw new Error(`Path too long for a shortcut: ${value}`)
  if (!/^[\x20-\x7e]*$/.test(value)) throw new Error(`Environment path must be plain ASCII: ${value}`)
  const b = Buffer.alloc(ENV_BLOCK_SIZE)
  b.writeUInt32LE(ENV_BLOCK_SIZE, 0)
  b.writeUInt32LE(signature, 4)
  b.write(value, 8, 'latin1')
  b.write(value, 8 + 260, 'utf16le')
  return b
}

/**
 * @param {object} o
 * @param {string} o.target      environment-variable path of the program to run, e.g. %windir%\explorer.exe
 * @param {string} o.args        command-line arguments (here: the relative path of the app)
 * @param {string} o.description shortcut comment / tooltip
 * @param {string} o.iconPath    icon file; may contain environment variables
 * @param {number} o.iconIndex
 * @returns {Buffer}
 */
export function buildLauncherLnk({ target, args, description, iconPath, iconIndex }) {
  if (!target.includes('%')) throw new Error('target must be an environment-variable path, e.g. %windir%\\explorer.exe')
  const iconUsesEnv = iconPath.includes('%')
  let flags =
    HAS_NAME | HAS_ARGUMENTS | HAS_ICON_LOCATION | IS_UNICODE | FORCE_NO_LINK_INFO | HAS_EXP_STRING |
    FORCE_NO_LINK_TRACK | DISABLE_LINK_PATH_TRACKING | PREFER_ENVIRONMENT_PATH
  if (iconUsesEnv) flags |= HAS_EXP_ICON

  const header = Buffer.alloc(0x4c)
  header.writeUInt32LE(0x4c, 0)
  CLSID_SHELL_LINK.copy(header, 4)
  header.writeUInt32LE(flags >>> 0, 20)
  header.writeInt32LE(iconIndex, 56)
  header.writeUInt32LE(SW_SHOWNORMAL, 60)

  const parts = [
    header,
    // StringData, in the order the format requires: name, (relative path), (working dir), arguments, icon
    stringData(description),
    stringData(args),
    stringData(iconPath),
    envBlock(SIG_ENVIRONMENT, target)
  ]
  if (iconUsesEnv) parts.push(envBlock(SIG_ICON_ENVIRONMENT, iconPath))
  parts.push(Buffer.alloc(4)) // TerminalBlock
  return Buffer.concat(parts)
}

// Relative icon paths don't work in a .lnk (tested: Explorer shows a blank page or the generic
// program icon), so the shortcut uses a Windows icon: the gold star in shell32.dll, which has
// had index 43 since Windows XP.
export const LAUNCHER_ICON = { path: '%SystemRoot%\\System32\\shell32.dll', index: 43 }

/** The exact shortcut the pendrive kit ships: opens "<appFolder>\<appExe>" next to the shortcut. */
export function buildPendriveLauncher({ appFolder, appExe }) {
  return buildLauncherLnk({
    target: '%windir%\\explorer.exe',
    args: `"${appFolder}\\${appExe}"`,
    description: 'Open DP Jewels',
    iconPath: LAUNCHER_ICON.path,
    iconIndex: LAUNCHER_ICON.index
  })
}

/** Every "X:\" drive path found anywhere in the file, read as UTF-16 and as ANSI. Must be empty. */
export function findDrivePaths(buf) {
  const re = /[A-Za-z]:[\\/]/g
  const hits = new Set()
  for (const text of [buf.toString('utf16le'), buf.subarray(1).toString('utf16le'), buf.toString('latin1')]) {
    for (const m of text.matchAll(re)) hits.add(m[0])
  }
  return [...hits]
}

/** Reads back what buildLauncherLnk wrote. Used by the tests and the kit's self-check. */
export function parseLauncherLnk(buf) {
  if (buf.readUInt32LE(0) !== 0x4c || !buf.subarray(4, 20).equals(CLSID_SHELL_LINK)) throw new Error('Not a shell link')
  const flags = buf.readUInt32LE(20)
  let off = 0x4c
  if (flags & 0x1) off += 2 + buf.readUInt16LE(off) // LinkTargetIDList
  if (flags & 0x2) off += buf.readUInt32LE(off) // LinkInfo
  const strings = {}
  for (const [bit, key] of [[HAS_NAME, 'name'], [0x8, 'relativePath'], [0x10, 'workingDir'], [HAS_ARGUMENTS, 'args'], [HAS_ICON_LOCATION, 'iconPath']]) {
    if (!(flags & bit)) continue
    const n = buf.readUInt16LE(off)
    strings[key] = buf.toString(flags & IS_UNICODE ? 'utf16le' : 'latin1', off + 2, off + 2 + n * (flags & IS_UNICODE ? 2 : 1))
    off += 2 + n * (flags & IS_UNICODE ? 2 : 1)
  }
  const blocks = []
  for (;;) {
    const size = buf.readUInt32LE(off)
    if (size < 4) break
    const signature = buf.readUInt32LE(off + 4)
    const block = { signature, size }
    if (signature === SIG_ENVIRONMENT || signature === SIG_ICON_ENVIRONMENT) {
      const uni = buf.toString('utf16le', off + 8 + 260, off + size)
      block.value = uni.slice(0, uni.indexOf('\0'))
    }
    blocks.push(block)
    off += size
  }
  return {
    flags,
    hasIdList: Boolean(flags & 0x1),
    hasLinkInfo: Boolean(flags & 0x2),
    iconIndex: buf.readInt32LE(56),
    ...strings,
    blocks
  }
}
