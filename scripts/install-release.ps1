param(
  [string]$InstallerPath,
  [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\Waggle Desktop'),
  [switch]$StartAfterInstall,
  [switch]$SmokeTest
)

$ErrorActionPreference = 'Stop'

$Root = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')

function Resolve-InstallerPath {
  if ($InstallerPath) {
    $Resolved = Resolve-Path -LiteralPath $InstallerPath
    return $Resolved.Path
  }

  $Candidates = Get-ChildItem -LiteralPath (Join-Path $Root 'release') -Filter 'waggle-desktop-*-win-*.exe' -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -notlike '*.__uninstaller.exe' } |
    Sort-Object LastWriteTime -Descending

  if (-not $Candidates -or $Candidates.Count -eq 0) {
    throw 'No release Windows installer found. Run scripts\build-release.ps1 -Platform win first.'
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
    throw 'Installed release app did not stay alive for smoke test.'
  }

  Stop-Process -Id $Process.Id -Force
  Write-Host 'processStopped=True'
}

$Installer = Resolve-InstallerPath
$Parent = Split-Path -Parent $InstallDir
if (-not (Test-Path -LiteralPath $Parent)) {
  New-Item -ItemType Directory -Path $Parent | Out-Null
}

Write-Host "Installing release build from: $Installer"
Write-Host "InstallDir: $InstallDir"

$InstallProcess = Start-Process -FilePath $Installer -ArgumentList @('/S', "/D=$InstallDir") -Wait -PassThru
if ($InstallProcess.ExitCode -ne 0) {
  throw "Release installer failed with exit code $($InstallProcess.ExitCode)."
}

$Executable = Join-Path $InstallDir 'Waggle Desktop.exe'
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

Write-Host 'Release install complete.'
