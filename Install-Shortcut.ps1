param([int]$Port = 9233)
$ErrorActionPreference = 'Stop'
$lnkPath = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Antigravity.lnk"
if (-not (Test-Path -LiteralPath $lnkPath)) {
  throw "找不到開始功能表捷徑：$lnkPath"
}
$backupFile = Join-Path $PSScriptRoot 'theme\.runtime\shortcut-backup.json'
New-Item -ItemType Directory -Force (Split-Path $backupFile) | Out-Null

$sh = New-Object -ComObject WScript.Shell
$lnk = $sh.CreateShortcut($lnkPath)
if (-not (Test-Path -LiteralPath $backupFile)) {
  @{
    path = $lnkPath
    target = $lnk.TargetPath
    arguments = $lnk.Arguments
    workingDirectory = $lnk.WorkingDirectory
  } | ConvertTo-Json | Set-Content $backupFile -Encoding utf8
}

if ($lnk.Arguments -notmatch '--remote-debugging-port=') {
  $lnk.Arguments = ("$($lnk.Arguments) --remote-debugging-port=$Port").Trim()
  $lnk.Save()
  Write-Host "已更新開始功能表捷徑，加上 --remote-debugging-port=$Port（備份已存於 shortcut-backup.json）。"
} else {
  Write-Host "開始功能表捷徑已經包含 --remote-debugging-port 參數。"
}
Write-Host "下次完整關閉並從開始功能表開啟 Antigravity 後，執行 Start-Antigravity-Glass.cmd 即可立即掛載。"
