param([int]$Port = 9233)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$themeDir = Join-Path $root 'theme'
$runtimeDir = Join-Path $themeDir '.runtime'
New-Item -ItemType Directory -Force $runtimeDir | Out-Null

# 1. Ensure Windows 11 native DWM & silent launcher binaries are compiled
$needBuild = @('ThemeWindow.dll', 'NativeBackdropWatch.exe', 'GlassHostLauncher.exe') |
  Where-Object { -not (Test-Path -LiteralPath (Join-Path $themeDir $_)) }
if ($needBuild) {
  Write-Host "正在編譯 Windows 原生輔助模組..."
  & (Join-Path $root 'scripts\Build-NativeHelpers.ps1')
}

# 2. Discover & patch all user Antigravity shortcuts (Start Menu, Taskbar Pinned, Desktop)
$targetExe = [IO.Path]::GetFullPath("$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe")
$backupFile = Join-Path $runtimeDir 'shortcuts-backup.json'
$existingBackups = @{}
if (Test-Path -LiteralPath $backupFile) {
  $parsed = Get-Content -LiteralPath $backupFile -Raw -Encoding utf8 | ConvertFrom-Json
  foreach ($item in $parsed) { $existingBackups[$item.path] = $item }
}

$sh = New-Object -ComObject WScript.Shell
$searchRoots = @(
  "$env:APPDATA\Microsoft\Windows\Start Menu\Programs",
  "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned",
  "$env:USERPROFILE\Desktop"
)
$patched = @()
foreach ($dir in $searchRoots) {
  if (-not (Test-Path -LiteralPath $dir)) { continue }
  Get-ChildItem -LiteralPath $dir -Recurse -Filter '*.lnk' -ErrorAction SilentlyContinue | ForEach-Object {
    try {
      $lnk = $sh.CreateShortcut($_.FullName)
      if (-not $lnk.TargetPath) { return }
      $fullTarget = [IO.Path]::GetFullPath($lnk.TargetPath)
      if ($fullTarget -ieq $targetExe) {
        if (-not $existingBackups.ContainsKey($_.FullName)) {
          $existingBackups[$_.FullName] = [pscustomobject]@{
            path = $_.FullName
            target = $lnk.TargetPath
            arguments = $lnk.Arguments
            workingDirectory = $lnk.WorkingDirectory
          }
        }
        if ($lnk.Arguments -notmatch '--remote-debugging-port=') {
          $lnk.Arguments = ("$($lnk.Arguments) --remote-debugging-port=$Port").Trim()
          $lnk.Save()
        }
        $patched += $_.FullName
      }
    } catch {}
  }
}

if ($existingBackups.Count -gt 0) {
  @($existingBackups.Values) | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $backupFile -Encoding utf8
}
Write-Host "已設定 $($patched.Count) 個 Antigravity 捷徑（自動帶 --remote-debugging-port=$Port）："
foreach ($p in $patched) { Write-Host "  - $p" }

# 3. Register silent Windows Logon + 5-min watchdog Scheduled Task (CurrentUser, no UAC needed)
$taskName = 'Antigravity Glass Studio'
$launcherExe = Join-Path $themeDir 'GlassHostLauncher.exe'
$action = New-ScheduledTaskAction -Execute $launcherExe -Argument "$Port" -WorkingDirectory $themeDir
$triggerLogon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$triggerWatchdog = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -Hidden
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($triggerLogon, $triggerWatchdog) -Settings $settings -Principal $principal -Description 'Silent zero-window background host for Antigravity Glass Studio.' -Force | Out-Null

# 4. Start the scheduled task right now so it runs independently outside any terminal
Remove-Item (Join-Path $runtimeDir 'stop') -Force -ErrorAction SilentlyContinue
Start-ScheduledTask -TaskName $taskName
Write-Host ""
Write-Host "安裝完成！以後直接從開始功能表、工作列或桌面點原本的 Antigravity 圖示就會自動套用佈景（免開終端機、無黑窗）。" -ForegroundColor Green
Write-Host "隨時想完整移除與還原：執行 Uninstall-AutoStart.cmd"
