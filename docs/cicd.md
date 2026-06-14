# Waggle Desktop CI/CD

This repository uses a desktop-product style pipeline: fast diagnostics on every PR/push, unpacked development packages for dogfood, and installer-style release packages for tagged releases.

## Pipelines

| Workflow | Trigger | Output | Purpose |
| --- | --- | --- | --- |
| `CI` | PRs and pushes to `main` | no package artifact | TypeScript diagnostics, smoke tests, Electron build, web build. |
| `Package development builds` | pushes to `main`, manual dispatch | unpacked app artifacts | Internal dogfood packages that can be launched without installation. |
| `Package release builds` | `v*` tags, manual dispatch | installers / installable bundles | Public release candidates and release assets. |

## Local commands

```bash
npm ci
npm run ci
npm run clean
npm run package:development
npm run package:release
```

- `npm run ci` runs diagnostics, tests, Electron build, and web build.
- `npm run package:development` runs `electron-builder --dir --publish=never` and produces unpacked app folders under `release/`.
- `npm run package:release` runs `electron-builder --publish=never` and produces installers / installable bundles under `release/`.
- Platform-specific variants are available for local release checks: `package:development:win`, `package:development:mac`, `package:development:linux`, `package:release:win`, `package:release:mac`, and `package:release:linux`.
- `npm run clean` removes generated `dist`, `dist-electron`, and `release` outputs using a cross-platform Node script.

## Local desktop build and install scripts

The repository also provides explicit scripts for personal-host installation. These are intended for developers who need a locally installed Waggle Desktop client to connect to a Waggle Control Plane.

### Development build

Development builds are optimized for fast iteration and local validation. They use a separate app id, product name, output folder, shortcut name, and install directory so they can coexist with release builds.

```powershell
# Build a Windows development installer under release-development/
powershell -ExecutionPolicy Bypass -File scripts/build-development.ps1 -Platform win

# Optional: include full diagnostics before packaging
powershell -ExecutionPolicy Bypass -File scripts/build-development.ps1 -Platform win -WithChecks

# Install to the current user's local app directory
powershell -ExecutionPolicy Bypass -File scripts/install-development.ps1

# Install and run an 8-second launch smoke test
powershell -ExecutionPolicy Bypass -File scripts/install-development.ps1 -SmokeTest
```

Equivalent npm shortcuts:

```bash
npm run desktop:build:development
npm run desktop:install:development
```

Development defaults:

| Item | Value |
| --- | --- |
| App id | `ai.waggle.desktop.development` |
| Product name | `Waggle Desktop Development` |
| Output folder | `release-development/` |
| Windows installer | `waggle-desktop-development-<version>-win-x64.exe` |
| Default install dir | `%LOCALAPPDATA%\Programs\Waggle Desktop Development` |

### Release build

Release builds are intended for formal publication or final local release verification. They run the full CI gate by default before packaging.

```powershell
# Build a Windows release installer under release/ after full CI
powershell -ExecutionPolicy Bypass -File scripts/build-release.ps1 -Platform win

# Optional: skip CI if it has already passed in the same workspace
powershell -ExecutionPolicy Bypass -File scripts/build-release.ps1 -Platform win -SkipChecks

# Install to the current user's local app directory
powershell -ExecutionPolicy Bypass -File scripts/install-release.ps1

# Install and run an 8-second launch smoke test
powershell -ExecutionPolicy Bypass -File scripts/install-release.ps1 -SmokeTest
```

Equivalent npm shortcuts:

```bash
npm run desktop:build:release
npm run desktop:install:release
```

Release defaults:

| Item | Value |
| --- | --- |
| App id | `ai.waggle.desktop` |
| Product name | `Waggle Desktop` |
| Output folder | `release/` |
| Windows installer | `waggle-desktop-<version>-win-x64.exe` |
| Default install dir | `%LOCALAPPDATA%\Programs\Waggle Desktop` |

Both install scripts accept `-InstallerPath`, `-InstallDir`, `-StartAfterInstall`, and `-SmokeTest` parameters. The development installer also supports an unpacked-copy fallback for locked-down developer machines where local NSIS installers are blocked by Windows Application Control; pass `-NoUnpackedFallback` to require installer-only behavior. The install scripts are Windows/NSIS-oriented; macOS and Linux release artifacts should be installed using the platform-native package formats listed below.

## Development package artifacts

Development packages are unsigned unpacked builds for internal testing. Download the artifact for your platform from the `Package development builds` workflow.

| Platform artifact | Output folder | Launch method |
| --- | --- | --- |
| `waggle-desktop-development-windows-x64` | `release/win-unpacked/` | Run `Waggle Desktop.exe`. |
| `waggle-desktop-development-macos-arm64` | `release/mac-arm64/Waggle Desktop.app` | Run `open "Waggle Desktop.app"` or double-click the app. |
| `waggle-desktop-development-linux-x64` | `release/linux-unpacked/` | Run `./waggle-desktop` from the unpacked folder. |

Development packages are intentionally not code signed. They are equivalent to mature desktop products' nightly / dogfood builds: fast to produce, easy to inspect, and not meant as final release installers.

## Release package artifacts

Release packages are produced by pushing a semver tag such as `v0.1.0` or by manually dispatching `Package release builds`.

| Platform | Release assets | Install / launch method |
| --- | --- | --- |
| Windows x64 | `waggle-desktop-<version>-win-x64.exe` | Run the NSIS installer, then launch from Start Menu or desktop shortcut. |
| macOS arm64 | `waggle-desktop-<version>-mac-arm64.dmg`, `waggle-desktop-<version>-mac-arm64.zip` | Open the DMG and drag the app to Applications, or unzip and run the `.app`. |
| Linux x64 | `waggle-desktop-<version>-linux-x64.AppImage`, `waggle-desktop-<version>-linux-amd64.deb` | Run the AppImage after `chmod +x`, or install the `.deb` with `sudo apt install ./...deb`. |

Release packages are currently unsigned unless signing secrets are added later. This keeps P0 packaging unblocked while preserving a clear seam for future notarization / code signing.

## Release publication

1. Ensure `main` is green in `CI`.
2. Create and push a tag:
   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
3. The release workflow uploads platform artifacts.
4. On tag pushes, assets are attached to a GitHub Release via `softprops/action-gh-release`.

## Baseline guarantees

- Renderer remains SDK-only and does not import Waggle core/runtime/database/tool-provider modules.
- CI runs the `verify-v13-alignment` smoke test to guard typeless Project, SDK 0.8.x, Direct Mode, ProviderAvailability, RunProviderSurface, and Electron renderer safety constraints.
- Development artifacts clearly differ from release installers.
- The pipeline does not require signing credentials for P0; signing can be added without changing the artifact contract.
