param([int]$DefaultPort = 9233)
$ErrorActionPreference = 'SilentlyContinue'
$procs = Get-CimInstance Win32_Process -Filter "Name='Antigravity.exe'" |
  Where-Object { $_.CommandLine -notmatch '--type=' -and $_.CommandLine -notmatch '--import=' }
foreach ($p in $procs) {
  if ($p.CommandLine -match '--remote-debugging-port=(\d+)') {
    @{ port = [int]$Matches[1]; mainPid = [int]$p.ProcessId; hasCdp = $true } | ConvertTo-Json -Compress
    return
  }
}
$mainPid = if ($procs) { [int]($procs | Select-Object -First 1).ProcessId } else { 0 }
@{ port = $DefaultPort; mainPid = $mainPid; hasCdp = $false } | ConvertTo-Json -Compress
