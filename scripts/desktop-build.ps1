param(
  [ValidateSet('development', 'release')]
  [string]$Channel = 'development',
  [ValidateSet('current', 'win', 'mac', 'linux')]
  [string]$Platform = 'current',
  [switch]$WithChecks,
  [switch]$SkipChecks,
  [switch]$DirOnly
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
$Package = Get-Content -LiteralPath (Join-Path $Root 'package.json') -Raw | ConvertFrom-Json
Push-Location -LiteralPath $Root
try {
  $GitCommit = (& git rev-parse HEAD).Trim()
  if ($LASTEXITCODE -ne 0 -or -not $GitCommit) { throw 'Unable to resolve the source Git commit for build provenance.' }
  $TrackedStatus = (& git status --porcelain --untracked-files=no) -join "`n"
  if ($LASTEXITCODE -ne 0) { throw 'Unable to inspect the tracked source state for build provenance.' }
} finally {
  Pop-Location
}
$SourceClean = [string]::IsNullOrWhiteSpace($TrackedStatus)
if ($Channel -eq 'release' -and -not $SourceClean) {
  throw 'Release packaging requires a clean tracked worktree so the installable artifact can be traced to one Git commit.'
}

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
    $WinTarget = if ($DirOnly) { 'dir' } else { 'nsis' }
    Invoke-RepoCommand npx electron-builder --win $WinTarget @CommonConfig @WindowsConfig
  }
  'mac' {
    $MacTarget = if ($DirOnly) { 'dir' } else { 'dmg zip' }
    Invoke-RepoCommand npx electron-builder --mac $MacTarget @CommonConfig
  }
  'linux' {
    $LinuxTarget = if ($DirOnly) { 'dir' } else { 'AppImage deb' }
    Invoke-RepoCommand npx electron-builder --linux $LinuxTarget @CommonConfig
  }
}

$PlatformDirectoryPattern = switch ($TargetPlatform) {
  'win' { '*win-unpacked*' }
  'mac' { '*mac*' }
  'linux' { '*linux-unpacked*' }
}
$AppAsar = Get-ChildItem -LiteralPath (Join-Path $Root $OutputDir) -Recurse -Filter 'app.asar' -File |
  Where-Object { $_.FullName -like $PlatformDirectoryPattern } |
  Sort-Object LastWriteTimeUtc -Descending |
  Select-Object -First 1
if (-not $AppAsar) {
  throw "Packaged app.asar was not found for $TargetPlatform build provenance."
}
$AppAsarHash = (Get-FileHash -LiteralPath $AppAsar.FullName -Algorithm SHA256).Hash
$RootPrefix = $Root.Path.TrimEnd([char[]]@('\', '/')) + [System.IO.Path]::DirectorySeparatorChar
if (-not $AppAsar.FullName.StartsWith($RootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw 'Packaged app.asar resolved outside the repository root.'
}
$AppAsarRelativePath = $AppAsar.FullName.Substring($RootPrefix.Length).Replace('\', '/')
$Provenance = [ordered]@{
  schemaVersion = 1
  channel = $Channel
  platform = $TargetPlatform
  version = [string]$Package.version
  gitCommit = $GitCommit
  sourceClean = $SourceClean
  appAsarPath = $AppAsarRelativePath
  appAsarSha256 = $AppAsarHash
  createdAt = [DateTime]::UtcNow.ToString('o')
}
$ProvenancePath = Join-Path $Root "$OutputDir/build-provenance.json"
$Provenance | ConvertTo-Json | Set-Content -LiteralPath $ProvenancePath -Encoding utf8
Write-Host "buildProvenance=$ProvenancePath"
Write-Host "buildGitCommit=$GitCommit"
Write-Host "buildSourceClean=$SourceClean"
Write-Host "buildAppAsarSha256=$AppAsarHash"

Write-Host "Desktop $Channel build complete. Artifacts are under: $OutputDir"
