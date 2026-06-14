param(
  [string]$InstallerPath,
  [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\Waggle Desktop Development'),
  [switch]$StartAfterInstall,
  [switch]$SmokeTest,
  [switch]$NoUnpackedFallback
)

$ErrorActionPreference = 'Stop'

$Root = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')

function Resolve-InstallerPath {
  if ($InstallerPath) {
    $Resolved = Resolve-Path -LiteralPath $InstallerPath
    return $Resolved.Path
  }

  $Candidates = Get-ChildItem -LiteralPath (Join-Path $Root 'release-development') -Filter 'waggle-desktop-development-*-win-*.exe' -File -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending

  if (-not $Candidates -or $Candidates.Count -eq 0) {
    throw 'No development Windows installer found. Run scripts\build-development.ps1 -Platform win first.'
  }

  return $Candidates[0].FullName
}

function Start-SmokeTest {
  param([Parameter(Mandatory = $true)][string]$ExecutablePath)

  $Process = Start-Process -FilePath $ExecutablePath -PassThru
  Start-Sleep -Seconds 8
  $Alive = $null -ne (Get-Process -Id $Process.Id -ErrorAction SilentlyContinue)
  Write-Host "startedProcessId=$($Process.Id)"
  Write-Host "processAliveAfter8s=$Alive"
  if (-not $Alive) {
    throw 'Installed development app did not stay alive for smoke test.'
  }

  Stop-Process -Id $Process.Id -Force
  Write-Host 'processStopped=True'
}

$Installer = Resolve-InstallerPath
$Parent = Split-Path -Parent $InstallDir
if (-not (Test-Path -LiteralPath $Parent)) {
  New-Item -ItemType Directory -Path $Parent | Out-Null
}

Write-Host "Installing development build from: $Installer"
Write-Host "InstallDir: $InstallDir"

try {
  $InstallProcess = Start-Process -FilePath $Installer -ArgumentList @('/S', "/D=$InstallDir") -Wait -PassThru
  if ($InstallProcess.ExitCode -ne 0) {
    throw "Development installer failed with exit code $($InstallProcess.ExitCode)."
  }
} catch {
  if ($NoUnpackedFallback) {
    throw
  }

  $UnpackedDir = Join-Path $Root 'release-development\win-unpacked'
  if (-not (Test-Path -LiteralPath $UnpackedDir)) {
    throw "Development installer failed and unpacked fallback is unavailable: $UnpackedDir. Original error: $($_.Exception.Message)"
  }

  Write-Host "Development installer could not be executed: $($_.Exception.Message)"
  Write-Host "Falling back to local copy install from: $UnpackedDir"
  if (Test-Path -LiteralPath $InstallDir) {
    Remove-Item -LiteralPath $InstallDir -Recurse -Force
  }
  New-Item -ItemType Directory -Path $InstallDir | Out-Null
  Copy-Item -Path (Join-Path $UnpackedDir '*') -Destination $InstallDir -Recurse -Force
}

$Executable = Join-Path $InstallDir 'Waggle Desktop Development.exe'
if (-not (Test-Path -LiteralPath $Executable)) {
  throw "Installed executable not found: $Executable"
}

Write-Host "installedExe=$Executable"

if ($SmokeTest) {
  Start-SmokeTest -ExecutablePath $Executable
} elseif ($StartAfterInstall) {
  Start-Process -FilePath $Executable | Out-Null
  Write-Host 'started=True'
}

Write-Host 'Development install complete.'
