# Waggle Desktop Engineering Docs

This directory is the routing table for build, integration, testing, packaging, and release documentation. Keep this page short; link to task-specific documents instead of duplicating procedures.

## Start here by task

| Task | Canonical document | Purpose |
| --- | --- | --- |
| Understand product positioning and choose the next iteration | [`product-direction.md`](./product-direction.md) | Product promise, OpenCode 2.0 lessons, Waggle-specific choices, phased roadmap, engineering decision rules, and success measures. |
| Decide authority boundaries for orchestration, sidecar, artifacts, and evidence | [`architecture-decisions.md`](./architecture-decisions.md) | Accepted and proposed decisions that preserve Waggle's governed, resumable Control Plane differentiation. |
| Define product quality metrics without collecting task content | [`privacy-safe-product-metrics.md`](./privacy-safe-product-metrics.md) | Non-joinable aggregate schemas, forbidden fields, consent/retention prerequisites, and release gates. |
| Run the app quickly from the current source tree | [`build-install-implementation.md`](./build-install-implementation.md#1-fast-development-start-current-source) | First-principles local loop: build current code, write a fixed local profile, launch Electron directly. |
| Decide which checks prove a code change | [`agent-harness-testing.md`](./agent-harness-testing.md) | Static smoke, Electron harness, live Control Plane acceptance. |
| Design and execute UI interaction acceptance | [`agent-harness-testing.md`](./agent-harness-testing.md#31-reusable-ui-interaction-skill) | Reusable Agent Skill, CDP runner, project-owned declarative cases, screenshots, and reports. |
| Map frontend features to required tests | [`frontend-feature-test-matrix.md`](./frontend-feature-test-matrix.md) | Current frontend feature projection, MVP alignment, test-case matrix, and known gaps. |
| Validate CI, package, release, and artifact behavior | [`cicd.md`](./cicd.md) | GitHub workflows, package scripts, development artifacts, release installers. |
| Reason about Windows installers and local install scripts | [`build-install-implementation.md`](./build-install-implementation.md) | Build/install/start flows, channel differences, Smart App Control constraints. |
| Run product-level acceptance scenarios | [`test-cases.md`](./test-cases.md) | Session-first, chat, governance approval, model/tool failure handling. |

## Validation ladder

Use the smallest ladder that proves the change.

| Change type | Minimum validation |
| --- | --- |
| Pure docs | `npm test` if smoke tests assert the edited doc/script text; otherwise no build required. |
| Type-only / renderer logic | `npm run typecheck` + `npm test` |
| Runtime, model, streaming, IPC, or Electron shell | `npm run typecheck` + `npm test` + `npm run build` + `npm run test:desktop:harness` |
| Web bundle behavior | Add `npm run build:web` |
| Real Control Plane/model/provider behavior | Add `node scripts/tests/live-ui-send.mjs` and, when needed, a live tool/model scenario |
| Packaging/install/release path | Add `npm run desktop:build-install` or the release-channel command documented in `build-install-implementation.md` |

## Two launch paths, one environment contract

Waggle Desktop has two intentionally different launch paths:

1. **Development quick start**: launch the current repository build directly with `npm run desktop:start:current`. This avoids installer/version drift and always points at `http://127.0.0.1:8787` unless explicitly overridden.
2. **Published install start**: consume CI/CD artifacts or release installers and launch the installed application. This validates packaging, installer behavior, shortcuts, and OS trust policy.

Both paths must honor the same runtime configuration contract:

- Control Plane default URL: `http://127.0.0.1:8787`.
- Server profiles are stored in the Electron user-data profile for the launch mode.
- Waggle model config uses OpenCode-like files: `~/.config/waggle/config.json` plus `~/.local/share/waggle/auth.json` for local secret fallback.
- Config files store only `{env:...}` or `{waggle_auth:...}` references; raw API keys must not enter config, git, traces, evidence, or renderer localStorage.

## Script index

| Script | Use |
| --- | --- |
| `npm run dev` | Electron/Vite development server. Useful for UI iteration, not production-path acceptance. |
| `npm run desktop:start:current` | Preferred local acceptance launch for current source build. Resets `.local/current-desktop-user-data`. |
| `npm run desktop:start:current:preserve` | Same current-build launch, preserving local Desktop state. |
| `npm run test:desktop:harness` | Builds Electron, starts a mock Control Plane, drives the real renderer via CDP. |
| `npm run test:desktop:performance` | Measures production Electron cold start, restored-Session readiness, full process-tree memory, and renderer heap against the Windows release budgets. Requires a live Control Plane with an active Session. |
| `npm run test:desktop:attention-recovery` | Starts production Electron twice against a deterministic Control Plane and proves opaque-cursor recovery across Desktop downtime. |
| `npm run test:desktop:live-attention-recovery` | Repeats the close/terminal/reopen contract against the deployed Control Plane, then archives its disposable test Project. |
| `npm run test:frontend:user-flows` | Same Electron/CDP user-operation functional flow, named from the frontend feature matrix. |
| `npm run test:frontend:matrix` | Verifies every FE-* frontend test case is documented and mapped to executable code or manual/live steps. |
| `npm run test:ui-toolkit` | Self-tests the reusable project-local UI interaction skill and validates Waggle Desktop's declarative cases. |
| `npm run test:desktop:ui-cases` | Drives all declarative cases against an already-running production Desktop. The full catalog requires a controlled Project containing Ready/Done/Failed Session fixtures, including the bounded public Quota failure used by FE-RUN-14; it never creates those model fixtures implicitly. |
| `npm run test:desktop:ui-cases:live-safe` | Runs the six zero-Run-mutation cases that are safe on any healthy deployment with at least one Project: right governed context, Project-list network/privacy, progressive disclosure, bounded Settings, Catalog/Connection inspection, and local New Session draft behavior. It never creates or executes a model Run. |
| `npm run test:desktop:installed-live-safe` | Launches the actually installed development executable with an isolated profile and applies the same zero-mutation live-safe product gate. Run after `npm run desktop:build-install`. |
| `npm run test:desktop:project-picker` | Live CDP/Network acceptance for safe Project workspace summaries: one list request, zero filesystem-detail fanout, labels/paths visible. |
| `npm run test:desktop:settings` | Live CDP/visual acceptance for bounded, scrollable Desktop Settings at the minimum supported viewport. |
| `node scripts/tests/live-ui-send.mjs` | Sends a real UI message through a live Control Plane and verifies SSE deltas. |
| `npm run test:bundle` | Verifies lazy route/vendor chunks and renderer entry/Run Console size budgets after builds. |
| `npm run ci` | CI parity: typecheck, smoke tests, Electron build, web build, bundle budgets. |
| `npm run desktop:build-install` | Development-channel package/install validation. Does not replace `desktop:start:current` for day-to-day source verification. |

## Maintenance rule

When scripts or runtime contracts change, update exactly one detailed topic document and keep this index as a router. Do not copy full command ladders into every document.
