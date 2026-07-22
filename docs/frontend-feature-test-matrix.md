# Waggle Desktop Frontend Feature Projection and Test Matrix

This document projects the current frontend implementation into a concise feature inventory and a test-design matrix. It is based on the MVP PRD v0.4, the post-P0 product direction, current `src/app`, `src/features`, `src/shared/waggle`, Electron preload/shared APIs, existing smoke tests, and the desktop harness.

Use it to decide what must be tested before claiming frontend readiness.

## Product maturity benchmark

Waggle Desktop uses the current combined ChatGPT/Codex experience and OpenCode as interaction benchmarks, without copying either product's visual language. A feature is not mature merely because its API path exists; it must also satisfy these product outcomes:

- **Task continuity:** Sessions remain the durable unit of work, preserve composer input during recoverable failures, and expose clear next actions instead of silently switching context or models. This follows the Codex emphasis on explicit goals, constraints, plans, testing, and review.
- **Persistent parallel work:** Frontend focus must not own task lifetime. Multiple Sessions may run independently, preserve per-Session model and recovery state, and surface confirmations, failures, and completed outcomes through one attention queue.
- **Explicit orchestration:** Parent/child Runs, delegation, models, budgets, permissions, placement, failures, and artifacts must remain observable. Waggle does not treat opaque mid-Session model switching as a substitute for governed orchestration.
- **Progressive disclosure:** The ordinary path stays low-noise while advanced identifiers, endpoint details, and diagnostics remain discoverable. Stable capabilities should feel dependable; experimental or blocked capabilities must be labelled truthfully.
- **Keyboard and command access:** Important navigation and task actions are searchable through the Command Palette and have predictable focus restoration, escape behavior, and compact-window behavior.
- **Provider and model clarity:** Authentication/provider setup, executable Connections, and selectable models remain separate concepts. A Catalog entry is discovery-only until a valid Connection makes it runnable, matching OpenCode's separation of provider connection and model selection.
- **Transparent authority and recovery:** Scope, permissions, credentials, network state, and backend failures are visible at the point of action. Known errors focus the field or control that can resolve them; no model fallback or credential leakage is permitted.
- **Evidence before readiness:** Production claims require the smallest appropriate combination of unit/request tests, SDK/mock harness coverage, live packaged interaction cases, network-causality assertions, and inspected screenshots.

Reference baselines: [Codex feature maturity](https://learn.chatgpt.com/docs/feature-maturity.md), [Codex best practices](https://learn.chatgpt.com/guides/best-practices.md), [OpenCode providers](https://opencode.ai/docs/providers), [OpenCode models](https://opencode.ai/docs/models), and [OpenCode TUI](https://opencode.ai/docs/tui/).

## Source alignment

- Product baseline: `Waggle Desktop MVP PRD v0.4` (`Workbench-first / Low-noise / Reference Client / Direct Mode`).
- Post-P0 positioning and roadmap: [`product-direction.md`](./product-direction.md).
- Current implementation baseline: routes, layout, runtime store, run console, model/settings, inspector, diagnostics, and smoke/harness scripts in this repository.
- Canonical test-layer guide: [`agent-harness-testing.md`](./agent-harness-testing.md).
- Existing product E2E scenarios: [`test-cases.md`](./test-cases.md).

## Status legend

| Status | Meaning |
| --- | --- |
| Implemented | The current frontend has a concrete UI/state/API path for the feature. |
| Partial | The UI exists but depends on incomplete backend SDK surface, placeholder content, or limited behavior. |
| Guarded | The feature is intentionally blocked, hidden, or labelled as P1/P2/not implemented. |
| Gap | Required by PRD P0 but not yet represented by a reliable frontend path. |

## 1. Frontend feature projection

### 1.1 App shell, navigation, and startup

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Hash-router desktop app shell | Implemented | `src/app/App.tsx`, `src/app/layout/AppShell.tsx` |
| Initial redirect to last Project / Session when valid | Implemented | `InitialRedirect`, `readLastWorkbenchSelection` |
| Task-oriented Start window instead of permanent Home navigation | Implemented | `/start`, `GatewayPage`; connected state shows compact Project actions/search/list without repeating connection or default-agent configuration |
| Responsive top command bar with Project/Session breadcrumb | Implemented | `TopCommandBar`; the command entry becomes an icon below 1100px so current context remains readable |
| Session switcher from top bar | Implemented | `TopCommandBar` |
| New / rename / archive Session from top bar | Implemented | `TopCommandBar`, runtime session APIs |
| Searchable Command Palette | Implemented | `CommandPalette`, top-bar button, `Ctrl/Cmd+K`, contextual Project/View/Application commands |
| Settings route | Implemented | `/settings`, `SettingsPage` |
| Project settings page with progressive disclosure | Implemented | `/workbench/:projectId/settings`, `ProjectSettingsPage`; ordinary mode shows user tasks and Developer Mode reveals advanced identifiers/boundary notes |
| Compatibility / Doctor page | Implemented | `/compatibility`, `CompatibilityPage`, Settings Doctor link |
| Workbench route and session route | Implemented | `/workbench/:projectId`, `/workbench/:projectId/session/:sessionId` |
| Offline/non-SDK route recovery | Implemented | `WorkbenchPage` preserves the intended route and offers in-place Control Plane reconnection without synthetic project/session data. |
| Low-noise bottom status bar | Implemented | `StatusBar` |
| Utility drawers | Implemented | `UtilityDrawers` |

### 1.2 Control Plane connection and bootstrap

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Default Control Plane URL `http://127.0.0.1:8787` | Implemented | runtime connection, connection dialogs, docs/smoke |
| Connect from start window | Implemented | `GatewayPage` |
| Connect from modal dialog | Implemented | `ControlPlaneConnectionDialog` |
| Save Desktop server profile | Implemented | Electron `serverProfiles` bridge/store |
| Store bearer token outside renderer localStorage | Implemented | Electron `secureToken` bridge/safeStorage |
| Bootstrap / compatibility / doctor loading | Implemented | `runtime-store.initialize`, `refreshDiagnostics` |
| Connection failure message with next actions | Implemented | `GatewayPage`, `RunConsolePage`, `RunErrorNoticePanel` |
| Explicit fixture mode and disconnected recovery are distinct | Implemented | Forced fixture mode is labelled Demo data; real connection failures enter offline mode, preserve the Workbench route, and offer in-place retry without synthetic Project or Session data |

### 1.3 Project lifecycle and project picker

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Searchable, compact recent Project list | Implemented | `GatewayPage`; sorts newest first, renders the ten most recent Projects by default, expands the full collection on demand, and searches all safe list-projected paths and names regardless of disclosure state |
| Safe workspace summary in Project list | Implemented | Waggle `b6e9982` and SDK 0.8.12 project `PublicProjectView.workspaceSummary`; Desktop maps local/managed/Product/unavailable classifications directly and performs no list-time filesystem-detail fanout |
| Open Project Workbench | Implemented | `GatewayPage`, `WorkbenchPage` |
| Create managed workspace Project | Implemented | `GatewayPage`, `runtime-store.createProject`; sends `managed_workspace` for the connected Control Plane environment |
| Open local folder as `process_local` Project | Implemented | Electron `dialog.openDirectory`, `createProject({ rootPath })`; normalized paths reuse the newest existing Project before POST, and a new folder must be visible to the local sidecar or explicitly mounted Control Plane |
| `desktop-default` template on create | Implemented | `runtime-store.createProject` |
| Typeless Project UI; no `project.kind` / `source.type` branching | Implemented | `runtime-projections.mapProject`, smoke assertions |
| Archive Project with safe confirmation | Implemented | `GatewayPage`, `ProjectSettingsPage`, `ProjectArchiveDialog`, `runtime-store.archiveProject`; Cancel receives initial focus and Esc restores the trigger |
| Restore last Project / Session | Implemented | `InitialRedirect`, UI store persistence |

### 1.4 Workbench shell and context sidebar

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Workbench-first layout | Implemented | `WorkbenchPage` |
| Single Activity Rail: Sessions / Files / Changes / Doctor | Implemented | `ProjectFilesPane`; the icon rail is the only Workbench section switcher |
| Refresh sessions/files/changes | Implemented | `ProjectFilesPane.refresh` |
| Search sessions | Implemented | `ProjectFilesPane` local filter |
| Search files | Implemented | `ProjectFilesPane` local filter |
| Search changes | Implemented | `ProjectFilesPane` local filter |
| Collapsible left sidebar | Implemented | Top-bar panel control and `Ctrl/Cmd+B` return the full sidebar width to Conversation; the non-sensitive layout preference survives reload and the same control restores it |
| Activity Rail from PRD | Implemented | `ProjectFilesPane` icon rail with tooltip, aria label, and selected state |
| Dense accessible action targets | Implemented | Global toolbar and Project-header icons retain compact IDE visuals with 28×28px hit areas; actionable Status Bar items use its full 24px height; Electron Harness measures production DOM geometry |
| Accessible small-text hierarchy | Implemented | Calibrated muted/faint/error tokens retain low-noise hierarchy while meeting at least 4.5:1 on standard surfaces; smoke checks token contrast and Electron Harness scans rendered text |
| High-frequency task targets | Implemented | Start navigation and session search expose 32px-high targets; Composer Agent/Model/Reasoning selectors expose at least 28px height; send/stop/start actions expose 32×32px targets without increasing visual noise |

### 1.5 Sessions, composer, and AgentPackage selection

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Draft-first New Session | Implemented | `ProjectFilesPane`, `TopCommandBar`, `EmptyWorkbenchPage`; persistent Session creation is delayed until the first task submission. |
| List/open Sessions | Implemented | `ProjectFilesPane`, `TopCommandBar` |
| Rename Session | Implemented | `TopCommandBar`, `ProjectFilesPane`, `runtime-store.updateProjectSessionTitle` |
| Missing Session title fallback | Implemented | `mapSession` preserves explicit titles and derives a bounded display title from the first user message only when needed |
| Archive Session | Implemented | `TopCommandBar`, `ProjectFilesPane`, `runtime-store.archiveProjectSession` |
| Session-first routing | Implemented | `/workbench/:projectId/session/:sessionId`, smoke tests |
| Empty Workbench task composer | Implemented | `EmptyWorkbenchPage` |
| Follow-up composer in session console | Implemented | `RunConsolePage` |
| Enter sends, Shift+Enter newline | Implemented | `sendOnEnter`, `sendFollowUpOnEnter` |
| Quick prompts | Implemented | `EmptyWorkbenchPage` |
| AgentPackage selector | Implemented | `ComposerSelectors`, `runtime-store.refreshAgentPackages` |
| Runnable package disable state | Implemented | `ComposerSelectors`, `canStartRuns` |
| Reasoning effort selector | Implemented | `ComposerSelectors`, `toRunModelReasoningEffort` |
| Session-scoped Agent/Model/Reasoning choices | Implemented | `composer-preferences`, `ui-store`; each persistent Session captures its own bounded, authority-scoped non-secret choices, while draft mode edits defaults for new Sessions. Device Provider setup intentionally updates both the global default and the current Session; a fresh live Desktop still starts on Control Plane Default. |
| Session-scoped unsent drafts | Implemented | `use-composer-draft`, Electron `ComposerDraftStore`; Desktop encrypts draft content with OS-backed `safeStorage`, hashes the authority/Project/Session scope, caps storage at 100 drafts, restores across Session switches and Renderer reloads, and clears only after accepted submission. Web preview fallback is tab-scoped; unavailable secure recovery remains visible. |
| Slash commands | Implemented | `WorkbenchComposerInput`; `/new`, `/sessions`, `/files`, `/changes`, `/doctor`, `/settings` with keyboard navigation |
| `@` file mention behavior | Implemented | `WorkbenchComposerInput` searches the governed Project file tree; keyboard selection inserts a relative reference; `runtime-store` sends only known paths as structured `input.fileReferences` and `contextPatch.fileReferences` |

### 1.6 Run creation, streaming, and chat rendering

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Session-scoped run creation | Implemented | `runtime-store.createWorkbenchRun`, SDK `runs.createForSession` |
| Automatic Session creation for new task | Implemented | `createWorkbenchRun` when no session exists and runnable AgentPackage is available |
| Run execution trigger | Implemented | `sdk.runs.execute(run.id)` fire-and-forget |
| SSE/polling watch through SDK | Implemented | `client.watchRun` in `RunConsolePage` |
| Stop/cancel active run | Implemented | `RunConsolePage.cancelRun`, Esc shortcut |
| Optimistic user/assistant messages | Implemented | `optimisticMessages` |
| Load persisted Session messages | Implemented | `client.sdk.sessions.messages` |
| Assistant `message.delta` aggregation | Implemented | `ChatStream.buildLiveMessages` |
| Thinking timeline content | Implemented | `ChatStream` renders thinking as a low-noise timeline segment while raw payloads remain Developer-only |
| GFM Markdown rendering | Implemented | lazy `StableMarkdown` supports tables, headings, lists, blockquotes, links, emphasis, and safe text rendering |
| Code block rendering | Implemented | fenced code blocks render as horizontally scrollable `<pre>` blocks without raw HTML execution |
| Low-noise tool timeline | Implemented | `ToolCallSegmentView` renders tool status/input/output inline by sequence |
| Tool failure detail surfaced | Implemented | `toolFailureDetail`, run summary tests |
| Structured model failure recovery | Implemented | SDK 0.8.20 preserves the bounded public `code/category/retryable/upstreamStatus/providerCode`, including `output_limit`; `RunFailureSegmentView` chooses guidance and actions from category plus the server-owned retry decision, never from message text |
| Stream failure notice | Implemented | `describeLiveRunError`, `RunErrorNoticePanel` |
| Run setup failure notice | Implemented | `describeComposerSendError`, `RunErrorNoticePanel` |
| Polling fallback explicit UI proof | Implemented | Runtime transport state reports SSE/polling/reconnecting; Harness closes SSE mid-run and verifies ordered replay plus visible fallback status. Repeated replay failures use capped exponential backoff with jitter, and every idle/retry wait is abortable. |

### 1.7 Tool activity, approvals, and pending actions

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Tool activity row | Implemented | `ToolCallSegmentView`, `timeline-segments` |
| Humanized tool labels | Implemented | `ToolCallPublicView`, SDK helpers, Desktop fallback summaries |
| Direct Mode shell command/output inspection | Implemented | Waggle `a51aa4e` + SDK 0.8.11 supply mode-aware bounded command/stdout/stderr/exit/duration previews; Desktop renders only canonical public fields |
| Idempotent lifecycle preview snapshots | Implemented | SDK 0.8.11 merges lifecycle previews as information-monotonic snapshots and appends only explicit output deltas; repeated started/completed fixture coverage runs directly through the SDK reducer, and live replay renders one exact command |
| Inline approval card | Implemented | `ApprovalSegmentView`, `RunConsolePage` pending confirmations |
| Review diff from approval | Implemented | `reviewDiff`, Inspector `diff` tab |
| Approve once | Implemented | `decidePendingAction`, confirmation decide API |
| Deny | Implemented | `decidePendingAction`, confirmation decide API |
| Pending actions drawer | Implemented | `ActionsRequiredDrawer` |
| Status-bar pending action count | Implemented | `StatusBar` |
| Fixture approval blocked | Implemented | disabled buttons / explanatory error |
| Approval idempotency UI proof | Implemented | Shared confirmation-scoped in-flight lock covers Timeline, Inspector, and Actions drawer; Electron Harness verifies double-click dedupe, submitting state, transient failure, and retry |

### 1.8 Project files, changes, and outputs

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Project Files tab | Implemented | `ProjectFilesPane` |
| Governed Project file tree | Implemented | SDK 0.8.7 `projects.files`, `refreshProjectFiles`, `createFileTree` |
| File loading/empty/denied/error states | Implemented | `ProjectFilesPane` statuses |
| File selection opens Inspector file tab | Implemented | `selectFile`, `ContextualInspector` |
| Copy selected path | Implemented | Inspector diff tab |
| Governed file content preview | Implemented | SDK 0.8.7 `projects.fileContent`, bounded Inspector preview with explicit policy errors |
| Project Outputs tab | Implemented | Lazy `ProjectOutputsPane`, `/outputs`, Command Palette entry, and capability-gated SDK 0.8.19 Artifact Center paging |
| Output loading/search/error/retry states | Implemented | Lazy pane-local governed state; opaque pages are deduplicated and bounded to the newest 500; Control Plane failures are never collapsed into an empty list |
| Governed Artifact inspection | Implemented | Authoritative metadata/provenance, inert bounded `safe_text` preview, explicit `download_only` state, streamed native download, and revalidated links to the source task and governed Changes; old servers retain the Project-file fallback |
| Changes tab | Implemented | `ProjectFilesPane` |
| Changed files from artifacts/confirmations/tool/evidence | Implemented | `refreshProjectChanges` consolidates each path and enriches it through SDK `runs.diff` / `runs.diffFile` |
| Diff viewer | Implemented | Inspector renders governed patch/before-after content and line stats; metadata-only responses remain explicitly unavailable |
| Approval-to-diff link | Implemented | Approval cards and Inspector controls |
| Accept/reject changes separate from confirmation | Guarded | Confirmation decision is the P0 action; revert is P1 |

### 1.9 Inspector, Developer Mode, and evidence

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Contextual Inspector on Workbench routes | Implemented | `ContextualInspector` |
| Base tabs: File / Diff / Approval / Activity | Implemented | `baseTabs`; Activity is a product-event-only, plain-language task history and does not require Developer Mode |
| Developer tabs: Scope / Trace / Evidence / Raw / Provider | Implemented | `developerTabs` gated by `developerMode` |
| Auto-switch to approval for selected confirmation/tool | Implemented | Inspector selected-object effect |
| Auto-switch file vs diff for selected path | Implemented | Inspector selected-object effect |
| RunPermissionBoundary view | Implemented | `sdk.runs.runPermissionBoundary`, Scope tab |
| RunProviderSurface view/explain | Implemented | `sdk.runs.providerSurface`, Provider tab |
| RunModelSurface view/explain | Implemented | Loaded and exported; summary not a dedicated user tab |
| Product task history | Implemented | Activity requests one bounded product-only replay on demand, supports explicit refresh, drops non-product/unknown/delta events, and renders only safe milestone labels, timestamps, and recovery states |
| Technical activity timeline | Implemented | Developer Activity Log can request developer events and renders a bounded 100-row window |
| Audit/evidence bundle fetch | Implemented | `client.fetchEvidence`, `trace`, `audit`, boundary/surface fetches |
| Export audit bundle JSON | Implemented | Electron save dialog or browser download fallback |
| Raw JSON hidden by default | Implemented | Raw tab is Developer Mode only |
| Copy IDs broadly | Implemented | Selected path has its normal copy action; Developer Mode Inspector exposes one icon action that copies all identifiers available for the current selection as labelled lines without adding raw-ID noise to ordinary UI |

### 1.10 Diagnostics, settings, model configuration, and reference views

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Connection & Runtime diagnostics drawer | Implemented | `UtilityDrawers.DiagnosticsDrawer` |
| Capability/governance health summaries | Implemented | `capabilityFromBootstrap`, diagnostics drawer |
| Settings page | Implemented | `SettingsPage` |
| Task-oriented Settings hierarchy | Implemented | Ordinary Settings exposes only Connection, Live updates, Models, Developer Mode, and Troubleshooting as unframed sections; SDK/provider/filesystem implementation details render only after the Developer Mode switch is enabled |
| Control Plane profile settings | Implemented | `SettingsPage` |
| Secure token status | Implemented | `SettingsPage`, Electron diagnostics |
| Developer Mode toggle and persistence | Implemented | `ui-store`, `TopCommandBar`, `SettingsPage` |
| Model selector | Implemented | `ModelSelectorPopover` |
| Server Model Catalog and Connection merge | Implemented | `WaggleRuntimeProvider`, `ui-store`, `model-provider-catalog`; live Control Plane loads Catalog/Connections in parallel after connection, preserves duplicate-provider Connection rows, and marks Catalog rows discovery-only |
| Model discovery compatibility/recovery | Implemented | Model APIs returning `404` preserve Control Plane Default and Device Providers; loading/error/stale states keep selector geometry stable and expose Retry without deleting device configuration |
| Server Connection run authority | Implemented | `createRunModelRequest`; Connection selection emits only `connectionId`, `modelId`, and `settings`, while device requests retain explicit adapter and ephemeral/env credential mapping |
| Server Connection management | Implemented | `ServerModelConnectionDialog`, `SettingsPage`; compatible live servers expose Catalog/custom create, same-ID edit, active/disabled status changes, system/project scope, and env/secret/credentialless references without any raw-key field |
| Model provider settings dialog | Implemented | `ConnectModelProviderDialog` |
| Device Z.ai endpoint presets | Implemented | `ConnectModelProviderDialog`; GLM-5.2 defaults to Coding Plan, Standard API remains an explicit independent choice, manual URL edits become Custom, and no endpoint falls back to the other |
| Env ref credential mode | Implemented | `saveModelProvider`, `{env:...}` |
| Local API key credential mode | Implemented | Waggle auth fallback, `{waggle_auth:...}` |
| Run-scoped inline model credential with `persist=false` | Implemented | `runtime-store.createWorkbenchRun` |
| Raw key not written to Waggle config / renderer localStorage | Implemented | Electron store guard, smoke/harness tests |
| Product integration reference content | Implemented | A compact business-confirmation boundary appears only in Developer Mode advanced runtime details |
| Theme setting | Guarded | Dark-only P0; no theme switch |
| Sidecar lifecycle | Guarded | No lifecycle controls are exposed; Developer Mode reports the local sidecar as unavailable |
| Event mode preference setting | Implemented | Settings exposes a two-option segmented control: Automatic prefers SSE and recovers with ordered polling, while Polling only skips SSE for restrictive networks; the non-sensitive preference persists locally and recreates the active SDK client without changing sequence semantics. The deployed live gate proves the exact new Run uses ordered replay and opens zero SSE requests without relying on a hidden technical label |
| Local folder permission prompt detail | Implemented | Start presents the selected-folder read boundary and staged-edit review behavior in plain language; Electron opens a purpose-labelled native directory picker, so folder selection is the authorization without an extra blocking modal |
| Diagnostics export | Implemented | Connection & Runtime exposes a bounded, recursively redacted JSON report through Copy diagnostics; Electron Harness parses the clipboard payload and proves nested token/Bearer values are removed |

### 1.11 Electron and renderer safety boundaries

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Preload typed bridge | Implemented | `src/electron/shared/desktop-api.ts`, `src/electron/preload/index.ts` |
| Renderer uses SDK HTTP/SSE boundary | Implemented | runtime store/client and renderer-boundary smoke |
| Renderer does not import fs/path/child_process | Implemented | renderer-boundary smoke |
| Renderer does not import Waggle core/runtime/database/tool-provider modules | Implemented | renderer-boundary smoke |
| Electron file dialogs | Implemented | `dialog.openDirectory`, `dialog.saveFile` |
| Safe server token storage | Implemented | `secureToken` API |
| Waggle model config/auth bridge | Implemented | `waggleConfig` API |
| Notification/shell bridge | Implemented | Background approval and terminal transitions use a typed Main/Preload bridge with capability detection, main-window focus suppression, generic-by-default content, bounded dedupe, and click-to-focus activation that revalidates current Project access before exact-Run navigation |
| Active-task exit bridge | Implemented | Renderer reports only a bounded count of known active tasks; Main owns the native close decision, prevents duplicate confirmation, and requires an explicit one-shot exit response without issuing Run cancellation |

## 2. Existing automated coverage

The executable source of truth for this mapping is `scripts/tests/smoke/frontend-feature-matrix.test.ts`. Run it directly with:

```bash
npm run test:frontend:matrix
```

| Layer | Command / file | Coverage summary |
| --- | --- | --- |
| Static smoke | `npm test` / `scripts/tests/desktop-smoke.ts` | Dispatches focused smoke modules for docs/build, runtime, workbench shell, run composer, inspector/model surfaces, navigation/gateway, renderer boundaries. |
| Runtime/control-plane smoke | `scripts/tests/smoke/runtime-control-plane.test.ts` | Typeless project creation, session-first run creation, model credential request shape, default URL, SDK-only runtime contracts. |
| Workbench shell smoke | `scripts/tests/smoke/workbench-shell.test.ts` | Sidebar tabs, sessions/files/changes, session actions, route guard, top bar behavior. |
| Run/composer smoke | `scripts/tests/smoke/run-composer.test.ts` | Message delta aggregation, tool failure visibility, composer errors, offline/model-connection guards, stop behavior. |
| Inspector/model smoke | `scripts/tests/smoke/inspector-and-model-surfaces.test.ts` | Inspector tabs, Developer Mode surfaces, audit bundle export seam, model provider UI, agent/model selectors. |
| Navigation/gateway smoke | `scripts/tests/smoke/navigation-and-gateway.test.ts` | Start route, last selection redirect, gateway connection/project controls, no run-centric URL. |
| Renderer boundary smoke | `scripts/tests/smoke/renderer-boundaries.test.ts` | No renderer core/runtime/fs imports and no token/API-key localStorage writes in checked files. |
| Desktop harness | `npm run test:desktop:harness` / `scripts/desktop-harness-smoke.mjs` | Builds Electron, runs mock Control Plane, drives real renderer via CDP through project open, task submit, SSE deltas, approval, changes, Developer Mode, diagnostics, settings, model credential injection, and failed connection recovery. |
| Desktop performance gate | `npm run test:desktop:performance` / `scripts/tests/desktop-performance.mjs` | Starts isolated production Electron instances against a live Control Plane and gates cold readiness, automatic Session restoration, process-tree memory, and renderer heap with privacy-safe aggregate reports. |
| Desktop attention recovery gate | `npm run test:desktop:attention-recovery` / `scripts/tests/desktop-attention-recovery.mjs` | Starts production Electron twice with one isolated persistent Profile. The first launch establishes the server cursor, Desktop closes, the Control Plane publishes a cross-Project terminal item, and the second launch must recover one generic task update, advance the cursor, expose an actionable drawer, navigate to the exact public route, issue no Run cancellation, and retain only privacy-safe evidence. |
| Live Control Plane attention recovery gate | `npm run test:desktop:live-attention-recovery` / `scripts/tests/desktop-live-attention-recovery.mjs` | Creates separate baseline and task Projects on the deployed Control Plane, waits until the first production Desktop has paged to the actual feed high-water mark, closes it, creates and executes a real persistent Session/Run while no Desktop is present, then restarts the same Profile. The target generic terminal outcome must be recovered and open its public route without exposing IDs; unrelated outcomes may coexist on a shared deployment and are neither opened nor dismissed. The gate archives its Projects before reporting success and records no raw IDs. Use `npm run test:desktop:live-attention-recovery:success` for the release-strength variant that additionally requires the real model Run to succeed; its report preserves only the public bounded `code/category/retryable/upstreamStatus/providerCode` classification when the provider fails. |
| Live UI smoke | `node scripts/tests/live-ui-send.mjs` | Requires live Control Plane; selects a Project through its semantic action, validates immediate send feedback, allows a bounded 60-second Run-creation acknowledgement, and validates real UI send/SSE deltas. Set `WAGGLE_DESKTOP_LIVE_EVENT_PREFERENCE=polling` to require exact-Run replay traffic and zero SSE traffic from redacted CDP network evidence. Set `WAGGLE_DESKTOP_LIVE_REQUIRE_REALTIME_UI=1` with a sufficiently long response to require at least two distinct visible Thinking/Answer snapshots before the durable assistant message exists. Real failed/cancelled/expired terminal state and visible UI error take precedence over a generic snapshot-count failure. Add `WAGGLE_DESKTOP_LIVE_REQUIRE_TOOL_PROGRESS_UI=1` with a deliberately slow safe tool to require a visible running ToolCall before completion. |

### 2.1 Feature-to-test-code traceability

| Feature group | Test case IDs | Executable command | Test code |
| --- | --- | --- | --- |
| Startup, connection, routing | FE-CON-01..FE-CON-05 | `npm run test:frontend:user-flows`; `npm test` guard | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/navigation-and-gateway.test.ts`; `scripts/tests/smoke/runtime-control-plane.test.ts` |
| Project lifecycle | FE-PRJ-01..FE-PRJ-06 | `npm run test:frontend:user-flows`; `npm run test:desktop:project-picker`; live local-filesystem boundary gate | `scripts/desktop-harness-smoke.mjs`; `tests/ui/waggle-desktop.cases.json`; `scripts/tests/smoke/runtime-control-plane.test.ts`; `scripts/tests/smoke/navigation-and-gateway.test.ts`; `scripts/tests/live-ui-send.mjs` |
| Project capability refresh | FE-CAP-01 | `npm run test:desktop:harness`; `npm test` guard | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/workbench-shell.test.ts`; `scripts/tests/smoke/runtime-control-plane.test.ts` |
| Session lifecycle | FE-SES-01..FE-SES-21 | `npm run test:frontend:user-flows`; `npm run test:desktop:ui-cases`; `npm test` guard; live UI shell gate | `scripts/desktop-harness-smoke.mjs`; `tests/ui/waggle-desktop.cases.json`; `scripts/tests/smoke/run-watch-registry.test.ts`; `scripts/tests/smoke/background-session-tracking.test.ts`; `scripts/tests/smoke/active-task-snapshot.test.ts`; `scripts/tests/smoke/workbench-shell.test.ts`; `scripts/tests/smoke/runtime-control-plane.test.ts`; `scripts/tests/live-ui-send.mjs` |
| Composer, AgentPackage, model, run creation | FE-RUN-01..FE-RUN-16 | `npm run test:frontend:user-flows`; `npm test` guard | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/run-composer.test.ts`; `scripts/tests/smoke/runtime-control-plane.test.ts`; `scripts/tests/smoke/inspector-and-model-surfaces.test.ts` |
| Streaming chat and errors | FE-CHAT-01..FE-CHAT-15 | `npm run test:frontend:user-flows`; live/manual for backend error variants | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/run-composer.test.ts`; `scripts/tests/smoke/runtime-control-plane.test.ts`; `scripts/tests/live-ui-send.mjs` |
| Approvals, pending actions, attention, notifications | FE-APP-01..FE-APP-07; FE-ATTN-01..FE-ATTN-04; FE-NOTIFY-01..FE-NOTIFY-02 | `npm run test:frontend:user-flows`; `npm run test:desktop:attention-recovery`; `npm run test:desktop:live-attention-recovery`; `npm test` cursor/access/notification-activation guards; live/manual for real shell and file-change approval | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/desktop-attention-recovery.mjs`; `scripts/tests/desktop-live-attention-recovery.mjs`; `scripts/tests/smoke/attention-feed.test.ts`; `scripts/tests/smoke/task-notifications.test.ts`; `scripts/tests/smoke/run-composer.test.ts`; `scripts/tests/smoke/inspector-and-model-surfaces.test.ts` |
| Files, changes, diff review | FE-FILE-01..FE-FILE-05; FE-CHG-01..FE-CHG-04 | `npm run test:frontend:user-flows`; manual/live for real file content/diff | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/workbench-shell.test.ts`; `scripts/tests/smoke/runtime-control-plane.test.ts`; `scripts/tests/smoke/inspector-and-model-surfaces.test.ts` |
| Artifact Center | FE-ART-01..FE-ART-03 | `npm run test:desktop:harness`; `npm test` range/security/provenance/store guards; read-only live Control Plane check; manual native save-dialog boundary | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/artifact-content.test.ts`; `scripts/tests/smoke/artifact-provenance.test.ts`; `scripts/tests/smoke/artifact-download-store.test.ts`; `scripts/tests/smoke/workbench-shell.test.ts`; `scripts/tests/smoke/build-and-packaging.test.ts` |
| Inspector, product task history, Developer Mode, evidence | FE-EVID-01; FE-DEV-01..FE-DEV-07 | `npm run test:frontend:user-flows`; `npm test` guard | `src/app/layout/inspector-view-model.ts`; `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/inspector-and-model-surfaces.test.ts`; `scripts/tests/smoke/workbench-shell.test.ts` |
| Diagnostics, settings, model config, reference | FE-SET-01..FE-SET-11 | `npm run test:frontend:user-flows`; `npm run test:desktop:settings`; manual Electron for provider save variants | `scripts/desktop-harness-smoke.mjs`; `tests/ui/waggle-desktop.cases.json`; `scripts/tests/smoke/inspector-and-model-surfaces.test.ts`; `scripts/tests/smoke/runtime-control-plane.test.ts` |
| Desktop lifecycle | FE-LIFE-01 | `npm run test:desktop:harness`; `npm test` guard | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/active-task-exit.test.ts`; `scripts/tests/smoke/build-and-packaging.test.ts` |
| Renderer/Electron/security boundaries | FE-SEC-01..FE-SEC-08 | `npm run test:frontend:user-flows`; `npm test` guard | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/renderer-boundaries.test.ts`; `scripts/tests/smoke/runtime-control-plane.test.ts` |
| Visual, accessibility, performance obligations | FE-VIS-01..FE-VIS-07; FE-A11Y-01..FE-A11Y-07; FE-PERF-01..FE-PERF-06 | `npm run test:frontend:matrix`; `npm run test:bundle`; `npm run test:desktop:performance`; `npm run test:desktop:harness`; manual/load QA | `scripts/tests/smoke/frontend-feature-matrix.test.ts`; `scripts/tests/bundle-budget.mjs`; `scripts/tests/desktop-performance.mjs`; `scripts/desktop-harness-smoke.mjs`; this document |

## 3. Frontend test-case design

### 3.1 Startup, connection, and routing

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-CON-01 | First launch without valid server profile | Harness or manual | Start window appears; connect panel visible; project actions disabled; diagnostics available. |
| FE-CON-02 | Save valid Control Plane URL and optional token | Harness/live | Connection becomes connected; URL is reused; token is not in renderer localStorage. |
| FE-CON-03 | Invalid server URL, expired token, or unreachable Control Plane | Harness + manual | Harness injects a real 401 bootstrap response: one accessible alert exposes the backend status/code, the current URL remains editable, Retry/Diagnostics remain available, and the UI never enters a fake connected state. The same dialog can retry successfully. Manual coverage retains the unreachable-host variant. |
| FE-CON-04 | Last Project and Session restore | Smoke + harness | `/` redirects to last valid session; archived/missing session falls back to Workbench or Start. |
| FE-CON-05 | Workbench route recovery while offline/fixture/non-SDK project | Smoke + harness/manual | The Project/Session deep link is preserved; a truthful recovery state offers Retry connection or Refresh projects, and only an explicit user action returns to Start. No fixture project is treated as live. |

### 3.2 Project and Session lifecycle

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-PRJ-01 | Create managed workspace Project | Harness/live | Request uses `templateId=desktop-default`, `managed_workspace` filesystem config, and typeless project semantics. |
| FE-PRJ-02 | Open local folder Project | Smoke + harness + manual Electron + live | Start exposes one purpose-labelled `Open Local Folder` action without permanent architecture copy. Windows path normalization is case/slash tolerant; selecting an already-bound folder returns the newest matching Project without another create request. A new Project uses `process_local` with `desktop_local` placement and opens when the folder is visible to the Control Plane/sidecar, otherwise a clear mount/sidecar error is shown. |
| FE-PRJ-03 | Search and archive Project | Harness/manual | Connected Start hides the redundant connection/default-agent panels; Project search filters and clears with Esc; Archive is an independent control, opens a confirmation with Cancel focused, sends no request when cancelled, removes the Project after confirmation, and surfaces backend errors. Project Settings provides the same safe archive flow. |
| FE-PRJ-04 | Safe Project workspace summaries without N+1 fanout | Live CDP Network + visual | Reload sends one `GET /waggle/v1/projects` and zero `/projects/{id}/filesystem` requests; local paths and managed/Product labels render from `workspaceSummary`; duplicate identities remain distinguishable; Product rows expose no host path. Execute `npm run test:desktop:project-picker`. |
| FE-PRJ-05 | Progressive disclosure for large Project collections | Live CDP interaction + visual | The picker renders ten recent rows by default with an explicit `10 of N` count; the disclosure control publishes `aria-expanded`, expands and collapses the complete collection, retains a usable target, and full-collection search still finds Projects outside the recent subset. Execute `npm run test:desktop:project-picker`. |
| FE-PRJ-06 | Explain an inaccessible physical local folder | Smoke + live UI | If a Docker Control Plane returns `HOST_PATH_NOT_ACCESSIBLE_FROM_CONTAINER` in the SDK error response body, Desktop preserves the real boundary and explains local sidecar or explicit mount recovery instead of showing a generic 500. |
| FE-SES-01 | Start Session draft from sidebar | Harness/live | Explicit `?draft=1` route opens without creating an empty persistent Session. |
| FE-SES-02 | Start Session draft from top bar | Harness/live | New Session opens one clean draft composer; the first submitted task creates the persistent Session. |
| FE-SES-03 | Rename Session | Production CDP + harness + live UI gate | The modal selects the current title, unchanged/empty titles cannot submit, Esc restores the originating action, and the real Desktop applies a unique title through the UI. Both Session navigation surfaces retain it after renderer reload; the gate then restores the original title and reloads again. Production case `FE-SES-03` covers interaction/visual behavior. Live Run `run_ea0363c6-40bf-4eff-8b3c-4f49a0128a0e` passed persistence with `WAGGLE_DESKTOP_LIVE_NEW_SESSION=1` and `WAGGLE_DESKTOP_LIVE_VERIFY_SESSION_RENAME=1`. |
| FE-SES-04 | Archive Session | Production CDP + harness + live UI gate | Production case `FE-SES-04` proves Cancel is the initial safe focus, the effect is explained, dismissal sends zero archive requests, and focus returns to the trigger. Successful verification is restricted to a newly created acceptance Session: archive through Desktop UI, remove it from the route and active navigation, exclude it from the default Session API list, retain it as `status=archived` with `includeArchived=true`, and keep it absent after renderer reload. Live Run `run_1ddc6903-54f5-4823-a324-2b952bc408f4` passed with `sessionArchiveVerified=true`. |
| FE-SES-05 | Deep-link and reload Session recovery | Harness/live | Route Session remains the selected Session after reload, including when `runId` points at an older Run; every follow-up Run writes its `runId` and optimistic user message into recoverable route state; late `sessions.messages()` responses from a previously selected Session cannot overwrite the current Conversation. |
| FE-SES-06 | Missing Session title fallback | Smoke/live | Explicit title wins; otherwise the first user message produces a bounded, stable title instead of repeated `Untitled Session` labels. |
| FE-SES-07 | Session and latest Run status consistency | Smoke + harness | Session rows derive restored state from the latest Run and follow SSE state during execution, so `Working`, action-required, `Done`, `Failed`, and `Stopped` never contradict the active Run header. |
| FE-SES-08 | Governed Session action dialog | Smoke + harness | Rename and Archive use one Desktop dialog instead of native prompts; rename validates and selects the current title, archive defaults focus to Cancel, errors remain inline, and Esc/backdrop restore focus without submitting. |
| FE-SES-09 | Honest Session activity time | Smoke + live | Restored Sessions use the latest Run's persisted activity timestamp, while active Sessions follow the latest ordered SSE event timestamp; replaying an old Run never changes its row to `just now`. |
| FE-SES-10 | Group and search long Session history | Smoke + harness + live manual | Session history is grouped by Today, Yesterday, Previous 7 days, and Older; one scroll container keeps the current group heading sticky; search has an accessible name; Escape and the clear icon reset it; full truncated titles remain available on hover; and offscreen rows use stable intrinsic sizing. Live acceptance covered 70 Sessions across Today and Older. |
| FE-SES-11 | Keep Session history scoped during rapid Project switches | Smoke + live UI | Switching Projects immediately clears the prior Project's rows; only the newest `listSessions` request may populate the sidebar, so a slow older response cannot leak another Project's Session history or redirect a new task into the wrong context. The shell live gate selects a Direct local-folder Project explicitly instead of relying on a historical Product Project. |
| FE-SES-12 | Start a clean Session without empty history | Live CDP interaction + visual | New Session navigates immediately to an explicit `?draft=1` route, labels the breadcrumb and empty state `New Session`, and makes no Session POST. The empty Composer keeps initial focus through Command Palette close and route mounting by restoring it only while focus is otherwise unowned. Suggested tasks fill an editable draft, return focus/caret to the Composer, disappear while editing, return when cleared, and make no Session or Run POST; persistence begins only with explicit submission. Execute `npm run test:desktop:ui-cases`. |
| FE-SES-13 | Keep selected Session and central header status consistent | Smoke + live CDP interaction + visual | Both surfaces use the same Session status projection. A terminal Session remains `Done`, `Failed`, or `Stopped` after reload instead of falling back to `Ready`; active and approval states remain aligned. Execute `npm run test:desktop:ui-cases -- --case FE-SES-13`. |
| FE-SES-14 | Coalesce Session restore and preserve terminal truth | Smoke + live CDP network/stability sampling + visual | SDK 0.8.13 authoritative `latestRunSummary` lets concurrent Workbench consumers reuse one Project Session refresh with zero per-Session Runs fanout. A known terminal Session remains terminal throughout sequence-zero historical replay and never exposes a false Stop/Approve affordance. Live 70-Session acceptance passed. |
| FE-SES-15 | Keep background Session Runs independently live | Behavioral smoke + Electron Harness + visual | Run transport state is keyed by `runId`; two concurrent watchers retain independent cursors and terminal states. While the user remains in one Session, a second Session moves from Running to Done through its own public RunEvent stream without stealing route, selection, or Composer focus. Visual evidence: `.local/desktop-harness-artifacts/fe-ses-15-background-run-complete.png`. |
| FE-SES-16 | Resume a Run across repeated foreground/background ownership changes | Accelerated behavioral soak + production Harness regression | Event cursors are independent from transient transport presentation and advance monotonically from both foreground and background consumers. Fifty watcher replacement cycles request sequences `0..49`, never exceed one active stream for the Run, and abort/release all 50 replaced streams; the existing production two-Run Harness and resource gate remain green. |
| FE-SES-17 | Keep a visited active Run live after switching Projects | State-boundary smoke + production Electron Harness + visual | When the user leaves a Project, Desktop retains only its bounded active Session summaries and transfers each public RunEvent cursor from the foreground consumer to the background registry. It does not scan every Project or retain message history. The Harness opens a Run in a second Project, switches back to the original task, requires a second stream to resume without a cancel, surfaces the completion in Task activity without stealing route/focus, and revalidates the target Project exactly once before opening it. The 24-task process limit is never silent: Status Bar and Task activity explain that older tasks fall back to authoritative approval/terminal discovery. Visual evidence: `.local/desktop-harness-artifacts/fe-ses-17-cross-project-run-complete.png`. This same-process fallback is complemented by FE-SES-18 on servers advertising the public Active Task Snapshot capability. |
| FE-SES-18 | Recover server-owned active tasks after Desktop restart | SDK 0.8.18 contract + stable pagination smoke + production Electron Harness + live Control Plane | After bootstrap advertises `activeTaskSnapshot`, Desktop consumes one bounded `activeTasks.pages({ limit: 50 })` sequence, validates stable `snapshotAt`, rejects duplicate Runs/invalid sequences, enumerates every page, then applies the explicit 24-watcher device budget. Each retained Run starts an independent public Event watcher after the server-owned `eventSequence`; no prompt/title/history is fetched or persisted. Snapshot-restored watchers use 5-second ordered polling so 11–24 persistent SSE requests cannot starve foreground APIs; the selected Run and recently visited background Runs retain realtime SSE. The Harness restores two cross-Project Runs after a full renderer restart, proves zero Project Session N+1 and zero execute/cancel, and shows the native exit guard reporting two active tasks without IDs. Snapshot failure is visible in Status Bar and Task activity. A deployed `limit=1` proof returned 11 unique queued Runs across 11 stable pages; after the transport split, both ordinary and strict successful-model close/reopen gates passed. SDK 0.8.18 supplies typed task capabilities, so no local capability-map cast remains. Visual evidence: `.local/desktop-harness-artifacts/fe-ses-18-restart-active-task-recovery.png`. |
| FE-SES-19 | Keep Composer choices independent per Session | Pure state/store smoke + production Electron Harness + visual | Session A selects a distinct AgentPackage, governed server Connection/model, and High reasoning; Session B retains inherited defaults and can independently select another model/Low reasoning. Switching back and a full Renderer reload restore both exact triples without changing the foreground Run route or leaking into Attention. Storage is authority/project/session scoped, contains only non-secret IDs/enums, is capped at 100 Sessions, and rejects malformed entries. Provider configuration updates the new-Session default intentionally, while first-run live startup remains Control Plane Default. Confirmation refreshes have a separate bounded request budget. Visual evidence: `.local/desktop-harness-artifacts/fe-ses-19-session-composer-preferences.png`. |
| FE-SES-20 | Keep unsent drafts independent and recoverable per Session | Production Electron Harness + encrypted-store inspection + visual | Session A and B retain different unsent drafts through switching and a full Renderer reload. Electron renderer storage contains neither draft; the Main-process store contains only SHA-256 scope keys and `safeStorage` ciphertext, never raw authority, entity IDs, or text, and retains at most 100 entries. Accepted submission clears the matching draft; transient failure preserves it. If secure persistence is unavailable, the Composer warns instead of promising recovery. Visual evidence: `.local/desktop-harness-artifacts/fe-ses-20-session-draft-recovery.png`. |
| FE-SES-21 | Prioritize Sessions that need attention | Production Electron Harness + renderer reload + visual | Sessions with pending approval or an unread terminal outcome move into one `Needs attention` group ahead of time-based history. Concise `Review` / `New result` badges, status text, and accessible labels distinguish the reason without exposing Run IDs. Opening the row immediately persists the existing bounded read marker, preserves exact Session routing, removes only that outcome, and renderer reload does not resurrect it. The top Session switcher uses the same projection and ordering rather than a second state source. Visual evidence: `.local/desktop-harness-artifacts/fe-ses-21-session-attention.png`. |
| FE-SES-22 | Manage recovered active tasks from one global control center | Active-task projection smoke + production Electron Harness + renderer restart + visual | Status Bar exposes Task activity when work is running even if no new outcome exists, and distinguishes active count from updates. The drawer deduplicates foreground and snapshot-restored Runs, groups `In progress` separately from `Updates & review`, and includes recovered `waiting_confirmation` tasks instead of losing them outside the foreground Project. Snapshot recovery performs zero Project Session fanout and never executes or cancels; explicit `Open task` first performs exactly one authoritative Project access check, then loads the target Project Sessions once and navigates to the exact Run. Ordinary UI contains no Run/Session IDs, Project context and Control Plane ownership remain readable, the action is at least 32 px high, and the drawer has no horizontal overflow. Visual evidence: `.local/desktop-harness-artifacts/fe-ses-22-active-task-control-center.png`. |
| FE-SES-23 | Explain long-task activity freshness without inventing failure | Activity projection smoke + production Electron Harness + renderer restart + privacy + visual | Each active or review task shows a neutral relative `Last activity` derived from the persisted snapshot/event timestamp and refreshed locally every 15 seconds for display only. A reconnecting public transport is described as `Restoring updates`; healthy polling is not. The UI never converts elapsed client time into `stalled` or `timed out`, and never renders transport detail, last error, or internal IDs. Visual evidence: `.local/desktop-harness-artifacts/fe-ses-23-active-task-freshness.png`. |
| FE-SES-24 | Safely stop a recovered task from the global control center | Access-classifier smoke + production Electron Harness + renderer restart + keyboard + network causality + visual | A running card exposes a 32 px `Stop` action. It first opens an inline confirmation with focus on `Keep running`; Escape sends no request, closes only the confirmation, and restores focus to the remounted trigger. Confirming re-reads the exact Project, Run, and Session, requires a known cancellable Run state and matching ownership, then sends one `cancelledBy=desktop:user` request. 403/404/410, terminal/unknown status, or reference drift fail closed. A transient `503` preserves an in-place retry; same-tick double activation produces one request per explicit attempt. Success does not navigate or fabricate state and waits for the public `run.cancelled` Event to remove `In progress`. Ordinary feedback contains no internal ID or raw response body. Visual evidence: `.local/desktop-harness-artifacts/fe-ses-24-global-task-stop-confirmation.png`. |

### 3.2.1 Project data and capability refresh

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-CAP-01 | Refresh Project data and runtime capabilities without losing usable state | Store/source smoke + production Electron Harness + visual | One Workbench refresh reloads Sessions first, then Project files/changes, AgentPackages, and the server Model Catalog/Connections. Repeated clicks coalesce behind one in-flight operation; the control exposes disabled, busy, and spinning states. Success and real server failure are announced without changing the exact Session/Run route or discarding the current draft. A transient Session-list `503` retains the last usable rows and offers Diagnostics; recovery clears the stale error. A server Session without `latestRunSummary` cannot overwrite a newer event-stream approval/terminal projection with false `Ready`. Outputs coalesces an immediate tab load plus refresh into one bounded SDK request and retains its own in-place error/retry feedback. Visual evidence: `.local/desktop-harness-artifacts/fe-cap-01-capability-refresh-recovery.png`. This is manual refresh only; it does not claim versioned Skill/Tool/AgentPackage capability revisions or hot reload. |

### 3.3 Composer, model/agent selection, and run creation

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-RUN-01 | Start new task from Empty Workbench | Harness + live | The click is acknowledged immediately with a bounded `Starting` state before credential IPC or the create response; the renderer yields one browser task after publishing feedback, then creates a session-scoped Run. Session refresh cannot override the explicit optimistic navigation state, and the lazy Conversation fallback preserves the submitted task. Existing Sessions place the user message into the timeline as `Sending…`, bind it to the real Run on success, and restore the draft plus real error on failure. The live report measures actual click-to-feedback latency in the renderer. |
| FE-RUN-02 | Send follow-up in existing Session | Harness/live | New user message appends; assistant pending state appears; route does not switch to run-centric URL. |
| FE-RUN-03 | Enter vs Shift+Enter composer behavior | Electron Harness + manual OS IME | Harness proves Shift+Enter does not submit and Enter selects a command after composition. While Chromium reports `isComposing` or the Windows IME compatibility code `229`, Arrow/Enter cannot move, execute, or dismiss Waggle suggestions and cannot create a Run. Esc dismisses suggestions only for the current edit value, and command-name prefixes outrank description matches. Manual release QA retains one native OS IME/newline check. |
| FE-RUN-04 | Stop active run | Harness + live | An Escape consumed by a Composer menu does not cancel. Harness injects a cancel 500, proves rapid Escape/click attempts are deduplicated, preserves the draft, keeps Stop available, and exposes the real error plus “task may still be running” impact. A single retry clears the error. Live acceptance confirms the terminal event. |
| FE-RUN-05 | AgentPackage selection | Smoke/manual | Runnable packages are selectable; non-runnable packages are disabled; selected package is sent in run request. |
| FE-RUN-06 | Reasoning effort selection | Smoke/manual | Auto omits explicit setting; low/medium/high map to run model settings. |
| FE-RUN-07 | Missing model credential | Smoke + harness | Harness reloads the production renderer with a configured default model whose `{waggle_auth:...}` entry is absent. Sending makes no Run request, preserves the draft, renders one accessible recovery alert, opens model provider settings with focus inside, and Esc restores the Composer recovery trigger. |
| FE-RUN-08 | Env-ref model credential | Harness/manual | Run request carries `credential.type=env_ref`; no raw key in metadata. |
| FE-RUN-09 | Local API key model credential | Harness | Config stores `{waggle_auth:provider}`; auth fallback stores raw key; run request uses `inline_api_key`, `persist=false`. |
| FE-RUN-10 | Composer slash command | Smoke + harness | Typing `/` opens contextual commands above the Composer; arrows select, Enter/Tab executes locally, Escape closes, and no command text is sent to the Agent. |
| FE-RUN-11 | Governed `@` file reference | Smoke + harness | Typing `@` searches only the active Project file view; keyboard selection inserts a relative path; known references are sent structurally without file content or host paths. |
| FE-RUN-12 | Composer selector operation | Smoke + harness | Agent and Reasoning listboxes expose active/selected state, open above Composer, support arrows/Home/End/Enter/Esc, and restore focus; searchable Model picker focuses search, supports result navigation, gives a recoverable empty state, closes on Esc/outside pointer, and does not leave a hidden picker behind Provider/Settings dialogs. |
| FE-RUN-13 | Single active Run and draft-safe Enter | Smoke + harness | A Session reports `running`/approval immediately after Run creation, before the first SSE event; Enter during an active Run preserves the draft and creates no concurrent Run or implicit cancellation, while the explicit Stop button and unhandled Esc remain the only cancellation controls. |
| FE-RUN-14 | Structured model failure recovery | Smoke component projection + Electron Harness + live SDK/Control Plane + CDP/visual | Quota/authentication/rate-limit/connection/timeout/invalid-response/adapter categories map to explicit recovery guidance. Retry appears only when the public `retryable` field is `true`; the production Electron Harness double-activates Retry, proves one Session Run reuses the exact failed task, keeps the unrelated Composer draft unchanged through completion, and bounds auxiliary confirmation reconciliation without request fanout. Quota exposes Model settings and Diagnostics, keeps public technical fields Developer-only, and provides a focused Settings destination plus Back-to-task path. |
| FE-RUN-15 | Recover from a model output limit without blind retry | SDK 0.8.20 type/mapper smoke + production Electron Harness + network causality + focus + visual | `model_output_limit_reached/output_limit/retryable=false` renders `Response limit reached`, states that the partial response was not accepted as finished work, and never exposes Retry. `Revise task` is a 32 px action that preserves a newer unsent draft, restores the original task only when the Composer is empty, and focuses the textarea. Same-frame input/click behavior reads the current controlled input value; neither path creates, executes, or cancels a Run. Visual evidence: `.local/desktop-harness-artifacts/fe-run-15-output-limit-recovery.png`. |
| FE-RUN-16 | Recover when a selected server model becomes unavailable | Structured SDK error smoke + production Electron Harness + network causality + keyboard/focus + privacy + visual | Only `409 run_model_policy_denied` with an allowlisted reason (`model_connection_not_found`, `model_connection_disabled`, `model_connection_scope_denied`, or `model_not_available_on_connection`) enters this recovery. New-task and follow-up Composers retain the exact draft, refresh Catalog and Connections once, keep the stale choice visible instead of silently falling back, block resubmission, and focus a 32 px `Choose model` action. The picker marks the stale option unavailable and clears the notice only after an explicit active selection. Server message, connection ID, and private details stay out of ordinary UI; SDK transport retries retain one idempotency key and selection recovery creates no additional Run. Visual evidence: `.local/desktop-harness-artifacts/fe-run-16-stale-model-recovery.png`. |

### 3.4 Streaming, chat, and errors

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-CHAT-01 | Assistant `message.delta` stream | Smoke + harness + live | Text deltas concatenate once; repeated full partial content is not duplicated. Live Run `run_57743c6c-f534-4872-af2c-665a22c40c6e` delivered three text deltas and rendered the user message, thinking, `Read file`, and final Markdown answer through SSE. |
| FE-CHAT-02 | Thinking timeline content | Smoke + harness | Public thinking deltas appear immediately as a low-noise segment before the answer; raw event payload remains Developer-only. |
| FE-CHAT-03 | Persisted Session messages | Smoke + harness + live | Reload or re-open Session shows prior user/assistant messages. A completed Run still shows its durable assistant message when historical SSE events are absent; live assistant events replace only the matching Run message. |
| FE-CHAT-04 | Markdown, tables, and code block rendering | Smoke + harness | GFM inline code, emphasis, lists, links, fenced code, and tables render semantically. Wide tables stay inside a named, keyboard-focusable local scroll region and cannot create Workbench-level horizontal overflow. Raw HTML is not executed. |
| FE-CHAT-05 | Tool activities collapsed by default | Harness/live | Every tool starts as a compact row, including denied, failed, and approval-bound calls; failure reason remains visible in a bounded summary, internal status values are humanized, and input/output mount only after explicit expansion. |
| FE-CHAT-06 | Tool failure transparency | Smoke/live | `tool.call.failed`, schema errors, and `run_workspace_view_required` remain visible even if the Agent recovers and the Run succeeds. Active phase follows the latest canonical activity instead of remaining stuck on an old failure; a successful Run stays `Done` with a concise tool-failure count, while the tool segment retains the actual failure. WCP-FE-015 live acceptance proves spawn failure and non-zero exit render canonical failed segments, while exit zero with stderr remains succeeded without any client-side stderr heuristic. |
| FE-CHAT-07 | Run setup 500/401 | Smoke + harness + live | Harness injects a retryable 500 during a new task: one accessible alert shows the real backend error, reason, impact, and Diagnostics action; the draft remains intact, no fake Conversation appears, Diagnostics traps/restores focus, and transport retries retain one idempotency key. Live acceptance covers real provider/credential variants. |
| FE-CHAT-08 | Stream failure after run starts | Smoke/live | Chat shows live-update failure; does not replace with fake assistant success. |
| FE-CHAT-09 | Replay-first stream recovery | Harness + live | Ordered HTTP replay restores completed history before transport subscription. Active Runs then continue over SSE from the last applied sequence; interruption falls back to ordered polling without duplication or timeline loss. |
| FE-CHAT-10 | Completed code block copy | Smoke + harness | Stable Markdown code blocks expose a keyboard-reachable icon action that copies exact code and reports copied/failed state without adding noise while streaming. |
| FE-CHAT-11 | Reading-position preservation and jump to latest | Harness | Scrolling away pauses bottom tracking while new content grows; a low-noise keyboard-reachable arrow returns to the latest content and resumes automatic tracking. |
| FE-CHAT-12 | Visible realtime output before durable completion | Smoke + harness + live | SDK 0.8.9 slim `message.delta` events are reduced by `messagePartId`, `kind`, and `delta` with sparse sequences enabled. Live acceptance requires at least two distinct visible Thinking/Answer snapshots before the final Session assistant message exists; old cumulative/raw `message`, `assistantMessageEvent`, `partial`, tool arguments, and patch text are absent from public events. Live Run `run_fe7e840a-b775-49c5-afec-0cf3aab584b2` produced 11 text deltas and two pre-completion UI snapshots before succeeding. |
| FE-CHAT-13 | Governed shell input/output inspection | Smoke + harness + live | Normal UI uses only canonical RunEvents plus individual `ToolCallPublicView`/preview routes, never raw list/output fallbacks. A successful shell row exposes truthful status, command, bounded stdout/stderr, exit code, and truncation state. SDK 0.8.11 live Run `run_2b3bdece-e403-4bc3-a2bb-280a6ca7f3e8` passed exact stdout-to-assistant comparison, `exitCode=0`, 19 answer deltas, two pre-completion visible snapshots, and one exact compact-row command after replay; WCP-FE-010 and WCP-FE-011 are accepted. |
| FE-CHAT-14 | Realtime tool status before completion | Live CDP interaction + visual | A deliberately slow governed tool appears as a semantic `running` activity before approval/completion, then reaches its canonical terminal status and bounded output without waiting for the final assistant message. |
| FE-CHAT-15 | Bound reconnect storms and release stopped streams promptly | Runtime transport smoke + production Harness regression | Consecutive replay failures back off at 0.75/1.5/3/6/12/15-second bases with ±20% jitter and reset after recovery. Aborting a Run interrupts idle or retry delay within 200 ms and no later replay request fires. Existing interrupted-SSE ordered recovery remains green in the production Renderer. |

### 3.5 Approvals and pending actions

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-APP-01 | Workspace patch asks for approval | Harness | Inline approval card appears with human summary, affected file, Review diff, Approve, Deny. |
| FE-APP-02 | Review diff from approval | Harness + live | Inspector switches to Diff and loads the governed file snapshot. Live Run `run_7519a5e7-4c60-4b64-8c2d-0c475c4b091e` recovered a pathless confirmation through `diffId`, rendered `src/live.ts` before/after, and kept approval disabled until `runs.diffFile` succeeded. |
| FE-APP-03 | Approve once | Harness + live | Confirmation decision endpoint receives approve exactly once; pending action resolves and the same Run resumes. Live Run `run_7519a5e7-4c60-4b64-8c2d-0c475c4b091e` applied the reviewed snapshot, streamed post-approval thinking/tool/final events, and remained resolved after reload. |
| FE-APP-04 | Deny and resolved confirmation history | Harness + live | Decision endpoint receives deny exactly once; pending action clears, the tool reaches `denied`, and the command does not execute. Live Run `run_4c42b1ac-4542-44dc-b65d-535e7d5493c5` denied confirmation `confirmation_4ff75cc47482354a`, replaced actions with `Permission denied`, reached `succeeded`, and remained resolved after full reload. |
| FE-APP-05 | Task activity approval drawer | Harness | The unified drawer lists pending confirmations without raw run/boundary identifiers in normal mode, traps/restores focus, keeps diff-required approval disabled until the governed diff is reviewable, and then unlocks the same action while preserving Deny. |
| FE-APP-06 | Fixture approval guard | Smoke/manual | Demo approval cannot submit to live API; disabled actions include an explicit explanation instead of silently doing nothing. |
| FE-APP-07 | Duplicate approval click and retry | Harness | Rapid repeated click produces one request, all approval surfaces show submitting/disabled state, transient failure is visible, and one retry succeeds. |
| FE-ATTN-01 | Recover and open task outcomes from one attention queue | Production Electron Harness + screenshot | One lazy task-level drawer combines a foreground approval with a background completion, persists the unread outcome across reload, restores focus on Escape, hides internal IDs in ordinary mode, opens the exact Session/Run, preserves browser-history return, and keeps the read outcome deduplicated after event replay. Its route/reload confirmation refreshes have an independent request-fanout budget. |
| FE-ATTN-02 | Resume server-owned attention across Desktop downtime | SDK contract + deterministic cursor behavior + two-launch production Electron gate + visual | Desktop consumes SDK 0.8.16 `attention.pages` only after a live connection. First use scans to a high-water cursor without replaying historical terminal noise; later pages retain cross-Project public IDs, map approval/terminal kinds into the bounded local queue, preserve generic notification content, and persist only server URL plus opaque cursor. Concurrent refreshes coalesce, repeated items dedupe through stable Run/kind IDs, and `410 attention_cursor_expired` explicitly rebuilds from retained pages before saving a new cursor. The dedicated gate closes the first Electron process, publishes a terminal item while Desktop is absent, restarts the same Profile, verifies one generic actionable result, exact cross-Project route, advanced cursor, zero cancellation, and no ordinary-mode identifiers. Visual evidence: `.local/desktop-attention-recovery-artifacts/fe-attn-02-desktop-restart-recovery.png`; safe report: `.local/desktop-attention-recovery-artifacts/latest.json`. |
| FE-ATTN-03 | Recover a deployed Control Plane Run created while Desktop is closed | Deployed Control Plane + two-launch production Electron gate + visual | The gate uses separate disposable baseline/task Projects and the public SDK only, preventing automatic Session selection from consuming the target reminder on restart. The first Desktop must fully page to a cursor whose follow-up feed query is empty before it closes; a persistent Session/Run is then created and explicitly executed while no Desktop process is present. The second launch must recover that target terminal outcome, show a generic actionable card, hide internal IDs, and open only its exact public Project/Session/Run route. Concurrent unrelated outcomes on the shared deployment may remain visible and untouched. All gate Projects are archived before the privacy-safe report is written. The ordinary command proves recovery for any truthful terminal status; `:success` additionally fails unless the real model Run succeeds. After WCP-MODEL-LIVE-005 removed the misleading placeholder credential and deployed the valid Coding Plan key, the strict gate passed with `terminalStatusObserved=succeeded`, `recoveryGatePassed=true`, and `modelCompletionRequirementMet=true`; its report contains no model output or IDs. Visual evidence: `.local/desktop-live-attention-recovery-artifacts/fe-attn-03-live-control-plane-restart-recovery.png`; safe report: `.local/desktop-live-attention-recovery-artifacts/latest.json`. |
| FE-ATTN-04 | Reject cached attention after Project archive or access loss | Access classifier + deployed Control Plane + production Electron + visual | `Open task` treats local attention as a locator, never an access grant. It re-reads the public Project immediately before navigation: active opens normally; authoritative archived/403/404/410 removes the stale card, records its bounded read tombstone, keeps the user on the current route, and explains that archive or access change made it unavailable without exposing IDs. Offline, 401, and transient failures retain the card and provide retryable connection/status feedback. The deployed gate first proves the recovered task can open, archives its Project, deliberately replays the prior safe local cache item, reloads Desktop, and proves the second click fails closed. Visual evidence: `.local/desktop-live-attention-recovery-artifacts/fe-attn-04-archived-project-cache-invalidated.png`; safe report: `.local/desktop-live-attention-recovery-artifacts/latest.json`. |

### 3.6 Files, changes, outputs, and diff review

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-FILE-01 | Governed Project file tree | Harness + live | Files tab calls `projects.files`, renders directories/files, and never reads through renderer filesystem APIs. |
| FE-FILE-02 | Governed file content preview | Harness + live | Selecting a file calls `projects.fileContent`; Inspector shows bounded content, line range, and truncation state. |
| FE-FILE-03 | File listing denied | Smoke + harness | Harness injects a governed 403, removes stale file rows, preserves the active Session route, shows the real policy denial with Retry files and Diagnostics, then restores the file tree in place after policy recovery. Generic request errors use an accessible alert with the same recovery actions. |
| FE-FILE-04 | File selection | Harness/manual | Inspector opens File or Diff based on changed path status. |
| FE-FILE-05 | Search file tree | Harness | Query produces one exact governed match and a clear query-specific empty state when nothing matches. |
| FE-ART-01 | Browse and recover Project outputs | Production Electron Harness + visual | Outputs is independently reachable through the Activity Rail, Command Palette, and `/outputs`; it shows authoritative display name, path, package source, kind, size, status, and newest-first time without exposing artifact/Run/tool/hash identifiers in the ordinary list. Search has a query-specific empty state. A real artifact-list `503` removes stale rows and shows the server code plus Retry outputs and Diagnostics; retry restores the paged list in place. Old servers without `artifactCenter` retain the bounded governed Project-file inspection fallback. |
| FE-ART-02 | Governed Artifact Center preview and download | Production Electron Harness + smoke + live read-only + visual | With SDK 0.8.19 and exact capabilities, Desktop consumes opaque stable pages, rejects duplicate IDs, and bounds the view to the newest 500. Inspector validates Project/Artifact/revision/hash/range/security metadata before decoding content; `safe_text` is rendered only as inert text in bounded 64 KiB pages (256 KiB preview cap), while HTML and other `download_only` content never issue a preview request or create active-content elements. Three injected preview `503` responses remain visible and recover through an in-place retry. Download uses validated sequential chunks and a Main-process native file stream; cancel, selection change, renderer reload/crash, and app exit remove partial files. Pure tests cover counterexamples and exact chunk bytes; the OS save dialog remains a manual platform boundary. A read-only SDK check against the deployed Control Plane proved capabilities, authoritative metadata, and safe preview without logging IDs or content. Visual evidence: `.local/desktop-harness-artifacts/fe-art-02-artifact-center-preview.png`. Rich preview, export, and version grouping remain capability-gated follow-up work. |
| FE-ART-03 | Trace an output to its source task and governed changes | Production Electron Harness + smoke + visual | Inspector exposes ordinary-language `Open source task` and, when `diffRef` exists, `Review changes` without rendering internal IDs. Every action re-reads the active Project, source Run, and owning Session and validates `runRef/evidenceRef/diffRef` consistency before navigation; stale, revoked, cross-Project, or mismatched references fail closed in place with Retry and Diagnostics. The change action refreshes the public Run diff projection and selects the exact governed change; the source action routes to the authoritative Session/Run without execute, cancel, or draft mutation. Harness injects a Project `403`, proves that no Session navigation follows, then restores access and proves exact recovery. Visual evidence shares `.local/desktop-harness-artifacts/fe-art-02-artifact-center-preview.png`. Direct ordinary Evidence inspection remains future work; Developer audit remains separately governed. |
| FE-CHG-01 | Consolidated changes from diff/artifact/confirmation/tool/evidence | Harness | Each affected path appears once with the richest source, status, summary, and line stats. |
| FE-CHG-02 | Diff unavailable state | Smoke + harness | Harness injects a transient governed diff `503`; Changes shows the real error with in-place retry, Inspector keeps diff-required approval disabled, and retry restores the patch without leaving the Session. Metadata-only responses remain explicit and fail closed. |
| FE-CHG-03 | Governed real diff content | Harness + live | Desktop calls `runs.diff` / `runs.diffFile` and renders patch content outside Developer Mode. Approve Run `run_7519a5e7-4c60-4b64-8c2d-0c475c4b091e` proved exact apply and reload recovery. Deny Run `run_4c42b1ac-4542-44dc-b65d-535e7d5493c5` kept immutable diff `diff_call_4ba5676b6d884748978b309e` reviewable from Changes after resolution and reload while SDK read preserved `src/live.ts` at SHA-256 `e80335ed...f733a`. Large Evidence traversal prioritizes diff snapshots so historical review is not lost behind event volume. |
| FE-CHG-04 | Copy path | Electron Harness | File Details and Changes both expose a compact copy action; the selected path is copied through the real Electron clipboard surface, success is transient and accessible, switching paths clears stale state, and clipboard failure provides a manual-copy recovery message. |

### 3.7 Inspector, Developer Mode, and evidence

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-DEV-01 | Developer Mode off by default | Smoke/manual | Scope/Trace/Evidence/Raw/Provider tabs and raw IDs are hidden. |
| FE-DEV-02 | Toggle Developer Mode | Harness | Developer tabs appear; status bar shows Developer Mode; preference persists. The Inspector can copy all identifiers for the current selection as labelled lines and exposes copied feedback. |
| FE-DEV-03 | Scope / RunPermissionBoundary | Harness | Allowed/ask/denied tools render with boundary id only in Developer Mode. |
| FE-DEV-04 | Provider surface | Harness | RunProviderSurface summary renders and explains availability is candidate-only. |
| FE-DEV-05 | Trace timeline | Harness/manual | Events are summarized; unknown/missing events do not crash UI. |
| FE-DEV-06 | Evidence/audit export | Harness/manual | Export contains schema, run id, evidence, boundary, trace/audit/surface records, and unavailable errors. |
| FE-DEV-07 | Raw JSON | Manual | Raw tab only appears in Developer Mode and includes unavailable reasons without hiding errors. |
| FE-EVID-01 | Plain-language product task history | Production Electron Harness + smoke + visual | Opening Inspector Activity issues one bounded product-only event replay and renders a semantic milestone timeline with loading, empty, failure, retry, and earlier-update states. The projector discards message deltas, unknown events, developer visibility, payloads, raw types, and identifiers; Harness deliberately returns payload fragments plus a developer context event and proves neither reaches the ordinary UI. Visual evidence: `.local/desktop-harness-artifacts/fe-evid-01-product-task-history.png`. |

### 3.8 Diagnostics, settings, model config, and reference content

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-SET-01 | Settings Control Plane profile | Electron Harness + visual | A new Token is validated against the real request path, persisted only as Electron `safe:` ciphertext, removed from the input after save, and restored across reload without disclosure. Blank input preserves an existing Token; a separate `Clear saved token` action atomically removes the ciphertext, replaces the authenticated in-memory client, exposes the truthful 401/disconnected result, and supports re-authentication. Settings, Start Window, and Edit connection share the same blank-means-keep behavior. Visual evidence: `.local/desktop-harness-artifacts/fe-set-01-secure-control-plane-token.png`. |
| FE-SET-02 | Diagnostics drawer refresh and safe copy | Harness/live | Bootstrap/compatibility/doctor values refresh and capability checks update. Copy diagnostics emits a versioned bounded JSON snapshot with connection, selection, transport, capabilities, compatibility, and doctor data while recursively redacting secret keys, Bearer values, URL credentials, sensitive query parameters, and URL fragments. |
| FE-SET-03 | Model selector search and disabled states | Harness + manual | Harness covers search, empty recovery, arrow navigation, and focus restoration; missing-key/invalid/disabled providers remain non-selectable. |
| FE-SET-04 | Save env-ref provider | Electron Harness | Settings rejects malformed variable names, exposes the selected credential mode, stores `{env:KEY}`, updates the selected model, removes an obsolete local fallback key for the same provider, and reports success without implying a key was stored. |
| FE-SET-05 | Save local-key provider | Harness/manual + visual | Waggle config stores `{waggle_auth:id}`; auth fallback stores raw key; UI clears input. Ordinary provider settings explain the user-visible security outcome without exposing `modelRequest`, `inline_api_key`, renderer, or OpenCode implementation terminology. |
| FE-SET-06 | Model settings popover | Harness | Reasoning controls, provider settings, modal focus, Escape dismissal, and trigger focus restoration work without cancelling an active Run. |
| FE-SET-07 | Product integration reference | Harness | Ordinary Settings contains no provider/boundary implementation terms; Developer Mode reveals compact business-confirmation guidance without implying Desktop owns product confirmation. |
| FE-SET-08 | Sidecar boundary | Harness | Ordinary Settings exposes no unfinished Sidecar card or lifecycle controls; Developer Mode truthfully reports the local sidecar as unavailable. |
| FE-SET-09 | Bounded Settings navigation | Live CDP interaction + visual | At the minimum supported viewport, connection, live updates, models, Developer Mode, and troubleshooting remain in one scrollable surface; the generic `scroll` action reaches recovery controls without horizontal overflow. Execute `npm run test:desktop:settings` and inspect both screenshots. |
| FE-SET-10 | Discover and manage server models without treating Catalog as access | Mapper/request smoke + Electron Harness + live CDP network/visual | A live connection issues one Catalog and one Connection request in parallel, keeps Device rows independent, preserves multiple same-provider Connections, and renders Catalog-only models disabled with an explicit connection path. The reference-only server form exposes no raw-key field; its searchable allowlist supports multiple models and an explicit default, System/Project/User scope stays fail-closed, known validation failures preserve and focus the affected field, and same-ID editing retains every model. Harness creates, validates, edits, disables, and refreshes a Connection. Server Connection Run mapping contains no provider/base URL/credential fields. A `404` preserves the default/device path; transient failure preserves stale rows and offers Retry. |
| FE-SET-11 | Configure GLM-5.2 without confusing Coding Plan and Standard API | Production Electron Harness + visual | The low-frequency device-provider form is lazy loaded and defaults to `Z.ai Coding Plan / glm-5.2` with the regional Coding Plan URL. An explicit endpoint selector switches to the independent Standard API URL and display name, switches back without stale values, and explains that entitlements do not fall back. Manual URL changes become Custom. Saving Env ref persists the exact selected URL and GLM-5.2 default while retaining the existing no-key-in-config/browser guarantees. Visual evidence: `.local/desktop-harness-artifacts/fe-set-04-env-ref.png`. |
| FE-NOTIFY-01 | Configure and deliver background task notifications | Production Electron Harness + behavior smoke + visual | Settings exposes Off / When unfocused / Always with platform capability detection. Default delivery is only while unfocused and hides task names; explicit disclosure is required to include a bounded, whitespace-normalized name. A background terminal transition crosses the real typed Electron Notification bridge once, route/Run ownership survives the Settings round trip, request fanout has an independent ≤6 budget, and the low-frequency policy stays in a lazy chunk. Main restores/focuses the window before forwarding the bounded notification ID to the Renderer. Visual evidence: `.local/desktop-harness-artifacts/fe-notify-01-task-notification-settings.png`. |
| FE-NOTIFY-02 | Revalidate access when an old native notification is clicked | Activation behavior + typed Main/Preload bridge + shared production UI visual | Renderer resolves the bounded notification ID only from a currently loaded Session or bounded attention item, then re-reads the public Project before changing selection or route. Active opens the exact encoded Session/Run once. Archived/403/404/410 dismisses the stale item, leaves the current route untouched, and opens Task activity with the same ID-free unavailable feedback as FE-ATTN-04. Offline, 401, and transient failures preserve the card for retry; an evicted notification produces visible no-longer-available feedback instead of a silent click. The activation callback owns no credential or hidden route authority. Shared visual evidence: `.local/desktop-live-attention-recovery-artifacts/fe-attn-04-archived-project-cache-invalidated.png`. |
| FE-LIFE-01 | Close Waggle while a known task is active | Production Electron Harness + behavior smoke + visual | Main intercepts the real BrowserWindow close path, focuses one accessible confirmation, and defaults focus to Keep Waggle open. The dialog explains that Control Plane work continues, closing does not stop/cancel it, and Desktop notifications stop until reopen; it contains no Run/Session/path identifiers. Escape keeps the exact route, restores Composer focus, and produces no Run cancel request. Repeated close requests cannot stack dialogs, while explicit Exit grants exactly one close. Visual evidence: `.local/desktop-harness-artifacts/fe-life-01-active-task-exit-guard.png`. |

### 3.9 Renderer, Electron, and security boundaries

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-SEC-01 | Renderer import boundary | Smoke | Renderer files do not import fs/path/child_process or Waggle core/runtime modules. |
| FE-SEC-02 | No raw server tokens in localStorage | Smoke + Electron Harness | A runtime-generated Token authenticates the mock Control Plane without entering source, reports, screenshots, renderer localStorage, or plaintext profile data. Electron persists only `safe:` ciphertext; reload can use it; explicit clear removes it and immediately replaces the in-memory authenticated client. Web preview remains memory-only. |
| FE-SEC-03 | No raw model API keys in Waggle config/localStorage | Smoke + harness | Raw key absent from config and renderer localStorage; only auth fallback contains local key. |
| FE-SEC-04 | Renderer does not read local files directly | Smoke/manual | File views come through SDK/runtime projections; local folder path is passed via Electron dialog only. |
| FE-SEC-05 | Unknown events tolerated | Smoke/manual | Event reducer/chat rendering does not crash on unknown or dev-only events. |
| FE-SEC-06 | Renderer CSP and offline UI assets | Smoke + Harness | Renderer scripts are self-only without `unsafe-eval`; object/frame embedding is denied; Control Plane HTTP(S)/WS(S) remains usable; no remote font request or CSP violation is emitted during the full Electron flow. |
| FE-SEC-07 | External navigation protocol allowlist | Smoke + Harness | Markdown, window-open, will-navigate, and IPC routes share an `http/https/mailto` allowlist; `file`, `javascript`, relative, and custom-protocol links remain non-clickable and are never handed to the OS. |
| FE-SEC-08 | Conversation event visibility boundary | Smoke + Harness | Conversation always uses only user/product RunEvents; Developer Mode exposes developer/dev_console records in Inspector without injecting them into chat. |
| FE-SEC-09 | Public tool view boundary | Smoke + Harness + live | Tool call list records are used only to discover IDs. Normal timeline enrichment fetches `ToolCallPublicView`; raw list `input/output` and Developer raw-output never become the default Conversation data source. |
| FE-SEC-10 | Desktop notification privacy boundary | Behavior smoke + Electron Harness | Notification title is always `Waggle`; body is generic unless the user explicitly enables task names. Main bounds and strips control characters from every field, never logs ID/body, suppresses focused-window alerts by default, and stores only bounded event IDs for dedupe—never prompt, file content, event payload, credential, or notification body. |

### 3.10 Visual, accessibility, and performance

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-VIS-01 | Low-noise default screen | Manual visual QA | Default UI centers Project/Session/task/action, not raw governance records. |
| FE-VIS-02 | Raw governance labels hidden by default | Smoke/manual | RunProviderSurface/Boundary/Trace/Evidence/Raw appear only in Developer Mode. |
| FE-VIS-03 | Minimum-width Workbench | Harness + visual QA | At the Electron minimum width, Inspector initially collapses so Conversation and Composer remain usable; explicit file/change/tool detail actions open Inspector as an overlay without reflowing Conversation. |
| FE-VIS-04 | Truthful low-noise Status Bar | Production Electron UI case + Harness | Connection and event transport states open Diagnostics; a healthy Workbench connection is shown once in the Status Bar rather than duplicated in the top bar, while pages without a Status Bar retain the top-bar truth; disconnected/connecting states remain actionable in the top bar; pending/warning states appear as buttons only when actionable; zero-value action and warning placeholders are omitted; Developer Mode label exits the mode. |
| FE-VIS-05 | Detail-on-demand Inspector | Harness + visual QA | Empty Project/Session/Run selection keeps Inspector collapsed by default; a stable top-bar panel control opens and closes it; explicit file/change/tool/approval detail actions still open the Inspector automatically. |
| FE-VIS-06 | Discoverable persistent left-sidebar collapse | Harness + visual QA | The top-bar panel control and `Ctrl/Cmd+B` collapse the full activity sidebar, return its measured width to Conversation, preserve the non-sensitive preference across reload, and restore the sidebar from the same control. |
| FE-VIS-07 | Compact top-bar information priority | Harness + visual QA | Below 1100px, the command entry becomes a familiar icon with its accessible name and shortcut intact; Project context remains readable while connection and panel controls stay available. |
| FE-VIS-08 | Progressive live-update disclosure | Production Electron UI case + smoke + Harness visual | Normal mode uses one user-facing realtime status (`Live updates ready`, restore, fallback, reconnect) in the clickable Status Bar and does not repeat it in the Run Header; Developer Mode may expose the exact SSE/polling transport in both diagnostic contexts. The test works from either persisted Developer Mode state and restores it afterward. |
| FE-A11Y-01 | Keyboard and modal focus operation | Harness + manual visual | Enter selects Composer commands, Shift+Enter does not submit, first Esc closes an open menu without cancelling, and unhandled Esc cancels the active Run exactly once. Command Palette/dialog/drawer focus enters the overlay, Tab and Shift+Tab remain trapped, Esc closes it, and focus returns to its trigger. Focus-ring quality remains visual QA. |
| FE-A11Y-02 | Color is not sole risk indicator | Manual | Approval/error states include text, icon/label, and semantic message. |
| FE-A11Y-03 | Session navigation menu | Production CDP + Harness | The top switcher contains only New Session and Session destinations; Rename/Archive remain in the sidebar More menu instead of interrupting navigation. Trigger exposes expanded state; New Session receives focus; ArrowUp/ArrowDown move directly between destinations; Esc closes and restores focus without cancelling a Run; outside pointer closes. |
| FE-A11Y-04 | Composer picker keyboard boundary | Harness | Agent, Reasoning, and Model selectors are fully operable without a pointer; the Model search acquires focus during layout and rechecks it on the next frame so live Run updates cannot win the opening-focus race; Model settings traps modal focus and restores the Model trigger; Esc is consumed only while a picker/dialog is open and never cancels the active Run. |
| FE-A11Y-05 | Dense action target sizing | Harness + visual QA | Compact top-bar and Project-header icon actions expose accessible names and at least 28×28px hit areas; actionable Status Bar items use the full 24px bar height without making the IDE chrome visually heavy. |
| FE-A11Y-06 | Small-text contrast hierarchy | Smoke + Harness + visual QA | Primary, secondary, muted, faint, status, success, and error text maintain at least 4.5:1 contrast on standard Workbench surfaces; hierarchy comes from calibrated tokens, size, and placement rather than unreadable opacity. |
| FE-A11Y-07 | High-frequency task target sizing | Smoke + Harness + live audit + visual QA | Brand/Start navigation, Session search, Composer Agent/Model/Reasoning selectors, search clearing, and send/stop/start actions expose stable 28–32px pointer targets while keeping the Workbench compact. `npm run test:desktop:live-audit` checks the current production Desktop against a real connected Workbench. |
| FE-PERF-01 | Long message stream | Smoke + harness + live | 5000 deltas build within budget; event intake uses O(1) stable event-identity dedupe, history-free reduction, and frame snapshots without duplicate delta blow-up. Electron Harness pauses `requestAnimationFrame` and proves the 80ms timer fallback still flushes assistant/tool/approval state; live Run `run_f3467b38-31b0-4adf-936d-b35adac6d0e8` restored more than 1,000 buffered events after the fix. |
| FE-PERF-02 | Large changed-file list | Harness | 100 changed files can be searched and selected with lazy per-file diff loading and bounded timeline preview. |
| FE-PERF-03 | Large raw/evidence payload | Harness | 1,000 developer events use a 100-row Activity window and an approximately 120 KB Raw preview budget. |
| FE-PERF-04 | Startup and route bundle boundaries | Build budget + Harness | Web business entry stays at or below 300 KB and Electron entry at or below 500 KB; Run Console, Settings, Compatibility, Project Settings, Markdown, SDK, icons, navigation/state, and React runtime remain distinct chunks; Electron can restore a Session and open lazy Settings successfully. |
| FE-PERF-05 | Production startup, restore, and total resource budgets | Production Electron performance gate | Three isolated profiles gate cold interactive readiness at 2 s, Session restore at 4 s, full process-tree working set at 525 MB/private memory at 250 MB, and renderer heap at 64 MB. The aggregate report contains no task or credential data. |
| FE-PERF-06 | Per-active-Run watcher resource budget | Production Electron Harness + aggregate resource report | With one foreground watcher stable, adding a second background watcher keeps incremental working set ≤32 MB, private memory ≤24 MB, and renderer heap ≤2 MB. Across the following 8-second active window, further growth stays ≤12 MB working/private and ≤4 MB renderer heap. The report is scanned against known Project/Session/Run/path/prompt/token values before it is written. |
| FE-PERF-07 | High-frequency tool lifecycle projection | Smoke + WCP-TOOL-LIVE-001 live acceptance | Forty out-of-order started/terminal lifecycle pairs project to exactly forty unique tool segments within a 1 s smoke budget, preserving 38 succeeded, one failed, and one denied terminal status plus bounded output. This protects Desktop ordering/idempotency under a dense tool chain; it does not substitute for the live Coding Plan GLM-5.2 gate of 20+ meaningful calls, real writes/tests, confirmation/recovery, evidence reconciliation, and 5+1 repetition/long-chain soak. |

### 3.11 Automated user-flow script

`scripts/desktop-harness-smoke.mjs` is the primary executable frontend functional test. It performs these user-visible operations in order:

| Harness step | Covered cases | User operation performed by code |
| --- | --- | --- |
| Search Projects, guard archive, and open one | FE-CON-02, FE-CON-04, FE-PRJ-02, FE-PRJ-03, FE-A11Y-01 | Open Start explicitly, verify connected mode omits duplicate configuration, consume safe `workspaceSummary` values from the Project-list response without filesystem-detail hydration, search by a physical path, filter/clear with Esc, cancel Archive with focus restoration and no request, then open `Harness Project`. |
| Default Inspector density | FE-VIS-05 | Verify the empty Inspector is initially absent, open it from the top-bar panel control, then close it and recover the full-width Workbench. |
| Start task | FE-RUN-01, FE-RUN-05, FE-RUN-06 | Type a task into the Workbench composer and click the `Start task` button. |
| Watch stream and approval | FE-CHAT-01, FE-CHAT-05, FE-APP-01, FE-SES-07 | Wait for `Conversation`, streamed assistant text, `Action required`, and affected path; verify streamed partial text is not duplicated and the selected Session row reports the same approval state. |
| Watch a second Session in the background | FE-SES-15 | Add a second active Session, stay in the foreground task, and verify the background row reaches Done through a distinct public event stream without route or focus theft. |
| Switch independent Session model choices | FE-SES-19 | Select different Agent/Model/Reasoning triples in two Sessions, switch repeatedly, reload the Renderer, and verify each Session restores its own choices while the exact foreground Run route and Attention state remain stable. |
| Copy completed code and inspect links | FE-CHAT-10, FE-A11Y-01, FE-SEC-07 | Focus the copy icon on a completed fenced code block and verify exact clipboard text; confirm HTTPS renders as a safe external link while a `file:` URL remains non-clickable. |
| Review change | FE-APP-02, FE-FILE-04, FE-CHG-02 | Click `Review diff`, wait for `Diff`, and verify the affected file path is visible. |
| Approve | FE-APP-03 | Click `Approve` and verify the mock Control Plane received an approve decision. |
| Manage Session | FE-SES-03, FE-SES-08, FE-A11Y-01 | Rename from the selected Session row, verify selected-input and disabled unchanged save, then open Archive and cancel with Esc without sending a request. |
| Search Session history | FE-SES-10, FE-A11Y-01 | Verify time-group headings, search to an empty result, clear with Escape and the icon, then recover the selected Session without a route change. |
| Jump to latest | FE-CHAT-11, FE-A11Y-01 | Scroll a long Conversation to older content, grow the timeline, verify position is preserved, then activate the down-arrow and verify bottom tracking resumes. |
| Visible realtime output | FE-CHAT-12 | Start a live Run with `WAGGLE_DESKTOP_LIVE_REQUIRE_REALTIME_UI=1`; sample the rendered Conversation while no durable assistant message exists and require two distinct Thinking/Answer snapshots. |
| Open Changes | FE-CHG-01, FE-FILE-01, FE-CHG-04 | Click `Changes`, select the affected path, and verify `Copy path` is available. |
| Keyboard Composer | FE-RUN-03, FE-RUN-10, FE-A11Y-01 | Close slash suggestions with Esc without cancelling, verify Shift+Enter does not submit, then select `/files` with Enter. |
| Composer selectors | FE-RUN-12, FE-A11Y-04 | Select and restore Agent/Reasoning by keyboard, verify above-Composer placement, recover from an empty Model search, enter results by arrow, open/close Model settings with focus restoration, dismiss by Esc/outside pointer, and verify no Run cancellation. |
| Session menu keyboard | FE-A11Y-03 | Open Switch session, verify first-item focus and arrow navigation, close with Esc without cancelling the Run, verify focus restoration, then verify outside-pointer dismissal. |
| Command Palette focus | FE-VIS-01, FE-A11Y-01 | Open the palette from its trigger, verify focus enters its search field, Tab wraps inside the dialog, Esc closes it, and focus returns to the trigger. |
| Left-sidebar space recovery | FE-VIS-06, FE-A11Y-01 | Press `Ctrl+B`, verify the activity rail disappears and its measured width returns to Conversation, reload to prove the preference survives, then restore it from the top-bar panel control. |
| Dense action targets | FE-A11Y-05 | Measure every global toolbar, Project-header, and actionable Status Bar control in the production Electron DOM; require 28×28px toolbar targets and 24px status targets. |
| Workbench text contrast | FE-A11Y-06 | Calculate rendered foreground/background contrast for visible leaf text in the production Electron DOM and fail below the applicable WCAG ratio; token smoke also checks the brightest standard surface. |
| High-frequency task targets | FE-A11Y-07 | Measure Start navigation, Session search/clear, Composer selectors, and the current Composer action in the production Electron DOM; require stable 28–32px targets. |
| Compact Workbench | FE-VIS-03, FE-VIS-07 | Emulate the minimum content width, verify the command entry reduces to an icon without clipping Project context, Inspector collapses and Composer stays wide enough, then select a changed file and verify Inspector opens as a non-reflowing overlay. |
| Stop task and recover rejection | FE-RUN-04, FE-A11Y-01 | After overlays are closed, press Esc twice against an injected cancel 500, verify one request and a truthful accessible error while the task stays active, then click Stop twice and verify one successful retry with the draft preserved. |
| Status Bar affordances | FE-VIS-04, FE-VIS-08 | Verify zero-value action/warning indicators are omitted; click live-update status and confirm Diagnostics opens; prove normal mode hides SSE/polling jargon while Developer Mode exposes exact transport state. |
| Developer Mode | FE-DEV-02, FE-DEV-03, FE-DEV-04, FE-DEV-05 | Click `DEV`, copy the current labelled identifiers, open `Scope`, and verify `RunPermissionBoundary` is visible. |
| Developer load budgets | FE-PERF-03 | Load 1,000 developer events, verify only 100 Activity rows mount, and Raw preview stays within its display budget. |
| Diagnostics and Settings | FE-SET-02, FE-SET-05, FE-SET-07, FE-SET-08, FE-SEC-03, FE-SEC-06, FE-A11Y-01, FE-PERF-04 | Open diagnostics, verify focus stays inside its modal drawer, copy and parse a versioned report, prove injected token/Bearer secrets are redacted, close it with Esc and verify focus restoration; then dynamically load Settings, prove ordinary mode omits SDK/provider/boundary/unfinished-Sidecar jargon, toggle Developer Mode to reveal advanced runtime and local-folder boundary details, exercise both event preferences, and assert raw model keys are not written to Waggle config. |
| Project Settings disclosure | FE-PRJ-03, FE-DEV-01, FE-DEV-02, FE-A11Y-01 | Open Project Settings, verify ordinary mode omits typeless/provider/binding/filesystem implementation terms, safely cancel Archive, enable Developer Mode to reveal advanced project details, then leave the mode and verify they disappear. |
| Failed task start | FE-CHAT-07, FE-A11Y-01 | Inject a retryable Session Run 500, verify one accessible alert shows the real error/reason/impact, keep the draft and avoid a fake Conversation, then open and dismiss Diagnostics with focus restoration. |
| Structured model failure recovery | FE-RUN-14 | Replay the live Standard GLM-5.2 Quota failure, verify normalized reason and account guidance, no Retry for `retryable=false`, Model settings/Diagnostics actions, focused Models destination, and return to the same failed task. The deterministic retryable-timeout fixture then double-activates Retry and verifies one exact-task Session Run, synchronous duplicate suppression, draft preservation after completion, and the `fe-run-14-retryable-model-recovery.png` visual artifact. |
| Model output-limit recovery | FE-RUN-15, FE-A11Y-01, FE-SEC-03 | Replay an `output_limit/retryable=false` terminal event, verify the partial result is not described as complete and Retry is absent. With a newer draft, click Revise and confirm the draft plus focus are preserved; with an empty Composer, click again and wait for the exact original task. Both actions must produce zero Run create/execute/cancel mutations. Inspect `fe-run-15-output-limit-recovery.png`. |
| Stale server-model recovery | FE-RUN-16, FE-A11Y-01, FE-SEC-03 | Select Harness Team, make the Control Plane disable it while returning structured `409 run_model_policy_denied`, and verify all idempotent HTTP attempts remain one logical request. Catalog and Connections each refresh once; the draft and stale label remain, send is blocked, safe copy contains no reason token/connection ID/private body, and `Choose model` receives focus. Open it with the keyboard, confirm the stale option is disabled, choose Harness Gateway, and verify the notice clears without another Run mutation. Inspect `fe-run-16-stale-model-recovery.png`. |
| Missing model credential | FE-RUN-07, FE-A11Y-01, FE-SEC-03 | Reload with a configured model whose `{waggle_auth:...}` entry is absent, keep the draft, block Run creation, focus model settings, and return focus after dismissal without exposing a raw key. |
| Control Plane authorization recovery | FE-CON-03, FE-CON-05, FE-A11Y-01, FE-SEC-03 | Open Diagnostics, inject a 401 bootstrap failure, close the editor, enter the preserved Project/Session deep link, verify truthful offline recovery with no Demo label, then retry in place and return to the same Session. |

Run it with:

```bash
npm run test:frontend:user-flows
```

For cases marked manual/live/gap, an AI LLM agent should execute the table steps in section 3 against `npm run desktop:start:current` and record visible UI text, endpoint responses, and any backend/provider errors without hiding them.

### 3.12 AI/manual user-operation runbook

Use this section when a test case cannot be fully executed by `npm run test:frontend:user-flows`. The expected output is an evidence note containing: case ID, setup, exact user actions, visible UI result, backend/model/tool errors if any, and pass/fail.

#### Connection and project setup manual cases

| Case | Setup | User actions | Expected user-visible result |
| --- | --- | --- | --- |
| FE-CON-01 | Start without a saved server profile or temporarily point to an invalid profile. | Launch with `npm run desktop:start:current`; observe the first screen. | Start window is visible; connection panel is visible; project actions are disabled until connection succeeds; Diagnostics is reachable. |
| FE-CON-03 | Stop Control Plane or set URL to an unreachable host. The deterministic expired-token/401 variant is already covered by the harness. | Open Start or connection dialog; enter bad URL; click Save & Connect, then correct the URL and retry in the same dialog. | Real connection error is announced; the entered URL remains present; Retry/Edit connection/Diagnostics are visible; app does not enter fake connected state; corrected retry connects without restarting Desktop. |
| FE-CON-05 | Stop or reject the Control Plane while a Project/Session deep link is active. | Reload or navigate to that Workbench URL, then restore the service and choose Retry connection. | The route remains unchanged, no Demo data is synthesized, recovery offers Retry connection and Open Start Window, and the same Session returns after reconnecting. |
| FE-PRJ-02 | Run Electron with live Control Plane. | Search for part of an existing local path, then click Open Local Folder and choose that same directory; repeat with a new directory in the `Open folder as Waggle Project` picker. | Existing path is shown/searchable and opens the newest matching Project without creating another duplicate. The picker action is `Open Project`; a new Project opens when its physical folder is visible to the Control Plane/sidecar; Docker-only visibility failures explain that Desktop will not substitute `/tmp` or `/app`. Developer details/Doctor can explain the `process_local` binding without adding architecture copy to Start. |
| FE-PRJ-03 | Have at least one live Project. | Search from Start, clear with Esc, click the separate Archive icon, inspect the confirmation, cancel once, then confirm on a disposable Project. Repeat the cancellation from Project Settings. | Filtering is immediate; project row remains a valid independent open action; Cancel is initially focused and sends no request; confirmed Project is removed or an explicit backend error is shown; focus returns to the archive trigger after cancellation. |
| FE-PRJ-04 | Start the current production Desktop on CDP port 19224 against Waggle 0.8.12+ with multiple local/managed/Product Projects. | Run `npm run test:desktop:project-picker`; inspect its report and screenshot. | One Project-list request supplies all summaries, filesystem-detail fanout is zero, full-collection search reveals safe local paths and managed/Product labels, and duplicate identities include a distinguishing timestamp. |
| FE-PRJ-05 | Keep the same live Project collection with more than ten Projects. | Run `npm run test:desktop:project-picker`; inspect the default and expanded screenshots. | Ten recent rows render initially; count and `aria-expanded` reflect disclosure state; expand/collapse is stable; search reaches the full collection; neither density causes horizontal overflow. |
| FE-PRJ-06 | Run a Docker-hosted Waggle Control Plane and keep a `local_folder` Project whose Windows path is not mounted into the container. | Set `WAGGLE_DESKTOP_LIVE_PROJECT_ID` to that Project, set `WAGGLE_DESKTOP_LIVE_EXPECT_LOCAL_FILESYSTEM_ERROR=1`, then run `node scripts/tests/live-ui-send.mjs`. | Desktop shows the inaccessible-folder cause plus local sidecar or explicit-mount recovery, does not collapse the response into a generic 500, and does not invent a successful Run. |

#### Session and composer manual cases

| Case | Setup | User actions | Expected user-visible result |
| --- | --- | --- | --- |
| FE-SES-03 | Open a live Project with at least one Session. | Open the row's compact action menu with pointer or keyboard; verify it stays in the viewport; choose Rename; enter a new title. | One low-noise action trigger replaces persistent text controls; Rename is initially focused; new title appears after refresh/reopen; empty title is ignored or rejected with clear error. |
| FE-SES-04 | Open a live Project with a Session. | Open the row action menu, choose Archive, then try its old URL. | The menu remains usable at the bottom of the scrolling list; Session disappears after confirmation; old route shows unavailable/archived guidance or returns to Project Workbench. |
| FE-SES-05 | Open a Session route with a `runId` query. | Reload the Desktop window or relaunch into the saved route. | Top bar and sidebar select the routed Session; conversation reloads; no `No session` label appears. |
| FE-SES-07 | Open a Session whose latest Run is active, waiting, or terminal. | Compare the selected Session row with the central Run header while events arrive and after reload. | Both surfaces show the same meaningful state; the Session does not remain `Ready` while its latest Run is working, waiting, failed, stopped, or done. |
| FE-SES-08 | Open Session Rename and Archive actions from the sidebar or top menu. | Operate the compact action menu with Arrow keys and Escape; Rename with Enter; reopen Archive and cancel with Esc or backdrop. | The menu remains inside the viewport and restores its trigger on Escape; one consistent dialog validates the title, reports errors inline, defaults destructive flow focus to Cancel, restores trigger focus, and sends no archive request on dismissal. |
| FE-SES-09 | Open a Session whose latest Run completed well before the current Desktop launch. | Reload, switch away and back, and wait for event replay to finish. | The Session row keeps the persisted Run activity time (for example `2h ago`); replay or polling does not reset it to `just now`, while a genuinely new SSE event advances it. |
| FE-SES-10 | Open a Project with Sessions spanning today, yesterday, the prior week, and older history. | Search for a title, clear with Escape and the icon, then scroll to the final row. | Sessions stay sorted within stable time groups, the active group label remains visible without a nested scrollbar, truncated titles have full hover text, search is keyboard named, and clearing restores the existing selection without navigation. |
| FE-SES-11 | Start on a Project with many Sessions while another Project has none or a much smaller history. | Switch directly to the second Project while the first Session request is still in flight, then create and send a task. | The old rows disappear immediately, never return after the slow response settles, and the task route/run remain under the second Project. |
| FE-SES-12 | Open a live Project and start New Session from the Command Palette. | Inspect the route and network log, select a suggested task, edit it, then clear it. | The route uses `?draft=1`; no Session or Run is created before submission; one focused Composer owns the draft; suggestions remain optional and reversible. |
| FE-SES-13 | Open a Session whose latest Run is terminal, then reload or switch away and back. | Compare the selected sidebar Session status with the status beside the central Session title. | Both labels match and preserve the latest meaningful state; neither surface invents `Ready` when the Session is already done, failed, stopped, running, or waiting for approval. |
| FE-SES-14 | Open a Project containing a completed Session and capture CDP Network traffic. | Leave for Start, reopen the same Project, and continuously observe Session/header status while historical events replay. | An existing Project Session refresh is reused or at most one new request is issued; zero per-Session Runs requests render the list; the completed Session never flashes Working/Approval or exposes Stop; sidebar and header remain aligned. |
| FE-SES-15 | Open a Project with two active Sessions whose Runs remain in progress. | Stay in the first Session while the second emits terminal events; then compare route, selected row, both Session badges, and event requests. | The foreground Timeline remains selected and live; the background Session independently reaches its authoritative terminal status through its own stream; transport/cursor/cancel state never crosses Run IDs. |
| FE-SES-16 | Keep one Run active and switch its Session between foreground and background repeatedly. | Inspect each resumed event request and watcher lifetime, then leave the Run in the foreground. | Background requests continue after the highest sequence already observed by either owner instead of replaying from zero; at most one owner streams the Run at a time and every replaced background stream is aborted and released. |
| FE-SES-19 | Open two Sessions on one Control Plane. | Give Session A a distinct AgentPackage, Connection/model, and High reasoning; leave Session B on defaults, then choose a different model and Low reasoning. Switch back and reload. | Each Session restores its exact non-secret choices without changing the foreground Run route, canceling work, or affecting Attention. A different Control Plane with identical entity IDs cannot reuse the preference; storage remains bounded to 100 Sessions. New Session defaults and existing Session choices remain distinct. |
| FE-SES-20 | Open two Sessions and leave a different unsent message in each Composer. | Switch A → B → A, reload the Renderer, then revisit B; finally submit or clear each draft. | Each Session restores only its own exact draft. Draft text never appears in Electron renderer storage or plaintext on disk; encrypted persistence failure is visible. Clearing/submitting one Session does not erase the other. |
| FE-SES-21 | Leave one Session waiting for approval and let another finish in the background. | Inspect the Session list, open the unread result directly, return, then reload the Renderer. | Both Sessions appear first under `Needs attention` with distinct Review/New result semantics and no internal IDs. Opening the result marks only it read before navigation; it returns to its time group and stays read after reload while unresolved approval remains prioritized. |
| FE-SES-22 | Restore one running and one waiting-confirmation Run in different Projects after Renderer restart. | Open Task activity from the Status Bar, inspect both groups, then open the running task. | Active and update counts remain distinct; the running Run appears under `In progress`, the waiting Run under `Updates & review`, and neither exposes internal IDs. Recovery performs no Project Session fanout or side effect. Explicit navigation revalidates the Project exactly once, loads its Sessions once, and opens the exact Run. |
| FE-SES-23 | Restore active tasks whose latest persisted Events are one and two minutes old. | Open Task activity while both watchers are healthy, then evaluate the reconnecting transport projection. | Cards show the event-backed relative activity times; healthy polling does not claim recovery, reconnecting transport says only `Restoring updates`, and neither client age nor private transport diagnostics are presented as a terminal or stall conclusion. |
| FE-SES-24 | Restore two running tasks and one waiting-confirmation task across three Projects, then open one running task. | Reopen Task activity, start and Escape the remaining task's Stop confirmation, confirm twice against one injected `503`, then retry with a same-tick double activation. | Confirmation and Escape have zero network side effects and preserve focus. Each explicit attempt performs one Project/Run/Session verification and one cancel at most; the failed attempt remains recoverable, the successful attempt stays on the current route, and only the public cancelled Event removes the correct cross-Project task from `In progress`. |
| FE-RUN-02 | Open an existing Session. | Type a follow-up message and click Send / press Enter. | User message appends; assistant pending/streaming state appears; URL remains `/session/:sessionId`. |
| FE-RUN-03 | Focus the Composer, open `/` or `@` suggestions, and start a native IME composition. | Use candidate Arrow keys and Enter, finish composition, then press normal Enter and Shift+Enter. | Candidate keys stay owned by the IME: Waggle does not move/execute/dismiss suggestions, submit a Run, or cancel the active task. After composition, Enter resumes the expected action and Shift+Enter inserts a newline. |
| FE-RUN-04 | Start a long-running live run. | Click Stop or press Esc. | Cancel request is sent; UI shows stopped/cancelled or clear error if backend rejects. |
| FE-RUN-13 | Keep a Run active, including the short interval before its first SSE event. | Type a follow-up draft and press Enter, then inspect the Session Run list. | Draft remains in the Composer; no second Run is created and the active Run is not cancelled. Explicit Stop remains available. |
| FE-RUN-11 | Open a Project with governed files. | Type `@` plus part of a path, select a result with arrows and Enter, then send. | Menu stays above Composer; selected relative path is inserted; Run request contains matching structured file reference without file content or host path. |
| FE-RUN-12 | Focus Agent, Model, and Reasoning controls in Composer. | Open each with keyboard, navigate, search for a missing model, clear search, select, close with Esc, and click outside. | Popovers stay in the visible area above Composer, expose meaningful selected/empty state, restore focus, and never send picker keystrokes as task input. |

#### Streaming, error, and approval manual cases

| Case | Setup | User actions | Expected user-visible result |
| --- | --- | --- | --- |
| FE-CHAT-03 | Have a Session with prior user/assistant messages, including a completed Run whose SSE endpoint does not replay history. | Refresh the app or switch away and return to the Session. | Previous user and assistant messages are visible from durable Session history; the final answer is not hidden while waiting for a terminal event; live events replace only the matching Run message. |
| FE-CHAT-04 | Use a model response containing inline code, bold text, fenced code, and a table wider than the Conversation column. | Send a task that asks for a structured Markdown answer; tab to the table and scroll it horizontally. | Markdown renders semantically; the table is a named focusable region with local horizontal scrolling; the Conversation and Workbench never gain document-level horizontal overflow; raw HTML is not executed. |
| FE-CHAT-07 | Configure invalid model credential or force backend 500. | Send a task from composer. | Composer shows raw 401/500/provider text and user impact; no fake assistant success is shown. |
| FE-CHAT-08 | Interrupt SSE stream after run starts. | Start a run; stop network/backend stream. | UI shows live-update failure/reconnecting guidance and Diagnostics remains available. |
| FE-CHAT-09 | Open a completed Run, then start an active Run and interrupt or silently stall its SSE connection. | Observe initial history, live updates, terminal authority reconciliation, and reconnect behavior. | Completed text/thinking/tool history appears from ordered replay before an SSE subscription is needed; an SSE with no data for five seconds yields to ordered replay. While the foreground Run remains active, a five-second exact-Run authority check makes a missed terminal event converge the Session/header/durable messages without execute, cancel, or retry; the check stops at terminal or navigation. |
| FE-CHAT-15 | Keep several Runs active while the replay endpoint repeatedly returns transient 5xx responses, then stop or navigate away from one Run. | Inspect request timing, transport state, and requests after its AbortSignal fires. | Each Run retries with independently jittered capped exponential backoff instead of a synchronized one-second loop; reconnecting remains visible; stopping releases the pending timer promptly and produces no later request for that consumer. |
| FE-CHAT-10 | Receive an assistant response with a completed fenced code block. | Focus or hover the code block copy action and activate it. | Exact code is copied without Markdown fences; the icon reports success or failure and remains keyboard accessible. |
| FE-CHAT-11 | Open a long Conversation while a Run is still producing events. | Scroll upward, wait for new output, then activate Jump to latest. | New output does not steal the reading position; the affordance remains visible until activated; returning to latest resumes stable auto-scroll. |
| FE-CHAT-12 | Use SDK 0.8.9+ and a live Control Plane that emits slim public RunEvents. | Set `WAGGLE_DESKTOP_LIVE_REQUIRE_REALTIME_UI=1`, use a response long enough to emit multiple deltas, and run `node scripts/tests/live-ui-send.mjs`. | The test observes at least two distinct semantic `[data-message-role="assistant"]` Thinking/Answer snapshots before durable completion, then verifies final success. If the Run first reaches failed/cancelled/expired, the gate reports the real terminal state and visible Desktop error instead of masking it as missing deltas. Public deltas use bounded `messageId`, `messagePartId`, `kind`, `delta`, and `renderHint`; sparse sequences do not stall rendering and forbidden cumulative/raw fields remain absent. |
| FE-CHAT-13 | Start a Direct Mode task that calls `shell.exec` exactly once with a unique marker. | Set `WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_MARKER`, run `node scripts/tests/live-ui-send.mjs`, then expand the tool row. Add `WAGGLE_DESKTOP_LIVE_REQUIRE_SHELL_OUTPUT_IN_ASSISTANT=1` for the stronger canonical-output comparison. | Tool reaches one canonical terminal state, exit code and safe previews agree across event/detail/preview routes, and final assistant text reports the marker. The stronger mode fails explicitly when `stdoutPreview` is absent; it never reads raw ToolCall persistence or Developer output. |
| FE-CHAT-14 | Use a live Direct Mode Run with a policy-safe `shell.exec` command that takes at least four seconds. | Set reasoning to Low, enable `WAGGLE_DESKTOP_LIVE_REQUIRE_REALTIME_UI=1` and `WAGGLE_DESKTOP_LIVE_REQUIRE_TOOL_PROGRESS_UI=1`, then run the live harness. | Thinking changes before durable completion; a semantic tool row reaches `data-tool-status=running` before terminal output; the same ToolCall then reaches its canonical terminal status. The report separates model/tool-selection latency, tool lifecycle, approval wait, server-reported duration, post-tool model latency, and total Run time. A stalled backend Run remains visibly active and is filed as a lifecycle defect instead of being marked complete by the client. |
| FE-APP-04 | Trigger a live approval request, or run `WAGGLE_DESKTOP_LIVE_DECISION=deny WAGGLE_DESKTOP_LIVE_REVIEW_DIFF=1 node scripts/tests/live-ui-send.mjs`. | Review the governed diff, click Deny, open Changes, then reload the Session and repeat. | One deny decision is sent; confirmation resolves, the tool is visibly denied, and the file hash is unchanged. Decision buttons become a compact `Permission denied` history row while the immutable before/after diff remains reviewable both immediately and after reload. |
| FE-APP-06 | Use fixture/demo approval UI. | Try to approve/deny. | Button is disabled or explanatory message says demo approval cannot submit to live API. |
| FE-APP-07 | Trigger a live approval request. | Double-click Approve or click Approve twice quickly. | UI remains consistent; duplicate result follows server authority and no misleading success is shown. |

#### Files, changes, and diff manual cases

| Case | Setup | User actions | Expected user-visible result |
| --- | --- | --- | --- |
| FE-FILE-02 | Use a Project with a readable file in its governed workspace. | Open Files; select the file. | Inspector shows bounded content and line range from SDK, never a host path or renderer filesystem read. |
| FE-FILE-03 | Use a Project where file listing is denied by scope/policy. | Open Files tab. | Denied state is explicit and Workbench stays usable. |
| FE-FILE-05 | Use a Project with multiple projected file paths. | Type in Search files. | File list filters; empty state remains clear. |
| FE-CHG-03 | Use backend/tool that provides a real diff. | Trigger patch approval; click Review diff; approve or deny; open Changes again after reload. | Diff renders before/after content outside Developer Mode before the decision and remains immutable/reviewable afterward. Approve applies exactly that snapshot; deny leaves the governed file hash unchanged. |

#### Settings, security, visual, accessibility, and load manual cases

| Case | Setup | User actions | Expected user-visible result |
| --- | --- | --- | --- |
| FE-SET-01 | Open Electron Desktop against a Control Plane that requires a Token. | Save a new Token, save again with the field blank, reload, then explicitly clear it and reconnect with a replacement. Repeat URL-only Save from Start/Edit connection. | The password field never reveals the stored value; blank preserves it; profile storage contains only `safe:` ciphertext; reload authenticates; explicit clear removes both ciphertext and current-client use, truthfully disconnects on 401, and a replacement reconnects. |
| FE-SET-03 | Have several providers/models. | Open model selector; search; try disabled provider/model. | Search filters list; disabled/missing-key model cannot be selected. |
| FE-SET-04 | Open model provider settings. | Choose Env ref; save provider/model. | Waggle config contains `{env:KEY}`; UI selects model; no raw key is stored. |
| FE-SET-11 | Open Add device provider for Z.ai. | Switch Coding Plan → Standard API → Coding Plan, then save with Env ref. | Display name and Base URL move together, GLM-5.2 remains selected, the two account modes never silently fall back, and the persisted provider uses the final Coding Plan URL without a raw key. |
| FE-SET-06 | Open Model settings popover. | Inspect reasoning/default settings. | Reasoning default is visible; unsupported controls are clearly deferred. |
| FE-SET-07 | Open Settings Product Mode Reference section. | Read reference cards. | Text explains business-level product confirmation and does not imply Desktop is product-owned confirmation UI. |
| FE-SET-08 | Open Settings Runtime/Sidecar section. | Inspect sidecar status. | Sidecar is labelled P1 / not implemented P0, not silently available. |
| FE-SEC-06 | Launch Electron while offline or behind a restricted enterprise network. | Open Start, Workbench, a restored Session, and Settings. | UI uses local/system fonts, all views render without third-party asset requests, and DevTools reports no insecure/violated CSP warning. |
| FE-SEC-07 | Receive Markdown containing HTTPS, `file:`, `javascript:`, relative, or custom-protocol links. | Inspect rendered links; activate only the HTTPS link in a safe test environment. | Allowed links open through the system browser without replacing Desktop; disallowed protocols are visibly non-clickable and never reach the OS. |
| FE-SEC-08 | Replay a Run containing `user`, `product`, `developer`, `dev_console`, `audit`, and `internal` events. | Observe Conversation with Developer Mode off, then on; inspect Activity/Raw separately. | Conversation always renders only user/product narrative events, including product-visible thinking; developer/dev_console remain in Developer Inspector surfaces, while audit/internal never become chat content. |
| FE-SEC-09 | Use a Run whose tool-call list contains raw input/output records. | Open the normal Conversation and expand its tool segment. | Desktop discovers IDs from the list but hydrates display data from `/tool-calls/{toolCallId}`; only public previews are rendered, while raw output remains Developer-only. |
| FE-VIS-01 | Start normal Workbench without Developer Mode. | Observe default UI after opening a Project. | UI centers Project/Session/task/action; no raw governance wall appears. |
| FE-VIS-02 | Toggle Developer Mode off/on. | Compare Inspector tabs. | Raw governance tabs appear only in Developer Mode. |
| FE-VIS-03 | Resize the Workbench to the Electron minimum width. | Observe Conversation, then select a file/change/tool detail. | Inspector is initially collapsed; Conversation and Composer remain usable; explicit inspection opens an overlay that does not shrink Conversation. |
| FE-VIS-04 | Observe Status Bar with no pending action or warning, then with a degraded stream/error. | Verify the idle bar, click transport, and inspect actionable states. | Zero-value labels are absent; transport and actionable states open the relevant drawer; Developer Mode label exits the mode. |
| FE-VIS-05 | Open a Project/Session without selecting a detail object. | Observe the default Workbench, toggle the top-bar Inspector control, then select a file/tool/change. | Conversation gets the available width by default; the Inspector is always discoverable and opens automatically for explicit detail inspection. |
| FE-VIS-06 | Open a Project/Session with the left activity sidebar visible. | Activate the top-bar left-panel control or press `Ctrl/Cmd+B`, reload the Workbench, then restore it. | The full sidebar width returns to Conversation, the non-sensitive collapsed preference survives reload, and the same discoverable control restores the sidebar and clears the preference. |
| FE-VIS-07 | Resize a Workbench below 1100px. | Inspect the top bar, open the compact command entry, and return to the Workbench. | Project and Session context remain identifiable; search is represented by a familiar icon with tooltip/accessible name, and all connection/panel controls remain reachable without overlap. |
| FE-VIS-08 | Open any Project from either persisted Developer Mode state. | Observe the bottom live-update status, toggle Developer Mode once, compare the label, then restore the preference. | Normal mode describes the user outcome without SSE/polling/stream jargon; Developer Mode shows the exact transport label; neither mode changes the underlying connection state. |
| FE-A11Y-01 | Use keyboard only. | Navigate composer, send, Shift+Enter, Esc cancel, approval buttons. | Controls are reachable with visible focus and expected keyboard behavior. |
| FE-A11Y-02 | Trigger approval/error states. | Inspect labels and text. | Risk/error is indicated by text/icon/label, not color alone. |
| FE-A11Y-03 | Use keyboard on Switch session and left Session list. | Open menu, use arrows, Esc, Tab through Session/Rename/Archive, and click outside. | Every action is independently focusable, secondary actions appear on focus, dismissals are predictable, and Esc does not cancel the active task while the menu is open. |
| FE-A11Y-04 | Keep a Run active while using Composer selectors. | Open each selector, enter Model settings, and dismiss each overlay with Esc. | The selector/dialog closes and focus returns to its trigger; modal focus remains bounded; the active Run receives no cancel request. |
| FE-A11Y-05 | Open a normal Workbench at desktop and minimum supported widths. | Pointer-test global toolbar, Project-header, and actionable Status Bar controls; inspect keyboard focus. | Icon controls remain visually compact but have at least 28×28px hit areas and accessible names; status actions use the full 24px bar height without overlap. |
| FE-A11Y-06 | Open Workbench, Status Bar, errors, and Developer surfaces. | Inspect muted labels, status text, secondary metadata, success, and error details in normal and elevated panels. | Small text remains readable at 4.5:1 or better; muted/faint hierarchy is still visible; no error detail relies on low-opacity text. |
| FE-A11Y-07 | Open a normal Workbench and use the highest-frequency task controls. | Navigate to Start, search Sessions, clear search, change Agent/Model/Reasoning, and send or stop a task. | Each control has a forgiving pointer target without enlarging the visible IDE chrome or causing layout shift. |
| FE-PERF-01 | Use a long streaming response. | Observe scrolling and typing. | No duplicate delta blow-up; UI remains responsive. |
| FE-PERF-02 | Use 100 changed files. | Search and select changes. | Electron Harness verifies bounded timeline preview, deferred filtering, exact selection, semantic selected state, and at most two uniquely selected diff-file paths. |
| FE-PERF-03 | Use large evidence/raw payload. | Open Developer tabs and Raw/Evidence. | Electron Harness verifies 1,000 developer events render through a 100-row Activity window and a bounded Raw preview of at most about 120 KB; full available evidence remains exportable. |
| FE-PERF-04 | Build production renderers and open a restored Session plus Settings. | Run `npm run test:bundle` and Electron Harness. | Entry/Run Console chunks remain within budgets, low-frequency routes and stable vendors stay separate, and lazy chunks load successfully through Electron `file://`. |
| FE-PERF-05 | Build the current production Electron app and keep a live Control Plane available with an active Session. | Run `npm run test:desktop:performance`; inspect `.local/desktop-performance-artifacts/latest.json`. | Three isolated samples keep cold interactive readiness ≤2 s, restored Session readiness ≤4 s, full Electron process-tree working set ≤525 MB/private memory ≤250 MB, and renderer JS heap ≤64 MB. The report contains no Project, Session, path, prompt, or credential data. |
| FE-PERF-06 | Keep a foreground Run active and add a second background Session Run. | Run `npm run test:desktop:harness`; inspect `.local/desktop-run-watch-performance-artifacts/latest.json`. | The second watcher remains independently live for 15 seconds, stays within its incremental process/heap budgets, does not continue unbounded growth during the measured steady window, and the aggregate report contains no task identifiers, content, paths, or credentials. |


## 4. MVP PRD v0.4 alignment summary

### 4.1 PRD P0 currently represented in the frontend

- Connect to local/remote Control Plane.
- Bootstrap, compatibility, and doctor diagnostics.
- Create/open/archive typeless Projects.
- Create managed_workspace or process_local filesystem Projects using `desktop-default`; local folder Projects keep the selected physical folder as source of truth and require a local sidecar or explicit Docker bind mount/container path mapping.
- Select AgentPackage and create/open/archive/rename Sessions.
- Create session-scoped runs and observe events.
- Render conversation, message deltas, tool activity, approval cards, and run errors.
- Approve/deny confirmation requests through Control Plane authority.
- Show Project Files and Changes from currently available artifacts/evidence/tool/confirmation public surfaces.
- Link approval review to Diff/Changes surfaces.
- Provide Inspector base tabs and Developer Mode governance tabs.
- Fetch/export evidence/audit-related records.
- Provide diagnostics, settings, model provider config, and Product Mode reference guidance.
- Keep renderer on SDK/HTTP/SSE plus typed Electron bridge boundaries.
- Keep raw model API keys out of Waggle config, renderer localStorage, ordinary metadata, traces, and evidence.

### 4.2 Important partials and gaps to test explicitly

| Area | Current state | Testing implication |
| --- | --- | --- |
| Diff content | Desktop consumes SDK 0.8.8 diff summary/file routes. Approve Run `run_7519a5e7-4c60-4b64-8c2d-0c475c4b091e` proves exact apply and continuation; Deny Run `run_4c42b1ac-4542-44dc-b65d-535e7d5493c5` proves unchanged workspace hash plus immutable historical diff recovery after reload. | Approve and deny are both live-verified. Keep both paths in release acceptance, including long Evidence histories. |
| Public event cursor stability | WCP-FE-008 is fixed in running Waggle commit `fe8f2b4`; Desktop also deduplicates by stable RunEvent identity and the Harness proves ordered polling recovery after interrupted SSE. | Keep HTTP/SSE suffix equivalence and terminal-event delivery in release acceptance, especially for future horizontally scaled deployments. |
| Public event payload safety and size | WCP-FE-009 is fixed in Waggle `4232c9a` and SDK 0.8.9. Historical replay fell from 3.56 MB to 615 KB, public deltas are bounded slim payloads, and recursive Desktop Network inspection found zero cumulative message, raw argument, or patch fields. | Keep slim/sparse protocol fixtures and the realtime UI gate in release acceptance. Do not reintroduce raw list/Trace dependencies. |
| Direct Mode shell preview | WCP-FE-010 was fixed in Waggle `a51aa4e` and SDK 0.8.10 and remains live-verified on the current SDK 0.8.11 baseline. Event/detail/preview surfaces retain bounded command/stdout/stderr/exit/duration data in Direct Mode, omit the dead full-output action, and preserve Product Mode hiding. | Keep the strong public-preview-to-assistant comparison, secret-redaction fixtures, and no-Developer-route assertion in release acceptance. |
| SDK lifecycle preview merge | WCP-FE-011 is fixed in SDK 0.8.11. Lifecycle `inputPreview`/`outputPreview` values use an idempotent information-monotonic snapshot merge, while only explicit `outputPreviewDelta` appends. Desktop removed its temporary source-event preference and the repeated lifecycle fixture now proves the SDK reducer directly. | Keep the idempotent snapshot/delta fixture and live replay assertion in release acceptance. Run `run_2b3bdece-e403-4bc3-a2bb-280a6ca7f3e8` produced identical command snapshots at sequences 64/65 and one exact rendered target with `SSE ready`. |
| Safe Project workspace summary | WCP-FE-012 is fixed in Waggle `b6e9982` and SDK 0.8.12. On 2026-07-13 the production Desktop loaded 30 local/managed/Product summaries after one `GET /projects`; CDP observed zero `/projects/{id}/filesystem` requests. `FE-PRJ-05` additionally proved a ten-row recent default, first-viewport disclosure control, full expansion/collapse, full-collection search, and no horizontal overflow. | Keep `FE-PRJ-04` and `FE-PRJ-05` in live release acceptance. The generic runner stores only redacted URL paths/query keys in `report.json`; do not restore metadata inference or client-side filesystem fanout. Latest evidence: `.local/ui-test-artifacts/2026-07-13T12-26-58-146Z-waggle-desktop-interaction-acceptance`. |
| Authoritative Session summaries | WCP-FE-013 is fixed in Waggle `2fdbb1b` and SDK 0.8.13. The production Desktop rendered Project `prj_mrj6csos` with 70 Sessions using one Session-list request and zero `/sessions/{id}/runs` fanout; terminal summaries remain monotonic during replay. | Keep `FE-SES-14`, the 70-Session fixture, and terminal-status stability sampling in release acceptance. Latest evidence: `.local/ui-test-artifacts/2026-07-13T12-37-17-340Z-wcp-fe-013-70-session-live-acceptance`. |
| Event mode preference | Settings exposes Automatic and Polling only. Automatic retains SSE-first ordered fallback; Polling only rebuilds the runtime client and enters the same replay loop without opening SSE. The preference is included in safe diagnostics and persists under `waggle.desktop.eventPreference`. Ordinary mode intentionally retains the low-noise `Live updates ready` label; `Polling live` is a technical/Developer Mode label, not the authority for whether the setting applied. | Harness switches both modes, verifies semantic pressed state and persistence, then restores Automatic. The deployed live gate records redacted CDP request paths for the exact newly created Run, requires at least one ordered `/events` replay request, and requires zero colon/slash SSE requests; it no longer treats an intentionally hidden technical label as network evidence. Keep this causal gate in release-network acceptance. |
| Polling fallback | Desktop uses one ordered transport source, reports SSE/polling/reconnecting separately, applies capped exponential jitter after repeated replay failures, and makes idle/retry waits AbortSignal-aware. Harness proves mid-stream recovery; smoke proves the retry schedule and prompt release with no request after abort. | Keep a live disconnect/reconnect check in release acceptance; add longer multi-Run network-fault soak without weakening the bounded client retry policy. |
| Realtime tool disclosure | FE-CHAT-14 live Run `run_ea8e40f4-2a46-4e3c-b43b-9a84ab76f228` produced 108 message deltas and exposed ToolCall `call_f906fa7601824fd7ae740b16` as `running` in the production renderer before approval/completion. The governed shell then reached exit 0 and its stdout matched the final assistant response. | Keep the slow-tool semantic-status gate. Its observed timings showed 76.7 s before tool start and 33.3 s from tool completion to first answer, proving that the dominant latency was model/provider work rather than frontend buffering. |
| Run lifecycle convergence | WCP-FE-014 is fixed in Waggle `ecf3f8b`. Live watchdog Run `run_531ba192-43f0-459f-9e8b-f5ed125feed6` reached canonical `run.expired`, released its lease, and updated `latestRunSummary`. Desktop fixed a discovered generic-terminal regression so replay cannot change `Timed out` into `Done`. | Keep stalled-stream/denied-then-silent watchdog tests and the Desktop terminal-priority fixture. Production CDP samples `Timed out` for two seconds after replay, preserves the backend reason, hides Stop, and never fabricates success. Latest evidence: `.local/ui-test-artifacts/2026-07-13T12-49-07-767Z-wcp-fe-014-expired-run-desktop-acceptance`. |
| Canonical shell process failures | WCP-FE-015 is fixed in Waggle `4198aa5` with SDK 0.8.13 unchanged. Production Desktop accepted all three process boundaries from public RunEvents and ToolCallPublicView only: missing executable Run `run_fbf9239d-96c0-40e0-b93b-715af390ded7` / ToolCall `call_6ae02c8c3be44f79bbd2652a` failed with no exit code and bounded ENOENT stderr; non-zero Run `run_26609ffc-c830-4f0e-bb61-6bf484072283` / ToolCall `call_502e01221e324132a8cd2b9b` failed with exit 7 and preserved stdout/stderr; stderr-only Run `run_79b5a5c2-bc98-4e6c-ac4c-5edf0f74da83` / ToolCall `call_b5810c3c996f4d26a13adf60` succeeded with exit 0 and visible stderr. | Keep all three live commands in release acceptance. The UI gate rejects denied/conflicting terminal events, requires list/detail/preview status agreement, asserts the semantic timeline status, and expands the row to inspect stderr. Never infer failure from stderr. Observed tool-complete-to-first-answer latency was 43.8 s for the non-zero case and 18.0 s for stderr-only success, so remaining perceived delay is downstream model work rather than terminal tool disclosure. |
| Generic diagnostics export | Connection & Runtime now exposes Copy diagnostics with a versioned, bounded, recursively redacted report. Harness injects fake token/Bearer values and verifies neither reaches the clipboard while safe runtime fingerprints and credential-source metadata remain available. | Keep the redaction fixture and clipboard parse assertion in release acceptance; file export is unnecessary while clipboard handoff covers the support workflow without adding filesystem authority. |
| Performance at PRD scale | 5,000-event streaming intake, 40-tool out-of-order lifecycle projection, 100 changed files with lazy diff loading, 1,000-event Developer Activity/Raw rendering, lazy low-frequency routes, stable vendor chunks, entry/Run Console bundle budgets, production cold-start/Session-restore/process-memory budgets, the second active Run's incremental watcher budget, and 50-cycle watcher ownership churn are automated. | FE-PERF-01/02/03/04/05/06/07 and FE-SES-16 are automated; continue the live WCP-TOOL-LIVE-001 5+1 gate, multi-hour, higher-cardinality, reconnect-storm, and per-event-rate profiling without treating accelerated frontend projection tests as an execution soak substitute. |

### 4.3 Post-P0 strategic projection

The following rows are direction gaps, not claims about implemented behavior or committed release dates. Detailed product reasoning and phase gates live in [`product-direction.md`](./product-direction.md).

| Direction | Current frontend boundary | Required proof before claiming maturity |
| --- | --- | --- |
| Persistent task plane | The Control Plane is authoritative and Sessions restore, but Desktop-managed sidecar lifecycle is guarded. | Restart/upgrade/crash recovery, version compatibility, no duplicated Run execution, and unchanged renderer sandbox boundaries across local and remote profiles. |
| Parallel Sessions | Foreground/background Run watchers, transports, cursors, Session summaries, route ownership, model policy, encrypted unsent drafts, short-window resource budgets, and privacy-safe notifications are isolated. Capability-gated Active Task Snapshot discovers unknown active Runs after restart without per-Project N+1. | Extend proof to higher cardinality, multi-hour operation, reconnect storms, shared acknowledgement where required, and cancellation races without cross-Session state leakage. |
| Attention queue | Phase 0 task activity combines approvals with locally observed and server-resumed completion/failure/stopped/timed-out outcomes, persists bounded unread items/read tombstones plus one opaque cursor per active server, and routes to the exact Session/Run. SDK 0.8.16 paging covers Desktop downtime, cross-Project discovery, duplicate reads, and cursor-expiry rebaseline without storing prompt, payload, file content, or credential. | Add authenticated multi-device acknowledgement if product requirements need shared read state; keep current device-local tombstones until a public contract exists. Extend live acceptance to a deliberately closed Desktop, retained-history expiry, Project archival, and higher-cardinality feeds. |
| Governed orchestration | Current public views describe one Session/Run timeline; no parent/child Run or delegation projection is represented. | Lineage, delegation goal, Agent/model, budget, narrowed permission boundary, placement, partial failure, join, cost, evidence, and artifact traceability from public SDK views only. |
| Hot-reloadable capabilities | AgentPackages and model capabilities refresh through current SDK paths, but no capability revision or extension reload lifecycle is shown. | Versioned capability events, fail-closed incompatibility, active-Run snapshot stability, cache invalidation, and clear reload/restart states. |
| First-class artifacts | SDK 0.8.19 provides a typed, paged Artifact Center with authoritative metadata/provenance, inert bounded safe-text preview, explicit download-only active content, strict response validation, streamed native downloads, and fail-closed navigation to the source Session/Run and exact governed Diff/Changes projection. | Add version grouping, an ordinary Evidence view, richer typed viewers, export, large-artifact soak, and sandbox/origin tests before enabling any HTML/SVG or other active-content capability. |
| Governed runtime/device network | Desktop can connect to local or remote Control Planes; local folder placement limitations are explicit. | Device identity, capability, trust and placement views; cross-device confirmation and evidence; offline/revoked device behavior; no inference that network reachability grants authority. |
| Natural input | Composer supports keyboard, slash commands, and file mentions; voice is not a current capability. | Push-to-talk with editable transcription, permission/privacy states, cancellation, keyboard parity, and no raw audio retention by default. |
| Long-running resource quality | Bundle/large-view, cold-start/restore/process-memory, second-watcher marginal cost, and 50-cycle watcher ownership churn are release gates; multi-hour and higher-cardinality behavior is not. | Extend repeatable release-hardware evidence to multi-hour concurrent Runs, sustained event rates, reconnect storms, large Artifacts, and leak/handle growth without treating accelerated gates as soak substitutes. |

## 5. Recommended frontend test execution plan

Run the smallest useful ladder during development, but use the full sequence before claiming MVP frontend readiness.

### 5.1 Per-change regression

```bash
npm run typecheck
npm test
```

Use this for view-model, smoke-contract, route, renderer-boundary, and docs/test-matrix edits.

### 5.2 Frontend integration acceptance

```bash
npm run typecheck
npm test
npm run build
npm run test:desktop:harness
```

Use this for Workbench, Electron shell, IPC, Session/Run, approval, model config, and Inspector changes.

### 5.3 Production bundle and web preview check

```bash
npm run build:web
```

Add this when changing renderer bundling, shared UI runtime, routing, CSS, or code that must also work outside Electron.

### 5.4 Live Control Plane/model/provider acceptance

```bash
node scripts/tests/live-ui-send.mjs
npm run desktop:start:current
npm run test:desktop:project-picker
```

To make user-visible realtime behavior a hard acceptance gate in PowerShell:

```powershell
$env:WAGGLE_DESKTOP_LIVE_REQUIRE_REALTIME_UI='1'; node scripts/tests/live-ui-send.mjs
```

Use this when validating real backend/model/provider/tool behavior. Do not mark frontend integration fixed if evidence shows real backend/provider errors such as `401`, `tool.call.failed`, schema errors, or `run_workspace_view_required`; show the real failure and boundary.

### 5.5 Manual visual and edge-case QA

- Low-noise default UI: no raw governance walls in normal mode.
- Keyboard: Enter/Shift+Enter/Esc, focus rings, approval controls.
- Error states: offline, invalid token, 500, stream failure, archived session, missing model key.
- Files/Changes: empty, unavailable, denied, artifact path, confirmation path, real diff if backend provides one.
- Developer Mode: Scope, Trace, Evidence, Raw, Provider tabs, export audit bundle.
- Load: long message stream, many tool events, many changed files, large raw evidence.

## 6. Maintenance rule

When frontend behavior changes, update this document in the same PR if any of the following changes:

- user-visible route, page, drawer, dialog, tab, composer control, or setting;
- Control Plane / SDK endpoint used by the renderer;
- event/reducer projection into chat, tool activity, files, changes, approvals, or inspector;
- Electron preload/shared API exposed to renderer;
- security or credential storage contract;
- automated test coverage or test command expectations.
