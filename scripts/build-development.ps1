param(
  [ValidateSet('current', 'win', 'mac', 'linux')]
  [string]$Platform = 'current',
  [switch]$WithChecks
)

$ErrorActionPreference = 'Stop'

$Root = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')
$OutputDir = Join-Path $Root 'release-development'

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

Write-Host "Building Waggle Desktop development installer/package for $TargetPlatform..."
Write-Host "Output: $OutputDir"

if ($WithChecks) {
  Invoke-RepoCommand npm run ci
} else {
  Invoke-RepoCommand npm run build
}

$CommonConfig = @(
  '--publish=never',
  '--config.directories.output=release-development',
  '--config.appId=ai.waggle.desktop.development',
  '--config.productName=Waggle Desktop Development',
  '--config.artifactName=waggle-desktop-development-${version}-${os}-${arch}.${ext}'
)

switch ($TargetPlatform) {
  'win' {
    Invoke-RepoCommand npx electron-builder --win nsis @CommonConfig '--config.nsis.shortcutName=Waggle Desktop Development'
  }
  'mac' {
    Invoke-RepoCommand npx electron-builder --mac dmg zip @CommonConfig
  }
  'linux' {
    Invoke-RepoCommand npx electron-builder --linux AppImage deb @CommonConfig
  }
}

Write-Host "Development build complete. Artifacts are under: $OutputDir"
