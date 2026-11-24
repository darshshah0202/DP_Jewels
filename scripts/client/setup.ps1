# DP Jewels - one-time setup (also used for updates).
#
# Copies the app from the "app" folder next to this script into C:\DP Jewels and creates
# "DP Jewels" shortcuts on the Desktop and in the Start Menu. The data folder
# (C:\DP Jewels\data) is never overwritten or deleted, so running this again after an
# update keeps every record, backup and export.
#
# No administrator rights, registry entries or internet connection are needed.

param(
  [string]$InstallDir = 'C:\DP Jewels',
  # Where shortcuts go. Defaults to this user's Desktop and Start Menu > Programs.
  [string[]]$ShortcutDirs = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs')),
  # For unattended testing: print messages instead of showing message boxes, don't launch.
  [switch]$Quiet
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms

$ExeName = 'DP Jewels.exe'
# Name used before the rename. An upgrade removes it (robocopy /MIR) and repoints the shortcuts.
$OldExeName = 'Diamond Inventory.exe'
$ShortcutName = 'DP Jewels.lnk'

function Show-Message([string]$Text, [string]$Icon = 'Information') {
  if ($Quiet) { Write-Output "[$Icon] $Text"; return }
  [System.Windows.Forms.MessageBox]::Show($Text, 'DP Jewels setup', 'OK', $Icon) | Out-Null
}

try {
  # A kit extracted from a downloaded zip carries the "came from the internet" mark on
  # every file. Clear it on the kit first (Setup DP Jewels.bat also does this, and runs this
  # script with -ExecutionPolicy Bypass), so the app files are not copied with the mark.
  Get-ChildItem -LiteralPath $PSScriptRoot -Recurse -File | Unblock-File -ErrorAction SilentlyContinue

  $source = Join-Path $PSScriptRoot 'app'
  if (-not (Test-Path (Join-Path $source $ExeName))) {
    throw "The 'app' folder was not found next to this setup file. Copy the whole 'DP Jewels Setup' folder, not just the setup file."
  }

  $exePath = Join-Path $InstallDir $ExeName
  $oldExePath = Join-Path $InstallDir $OldExeName
  $dataDir = Join-Path $InstallDir 'data'

  # Refuse to update files while the app is open: it would fail half-way, and closing
  # the app normally is what writes its automatic backup.
  $running = Get-Process -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -and (($_.Path -ieq $exePath) -or ($_.Path -ieq $oldExePath)) }
  if ($running) {
    Show-Message "DP Jewels is open on this computer.`n`nClose it first, then run setup again." 'Warning'
    exit 1
  }

  $isUpdate = (Test-Path $exePath) -or (Test-Path $oldExePath)
  New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null

  # /MIR makes the program files match the new version exactly (old files removed).
  # /XD excludes the data folder from BOTH copying and deletion, so it is never touched.
  & robocopy $source $InstallDir /MIR /XD $dataDir /R:2 /W:2 /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) {
    throw "Copying the app files to $InstallDir failed (robocopy code $LASTEXITCODE). Check there is free space on drive C:."
  }

  # Tells the app it is installed on this PC (so it does not warn about running from a
  # non-removable drive). Written after the copy because /MIR would remove it.
  Set-Content -Path (Join-Path $InstallDir 'installed.flag') -Value 'Installed by DP Jewels setup' -Encoding ASCII

  # Files copied from a downloaded zip carry a "came from the internet" mark that makes
  # Windows show a security prompt on every launch. Clear it on the program files only.
  Get-ChildItem -Path $InstallDir -Recurse -File |
    Where-Object { -not $_.FullName.StartsWith($dataDir, [System.StringComparison]::OrdinalIgnoreCase) } |
    Unblock-File -ErrorAction SilentlyContinue

  $shell = New-Object -ComObject WScript.Shell
  foreach ($dir in $ShortcutDirs) {
    $shortcut = $shell.CreateShortcut((Join-Path $dir $ShortcutName))
    $shortcut.TargetPath = $exePath
    $shortcut.WorkingDirectory = $InstallDir
    $shortcut.IconLocation = "$exePath,0"
    $shortcut.Description = 'Open DP Jewels'
    $shortcut.Save()
  }

  $verb = if ($isUpdate) { 'updated' } else { 'installed' }
  if ($Quiet) { Show-Message "DP Jewels has been $verb. Data folder: $dataDir"; exit 0 }
  $answer = [System.Windows.Forms.MessageBox]::Show(
    "DP Jewels has been $verb.`n`nOpen it any time from the 'DP Jewels' icon on the Desktop or in the Start Menu.`n`nData folder: $dataDir`n`nOpen DP Jewels now?",
    'DP Jewels setup', 'YesNo', 'Information')
  if ($answer -eq 'Yes') { Start-Process -FilePath $exePath -WorkingDirectory $InstallDir }
  exit 0
}
catch {
  Show-Message ("Setup could not finish.`n`n" + $_.Exception.Message) 'Error'
  exit 1
}
