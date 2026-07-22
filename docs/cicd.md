# Waggle Desktop CI/CD and Release Artifacts

This document covers automated build, integration, package, and release flows. For day-to-day source launch and local install script details, see [`build-install-implementation.md`](./build-install-implementation.md). For test-layer selection, see [`agent-harness-testing.md`](./agent-harness-testing.md).

## Workflow overview

| Workflow | Trigger | Output | Purpose |
| --- | --- | --- | --- |
| `CI` | PRs and pushes to `main` | no package artifact | TypeScript diagnostics, smoke tests, Electron build, web build. |
| `Package development builds` | pushes to `main`, manual dispatch | unpacked app artifacts | Dogfood artifacts for internal testing without release installation. |
| `Package release builds` | `v*` tags, manual dispatch | installers / installable bundles | Release candidates and release assets. |

## CI command contract

```bash
npm ci
npm run ci
```

`npm run ci` expands to:

```bash
npm run typecheck
npm test
npm run build
npm run build:web
npm run test:bundle
```

CI does not run live Control Plane tests. Live model/provider/tool verification is environment-dependent and documented in [`agent-harness-testing.md`](./agent-harness-testing.md#4-live-control-plane-smoke).

## Package commands

```bash
npm run package:development
npm run package:release
```

- `package:development` runs `electron-builder --dir --publish=never` and produces unpacked app folders under `release/`.
- `package:release` runs `electron-builder --publish=never` and produces installers / installable bundles under `release/`.
- Platform variants exist for Windows, macOS, and Linux: `package:development:*` and `package:release:*`.

## Published install/start behavior

Published artifacts validate a different boundary from development quick start:

- development quick start uses `npm run desktop:start:current` against the current repository build;
- published install start uses CI/CD artifacts or release installers;
- both must use the same runtime configuration contract: Control Plane `http://127.0.0.1:8787`, Electron server profiles, Waggle config/auth fallback, and no raw API keys in config or evidence.

For local installer validation:

```bash
npm run desktop:build-install
```

For release-channel Windows validation:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/desktop-build-install.ps1 -Channel release -Platform win
```

## Development artifacts

Development package artifacts are unsigned dogfood builds.

They are launchable CI artifacts for inspection and internal testing, not the canonical installer boundary. Installer validation remains the `release/local/<channel>/` installer path documented in [`build-install-implementation.md`](./build-install-implementation.md).

| Platform artifact | Output folder | Launch method |
| --- | --- | --- |
| `waggle-desktop-development-windows-x64` | `release/win-unpacked/` | Run `Waggle Desktop.exe`. |
| `waggle-desktop-development-macos-arm64` | `release/mac-arm64/Waggle Desktop.app` | Run `open "Waggle Desktop.app"` or double-click. |
| `waggle-desktop-development-linux-x64` | `release/linux-unpacked/` | Run `./waggle-desktop` from the unpacked folder. |

Development packages are not final release installers and may be blocked by OS trust policy if unsigned.

Local development build-install reports `installerBoundary=passed` only after the current installer executes successfully. If Windows blocks NSIS generation or execution, it reports `installerBoundary=failed` and may validate the newly rebuilt unpacked application instead. That fallback is explicit development evidence, not installer evidence; release-channel packaging remains fail-closed.

Package scripts emit `build-provenance.json` beside local artifacts with the exact Git commit, tracked-source cleanliness, version, platform/channel, and packaged `app.asar` SHA-256. Release packaging requires a clean tracked worktree. Installed acceptance compares that record with the current repository commit, built artifact, installed artifact, and executable version before UI tests begin. Authenticode status is reported separately and is never inferred from electron-builder's internal signing-tool step.

## Release artifacts

Release packages are produced by pushing a semver tag such as `v0.1.0` or by manually dispatching `Package release builds`.

The release workflow rejects placeholder versions and requires a tag such as `v0.1.0` to match `package.json` version `0.1.0` exactly before packaging.

| Platform | Release assets | Install / launch method |
| --- | --- | --- |
| Windows x64 | `waggle-desktop-<version>-win-x64.exe` | Run the NSIS installer, then launch from Start Menu or desktop shortcut. |
| macOS arm64 | `waggle-desktop-<version>-mac-arm64.dmg`, `.zip` | Open DMG and drag to Applications, or unzip and run `.app`. |
| Linux x64 | `.AppImage`, `.deb` | Run AppImage after `chmod +x`, or install `.deb`. |

Windows and macOS release packages are fail-closed on signing. The release workflow checks credential presence before packaging, enables electron-builder `forceCodeSigning`, and verifies the produced Authenticode signature or macOS Developer ID signature plus stapled notarization ticket before upload. Development artifacts remain intentionally unsigned and never satisfy this release boundary.

Required GitHub Actions secrets:

| Platform | Secrets |
| --- | --- |
| Windows | `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD` |
| macOS certificate | `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD` |
| macOS notarization | `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` |

Secret values are passed only to the packaging process. The preflight reports missing variable names, never values; provenance records only whether signing was required and verified. A missing or invalid credential, unsigned executable, failed Gatekeeper assessment, or missing notarization ticket stops the workflow before artifact upload or GitHub Release publication.

## Release publication

1. Ensure `main` is green in `CI`.
2. Create and push a tag:
   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
3. Release workflow uploads platform artifacts.
4. Tag pushes attach assets to a GitHub Release via `softprops/action-gh-release`.

## Baseline guarantees

- Renderer remains on the Waggle SDK HTTP/SSE boundary.
- Smoke tests guard session-first behavior, SDK contracts, Direct Mode, model credential handling, run streaming, and Electron renderer safety constraints.
- Development quick start and published install flows use the same runtime configuration contract.
- Windows/macOS release publication requires verified signing; unsigned development artifacts keep the same runtime contract but are not publishable releases.
