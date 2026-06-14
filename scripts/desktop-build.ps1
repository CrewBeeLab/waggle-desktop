param(
  [ValidateSet('development', 'release')]
  [string]$Channel = 'development',
  [ValidateSet('current', 'win', 'mac', 'linux')]
  [string]$Platform = 'current',
  [switch]$WithChecks,
  [switch]$SkipChecks
)

$ErrorActionPreference = 'Stop'

$Root = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')
$OutputDir = "release/local/$Channel"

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
$ShouldRunCi = ($Channel -eq 'release' -and -not $SkipChecks) -or $WithChecks

Write-Host "Building Waggle Desktop ($Channel) for $TargetPlatform..."
Write-Host "Output: $OutputDir"

if ($ShouldRunCi) {
  Invoke-RepoCommand npm run ci
} else {
  Invoke-RepoCommand npm run build
}

$CommonConfig = @('--publish=never', "--config.directories.output=$OutputDir")
if ($Channel -eq 'development') {
  $CommonConfig += @(
    '--config.appId=ai.waggle.desktop.development',
    '--config.productName=Waggle Desktop Development',
    '--config.artifactName=waggle-desktop-development-${version}-${os}-${arch}.${ext}'
  )
}

switch ($TargetPlatform) {
  'win' {
    $WindowsConfig = @()
    if ($Channel -eq 'development') {
      $WindowsConfig += '--config.nsis.shortcutName=Waggle Desktop Development'
    }
    Invoke-RepoCommand npx electron-builder --win nsis @CommonConfig @WindowsConfig
  }
  'mac' {
    Invoke-RepoCommand npx electron-builder --mac dmg zip @CommonConfig
  }
  'linux' {
    Invoke-RepoCommand npx electron-builder --linux AppImage deb @CommonConfig
  }
}

Write-Host "Desktop $Channel build complete. Artifacts are under: $OutputDir"
