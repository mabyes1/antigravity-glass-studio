$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$themeDir = Join-Path $root 'theme'

$csc = Get-ChildItem "$env:WINDIR\Microsoft.NET\Framework64\v4.*\csc.exe" -ErrorAction SilentlyContinue |
  Sort-Object FullName -Descending |
  Select-Object -First 1 -ExpandProperty FullName
if (-not $csc) {
  throw 'Windows built-in .NET Framework csc.exe was not found.'
}

$dllPath = Join-Path $themeDir 'ThemeWindow.dll'
$watchExe = Join-Path $themeDir 'NativeBackdropWatch.exe'
$launcherExe = Join-Path $themeDir 'GlassHostLauncher.exe'

& $csc /nologo /optimize /target:library /out:"$dllPath" (Join-Path $themeDir 'ThemeWindow.cs')
if ($LASTEXITCODE -ne 0) { throw 'Failed to compile ThemeWindow.dll' }

& $csc /nologo /optimize /target:exe /reference:System.Windows.Forms.dll /out:"$watchExe" (Join-Path $themeDir 'NativeBackdropWatch.cs')
if ($LASTEXITCODE -ne 0) { throw 'Failed to compile NativeBackdropWatch.exe' }

& $csc /nologo /optimize /target:winexe /out:"$launcherExe" (Join-Path $themeDir 'GlassHostLauncher.cs')
if ($LASTEXITCODE -ne 0) { throw 'Failed to compile GlassHostLauncher.exe' }

Write-Host "Built native helpers: ThemeWindow.dll, NativeBackdropWatch.exe, GlassHostLauncher.exe"
