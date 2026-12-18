$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$themeDir = Join-Path $root 'theme'
$runtimeDir = Join-Path $themeDir '.runtime'
$taskName = 'Antigravity Glass Studio'

# 1. Gracefully stop background host so Antigravity restores native appearance
New-Item -ItemType Directory -Force $runtimeDir | Out-Null
New-Item -ItemType File -Force (Join-Path $runtimeDir 'stop') | Out-Null
Start-Sleep -Milliseconds 2500

# 2. Remove Scheduled Task
$task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($task) {
  Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
  Write-Host "已移除登入排程：$taskName"
}

# 3. Restore all backed-up shortcuts
$sh = New-Object -ComObject WScript.Shell
foreach ($backupName in @('shortcuts-backup.json', 'shortcut-backup.json')) {
  $backupFile = Join-Path $runtimeDir $backupName
  if (-not (Test-Path -LiteralPath $backupFile)) { continue }
  $items = @(Get-Content -LiteralPath $backupFile -Raw -Encoding utf8 | ConvertFrom-Json)
  foreach ($item in $items) {
    if ($item.path -and (Test-Path -LiteralPath $item.path)) {
      $lnk = $sh.CreateShortcut($item.path)
      $lnk.TargetPath = $item.target
      $lnk.Arguments = $item.arguments
      $lnk.WorkingDirectory = $item.workingDirectory
      $lnk.Save()
      Write-Host "已還原捷徑：$($item.path)"
    }
  }
  Remove-Item -LiteralPath $backupFile -Force -ErrorAction SilentlyContinue
}

Write-Host ""
Write-Host "已完整解除自動啟動並還原 Antigravity 原生設定。下次重開 Antigravity 即完全回到原始狀態。" -ForegroundColor Green
