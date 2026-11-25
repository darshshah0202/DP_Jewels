# Creates the pendrive's "DP Jewels" shortcut (a .lnk), pointing at the app by a RELATIVE path.
#
#   make-shortcut.ps1 -LinkPath "E:\DP Jewels.lnk" -Target "E:\app - do not open\DP Jewels.exe"
#
# A normal shortcut stores only an absolute path (E:\...), which breaks when the pendrive
# gets another drive letter. IShellLink::SetRelativePath also stores the path relative to
# the shortcut itself; when the absolute path doesn't exist, Windows opens the target via
# the relative path and updates the shortcut to the new letter (tested: E: -> F: -> G:).
# WScript.Shell can't set a relative path, hence the small COM interop below.
#
# The kit folder uses a placeholder target on B:\ (a letter that never exists), so the kit
# never points back at the build laptop and always resolves through the relative path.
param(
  [Parameter(Mandatory = $true)][string]$LinkPath,
  [Parameter(Mandatory = $true)][string]$Target
)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
[ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IShellLinkW {
  void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder f, int cch, IntPtr fd, uint flags);
  void GetIDList(out IntPtr ppidl); void SetIDList(IntPtr pidl);
  void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int cch);
  void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string s);
  void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int cch);
  void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string s);
  void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int cch);
  void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string s);
  void GetHotkey(out short h); void SetHotkey(short h);
  void GetShowCmd(out int c); void SetShowCmd(int c);
  void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int cch, out int i);
  void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string s, int i);
  void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string s, uint r);
  void Resolve(IntPtr hwnd, uint flags);
  void SetPath([MarshalAs(UnmanagedType.LPWStr)] string s);
}
[ComImport, Guid("0000010b-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IPersistFile {
  void GetClassID(out Guid g); [PreserveSig] int IsDirty();
  void Load([MarshalAs(UnmanagedType.LPWStr)] string f, uint m);
  void Save([MarshalAs(UnmanagedType.LPWStr)] string f, bool r);
  void SaveCompleted([MarshalAs(UnmanagedType.LPWStr)] string f);
  void GetCurFile([MarshalAs(UnmanagedType.LPWStr)] out string f);
}
[ComImport, Guid("00021401-0000-0000-C000-000000000046")] public class DpjShellLink {}
public static class DpjLinkMaker {
  // linkForRelative: where the shortcut lives on the drive the target belongs to; the relative
  // path is computed between it and the target.
  public static void Make(string saveAs, string target, string linkForRelative) {
    var sl = (IShellLinkW)new DpjShellLink();
    sl.SetPath(target);
    sl.SetRelativePath(linkForRelative, 0);
    sl.SetDescription("Open DP Jewels");
    ((IPersistFile)sl).Save(saveAs, true);
  }
}
'@
# Where the shortcut sits relative to the target: <drive root>\DP Jewels.lnk next to
# <drive root>\app - do not open\. String-based, because Join-Path rejects a drive (B:) that
# doesn't exist.
$appDir = [System.IO.Path]::GetDirectoryName($Target)
$driveRoot = [System.IO.Path]::GetDirectoryName($appDir)
$targetLinkName = [System.IO.Path]::Combine($driveRoot, [System.IO.Path]::GetFileName($LinkPath))
[DpjLinkMaker]::Make($LinkPath, $Target, $targetLinkName)
Write-Output "shortcut: $LinkPath -> $Target"
