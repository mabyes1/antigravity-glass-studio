param(
  [int]$Port = 9233,
  [switch]$NoRepair,
  [switch]$NoToast
)
$ErrorActionPreference = 'SilentlyContinue'

$repaired = 0
if (-not $NoRepair) {
  $targetExe = [IO.Path]::GetFullPath("$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe")
  $searchRoots = @(
    "$env:APPDATA\Microsoft\Windows\Start Menu\Programs",
    "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned",
    "$env:USERPROFILE\Desktop"
  )
  $sh = New-Object -ComObject WScript.Shell
  foreach ($dir in $searchRoots) {
    if (-not (Test-Path -LiteralPath $dir)) { continue }
    Get-ChildItem -LiteralPath $dir -Recurse -Filter '*.lnk' -ErrorAction SilentlyContinue | ForEach-Object {
      try {
        $lnk = $sh.CreateShortcut($_.FullName)
        if (-not $lnk.TargetPath) { return }
        $fullTarget = [IO.Path]::GetFullPath($lnk.TargetPath)
        if ($fullTarget -ieq $targetExe -and $lnk.Arguments -notmatch '--remote-debugging-port=') {
          $lnk.Arguments = ("$($lnk.Arguments) --remote-debugging-port=$Port").Trim()
          $lnk.Save()
          $repaired++
        }
      } catch {}
    }
  }
}

$title = 'Antigravity Glass Studio'
$body = if ($repaired -gt 0) {
  "佈景套用失效，沒有開啟 CDP（已自動補回 $repaired 個捷徑參數）。請完整關閉 AGY 後重啟即可。"
} else {
  '佈景套用失效，沒有開啟 CDP，請完整關閉 AGY 後重啟即可。'
}

$toastMethod = 'none'
if (-not $NoToast) {
  try {
    [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
    [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
    $escTitle = [Security.SecurityElement]::Escape($title)
    $escBody = [Security.SecurityElement]::Escape($body)
    $xmlStr = @"
<toast>
  <visual>
    <binding template="ToastGeneric">
      <text>$escTitle</text>
      <text>$escBody</text>
    </binding>
  </visual>
</toast>
"@
    $doc = New-Object Windows.Data.Xml.Dom.XmlDocument
    $doc.LoadXml($xmlStr)
    $toast = New-Object Windows.UI.Notifications.ToastNotification $doc
    $appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
    [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)
    $toastMethod = 'winrt-toast'
  } catch {
    try {
      Add-Type -AssemblyName System.Windows.Forms
      Add-Type -AssemblyName System.Drawing
      $ni = New-Object System.Windows.Forms.NotifyIcon
      $ni.Icon = [System.Drawing.SystemIcons]::Information
      $ni.Visible = $true
      $ni.ShowBalloonTip(7000, $title, $body, [System.Windows.Forms.ToolTipIcon]::Info)
      Start-Sleep -Milliseconds 1500
      $ni.Dispose()
      $toastMethod = 'balloon'
    } catch {
      $toastMethod = 'failed'
    }
  }
}

@{ repaired = $repaired; toast = $toastMethod } | ConvertTo-Json -Compress
