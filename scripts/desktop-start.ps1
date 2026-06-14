param(
  [ValidateSet('development', 'release')]
  [string]$Channel = 'development',
  [switch]$WithChecks,
  [switch]$SkipChecks
)

$ErrorActionPreference = 'Stop'

$BuildArgs = @('-ExecutionPolicy', 'Bypass', '-File', (Join-Path $PSScriptRoot 'desktop-build.ps1'), '-Channel', $Channel, '-DirOnly')
if ($WithChecks) { $BuildArgs += '-WithChecks' }
if ($SkipChecks) { $BuildArgs += '-SkipChecks' }

Write-Host "Desktop-start: quick building Waggle Desktop ($Channel) for current platform."
& powershell @BuildArgs
if ($LASTEXITCODE -ne 0) {
  throw "Desktop quick build failed with exit code $LASTEXITCODE."
}

$Root = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')
$ProductName = if ($Channel -eq 'development') { 'Waggle Desktop Development' } else { 'Waggle Desktop' }
$UnpackedDir = Join-Path $Root "release/local/$Channel/win-unpacked"
$Executable = Join-Path $UnpackedDir "$ProductName.exe"

if ($IsMacOS) {
  $Executable = Join-Path $Root "release/local/$Channel/mac/$ProductName.app/Contents/MacOS/$ProductName"
} elseif ($IsLinux) {
  $Executable = Join-Path $Root "release/local/$Channel/linux-unpacked/$ProductName"
}

if (-not (Test-Path -LiteralPath $Executable)) {
  throw "Unpacked executable not found: $Executable"
}

Write-Host "Desktop-start: launching $Executable"
Start-Process -FilePath $Executable
