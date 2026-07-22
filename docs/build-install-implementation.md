# Waggle Desktop Build, Install, and Start

This document separates two launch paths that are often confused:

1. **Development quick start**: run the current repository build directly. This is the fastest and most reliable way to validate source changes.
2. **Published install start**: build/package/install a desktop artifact. This validates CI/CD, installer behavior, shortcuts, and release distribution.

Both paths must use the same runtime configuration contract so development and release behavior do not drift.

## 1. Fast development start: current source

Use this for normal coding acceptance:

```bash
npm run build
npm run desktop:start:current
```

What it does:

- launches `dist-electron/main/index.js` from the current repository;
- does not use NSIS, installed app folders, or release artifacts;
- writes a Desktop server profile pointing at `http://127.0.0.1:8787`;
- uses `.local/current-desktop-user-data` for isolated development state;
- resets that state by default to avoid stale mock ports or old localStorage.

Preserve state only when you intentionally need it:

```bash
npm run desktop:start:current:preserve
```

Use `npm run dev` only for hot UI iteration. It is not the preferred final acceptance path because it does not prove the production build output.

## 2. Published install start: CI/CD and installer path

Use this when validating packaging, installation, release assets, or OS behavior:

```bash
npm run desktop:build
npm run desktop:install
npm run desktop:build-install
```

Channel-specific commands:

| Action | Development | Release |
| --- | --- | --- |
| Build | `npm run desktop:build:development` | `npm run desktop:build:release` |
| Install | `npm run desktop:install:development` | `npm run desktop:install:release` |
| Build + install | `npm run desktop:build-install:development` | `npm run desktop:build-install:release` |
| Output | `release/local/development/` | `release/local/release/` |

Windows development artifacts include:

```text
release/local/development/
  waggle-desktop-development-<version>-win-x64.exe
  win-unpacked/
    Waggle Desktop Development.exe
```

The `.exe` is the installer boundary. `win-unpacked/` exists for inspection and development fallback only.

Every package command also writes `release/local/<channel>/build-provenance.json`. It records the channel, platform, package version, exact Git commit, whether tracked source was clean, and the SHA-256 of the packaged `app.asar`. Release packaging fails before producing an artifact when tracked source is dirty. The installed live-safe gate requires this provenance to match the current commit and verifies the built and installed `app.asar` hashes plus executable version before launching UI acceptance; a usable stale installation cannot pass as evidence for current source.

## 3. Shared environment contract

Both launch paths must agree on runtime configuration:

- Default Control Plane URL: `http://127.0.0.1:8787`.
- Development current-start writes a profile under `.local/current-desktop-user-data/server-profiles.json`.
- Installed apps use the Electron user-data profile for their channel/product identity.
- Waggle model config uses OpenCode-like files:
  - `~/.config/waggle/config.json`
  - `~/.local/share/waggle/auth.json`
- Config must only contain `{env:...}` or `{waggle_auth:...}` API key references.
- Raw model API keys must not enter config, renderer localStorage, git, traces, evidence, or ordinary metadata.

This contract keeps development quick start and published install behavior aligned while still isolating their Desktop user-data directories.

## 4. CI/CD relationship

CI and release workflows build on the same script layers:

```bash
npm run ci
npm run package:development
npm run package:release
```

- `npm run ci` = typecheck + smoke tests + Electron build + web build + bundle budget verification.
- `package:development` creates unpacked dogfood artifacts.
- `package:release` creates installer/release artifacts.

See [`cicd.md`](./cicd.md) for workflow triggers, artifact names, and release publication.

## 5. PowerShell script reference

### `scripts/desktop-start-current.ps1`

| Parameter | Default | Purpose |
| --- | --- | --- |
| `-ServerUrl` | `http://127.0.0.1:8787` | Fixed Control Plane URL for current-build launch. |
| `-UserDataDir` | `.local/current-desktop-user-data` | Isolated development Desktop profile. |
| `-PreserveState` | false | Keep existing userData instead of resetting. |
| `-StopExisting` | false from script, true from npm shortcut | Stop existing Waggle Desktop processes before launch. |

### `scripts/desktop-build.ps1`

| Parameter | Default | Purpose |
| --- | --- | --- |
| `-Channel` | `development` | `development` / `release` |
| `-Platform` | `current` | `current` / `win` / `mac` / `linux` |
| `-WithChecks` | false | Run `npm run ci` before build. |
| `-SkipChecks` | false | Release escape hatch to run only `npm run build`. |

### `scripts/desktop-install.ps1`

| Parameter | Default | Purpose |
| --- | --- | --- |
| `-Channel` | `development` | `development` / `release` |
| `-InstallerPath` | latest channel Windows installer | Explicit installer path. |
| `-InstallDir` | temp/channel install dir | Explicit install directory. |
| `-LaunchCheck` | false | Launch installed app, wait 8 seconds, close. |
| `-StartAfterInstall` | false | Launch installed app without closing it. |
| `-NoUnpackedFallback` | false | Disable development `win-unpacked` fallback. |
| `-PreferUnpacked` | false | Internal development-build handoff when NSIS packaging was blocked; never accepted for release. |

### `scripts/desktop-build-install.ps1`

| Parameter | Default | Purpose |
| --- | --- | --- |
| `-Channel` | `development` | `development` / `release` |
| `-Platform` | `win` | `current` / `win` / `mac` / `linux` |
| `-InstallDir` | OS temp channel dir | Explicit install target. |
| `-WithChecks` | false | Pass through to build script. |
| `-SkipChecks` | false | Pass through to build script. |
| `-NoLaunchCheck` | false | Do not launch after install. Development default avoids unsigned EXE launch checks. |

On Windows, a host trust policy can block NSIS uninstaller generation even after the packaged application has been written. The development build-install command reports `installerBoundary=failed`, rebuilds `win-unpacked`, and validates that fallback explicitly. It never selects an older installer. Release builds remain fail-closed: an installer build or launch failure fails the command and cannot use the unpacked fallback. Windows/macOS release builds also run `release-signing-prerequisites.mjs`, force code signing, and verify the signed/notarized product before writing successful provenance. Local Windows release builds therefore require `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD`; macOS requires a Developer ID certificate plus complete Apple notarization credentials. Development builds do not require these secrets.

## 6. Recommended flows

### During normal development

```bash
npm run typecheck
npm test
npm run build
npm run desktop:start:current
```

Add `npm run test:desktop:harness` when Electron shell, IPC, model config, routing, or run creation behavior changes.

### Before merging integration-sensitive changes

```bash
npm run typecheck
npm test
npm run build
npm run build:web
npm run test:desktop:harness
```

Add `node scripts/tests/live-ui-send.mjs` for live Control Plane / model / streaming changes.

### Before publishing or validating installer behavior

```bash
npm run ci
npm run desktop:build-install
npm run test:desktop:installed-live-safe
```

The installed live-safe gate launches the executable from the installation directory with an isolated profile and runs the Project/Settings/Catalog/Session/right-context interaction suite against the real Control Plane. It creates no Session, Run, Connection, or paid model request.

Release-channel validation:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/desktop-build-install.ps1 -Channel release -Platform win
```

## 7. Windows Smart App Control note

Unsigned development installers or unpacked EXEs may be blocked by Windows Smart App Control. Treat that as host trust policy, not application logic. For development, prefer `desktop:start:current` for source acceptance and `desktop:build-install` for file placement validation. Release startup checks remain required for release candidates.
