param(
  [ValidateSet('set', 'background', 'restore', 'status')][string]$Mode = 'status',
  [int]$Opacity = 86,
  [ValidateSet('clear', 'acrylic')][string]$Backdrop = 'acrylic',
  [int]$TargetPid = 0
)
$ErrorActionPreference = 'Stop'
$nativeDll = Join-Path $PSScriptRoot 'ThemeWindow.dll'
if (Test-Path -LiteralPath $nativeDll) {
  Add-Type -Path $nativeDll
} else {
  Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'ThemeWindow.cs')))
}

$proc = $null
if ($TargetPid -gt 0) {
  $proc = Get-Process -Id $TargetPid -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match '^Antigravity' }
}
if (-not $proc) {
  $proc = Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowHandle -ne 0 } |
    Select-Object -First 1
}
if (-not $proc) {
  $main = Get-CimInstance Win32_Process -Filter "Name='Antigravity.exe'" |
    Where-Object { $_.CommandLine -notmatch '--type=' -and $_.CommandLine -notmatch '--import=' } |
    Select-Object -First 1
  if ($main) { $proc = Get-Process -Id $main.ProcessId -ErrorAction SilentlyContinue }
}
if (-not $proc) { throw 'Antigravity is not running.' }

$stateDir = Join-Path $PSScriptRoot '.runtime'
$stateFile = Join-Path $stateDir 'native-original.json'
$start = $proc.StartTime.ToUniversalTime().ToString('o')
$saved = $null
if (Test-Path $stateFile) { $saved = Get-Content $stateFile -Raw | ConvertFrom-Json }
$preferred = if ($saved -and $saved.start -eq $start) { [long]$saved.handle } else { 0 }
$handle = [AgThemeWindow]::Find([uint32]$proc.Id, $preferred)
if (-not $handle) { throw 'Antigravity main window was not found.' }
$hw = [IntPtr]$handle

if ($Mode -eq 'status') {
  @{
    pid = $proc.Id
    handle = $handle
    mode = $Mode
    layer = [AgThemeWindow]::Layer($hw)
    backdrop = [AgThemeWindow]::Backdrop($hw)
  } | ConvertTo-Json -Compress
  return
}

New-Item -ItemType Directory -Force $stateDir | Out-Null
if (-not $saved -or $saved.handle -ne $handle -or $saved.start -ne $start) {
  $saved = @{
    handle = $handle
    start = $start
    style = [AgThemeWindow]::GetStyle($hw, -20).ToInt64()
    layer = [AgThemeWindow]::Layer($hw)
    backdrop = [AgThemeWindow]::Backdrop($hw)
  }
  $saved | ConvertTo-Json | Set-Content $stateFile -Encoding utf8
}

if ($Mode -eq 'set') {
  if ($saved.backdrop -ge 0) { [void][AgThemeWindow]::SetBackdrop($hw, [int]$saved.backdrop) }
  $Opacity = [Math]::Max(55, [Math]::Min(100, $Opacity))
  $style = [AgThemeWindow]::GetStyle($hw, -20).ToInt64()
  if (($style -band 0x80000) -eq 0) { [void][AgThemeWindow]::SetStyle($hw, -20, [IntPtr]($style -bor 0x80000)) }
  if (-not [AgThemeWindow]::SetLayeredWindowAttributes($hw, 0, [byte][Math]::Round($Opacity * 255 / 100), 2)) {
    throw 'Windows rejected window opacity.'
  }
} elseif ($Mode -eq 'restore' -or $Mode -eq 'background') {
  if ($saved.layer) {
    $v = $saved.layer.Split(',')
    [void][AgThemeWindow]::SetLayeredWindowAttributes($hw, [uint32]$v[0], [byte]$v[1], [uint32]$v[2])
  } else {
    [void][AgThemeWindow]::SetLayeredWindowAttributes($hw, 0, 255, 2)
  }
  if ([AgThemeWindow]::GetStyle($hw, -20).ToInt64() -ne [long]$saved.style) {
    [void][AgThemeWindow]::SetStyle($hw, -20, [IntPtr][long]$saved.style)
  }
  if ($Mode -eq 'background') {
    $material = if ($Backdrop -eq 'acrylic') { 3 } else { 1 }
    if ($material -eq 3) {
      [void][AgThemeWindow]::SetBackdrop($hw, 1)
      [void][AgThemeWindow]::DwmFlush()
    }
    if (-not [AgThemeWindow]::SetBackdrop($hw, $material)) {
      throw 'Background transparency requires Windows 11 build 22621 or newer.'
    }
  } elseif ($saved.backdrop -ge 0) {
    [void][AgThemeWindow]::SetBackdrop($hw, [int]$saved.backdrop)
  }
  [void][AgThemeWindow]::RedrawWindow($hw, [IntPtr]::Zero, [IntPtr]::Zero, 0x185)
}

@{
  pid = $proc.Id
  handle = $handle
  mode = $Mode
  layer = [AgThemeWindow]::Layer($hw)
  backdrop = [AgThemeWindow]::Backdrop($hw)
} | ConvertTo-Json -Compress
