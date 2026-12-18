param(
  [int]$Port = 9233,
  [switch]$NoLaunchApp
)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$themeDir = Join-Path $root 'theme'
$runtimeDir = Join-Path $themeDir '.runtime'
New-Item -ItemType Directory -Force $runtimeDir | Out-Null

# Auto-build Windows 11 DWM & silent launcher helpers on first run (uses built-in Windows csc.exe)
$dllPath = Join-Path $themeDir 'ThemeWindow.dll'
$watchExe = Join-Path $themeDir 'NativeBackdropWatch.exe'
$launcherExe = Join-Path $themeDir 'GlassHostLauncher.exe'
if (-not (Test-Path -LiteralPath $dllPath) -or -not (Test-Path -LiteralPath $watchExe) -or -not (Test-Path -LiteralPath $launcherExe)) {
  Write-Host "首次執行：正在編譯 Windows 11 原生 DWM 輔助模組..."
  & (Join-Path $root 'scripts\Build-NativeHelpers.ps1')
}

$antigravityExe = "$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe"
if (-not (Test-Path -LiteralPath $antigravityExe)) {
  throw "找不到 Antigravity.exe：$antigravityExe"
}

$mainProcs = Get-CimInstance Win32_Process -Filter "Name='Antigravity.exe'" |
  Where-Object { $_.CommandLine -notmatch '--type=' -and $_.CommandLine -notmatch '--import=' }
$hasCdp = $false
foreach ($p in $mainProcs) {
  if ($p.CommandLine -match '--remote-debugging-port=(\d+)') {
    $hasCdp = $true
    $Port = [int]$Matches[1]
    break
  }
}

if (-not $NoLaunchApp) {
  if (-not $mainProcs) {
    Write-Host "正在以本機 CDP port $Port 啟動 Antigravity..."
    Start-Process -FilePath $antigravityExe -ArgumentList "--remote-debugging-port=$Port"
  } elseif (-not $hasCdp) {
    Write-Host "注意：目前執行中的 Antigravity 未帶 --remote-debugging-port 參數。" -ForegroundColor Yellow
    Write-Host "請先完整退出 Antigravity（含系統匣），再重新執行本腳本；背景助手會先在背景待命。" -ForegroundColor Yellow
  } else {
    Write-Host "偵測到執行中的 Antigravity（CDP port $Port），直接掛載佈景工作室..."
  }
}

Start-Process -FilePath $launcherExe -ArgumentList "$Port" -WorkingDirectory $themeDir
Write-Host "Antigravity Glass 背景助手已啟動（單一實例保護、無黑窗）。紀錄位置：$runtimeDir"
