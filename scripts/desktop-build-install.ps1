param(
  [ValidateSet('development', 'release')]
  [string]$Channel = 'development',
  [ValidateSet('current', 'win', 'mac', 'linux')]
  [string]$Platform = 'win',
  [string]$InstallDir,
  [switch]$WithChecks,
  [switch]$SkipChecks,
  [switch]$NoLaunchCheck
)

$ErrorActionPreference = 'Stop'

$InstallName = if ($Channel -eq 'development') { 'waggle-desktop-development' } else { 'waggle-desktop-release' }

if (-not $InstallDir) {
  $InstallDir = Join-Path ([System.IO.Path]::GetTempPath()) $InstallName
}

$BuildArgs = @('-ExecutionPolicy', 'Bypass', '-File', (Join-Path $PSScriptRoot 'desktop-build.ps1'), '-Channel', $Channel, '-Platform', $Platform)
if ($WithChecks) { $BuildArgs += '-WithChecks' }
if ($SkipChecks) { $BuildArgs += '-SkipChecks' }

Write-Host "Build-install: building Waggle Desktop ($Channel) for $Platform."
& powershell @BuildArgs
$UseUnpackedFallback = $false
if ($LASTEXITCODE -ne 0) {
  if ($Channel -ne 'development') {
    throw "Desktop build failed with exit code $LASTEXITCODE."
  }

  Write-Warning "Development installer build failed with exit code $LASTEXITCODE; rebuilding the unpacked application for explicit fallback validation."
  $FallbackBuildArgs = @('-ExecutionPolicy', 'Bypass', '-File', (Join-Path $PSScriptRoot 'desktop-build.ps1'), '-Channel', $Channel, '-Platform', $Platform, '-DirOnly')
  if ($WithChecks) { $FallbackBuildArgs += '-WithChecks' }
  & powershell @FallbackBuildArgs
  if ($LASTEXITCODE -ne 0) {
    throw "Desktop unpacked fallback build failed with exit code $LASTEXITCODE."
  }
  $UseUnpackedFallback = $true
}

$InstallArgs = @('-ExecutionPolicy', 'Bypass', '-File', (Join-Path $PSScriptRoot 'desktop-install.ps1'), '-Channel', $Channel, '-InstallDir', $InstallDir)
if (-not $NoLaunchCheck -and $Channel -ne 'development') { $InstallArgs += '-LaunchCheck' }
if ($UseUnpackedFallback) { $InstallArgs += '-PreferUnpacked' }

Write-Host "Build-install: installing Waggle Desktop ($Channel)."
& powershell @InstallArgs
if ($LASTEXITCODE -ne 0) {
  throw "Desktop install failed with exit code $LASTEXITCODE."
}

Write-Host "Desktop $Channel build-install complete."
