param(
  [ValidateSet('development', 'release')]
  [string]$Channel = 'development',
  [string]$InstallDir,
  [int]$DebugPort = 19225,
  [string]$ArtifactsDir
)

$ErrorActionPreference = 'Stop'
$Root = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')
$ProductName = if ($Channel -eq 'development') { 'Waggle Desktop Development' } else { 'Waggle Desktop' }
if (-not $InstallDir) {
  $InstallDir = Join-Path ([System.IO.Path]::GetTempPath()) "waggle-desktop-$Channel"
}
if (-not $ArtifactsDir) {
  $ArtifactsDir = Join-Path $Root '.local/installed-ui-test-artifacts'
}

$Executable = Join-Path $InstallDir "$ProductName.exe"
if (-not (Test-Path -LiteralPath $Executable)) {
  throw "Installed executable not found: $Executable"
}
if (Get-NetTCPConnection -LocalPort $DebugPort -State Listen -ErrorAction SilentlyContinue) {
  throw "Debug port $DebugPort is already in use."
}

$ProfileDir = Join-Path $Root ".local/installed-$Channel-$([guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Path $ProfileDir | Out-Null
$Process = $null

try {
  $Process = Start-Process -FilePath $Executable -ArgumentList @("--remote-debugging-port=$DebugPort", "--user-data-dir=$ProfileDir") -PassThru
  $DiscoveryUrl = "http://127.0.0.1:$DebugPort/json/list"
  $Deadline = [DateTime]::UtcNow.AddSeconds(20)
  $Ready = $false
  while ([DateTime]::UtcNow -lt $Deadline) {
    if (-not (Get-Process -Id $Process.Id -ErrorAction SilentlyContinue)) {
      throw "Installed $Channel Desktop exited before CDP became ready."
    }
    try {
      $Targets = Invoke-RestMethod -Uri $DiscoveryUrl -TimeoutSec 2
      if ($Targets | Where-Object { $_.type -eq 'page' -and $_.webSocketDebuggerUrl }) {
        $Ready = $true
        break
      }
    } catch {
      Start-Sleep -Milliseconds 250
    }
  }
  if (-not $Ready) {
    throw "Installed $Channel Desktop did not expose a debuggable page within 20 seconds."
  }

  Push-Location -LiteralPath $Root
  try {
    & node '.codex/skills/frontend-ui-interaction-testing/scripts/run-ui-cases.mjs' '--cases' 'tests/ui/waggle-desktop.cases.json' '--cdp' $DiscoveryUrl '--case' 'FE-PRJ-04,FE-PRJ-05,FE-SET-09,FE-SET-10,FE-SES-12,FE-VIS-10' '--artifacts' $ArtifactsDir
    if ($LASTEXITCODE -ne 0) {
      throw "Installed Desktop live-safe interaction test failed with exit code $LASTEXITCODE."
    }
  } finally {
    Pop-Location
  }

  Write-Host 'installedLiveSafe=passed'
  Write-Host "installedExecutable=$Executable"
  Write-Host "artifacts=$ArtifactsDir"
} finally {
  if ($Process -and (Get-Process -Id $Process.Id -ErrorAction SilentlyContinue)) {
    Stop-Process -Id $Process.Id -Force
  }
}
