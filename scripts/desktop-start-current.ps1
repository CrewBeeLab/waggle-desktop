param(
  [string]$ServerUrl = $env:WAGGLE_CONTROL_PLANE_URL,
  [string]$UserDataDir,
  [int]$DebugPort = 0,
  [switch]$ResetState,
  [switch]$PreserveState,
  [switch]$StopExisting
)

$ErrorActionPreference = 'Stop'

$Root = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')
$DefaultServerUrl = 'http://127.0.0.1:8787'
if ([string]::IsNullOrWhiteSpace($ServerUrl)) { $ServerUrl = $DefaultServerUrl }
$ServerUrl = $ServerUrl.Trim().TrimEnd('/')

if ([string]::IsNullOrWhiteSpace($UserDataDir)) {
  $UserDataDir = Join-Path $Root '.local/current-desktop-user-data'
}

$Electron = Join-Path $Root 'node_modules/electron/dist/electron.exe'
if ($IsMacOS) { $Electron = Join-Path $Root 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron' }
if ($IsLinux) { $Electron = Join-Path $Root 'node_modules/electron/dist/electron' }

$MainBundle = Join-Path $Root 'dist-electron/main/index.js'
if (-not (Test-Path -LiteralPath $Electron)) {
  throw "Electron runtime not found: $Electron. Run npm install first."
}
if (-not (Test-Path -LiteralPath $MainBundle)) {
  throw "Desktop main bundle not found: $MainBundle. Run npm run build once before agent startup."
}

if ($StopExisting) {
  Get-Process | Where-Object {
    ($_.Path -and ($_.Path -like "$Root*" -or $_.Path -eq $Electron)) -or ($_.MainWindowTitle -like '*Waggle Desktop*')
  } | Where-Object {
    $_.Id -ne $PID -and ($_.ProcessName -like '*electron*' -or $_.ProcessName -like '*Waggle*')
  } | Stop-Process -Force -ErrorAction SilentlyContinue
}

$ShouldResetState = $ResetState -or (-not $PreserveState)
if ($ShouldResetState -and (Test-Path -LiteralPath $UserDataDir)) {
  Remove-Item -LiteralPath $UserDataDir -Recurse -Force
}
New-Item -ItemType Directory -Path $UserDataDir -Force | Out-Null

$ProfileId = 'waggle-desktop-default'
$Now = (Get-Date).ToUniversalTime().ToString('o')
$ProfileStore = @{
  activeProfileId = $ProfileId
  profiles = @(@{
    id = $ProfileId
    label = 'Default Control Plane'
    baseUrl = $ServerUrl
    createdAt = $Now
    updatedAt = $Now
  })
  tokens = @{}
}
$ProfilePath = Join-Path $UserDataDir 'server-profiles.json'
$ProfileStore | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $ProfilePath -Encoding UTF8

$env:VITE_WAGGLE_CONTROL_PLANE_URL = $ServerUrl
$env:WAGGLE_CONTROL_PLANE_URL = $ServerUrl

$ElectronArgs = @("--user-data-dir=$UserDataDir")
if ($DebugPort -gt 0) { $ElectronArgs += "--remote-debugging-port=$DebugPort" }
$ElectronArgs += $MainBundle

Write-Host "Desktop-start-current: launching current build without packaging or install."
Write-Host "Desktop-start-current: serverUrl=$ServerUrl"
Write-Host "Desktop-start-current: userDataDir=$UserDataDir"
Write-Host "Desktop-start-current: profileStore=$ProfilePath"
Write-Host "Desktop-start-current: resetState=$ShouldResetState"
Start-Process -FilePath $Electron -ArgumentList $ElectronArgs -WorkingDirectory $Root
