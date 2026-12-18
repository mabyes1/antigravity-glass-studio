param(
  [Parameter(Mandatory)][ValidateSet('protect','unprotect','read-cred','write-cred','delete-cred','inspect','quit','launch')][string]$Action,
  [int]$Port = 9233
)
$ErrorActionPreference = 'Stop'

$credHelper = @'
using System;
using System.Runtime.InteropServices;

public static class AgWinCred {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct CREDENTIAL {
        public uint Flags;
        public uint Type;
        public string TargetName;
        public string Comment;
        public long LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public uint Persist;
        public uint AttributeCount;
        public IntPtr Attributes;
        public string TargetAlias;
        public string UserName;
    }

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredRead(string target, uint type, uint flags, out IntPtr cred);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredWrite(ref CREDENTIAL cred, uint flags);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredDelete(string target, uint type, uint flags);

    [DllImport("advapi32.dll")]
    private static extern void CredFree(IntPtr cred);

    public static string ReadBase64(string target) {
        IntPtr ptr;
        if (!CredRead(target, 1, 0, out ptr)) return "";
        try {
            var c = (CREDENTIAL)Marshal.PtrToStructure(ptr, typeof(CREDENTIAL));
            byte[] buf = new byte[c.CredentialBlobSize];
            if (c.CredentialBlobSize > 0) Marshal.Copy(c.CredentialBlob, buf, 0, buf.Length);
            return Convert.ToBase64String(buf);
        } finally {
            CredFree(ptr);
        }
    }

    public static bool WriteBase64(string target, string userName, string base64) {
        byte[] buf = Convert.FromBase64String(base64);
        IntPtr blob = Marshal.AllocCoTaskMem(buf.Length);
        try {
            Marshal.Copy(buf, 0, blob, buf.Length);
            var c = new CREDENTIAL {
                Type = 1,
                TargetName = target,
                UserName = userName,
                CredentialBlobSize = (uint)buf.Length,
                CredentialBlob = blob,
                Persist = 2
            };
            return CredWrite(ref c, 0);
        } finally {
            Marshal.FreeCoTaskMem(blob);
        }
    }

    public static bool Delete(string target) {
        return CredDelete(target, 1, 0);
    }
}
'@

try {
  $targetName = 'gemini:antigravity-unified'
  $userName = 'antigravity-unified'

  if ($Action -in 'protect', 'unprotect') {
    Add-Type -AssemblyName System.Security
    $bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())
    $scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
    $result = if ($Action -eq 'protect') {
      [Security.Cryptography.ProtectedData]::Protect($bytes, $null, $scope)
    } else {
      [Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, $scope)
    }
    [Console]::Out.Write([Convert]::ToBase64String($result))
    exit 0
  }

  if ($Action -eq 'read-cred') {
    Add-Type -TypeDefinition $credHelper
    [Console]::Out.Write([AgWinCred]::ReadBase64($targetName))
    exit 0
  }

  if ($Action -eq 'write-cred') {
    Add-Type -TypeDefinition $credHelper
    $b64 = [Console]::In.ReadToEnd().Trim()
    if (-not [AgWinCred]::WriteBase64($targetName, $userName, $b64)) { exit 1 }
    [Console]::Out.Write('written')
    exit 0
  }

  if ($Action -eq 'delete-cred') {
    Add-Type -TypeDefinition $credHelper
    [void][AgWinCred]::Delete($targetName)
    [Console]::Out.Write('deleted')
    exit 0
  }

  if ($Action -eq 'inspect') {
    $session = (Get-Process -Id $PID).SessionId
    $procs = @(Get-CimInstance Win32_Process -Filter "Name='Antigravity.exe'" | Where-Object SessionId -eq $session)
    $mains = @($procs | Where-Object { $_.CommandLine -notmatch '--type=' -and $_.CommandLine -notmatch '--import=' } | ForEach-Object { [int]$_.ProcessId })
    $allPids = @($procs | ForEach-Object { [int]$_.ProcessId })
    $exe = "$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe"
    @{ mains = $mains; allPids = $allPids; exe = (if (Test-Path -LiteralPath $exe) { $exe } else { '' }) } | ConvertTo-Json -Compress
    exit 0
  }

  if ($Action -eq 'quit') {
    $session = (Get-Process -Id $PID).SessionId
    $mains = @(Get-CimInstance Win32_Process -Filter "Name='Antigravity.exe'" |
      Where-Object { $_.SessionId -eq $session -and $_.CommandLine -notmatch '--type=' -and $_.CommandLine -notmatch '--import=' })
    foreach ($m in $mains) {
      $p = Get-Process -Id $m.ProcessId -ErrorAction SilentlyContinue
      if ($p) { [void]$p.CloseMainWindow() }
    }
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    while ([DateTime]::UtcNow -lt $deadline) {
      $left = @(Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue | Where-Object SessionId -eq $session)
      if ($left.Count -eq 0) { break }
      Start-Sleep -Milliseconds 300
    }
    $still = @(Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue | Where-Object SessionId -eq $session)
    if ($still.Count -gt 0) {
      foreach ($p in $still) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
      Start-Sleep -Milliseconds 600
    }
    [Console]::Out.Write('stopped')
    exit 0
  }

  if ($Action -eq 'launch') {
    $exe = "$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe"
    if (-not (Test-Path -LiteralPath $exe)) { exit 1 }
    Start-Process -FilePath $exe -ArgumentList "--remote-debugging-port=$Port"
    [Console]::Out.Write('launched')
    exit 0
  }
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
