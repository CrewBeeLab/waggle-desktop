param(
  [ValidateSet('current', 'win', 'mac', 'linux')]
  [string]$Platform = 'current',
  [switch]$SkipChecks
)

$ErrorActionPreference = 'Stop'

$Root = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')
$OutputDir = Join-Path $Root 'release'

function Invoke-RepoCommand {
  param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [Parameter(ValueFromRemainingArguments = $true)][string[]]$Arguments
  )

  Push-Location -LiteralPath $Root
  try {
    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
      throw "Command failed with exit code ${LASTEXITCODE}: $FilePath $($Arguments -join ' ')"
    }
  } finally {
    Pop-Location
  }
}

function Resolve-Platform {
  if ($Platform -ne 'current') { return $Platform }
  if ($IsMacOS) { return 'mac' }
  if ($IsLinux) { return 'linux' }
  return 'win'
}

$TargetPlatform = Resolve-Platform

Write-Host "Building Waggle Desktop release installer/package for $TargetPlatform..."
Write-Host "Output: $OutputDir"

if ($SkipChecks) {
  Invoke-RepoCommand npm run build
} else {
  Invoke-RepoCommand npm run ci
}

switch ($TargetPlatform) {
  'win' {
    Invoke-RepoCommand npx electron-builder --win nsis --publish=never
  }
  'mac' {
    Invoke-RepoCommand npx electron-builder --mac dmg zip --publish=never
  }
  'linux' {
    Invoke-RepoCommand npx electron-builder --linux AppImage deb --publish=never
  }
}

Write-Host "Release build complete. Artifacts are under: $OutputDir"
