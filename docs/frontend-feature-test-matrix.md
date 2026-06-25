# Waggle Desktop Frontend Feature Projection and Test Matrix

This document projects the current frontend implementation into a concise feature inventory and a test-design matrix. It is based on the MVP PRD v0.4, current `src/app`, `src/features`, `src/shared/waggle`, Electron preload/shared APIs, existing smoke tests, and the desktop harness.

Use it to decide what must be tested before claiming frontend readiness.

## Source alignment

- Product baseline: `Waggle Desktop MVP PRD v0.4` (`Workbench-first / Low-noise / Reference Client / Direct Mode`).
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
| Start window instead of permanent Home navigation | Implemented | `/start`, `GatewayPage`, no Home activity rail item |
| Top command bar with project/session breadcrumb | Implemented | `TopCommandBar` |
| Session switcher from top bar | Implemented | `TopCommandBar` |
| New / rename / archive Session from top bar | Implemented | `TopCommandBar`, runtime session APIs |
| Command palette visual placeholder | Guarded | Disabled `Search or run command…` button |
| Settings route | Implemented | `/settings`, `SettingsPage` |
| Project settings page | Implemented | `/workbench/:projectId/settings`, `ProjectSettingsPage`, Project sidebar wrench entry |
| Compatibility / Doctor page | Implemented | `/compatibility`, `CompatibilityPage`, Settings Doctor link |
| Workbench route and session route | Implemented | `/workbench/:projectId`, `/workbench/:projectId/session/:sessionId` |
| Route guard against fixture/offline/non-SDK projects | Implemented | `WorkbenchPage` redirects to `/start` |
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
| Fixture fallback clearly identified as demo/degraded | Partial | Runtime state and status bar show fixture/demo, but normal Workbench route requires live mode |

### 1.3 Project lifecycle and project picker

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Recent live Project list | Implemented | `GatewayPage`, `runtime-store.refreshProjects` |
| Open Project Workbench | Implemented | `GatewayPage`, `WorkbenchPage` |
| Create managed workspace Project | Implemented | `GatewayPage`, `runtime-store.createProject`; sends `managed_workspace` for the connected Control Plane environment |
| Open local folder as `process_local` Project | Implemented | Electron `dialog.openDirectory`, `createProject({ rootPath })`; the selected physical folder must be visible to the local sidecar or explicitly mounted Control Plane |
| `desktop-default` template on create | Implemented | `runtime-store.createProject` |
| Typeless Project UI; no `project.kind` / `source.type` branching | Implemented | `runtime-projections.mapProject`, smoke assertions |
| Archive Project | Implemented | `GatewayPage`, `runtime-store.archiveProject` |
| Restore last Project / Session | Implemented | `InitialRedirect`, UI store persistence |

### 1.4 Workbench shell and context sidebar

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Workbench-first layout | Implemented | `WorkbenchPage` |
| Sidebar tabs: Sessions / Files / Changes | Implemented | `ProjectFilesPane` |
| Refresh sessions/files/changes | Implemented | `ProjectFilesPane.refresh` |
| Search sessions | Implemented | `ProjectFilesPane` local filter |
| Search files | Implemented | `ProjectFilesPane` local filter |
| Search changes | Implemented | `ProjectFilesPane` local filter |
| Sidebar collapse state | Implemented | `ui-store.sidebarCollapsed`; no visible control currently surfaced |
| Activity Rail from PRD | Guarded | Collapsed into sidebar/top/status; no separate rail component |

### 1.5 Sessions, composer, and AgentPackage selection

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Create Session | Implemented | `ProjectFilesPane`, `TopCommandBar`, `runtime-store.createProjectSession` |
| List/open Sessions | Implemented | `ProjectFilesPane`, `TopCommandBar` |
| Rename Session | Implemented | `TopCommandBar`, `ProjectFilesPane`, `runtime-store.updateProjectSessionTitle` |
| Archive Session | Implemented | `TopCommandBar`, `ProjectFilesPane`, `runtime-store.archiveProjectSession` |
| Session-first routing | Implemented | `/workbench/:projectId/session/:sessionId`, smoke tests |
| Empty Workbench task composer | Implemented | `EmptyWorkbenchPage` |
| Follow-up composer in session console | Implemented | `RunConsolePage` |
| Enter sends, Shift+Enter newline | Implemented | `sendOnEnter`, `sendFollowUpOnEnter` |
| Quick prompts | Implemented | `EmptyWorkbenchPage` |
| AgentPackage selector | Implemented | `ComposerSelectors`, `runtime-store.refreshAgentPackages` |
| Runnable package disable state | Implemented | `ComposerSelectors`, `canStartRuns` |
| Reasoning effort selector | Implemented | `ComposerSelectors`, `toRunModelReasoningEffort` |
| Slash commands | Guarded | PRD P1; placeholder text only |
| `@` file mention behavior | Partial | Placeholder text exists; parsing/attachment behavior is not implemented |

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
| Hide thinking content unless Developer Mode | Implemented | `ChatStream.textFromContentPart` |
| Markdown rendering | Implemented | `MarkdownText` renders safe inline code and bold text without raw HTML injection |
| Code block rendering | Implemented | fenced code blocks render as `<pre>` blocks without raw HTML injection |
| Low-noise activity grouping | Implemented | `ChatStream.ActivityList` |
| Tool failure detail surfaced | Implemented | `toolFailureDetail`, run summary tests |
| Stream failure notice | Implemented | `describeLiveRunError`, `RunErrorNoticePanel` |
| Run setup failure notice | Implemented | `describeComposerSendError`, `RunErrorNoticePanel` |
| Polling fallback explicit UI proof | Partial | Runtime can expose stream mode; automated fallback scenario is not currently explicit |

### 1.7 Tool activity, approvals, and pending actions

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Tool activity row | Implemented | `ToolCallCard`, `ChatStream.ActivityList` |
| Humanized tool labels | Implemented | `ToolCallCard.humanToolLabel`, `humanizeRunEvent` |
| Inline approval card | Implemented | `ToolCallCard` ask mode, `RunConsolePage` pending confirmations |
| Review diff from approval | Implemented | `reviewDiff`, Inspector `diff` tab |
| Approve once | Implemented | `decidePendingAction`, confirmation decide API |
| Deny | Implemented | `decidePendingAction`, confirmation decide API |
| Pending actions drawer | Implemented | `ActionsRequiredDrawer` |
| Status-bar pending action count | Implemented | `StatusBar` |
| Fixture approval blocked | Implemented | disabled buttons / explanatory error |
| Approval idempotency UI proof | Partial | UI calls server authority; explicit duplicate-click/idempotency automated test is not present |

### 1.8 Project files and changes

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Project Files tab | Implemented | `ProjectFilesPane` |
| File tree from artifacts/evidence/tool paths | Partial | `refreshProjectFiles`, `createFileTree` |
| File loading/empty/denied/error states | Implemented | `ProjectFilesPane` statuses |
| File selection opens Inspector file tab | Implemented | `selectFile`, `ContextualInspector` |
| Copy selected path | Implemented | Inspector diff tab |
| Live file content preview | Partial | Placeholder says public file content/read-range endpoint is required |
| Changes tab | Implemented | `ProjectFilesPane` |
| Changed files from artifacts/confirmations/tool/evidence | Partial | `refreshProjectChanges` path projection, no canonical diff endpoint |
| Diff viewer | Partial | Inspector shows known diff when available, otherwise clear unavailable placeholder |
| Approval-to-diff link | Implemented | Approval cards and Inspector controls |
| Accept/reject changes separate from confirmation | Guarded | Confirmation decision is the P0 action; revert is P1 |

### 1.9 Inspector, Developer Mode, and evidence

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Contextual Inspector on Workbench routes | Implemented | `ContextualInspector` |
| Base tabs: File / Diff / Approval / Activity | Implemented | `baseTabs` |
| Developer tabs: Scope / Trace / Evidence / Raw / Provider | Implemented | `developerTabs` gated by `developerMode` |
| Auto-switch to approval for selected confirmation/tool | Implemented | Inspector selected-object effect |
| Auto-switch file vs diff for selected path | Implemented | Inspector selected-object effect |
| RunPermissionBoundary view | Implemented | `sdk.runs.runPermissionBoundary`, Scope tab |
| RunProviderSurface view/explain | Implemented | `sdk.runs.providerSurface`, Provider tab |
| RunModelSurface view/explain | Implemented | Loaded and exported; summary not a dedicated user tab |
| Trace / activity timeline | Implemented | Evidence events rendered in Trace tab |
| Audit/evidence bundle fetch | Implemented | `client.fetchEvidence`, `trace`, `audit`, boundary/surface fetches |
| Export audit bundle JSON | Implemented | Electron save dialog or browser download fallback |
| Raw JSON hidden by default | Implemented | Raw tab is Developer Mode only |
| Copy IDs broadly | Partial | Selected path copy exists; general copy IDs are not comprehensively surfaced |

### 1.10 Diagnostics, settings, model configuration, and reference views

| Feature | Status | Primary implementation |
| --- | --- | --- |
| Connection & Runtime diagnostics drawer | Implemented | `UtilityDrawers.DiagnosticsDrawer` |
| Capability/governance health summaries | Implemented | `capabilityFromBootstrap`, diagnostics drawer |
| Settings page | Implemented | `SettingsPage` |
| Control Plane profile settings | Implemented | `SettingsPage` |
| Secure token status | Implemented | `SettingsPage`, Electron diagnostics |
| Developer Mode toggle and persistence | Implemented | `ui-store`, `TopCommandBar`, `SettingsPage` |
| Model selector | Implemented | `ModelSelectorPopover` |
| Model provider settings dialog | Implemented | `ConnectModelProviderDialog` |
| Env ref credential mode | Implemented | `saveModelProvider`, `{env:...}` |
| Local API key credential mode | Implemented | Waggle auth fallback, `{waggle_auth:...}` |
| Run-scoped inline model credential with `persist=false` | Implemented | `runtime-store.createWorkbenchRun` |
| Raw key not written to Waggle config / renderer localStorage | Implemented | Electron store guard, smoke/harness tests |
| Product Mode Reference content | Implemented | `SettingsPage` reference sections |
| Theme setting | Guarded | Dark-only P0; no theme switch |
| Sidecar lifecycle | Guarded | `not_implemented_p0` |
| Event mode preference setting | Gap | PRD setting listed; no visible user setting beyond runtime stream status |
| Local folder permission prompt detail | Partial | Native folder picker exists; no richer permission education flow |
| Diagnostics export | Partial | Audit bundle export exists; generic diagnostics export/copy is limited |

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
| Notification/shell bridge | Implemented | API exposed; no broad frontend workflows currently depend on it |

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
| Desktop harness | `npm run test:desktop:harness` / `scripts/desktop-harness-smoke.mjs` | Builds Electron, runs mock Control Plane, drives real renderer via CDP through project open, task submit, SSE deltas, approval, changes, Developer Mode, diagnostics, settings, model credential injection. |
| Live UI smoke | `node scripts/tests/live-ui-send.mjs` | Requires live Control Plane; validates real UI send and SSE deltas. |

### 2.1 Feature-to-test-code traceability

| Feature group | Test case IDs | Executable command | Test code |
| --- | --- | --- | --- |
| Startup, connection, routing | FE-CON-01..FE-CON-05 | `npm run test:frontend:user-flows`; `npm test` guard | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/navigation-and-gateway.test.ts`; `scripts/tests/smoke/runtime-control-plane.test.ts` |
| Project lifecycle | FE-PRJ-01..FE-PRJ-03 | `npm run test:frontend:user-flows`; manual Electron for arbitrary local folder | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/runtime-control-plane.test.ts`; `scripts/tests/smoke/navigation-and-gateway.test.ts` |
| Session lifecycle | FE-SES-01..FE-SES-04 | `npm run test:frontend:user-flows`; `npm test` guard | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/workbench-shell.test.ts`; `scripts/tests/smoke/runtime-control-plane.test.ts` |
| Composer, AgentPackage, model, run creation | FE-RUN-01..FE-RUN-09 | `npm run test:frontend:user-flows`; `npm test` guard | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/run-composer.test.ts`; `scripts/tests/smoke/runtime-control-plane.test.ts`; `scripts/tests/smoke/inspector-and-model-surfaces.test.ts` |
| Streaming chat and errors | FE-CHAT-01..FE-CHAT-09 | `npm run test:frontend:user-flows`; live/manual for backend error variants | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/run-composer.test.ts` |
| Approvals and pending actions | FE-APP-01..FE-APP-07 | `npm run test:frontend:user-flows`; manual/live for deny and duplicate-click variants | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/run-composer.test.ts`; `scripts/tests/smoke/inspector-and-model-surfaces.test.ts` |
| Files, changes, diff review | FE-FILE-01..FE-FILE-05; FE-CHG-01..FE-CHG-04 | `npm run test:frontend:user-flows`; manual/live for real file content/diff | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/workbench-shell.test.ts`; `scripts/tests/smoke/runtime-control-plane.test.ts`; `scripts/tests/smoke/inspector-and-model-surfaces.test.ts` |
| Inspector, Developer Mode, evidence | FE-DEV-01..FE-DEV-07 | `npm run test:frontend:user-flows`; `npm test` guard | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/inspector-and-model-surfaces.test.ts`; `scripts/tests/smoke/workbench-shell.test.ts` |
| Diagnostics, settings, model config, reference | FE-SET-01..FE-SET-08 | `npm run test:frontend:user-flows`; manual Electron for provider save variants | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/inspector-and-model-surfaces.test.ts`; `scripts/tests/smoke/runtime-control-plane.test.ts` |
| Renderer/Electron/security boundaries | FE-SEC-01..FE-SEC-05 | `npm run test:frontend:user-flows`; `npm test` guard | `scripts/desktop-harness-smoke.mjs`; `scripts/tests/smoke/renderer-boundaries.test.ts`; `scripts/tests/smoke/runtime-control-plane.test.ts` |
| Visual, accessibility, performance obligations | FE-VIS-01..FE-VIS-02; FE-A11Y-01..FE-A11Y-02; FE-PERF-01..FE-PERF-03 | `npm run test:frontend:matrix`; manual/load QA | `scripts/tests/smoke/frontend-feature-matrix.test.ts`; this document |

## 3. Frontend test-case design

### 3.1 Startup, connection, and routing

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-CON-01 | First launch without valid server profile | Harness or manual | Start window appears; connect panel visible; project actions disabled; diagnostics available. |
| FE-CON-02 | Save valid Control Plane URL and optional token | Harness/live | Connection becomes connected; URL is reused; token is not in renderer localStorage. |
| FE-CON-03 | Invalid server URL or unreachable Control Plane | Harness/manual | Real error is shown; Retry/Edit Server/Diagnostics paths are visible; no fake success state. |
| FE-CON-04 | Last Project and Session restore | Smoke + harness | `/` redirects to last valid session; archived/missing session falls back to Workbench or Start. |
| FE-CON-05 | Workbench route guard while offline/fixture/non-SDK project | Smoke/manual | User is redirected to `/start`; no fixture project is treated as live. |

### 3.2 Project and Session lifecycle

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-PRJ-01 | Create managed workspace Project | Harness/live | Request uses `templateId=desktop-default`, `managed_workspace` filesystem config, and typeless project semantics. |
| FE-PRJ-02 | Open local folder Project | Manual Electron + live | Native directory picker opens; created project uses `process_local` with `desktop_local` placement; project opens in Workbench when the selected physical folder is visible to the Control Plane/sidecar, otherwise a clear mount/sidecar error is shown. |
| FE-PRJ-03 | Archive Project | Harness/manual | Project disappears from recent live projects; errors are surfaced if archive fails. |
| FE-SES-01 | Create Session from sidebar | Harness/live | Session route opens; session appears in list; selected object is session. |
| FE-SES-02 | Create Session from top bar | Harness/live | New Session button creates a persistent session and navigates to it. |
| FE-SES-03 | Rename Session | Manual/live | New title persists after refresh; empty title is ignored/rejected. |
| FE-SES-04 | Archive Session | Harness/manual | Session disappears; route returns to project Workbench; archived route shows unavailable warning. |

### 3.3 Composer, model/agent selection, and run creation

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-RUN-01 | Start new task from Empty Workbench | Harness | Session-scoped run is created; no project-scoped run is used; route remains session-first. |
| FE-RUN-02 | Send follow-up in existing Session | Harness/live | New user message appends; assistant pending state appears; route does not switch to run-centric URL. |
| FE-RUN-03 | Enter vs Shift+Enter composer behavior | Manual/harness | Enter sends; Shift+Enter inserts newline; IME composition does not send. |
| FE-RUN-04 | Stop active run | Manual/live | Stop button or Escape calls cancel endpoint; errors are visible if cancel fails. |
| FE-RUN-05 | AgentPackage selection | Smoke/manual | Runnable packages are selectable; non-runnable packages are disabled; selected package is sent in run request. |
| FE-RUN-06 | Reasoning effort selection | Smoke/manual | Auto omits explicit setting; low/medium/high map to run model settings. |
| FE-RUN-07 | Missing model credential | Smoke/manual | Composer blocks send; model provider dialog opens; error explains required action. |
| FE-RUN-08 | Env-ref model credential | Harness/manual | Run request carries `credential.type=env_ref`; no raw key in metadata. |
| FE-RUN-09 | Local API key model credential | Harness | Config stores `{waggle_auth:provider}`; auth fallback stores raw key; run request uses `inline_api_key`, `persist=false`. |

### 3.4 Streaming, chat, and errors

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-CHAT-01 | Assistant `message.delta` stream | Smoke + harness | Text deltas concatenate once; repeated full partial content is not duplicated. |
| FE-CHAT-02 | Hidden thinking content | Smoke/manual | Thinking deltas are hidden in normal mode; visible only when Developer Mode allows it. |
| FE-CHAT-03 | Persisted Session messages | Live/manual | Reload or re-open session shows prior user/assistant messages. |
| FE-CHAT-04 | Markdown and code block rendering | Smoke + manual | Basic inline code, bold text, and fenced code blocks render readably without raw HTML execution. |
| FE-CHAT-05 | Tool activities collapsed by default | Harness/manual | Product-visible chat stays low-noise; activity count is expandable. |
| FE-CHAT-06 | Tool failure transparency | Smoke/live | `tool.call.failed`, schema errors, and `run_workspace_view_required` are visible even if run succeeds. |
| FE-CHAT-07 | Run setup 500/401 | Smoke/live | Composer shows raw error and user impact; diagnostics remain available. |
| FE-CHAT-08 | Stream failure after run starts | Smoke/live | Chat shows live-update failure; does not replace with fake assistant success. |
| FE-CHAT-09 | Polling fallback | Manual/live gap | If Control Plane reports non-SSE stream mode, UI should indicate fallback and continue updates. |

### 3.5 Approvals and pending actions

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-APP-01 | Workspace patch asks for approval | Harness | Inline approval card appears with human summary, affected file, Review diff, Approve, Deny. |
| FE-APP-02 | Review diff from approval | Harness | Inspector switches to Diff and shows target path/change placeholder or diff content. |
| FE-APP-03 | Approve once | Harness/live | Confirmation decision endpoint receives approve; pending action clears or run resumes. |
| FE-APP-04 | Deny | Manual/live | Decision endpoint receives deny; UI shows safe failure or cleared pending action. |
| FE-APP-05 | Actions Required drawer | Harness/manual | Drawer lists pending confirmations and supports inspect/approve/deny. |
| FE-APP-06 | Fixture approval guard | Manual | Demo approval cannot submit to live API; user sees explanatory message. |
| FE-APP-07 | Duplicate approval click | Manual/live gap | Repeated click should not create misleading state; server authority/result is shown. |

### 3.6 Files, changes, and diff review

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-FILE-01 | Project Files ready from artifacts/evidence | Harness | Files tab shows path tree and modified/generated markers. |
| FE-FILE-02 | File listing unavailable | Manual/mock | Empty/unavailable state explains missing public file tree/read endpoint and next expectation. |
| FE-FILE-03 | File listing denied | Manual/mock | Denied state is explicit and does not crash Workbench. |
| FE-FILE-04 | File selection | Harness/manual | Inspector opens File or Diff based on changed path status. |
| FE-FILE-05 | Search file tree | Manual | Query filters visible files and keeps empty state clear. |
| FE-CHG-01 | Changes from artifact/confirmation/tool/evidence | Harness | Changes tab includes affected path and source summary. |
| FE-CHG-02 | Diff unavailable placeholder | Harness/manual | UI says diff content is not available instead of faking diff. |
| FE-CHG-03 | Real diff content when SDK/backend provides it | Live gap | Diff renders before/after content and remains outside Developer Mode. |
| FE-CHG-04 | Copy path | Manual | Selected path is copied or a clipboard-unavailable message appears. |

### 3.7 Inspector, Developer Mode, and evidence

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-DEV-01 | Developer Mode off by default | Smoke/manual | Scope/Trace/Evidence/Raw/Provider tabs and raw IDs are hidden. |
| FE-DEV-02 | Toggle Developer Mode | Harness | Developer tabs appear; status bar shows Developer Mode; preference persists. |
| FE-DEV-03 | Scope / RunPermissionBoundary | Harness | Allowed/ask/denied tools render with boundary id only in Developer Mode. |
| FE-DEV-04 | Provider surface | Harness | RunProviderSurface summary renders and explains availability is candidate-only. |
| FE-DEV-05 | Trace timeline | Harness/manual | Events are summarized; unknown/missing events do not crash UI. |
| FE-DEV-06 | Evidence/audit export | Harness/manual | Export contains schema, run id, evidence, boundary, trace/audit/surface records, and unavailable errors. |
| FE-DEV-07 | Raw JSON | Manual | Raw tab only appears in Developer Mode and includes unavailable reasons without hiding errors. |

### 3.8 Diagnostics, settings, model config, and reference content

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-SET-01 | Settings Control Plane profile | Manual/Electron | URL/token save path works; token message describes safe storage. |
| FE-SET-02 | Diagnostics drawer refresh | Harness/live | Bootstrap/compatibility/doctor values refresh and capability checks update. |
| FE-SET-03 | Model selector search and disabled states | Manual | Search filters models; missing-key/invalid/disabled providers cannot be selected. |
| FE-SET-04 | Save env-ref provider | Manual/Electron | Waggle config stores `{env:KEY}` and selected model updates. |
| FE-SET-05 | Save local-key provider | Harness/manual | Waggle config stores `{waggle_auth:id}`; auth fallback stores raw key; UI clears input. |
| FE-SET-06 | Model settings popover | Manual | Reasoning default appears; unsupported advanced controls are clearly deferred. |
| FE-SET-07 | Product Mode Reference | Manual | User sees business-confirmation guidance without implying Desktop is product confirmation UI. |
| FE-SET-08 | Sidecar P1 boundary | Manual | Sidecar status is `not_implemented_p0`, not silently presented as available. |

### 3.9 Renderer, Electron, and security boundaries

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-SEC-01 | Renderer import boundary | Smoke | Renderer files do not import fs/path/child_process or Waggle core/runtime modules. |
| FE-SEC-02 | No raw server tokens in localStorage | Smoke/manual | Server token only uses secure token API in Electron; web preview does not persist token. |
| FE-SEC-03 | No raw model API keys in Waggle config/localStorage | Smoke + harness | Raw key absent from config and renderer localStorage; only auth fallback contains local key. |
| FE-SEC-04 | Renderer does not read local files directly | Smoke/manual | File views come through SDK/runtime projections; local folder path is passed via Electron dialog only. |
| FE-SEC-05 | Unknown events tolerated | Smoke/manual | Event reducer/chat rendering does not crash on unknown or dev-only events. |

### 3.10 Visual, accessibility, and performance

| ID | Scenario | Minimum layer | Key assertions |
| --- | --- | --- | --- |
| FE-VIS-01 | Low-noise default screen | Manual visual QA | Default UI centers Project/Session/task/action, not raw governance records. |
| FE-VIS-02 | Raw governance labels hidden by default | Smoke/manual | RunProviderSurface/Boundary/Trace/Evidence/Raw appear only in Developer Mode. |
| FE-A11Y-01 | Keyboard composer operation | Manual | Enter, Shift+Enter, Esc cancel, focus rings, approval buttons are keyboard reachable. |
| FE-A11Y-02 | Color is not sole risk indicator | Manual | Approval/error states include text, icon/label, and semantic message. |
| FE-PERF-01 | Long message stream | Manual/load gap | Chat remains usable for long streams; no duplicate delta blow-up. |
| FE-PERF-02 | Large changed-file list | Manual/load gap | 100 changed files can be searched and selected without obvious jank. |
| FE-PERF-03 | Large raw/evidence payload | Manual/load gap | Developer tabs do not freeze normal default UI; unavailable/raw errors remain visible. |

### 3.11 Automated user-flow script

`scripts/desktop-harness-smoke.mjs` is the primary executable frontend functional test. It performs these user-visible operations in order:

| Harness step | Covered cases | User operation performed by code |
| --- | --- | --- |
| Open Desktop and project | FE-CON-02, FE-CON-04 | Launch built Electron app with a saved Control Plane profile, wait for `Connected`, open `Harness Project`, verify Workbench tabs `Sessions`, `Files`, `Changes`. |
| Start task | FE-RUN-01, FE-RUN-05, FE-RUN-06 | Type a task into the Workbench composer and click the `Start task` button. |
| Watch stream and approval | FE-CHAT-01, FE-CHAT-05, FE-APP-01 | Wait for `Conversation`, streamed assistant text, `Action required`, and affected path; verify streamed partial text is not duplicated. |
| Review change | FE-APP-02, FE-FILE-04, FE-CHG-02 | Click `Review diff`, wait for `Diff`, and verify the affected file path is visible. |
| Approve | FE-APP-03 | Click `Approve` and verify the mock Control Plane received an approve decision. |
| Open Changes | FE-CHG-01, FE-FILE-01, FE-CHG-04 | Click `Changes`, select the affected path, and verify `Copy path` is available. |
| Developer Mode | FE-DEV-02, FE-DEV-03, FE-DEV-04, FE-DEV-05 | Click `DEV`, open `Scope`, and verify `RunPermissionBoundary` is visible. |
| Diagnostics and Settings | FE-SET-02, FE-SET-05, FE-SEC-03 | Open diagnostics and settings, verify model/provider text, and assert raw model key is not written to Waggle config while run request uses run-scoped credentials. |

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
| FE-CON-03 | Stop Control Plane or set URL to an unreachable host. | Open Start or connection dialog; enter bad URL; click Save & Connect. | Real connection error is shown; Retry/Edit Server/Diagnostics are visible; app does not enter fake connected state. |
| FE-CON-05 | Use an offline or fixture route manually. | Navigate to a Workbench URL while disconnected. | App redirects to Start or shows connection-required UI; fixture project is not treated as live. |
| FE-PRJ-02 | Run Electron with live Control Plane. | Click Open Local Folder; choose a local directory. | Native directory picker opens; resulting Project opens when the selected physical folder is visible to the Control Plane/sidecar; Docker-only visibility failures explain that Desktop will not substitute `/tmp` or `/app`. Project settings/Doctor describe the process_local desktop filesystem binding. |
| FE-PRJ-03 | Have at least one live Project. | From Start, hover/select a Project and click Archive. | Project is archived/removed from recent list or an explicit backend error is shown. |

#### Session and composer manual cases

| Case | Setup | User actions | Expected user-visible result |
| --- | --- | --- | --- |
| FE-SES-03 | Open a live Project with at least one Session. | Open session menu or sidebar; click Rename; enter a new title. | New title appears after refresh/reopen; empty title is ignored or rejected with clear error. |
| FE-SES-04 | Open a live Project with a Session. | Archive the Session, then try its old URL. | Session disappears; old route shows unavailable/archived guidance or returns to Project Workbench. |
| FE-RUN-02 | Open an existing Session. | Type a follow-up message and click Send / press Enter. | User message appends; assistant pending/streaming state appears; URL remains `/session/:sessionId`. |
| FE-RUN-03 | Focus composer textarea. | Press Enter, Shift+Enter, and use an IME composition if available. | Enter sends; Shift+Enter inserts newline; IME composition does not prematurely send. |
| FE-RUN-04 | Start a long-running live run. | Click Stop or press Esc. | Cancel request is sent; UI shows stopped/cancelled or clear error if backend rejects. |

#### Streaming, error, and approval manual cases

| Case | Setup | User actions | Expected user-visible result |
| --- | --- | --- | --- |
| FE-CHAT-03 | Have a Session with prior user/assistant messages. | Refresh the app or switch away and return to the Session. | Previous user and assistant messages are visible; run history is session-centric. |
| FE-CHAT-04 | Use a model response containing inline code, bold text, and fenced code. | Send a task that asks for a Markdown answer with a code block. | Inline code/bold and fenced code render readably; raw HTML is not executed. |
| FE-CHAT-07 | Configure invalid model credential or force backend 500. | Send a task from composer. | Composer shows raw 401/500/provider text and user impact; no fake assistant success is shown. |
| FE-CHAT-08 | Interrupt SSE stream after run starts. | Start a run; stop network/backend stream. | UI shows live-update failure/reconnecting guidance and Diagnostics remains available. |
| FE-CHAT-09 | Use a backend mode where SSE is unavailable but polling is available. | Start a run and observe updates. | Status indicates non-SSE/polling mode and run still updates; if unsupported, record backend boundary. |
| FE-APP-04 | Trigger a live approval request. | Click Deny. | Deny decision is sent; run fails safely or clears pending action according to server response. |
| FE-APP-06 | Use fixture/demo approval UI. | Try to approve/deny. | Button is disabled or explanatory message says demo approval cannot submit to live API. |
| FE-APP-07 | Trigger a live approval request. | Double-click Approve or click Approve twice quickly. | UI remains consistent; duplicate result follows server authority and no misleading success is shown. |

#### Files, changes, and diff manual cases

| Case | Setup | User actions | Expected user-visible result |
| --- | --- | --- | --- |
| FE-FILE-02 | Use a Project where backend exposes filesystem binding but no public file tree/read endpoint. | Open Files tab. | Clear unavailable state explains missing public endpoint; UI does not fake content. |
| FE-FILE-03 | Use a Project where file listing is denied by scope/policy. | Open Files tab. | Denied state is explicit and Workbench stays usable. |
| FE-FILE-05 | Use a Project with multiple projected file paths. | Type in Search files. | File list filters; empty state remains clear. |
| FE-CHG-03 | Use backend/tool that provides a real diff. | Trigger patch approval; click Review diff. | Diff renders before/after content outside Developer Mode. If backend does not expose diff, record as backend/API gap. |

#### Settings, security, visual, accessibility, and load manual cases

| Case | Setup | User actions | Expected user-visible result |
| --- | --- | --- | --- |
| FE-SET-01 | Open Electron Desktop. | Go to Settings; edit Control Plane URL/token; Save & Connect. | URL is saved; token is safe-storage only; UI reports save/connect result. |
| FE-SET-03 | Have several providers/models. | Open model selector; search; try disabled provider/model. | Search filters list; disabled/missing-key model cannot be selected. |
| FE-SET-04 | Open model provider settings. | Choose Env ref; save provider/model. | Waggle config contains `{env:KEY}`; UI selects model; no raw key is stored. |
| FE-SET-06 | Open Model settings popover. | Inspect reasoning/default settings. | Reasoning default is visible; unsupported controls are clearly deferred. |
| FE-SET-07 | Open Settings Product Mode Reference section. | Read reference cards. | Text explains business-level product confirmation and does not imply Desktop is product-owned confirmation UI. |
| FE-SET-08 | Open Settings Runtime/Sidecar section. | Inspect sidecar status. | Sidecar is labelled P1 / not implemented P0, not silently available. |
| FE-VIS-01 | Start normal Workbench without Developer Mode. | Observe default UI after opening a Project. | UI centers Project/Session/task/action; no raw governance wall appears. |
| FE-VIS-02 | Toggle Developer Mode off/on. | Compare Inspector tabs. | Raw governance tabs appear only in Developer Mode. |
| FE-A11Y-01 | Use keyboard only. | Navigate composer, send, Shift+Enter, Esc cancel, approval buttons. | Controls are reachable with visible focus and expected keyboard behavior. |
| FE-A11Y-02 | Trigger approval/error states. | Inspect labels and text. | Risk/error is indicated by text/icon/label, not color alone. |
| FE-PERF-01 | Use a long streaming response. | Observe scrolling and typing. | No duplicate delta blow-up; UI remains responsive. |
| FE-PERF-02 | Use 100 changed files. | Search and select changes. | Changes list remains usable without obvious jank. |
| FE-PERF-03 | Use large evidence/raw payload. | Open Developer tabs and Raw/Evidence. | Normal UI remains usable; Developer tab may be slower but does not freeze indefinitely. |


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
| Project Files content | File tree is projected from artifacts/evidence/tool paths; live file content/read-range endpoint is not available in the current public SDK path. | Tests should assert honest unavailable/placeholder states, not fake file content. |
| Diff content | Diff tab shows known fixture/provided diff or an explicit unavailable message. | Tests should cover both real diff when backend provides it and unavailable fallback. |
| `@` file mentions | Composer text advertises `@`, but no parser/attachment flow is implemented. | Treat as partial; do not claim full file mention behavior until implemented. |
| Command palette | Visual placeholder only. | Keep disabled/coming-soon assertion; do not include in P0 pass criteria. |
| Event mode preference | PRD lists as Settings item; current UI only reports runtime stream mode. | Mark as gap if P0 requires user-controlled preference. |
| Polling fallback | SDK/runtime can report event stream mode; explicit UI-driven fallback scenario is not automated. | Add mock/live test where SSE is unavailable and polling still updates. |
| Approval idempotency | UI sends server decision; duplicate-click behavior is not deeply tested. | Add manual/live duplicate-click case or disable-after-submit behavior. |
| Generic diagnostics export | Audit bundle export exists; diagnostics copy/export is limited. | Keep as partial unless a diagnostics export button exists. |
| Performance at PRD scale | Smoke/harness cover normal path, not 5000 events/100 changed files. | Add synthetic load tests before claiming long-run readiness. |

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
