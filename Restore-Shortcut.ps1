$ErrorActionPreference = 'Stop'
$backupFile = Join-Path $PSScriptRoot 'theme\.runtime\shortcut-backup.json'
if (-not (Test-Path -LiteralPath $backupFile)) {
  Write-Host "沒有找到捷徑備份，無需還原。"
  exit 0
}
$saved = Get-Content $backupFile -Raw | ConvertFrom-Json
$sh = New-Object -ComObject WScript.Shell
$lnk = $sh.CreateShortcut($saved.path)
$lnk.TargetPath = $saved.target
$lnk.Arguments = $saved.arguments
$lnk.WorkingDirectory = $saved.workingDirectory
$lnk.Save()
Remove-Item $backupFile -Force
Write-Host "已完整還原原本的 Antigravity 開始功能表捷徑。"
