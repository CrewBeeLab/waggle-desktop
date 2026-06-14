# Waggle Desktop CI/CD

This repository uses a desktop-product style pipeline: fast diagnostics on every PR/push, unpacked development packages for dogfood, and installer-style release packages for tagged releases.

For the developer-facing local build/install implementation plan, see [`docs/build-install-implementation.md`](./build-install-implementation.md).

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

Developer-host iteration uses build and install commands. The generated `.exe` remains the actual Windows installer; the install script selects and runs that installer, then can perform an 8-second launch check. Development shortcuts do not launch the unsigned local EXE by default, because Windows Smart App Control can block unsigned/untrusted development builds before reputation is established.

Fast development loop:

```bash
npm run desktop:build
npm run desktop:install
npm run desktop:build-install
```

```powershell
# Development build/install
powershell -ExecutionPolicy Bypass -File scripts/desktop-build.ps1 -Channel development -Platform win
powershell -ExecutionPolicy Bypass -File scripts/desktop-install.ps1 -Channel development
powershell -ExecutionPolicy Bypass -File scripts/desktop-build-install.ps1 -Channel development -Platform win -NoLaunchCheck

# Release build/install
powershell -ExecutionPolicy Bypass -File scripts/desktop-build.ps1 -Channel release -Platform win
powershell -ExecutionPolicy Bypass -File scripts/desktop-install.ps1 -Channel release -LaunchCheck
```

Equivalent npm shortcuts:

```bash
npm run desktop:build:development
npm run desktop:install:development
npm run desktop:build-install:development
npm run desktop:start:development
npm run desktop:build:release
npm run desktop:install:release
npm run desktop:build-install:release
```

- `desktop:build` / `desktop:install`: generates or installs the local release packages.
- `desktop:start`: the shortest path to verify production logic. Skips the NSIS installer, packages to an unpacked directory, and directly launches the EXE.

Development uses `ai.waggle.desktop.development` / `Waggle Desktop Development` and can fall back to copying `release/local/development/win-unpacked` when local unsigned NSIS installers are blocked. Release uses `ai.waggle.desktop` / `Waggle Desktop` and must validate the installer path.

If Smart App Control blocks `Waggle Desktop Development.exe`, treat it as a host trust policy issue for unsigned development artifacts. Use `npm run desktop:build-install` to validate build/install file placement without auto-launching, or run `scripts/desktop-install.ps1 -Channel development -LaunchCheck` only on a trusted/signing-enabled host. Public release quality requires code signing / reputation outside this P0 local loop.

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
- CI runs the desktop smoke test to guard typeless Project, SDK 0.8.x, Direct Mode, ProviderAvailability, RunProviderSurface, and Electron renderer safety constraints.
- Development artifacts clearly differ from release installers.
- The pipeline does not require signing credentials for P0; signing can be added without changing the artifact contract.
