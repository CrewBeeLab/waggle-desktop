param(
  [ValidateSet('development', 'release')]
  [string]$Channel = 'development',
  [string]$InstallerPath,
  [string]$InstallDir,
  [switch]$LaunchCheck,
  [switch]$StartAfterInstall,
  [switch]$NoUnpackedFallback,
  [switch]$PreferUnpacked
)

$ErrorActionPreference = 'Stop'

$Root = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')
$ArtifactDir = Join-Path $Root "release/local/$Channel"
$ProductName = if ($Channel -eq 'development') { 'Waggle Desktop Development' } else { 'Waggle Desktop' }
$InstallerPattern = if ($Channel -eq 'development') { 'waggle-desktop-development-*-win-*.exe' } else { 'waggle-desktop-*-win-*.exe' }
$ExecutableName = "$ProductName.exe"

if (-not $InstallDir) {
  $InstallDir = Join-Path $env:LOCALAPPDATA "Programs\$ProductName"
}

function Resolve-InstallerPath {
  if ($InstallerPath) {
    $Resolved = Resolve-Path -LiteralPath $InstallerPath
    return $Resolved.Path
  }

  $Candidates = Get-ChildItem -LiteralPath $ArtifactDir -Filter $InstallerPattern -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -notlike '*.__uninstaller.exe' } |
    Sort-Object LastWriteTime -Descending

  if (-not $Candidates -or $Candidates.Count -eq 0) {
    throw "No $Channel Windows installer found. Run scripts\desktop-build.ps1 -Channel $Channel -Platform win first."
  }

  return $Candidates[0].FullName
}

function Install-UnpackedDevelopmentBuild {
  $UnpackedDir = Join-Path $ArtifactDir 'win-unpacked'
  if (-not (Test-Path -LiteralPath $UnpackedDir)) {
    throw "Development installer failed and unpacked fallback is unavailable: $UnpackedDir"
  }

  Write-Host "Falling back to local copy install from: $UnpackedDir"
  if (Test-Path -LiteralPath $InstallDir) {
    Remove-Item -LiteralPath $InstallDir -Recurse -Force
  }
  New-Item -ItemType Directory -Path $InstallDir | Out-Null
  Copy-Item -Path (Join-Path $UnpackedDir '*') -Destination $InstallDir -Recurse -Force
}

function Test-InstalledExecutableLaunch {
  param([Parameter(Mandatory = $true)][string]$ExecutablePath)

  $Process = Start-Process -FilePath $ExecutablePath -PassThru
  Start-Sleep -Seconds 8
  $Alive = $null -ne (Get-Process -Id $Process.Id -ErrorAction SilentlyContinue)
  Write-Host "startedProcessId=$($Process.Id)"
  Write-Host "processAliveAfter8s=$Alive"
  if (-not $Alive) {
    throw "Installed $Channel app did not stay alive for launch check."
  }

  Stop-Process -Id $Process.Id -Force
  Write-Host 'processStopped=True'
}

$Parent = Split-Path -Parent $InstallDir
if (-not (Test-Path -LiteralPath $Parent)) {
  New-Item -ItemType Directory -Path $Parent | Out-Null
}

Write-Host "InstallDir: $InstallDir"

if ($PreferUnpacked) {
  if ($Channel -ne 'development' -or $NoUnpackedFallback) {
    throw 'PreferUnpacked is only available for development builds with unpacked fallback enabled.'
  }
  Write-Warning 'Installer boundary was not produced; validating the development unpacked fallback instead.'
  Write-Host 'installerBoundary=failed'
  Install-UnpackedDevelopmentBuild
} else {
  $Installer = Resolve-InstallerPath
  Write-Host "Installing Waggle Desktop ($Channel) from: $Installer"
  try {
    $InstallProcess = Start-Process -FilePath $Installer -ArgumentList @('/S', "/D=$InstallDir") -Wait -PassThru
    if ($InstallProcess.ExitCode -ne 0) {
      throw "Installer failed with exit code $($InstallProcess.ExitCode)."
    }
    Write-Host 'installerBoundary=passed'
  } catch {
    if ($Channel -ne 'development' -or $NoUnpackedFallback) {
      throw
    }

    Write-Warning "Development installer could not be executed: $($_.Exception.Message)"
    Write-Host 'installerBoundary=failed'
    Install-UnpackedDevelopmentBuild
  }
}

$Executable = Join-Path $InstallDir $ExecutableName
if (-not (Test-Path -LiteralPath $Executable)) {
  throw "Installed executable not found: $Executable"
}

Write-Host "installedExe=$Executable"

if ($LaunchCheck) {
  Test-InstalledExecutableLaunch -ExecutablePath $Executable
} elseif ($StartAfterInstall) {
  Start-Process -FilePath $Executable | Out-Null
  Write-Host 'started=True'
}

Write-Host "Desktop $Channel install complete."
