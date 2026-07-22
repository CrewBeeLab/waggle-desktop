# Waggle Desktop Testing and Integration Acceptance

This document defines the test layers used to validate Waggle Desktop. Start with the smallest layer that proves your change, then add live acceptance only when the change depends on a real Control Plane, model provider, or tool runtime.

## 1. Static and smoke invariants

```bash
npm run typecheck
npm test
```

What this proves:

- TypeScript correctness.
- Renderer boundary constraints.
- Session-first UI assumptions.
- Runtime projection and run creation invariants.
- Model/config safety smoke checks.

`npm test` runs `scripts/tests/desktop-smoke.ts`, which dispatches focused smoke modules under `scripts/tests/smoke/`.

## 2. Production build checks

```bash
npm run build
npm run build:web
npm run test:bundle
```

Use these when changing bundling, Electron main/preload code, renderer imports, CSS, routing, or runtime code used by production builds. The bundle test keeps low-frequency routes and stable vendors split while enforcing entry and Run Console size budgets.

## 3. Electron Desktop harness

```bash
npm run test:desktop:harness
```

The harness starts a mock Waggle Control Plane, builds the Electron app, opens the real Electron renderer through Chrome DevTools Protocol, and drives the main workbench flow.

It verifies:

1. connection to a Control Plane profile;
2. Project Workbench navigation;
3. the single Workbench Activity Rail and its Sessions / Files / Changes surfaces;
4. searchable Command Palette navigation through click and `Ctrl+K`, including initial focus, Tab wrapping, Esc close, and trigger-focus restoration; empty Inspector default collapse plus explicit top-bar panel toggle;
5. minimum-width Workbench behavior: Inspector auto-collapse, usable Composer width, and explicit overlay detail inspection without Conversation reflow;
6. Composer Agent/Reasoning listbox and searchable Model picker keyboard operation, recoverable no-result search, above-Composer placement, Model settings modal focus, completed Markdown code-copy feedback, accessible GFM tables with keyboard-focusable local overflow, reading-position preservation plus Jump to latest, Esc/outside dismissal, and trigger-focus restoration without Run cancellation;
7. composer submission;
8. session-scoped run creation;
9. streaming `message.delta` rendering without repeated full partial text, including SSE interruption, two transient replay failures, visible reconnecting/polling status, and ordered recovery;
10. collapsed tool activity;
11. inline approval card and decision flow;
12. governed diff summary/file fetch, patch rendering, consolidated changed paths, and diff-first approval gating;
13. a 100-file Changes workload with bounded timeline preview, deferred search, exact selection, semantic selected state, and lazy per-file diff loading;
14. a 1,000-event Developer payload with a 100-row Activity window, bounded Raw preview, and replay-safe confirmation refresh coalescing;
15. keyboard focus visibility, modal focus entry/trapping/restoration for Command Palette, Diagnostics, and Session actions; Session menu first-focus/arrow/Esc/outside-pointer behavior; safe rename/archive dismissal; latest-Run status consistency in the selected Session row; Esc overlay precedence, Shift+Enter non-submission, slash-command selection, and one explicit Esc cancellation;
16. truthful Status Bar affordances: idle states remain static and transport status opens Diagnostics;
17. accessible names for every visible Workbench button in the exercised state;
18. governed file search with exact match and query-specific empty state;
19. file selection preserving the active Session/Run context across navigation and reload;
20. an ordinary product-only Task history that rejects developer visibility, message fragments, payloads, raw types, and identifiers; injected `503` retries fail closed and recover in place, while the four ordinary Inspector tabs remain fully visible without horizontal overflow;
21. Developer Mode scope data;
22. lazy Settings route loading through Electron `file://`;
23. Diagnostics and Settings access;
24. an injected new-task `500` rendered as one accessible, transparent error notice with the real backend code, user impact, preserved draft, no fake Conversation, Diagnostics focus management, and a stable idempotency key across SDK retries;
25. a configured default model with a missing `{waggle_auth:...}` credential blocks Run creation, preserves the draft, exposes one accessible recovery alert, opens model provider settings with contained focus, and restores the Composer trigger on Esc;
26. Waggle model config/auth fallback: temp config uses `{waggle_auth:zai}`, local auth stores the raw key, run payload carries `modelRequest.credential.type="inline_api_key"` with `persist=false`, and config does not contain the raw key; Markdown and Electron external navigation share an `http/https/mailto` protocol allowlist.
27. two independently active Session Runs: the second public event stream stays open for 15 seconds without stealing foreground focus, then completes independently; one-watcher baseline, second-watcher increment, and 8-second steady resource samples are gated for the complete Electron process tree and renderer heap.
28. two Session-specific unsent drafts: pointer navigation and a full Renderer reload restore each exact draft independently; Electron renderer storage contains no draft text, while Main-process storage is inspected for hashed scope keys, OS-encrypted ciphertext, and bounded entries.

This test does not require a live backend or external model provider. It is the local regression guard for frontend, Electron shell, IPC, routing, and run request behavior.

On Windows, the Harness writes the privacy-safe aggregate resource report to `.local/desktop-run-watch-performance-artifacts/latest.json`. It contains watcher counts, duration, budgets, process/heap samples, deltas, and pass/fail only. Before writing, the Harness rejects known Project/Session/Run identifiers, paths, prompt text, and the runtime-generated test Token. This 15-second two-Run gate is a marginal-cost regression guard, not a substitute for multi-hour or higher-cardinality soak testing.

## 3.1 Reusable UI interaction skill

The repository includes `.codex/skills/frontend-ui-interaction-testing`, a project-local Codex skill and dependency-free CDP toolkit. The generic scripts contain no Waggle routes, product labels, or selectors. Waggle-specific cases live separately in `tests/ui/waggle-desktop.cases.json` so another Chromium/Electron project can copy the skill and author its own case file.

Validate the toolkit and project cases:

```bash
npm run test:ui-toolkit
```

Run the current production Desktop and execute the reusable interaction suite:

```powershell
npm run build
powershell -ExecutionPolicy Bypass -File scripts/desktop-start-current.ps1 -StopExisting -PreserveState -DebugPort 19224
npm run test:desktop:ui-cases:live-safe
npm run test:desktop:project-picker
```

`desktop-start-current.ps1` launches the existing `dist-electron` output. It does not compile changed source, so production UI acceptance after a code change must build first. `test:desktop:ui-cases:live-safe` is the arbitrary-deployment gate: it requires only a healthy Control Plane with at least one Project and performs zero Session/Run/model mutations. The unfiltered `test:desktop:ui-cases` command is the controlled-fixture catalog; Session management, terminal replay, and structured Quota recovery cases require the matching Ready/Done/Failed fixtures and must fail visibly when those preconditions are absent. The runner never creates or executes a paid model task to make those fixtures appear. Confirm the target route/precondition before running any selected suite: Workbench cases require a restored Workbench, while Project-picker cases finish on `/start`.

The suite covers semantic click/input/keyboard operations, focus restoration, target geometry, viewport containment, responsive emulation, overflow, redacted CDP Network request counts, and PNG capture. Artifacts and `report.json` are written below `.local/ui-test-artifacts`. Agents must inspect relevant screenshots; a green DOM report is not a substitute for visual QA. Network evidence stores URL paths and query keys only, never headers, bodies, credentials, or query values.

Add or change cases by following the skill's `references/test-design.md` and `references/case-format.md`. Keep backend fixture orchestration in this repository's harness and keep the reusable skill project-neutral.

For a different Chromium/Electron repository, copy the complete skill folder into `.codex/skills` and scaffold a project-owned catalog:

```bash
node .codex/skills/frontend-ui-interaction-testing/scripts/init-ui-test-project.mjs \
  --project-root /path/to/product \
  --cases tests/ui/product.cases.json \
  --suite "Product interaction acceptance" \
  --title-includes "Product"
```

The initializer only wires the schema and a generic shell smoke. The target project must replace or extend that case with its own feature IDs, semantic selectors, launch adapter, fixtures, and live-backend checks.

## 4. Live Control Plane smoke

```bash
node scripts/tests/live-ui-send.mjs
```

To require proof that the rendered Conversation changes before the durable
assistant message is available:

```powershell
$env:WAGGLE_DESKTOP_LIVE_REQUIRE_REALTIME_UI='1'; node scripts/tests/live-ui-send.mjs
```

This mode samples semantic `[data-message-role="assistant"]` Thinking and answer
blocks every 120 ms and fails unless it observes at least two distinct non-empty snapshots before the
Session history contains the final assistant message. It catches buffering in
the renderer even when the Network panel shows continuously arriving SSE
events. Use a task that produces enough text or tool progress to yield multiple
snapshots; a one-token answer cannot prove incremental rendering. If the Run
reaches `failed`, `cancelled`, or `expired`, the gate reports that real terminal
state and the visible Desktop error before evaluating the snapshot count.

The live adapter opens the first visible semantic `Open project …` action when
no Project ID is supplied; it never depends on fixture display names. After a
send it accepts immediate `Starting` feedback, then allows up to 60 seconds for
the Control Plane to acknowledge Run creation and advance the Session/Run
route. A visible setup/task/500 failure ends the gate immediately rather than
being mislabeled as a navigation timeout.

While a foreground Run is active, Desktop also performs a five-second,
read-only terminal reconciliation against the exact public Run. This is a
safety net for an SSE connection that remains open but misses its terminal
event: a terminal authority response updates the Session, reloads durable
messages, and stops the live reader without executing, cancelling, or retrying
the Run. An SSE that yields no data for five seconds is cancelled and continued
through ordered replay, so a nominally open socket cannot keep the UI falsely
active forever.

The same run records both `submitToVisibleFeedbackMs` and
`clickToVisibleFeedbackMs`. The latter is measured in one renderer execution
context from the actual button click to the first `Starting`, `Sending`, or
active-header DOM state, so CDP round trips and draft entry do not inflate the
interactive feedback budget.

Set `WAGGLE_DESKTOP_LIVE_REASONING_EFFORT=low` to make a latency-sensitive
acceptance Run explicitly use the Desktop's Low reasoning option instead of a
persisted user/default setting. This drives the real composer selector and does
not bypass normal Run creation.

The runner waits up to ten minutes for a durable assistant message by default,
which accommodates model providers whose reasoning phase can legitimately run
longer than the initial three-minute smoke window while remaining bounded. Set
`WAGGLE_DESKTOP_LIVE_COMPLETION_TIMEOUT_MS` to tune that gate between 60,000 and
3,600,000 ms. The higher explicit ceiling supports governed long-chain acceptance;
the default remains ten minutes. A timeout reports the public Run status, event count, last sequence,
and last event type so a silent stream can be distinguished from a model that
continues emitting but does not converge.

Set `WAGGLE_DESKTOP_LIVE_EVENT_PREFERENCE=polling` to verify the restrictive-
network path. The runner changes the preference through Settings, verifies the
pressed/persisted state, then records only redacted request paths and query-key
names through CDP. The exact new Run must issue ordered `/events` replay
requests and must issue zero `/events:stream` or `/events/stream` requests.
Ordinary mode intentionally keeps the low-noise `Live updates ready` label, so
the gate does not mistake the absence of the Developer Mode label `Polling
live` for a transport failure.

To exercise a real confirmation decision through the Desktop UI:

```powershell
$env:WAGGLE_DESKTOP_LIVE_DECISION='approve'; node scripts/tests/live-ui-send.mjs
$env:WAGGLE_DESKTOP_LIVE_DECISION='deny'; node scripts/tests/live-ui-send.mjs
```

`WAGGLE_DESKTOP_LIVE_DECISION` accepts `approve` or `deny`. The legacy
`WAGGLE_DESKTOP_LIVE_AUTO_APPROVE=1` remains an approve-only compatibility
switch.

To prove real Session rename persistence without modifying an existing user
Session, create a test Session and enable the rename gate:

```powershell
$env:WAGGLE_DESKTOP_LIVE_NEW_SESSION='1'
$env:WAGGLE_DESKTOP_LIVE_VERIFY_SESSION_RENAME='1'
node scripts/tests/live-ui-send.mjs
```

The live runner fails closed when its Electron CDP connection closes, errors, or stops answering. Connection and request-level deadlines must reject the active Agent test with the affected CDP method; never leave a pending UI assertion waiting indefinitely after the renderer disappears.

The gate uses the UI to reject an empty title, apply a unique title, reload and
verify both Session navigation surfaces, restore the original title, and reload
again. It never updates Session metadata directly through a test-only API path.

To verify successful archive and clean up that test Session in the same run:

```powershell
$env:WAGGLE_DESKTOP_LIVE_NEW_SESSION='1'
$env:WAGGLE_DESKTOP_LIVE_VERIFY_SESSION_RENAME='1'
$env:WAGGLE_DESKTOP_LIVE_VERIFY_SESSION_ARCHIVE='1'
node scripts/tests/live-ui-send.mjs
```

The archive gate refuses to run without `WAGGLE_DESKTOP_LIVE_NEW_SESSION=1`.
It confirms the dialog starts on the safe Cancel action, archives through the
Desktop UI, removes the Session from the route and active navigation, checks
that the default API list excludes it while `includeArchived=true` reports
`status=archived`, then reloads and verifies it does not return.

Failure cleanup is also session-safe: when `WAGGLE_DESKTOP_LIVE_NEW_SESSION=1`
created the acceptance Session, an interrupted or failed gate cancels only its
exact non-terminal Run and archives only that test Session. Existing user
Sessions and Projects are never selected for cleanup.

Requirements:

- a live Waggle Control Plane at `http://127.0.0.1:8787` unless overridden by environment;
- at least one usable project;
- a working model configuration.

What this proves:

- Electron UI can connect to a real Control Plane;
- a real user message can create a session run;
- SSE stream emits `message.delta`;
- SDK 0.8.9 slim deltas render from `messagePartId`, `kind`, and `delta` without
  waiting for contiguous sequence numbers or a durable final message;
- realtime-gated mode observes multiple user-visible snapshots before durable
  completion instead of merely counting backend events;
- ordered replay restores completed text/thinking/tool history before an active Run continues over SSE;
- UI receives assistant output;
- approve/deny decisions can be driven through the actual inline confirmation UI;
- common setup failures such as `500` are not hidden.

## 5. Live model and tool acceptance

Use this layer when validating model credentials, provider runtime behavior, or real tools such as `workspace.artifact.create`.

Checklist:

1. Configure a model in Desktop Settings or Waggle CLI using `~/.config/waggle/config.json` plus `~/.local/share/waggle/auth.json`.
2. Confirm config contains only `{env:...}` or `{waggle_auth:...}` references.
3. Send a real task through the Desktop UI.
4. Verify run payload uses the intended `modelRequest`:
   - `{waggle_auth:provider}` -> `inline_api_key`, `persist=false`;
   - `{env:KEY}` -> `env_ref`.
5. Inspect `/waggle/v1/runs/:runId/events` and `/waggle/v1/runs/:runId/evidence`.
6. Confirm raw keys do not appear in evidence, trace, callbacks, UI text, git, or ordinary metadata.
7. Confirm failures are surfaced honestly: `401`, `tool.call.failed`, schema validation errors, and workspace-view errors must be visible.

For a real Direct Mode shell check, use a unique marker and let the shell policy
decide whether approval is required:

```powershell
$marker = "WAGGLE_PUBLIC_SHELL_$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
$env:WAGGLE_DESKTOP_LIVE_PROJECT_ID = 'your-project-id'
$env:WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_MARKER = $marker
$env:WAGGLE_DESKTOP_LIVE_EXPECT_TEXT = $marker
$env:WAGGLE_DESKTOP_LIVE_TASK = "Use shell.exec exactly once with command: echo $marker . Wait for the governed tool result, then report the exact stdout marker and exit code."
node scripts/tests/live-ui-send.mjs
```

The script discovers ToolCall IDs from canonical public RunEvents and hydrates
only individual public detail/preview routes. It verifies canonical success,
exit code, and final marker without using raw ToolCall list records. Set
`WAGGLE_DESKTOP_LIVE_REQUIRE_SHELL_OUTPUT_IN_ASSISTANT=1` for the stronger
comparison against `stdoutPreview`. Waggle `a51aa4e` introduced the required public preview surface with SDK 0.8.10; the current SDK 0.8.13 baseline satisfies
this gate using bounded Direct Mode previews while Product Mode remains hidden.

To prove that tool lifecycle events appear before the tool finishes, use a
deliberately slow, policy-safe command and require a visible running segment:

```powershell
$marker = "WAGGLE_SLOW_TOOL_$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
$env:WAGGLE_DESKTOP_LIVE_REASONING_EFFORT = 'low'
$env:WAGGLE_DESKTOP_LIVE_REQUIRE_REALTIME_UI = '1'
$env:WAGGLE_DESKTOP_LIVE_REQUIRE_TOOL_PROGRESS_UI = '1'
$env:WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_MARKER = $marker
$env:WAGGLE_DESKTOP_LIVE_REQUIRE_SHELL_OUTPUT_IN_ASSISTANT = '1'
$env:WAGGLE_DESKTOP_LIVE_TASK = "Use shell.exec exactly once to run this command: node -e `"setTimeout(function(){console.log('$marker')},4000)`". Then report the exact stdout in one short sentence."
node scripts/tests/live-ui-send.mjs
```

The gate samples `[data-tool-call-id][data-tool-status=running]` every 100 ms
and fails if only a terminal replay appears. Keep the command free of shell
control operators unless denial is the intended case; the shell guard must
surface its real denial reason. The final report includes submit-to-Run,
first-thinking, tool-start, tool lifecycle, approval wait, reported tool
duration, first-answer, and terminal timings.

To validate canonical shell terminal semantics through the real Desktop UI,
set `WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_STATUS`,
`WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_EXIT_CODE`, and optionally
`WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_STDERR`. Use one process invocation without
shell control operators so the Workspace Shell Policy evaluates execution
rather than rejecting command composition:

```powershell
# Spawn failure: failed, no exit code, bounded ENOENT reason.
$env:WAGGLE_DESKTOP_LIVE_TASK = 'Use shell.exec exactly once with this exact command string: waggle-command-that-does-not-exist. Do not change, wrap, or replace the command.'
$env:WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_STATUS = 'failed'
$env:WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_EXIT_CODE = 'none'
$env:WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_STDERR = 'Unable to start command (ENOENT).'
$env:WAGGLE_DESKTOP_LIVE_AUTO_APPROVE = '1'
node scripts/tests/live-ui-send.mjs

# Non-zero exit: failed, with preserved exit code and stderr preview.
$env:WAGGLE_DESKTOP_LIVE_TASK = 'Use shell.exec exactly once with this exact command string: node -e "process.stdout.write(''WCP_FE_015_NONZERO_OUT''),process.stderr.write(''WCP_FE_015_NONZERO_ERR''),process.exit(7)". Do not change, wrap, or replace the command.'
$env:WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_STATUS = 'failed'
$env:WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_EXIT_CODE = '7'
$env:WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_STDERR = 'WCP_FE_015_NONZERO_ERR'
node scripts/tests/live-ui-send.mjs

# Exit zero with stderr: succeeded; stderr alone is not failure evidence.
$env:WAGGLE_DESKTOP_LIVE_TASK = 'Use shell.exec exactly once with this exact command string: node -e "process.stderr.write(''WCP_FE_015_ZERO_STDERR'')". Do not change, wrap, or replace the command.'
$env:WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_STATUS = 'succeeded'
$env:WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_EXIT_CODE = '0'
$env:WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_STDERR = 'WCP_FE_015_ZERO_STDERR'
node scripts/tests/live-ui-send.mjs
```

The gate rejects `tool.call.denied` when a terminal execution result is
expected, checks the canonical event/public-view status and exit code, then
asserts the matching `[data-tool-call-id][data-tool-status]` segment in the
production renderer. It expands the row when needed and verifies the public
stderr preview is actually visible. It never infers status from stderr text.

Known boundary: if a backend tool returns `run_workspace_view_required` or a tool output schema failure, Desktop should display it. Tool success requires the Waggle runtime/Control Plane to provide the required workspace view and valid tool output.

## 6. Production Desktop performance gate

Build the current production renderer, keep a live Control Plane available with at least one active Project and Session, then run:

```powershell
npm run build
npm run test:desktop:performance
```

The gate starts three isolated Electron instances for cold startup and three matching restarts with the same temporary user data. It measures spawn-to-CDP, spawn-to-connected interactive shell, automatic Session restoration, the whole Electron process-tree working set/private memory, and renderer JS heap. Project IDs and Session IDs are used only in memory to seed restoration; the report contains only aggregate measurements, platform metadata, budgets, and pass/fail state at `.local/desktop-performance-artifacts/latest.json`.

The Windows release budgets are: CDP ready within 1 s, cold interactive within 2 s, restored Session interactive within 4 s, process-tree working set at most 525 MB, private memory at most 250 MB, and renderer JS heap at most 64 MB. The latest July 22, 2026 three-sample baseline on the current development machine measured 0.274 s maximum cold interactive, 1.152 s maximum restored interactive, 475.2 MB maximum working set, 174.0 MB maximum private memory, and 8.8 MB maximum renderer heap. These thresholds are regression budgets, not universal hardware claims; the privacy-safe current report is `.local/desktop-performance-artifacts/latest.json`.

Use `WAGGLE_DESKTOP_PERF_SAMPLES` to change repetition, `WAGGLE_CONTROL_PLANE_URL` for a different server, and `WAGGLE_DESKTOP_PERF_COLLECT_ONLY=1` only when establishing a new documented hardware baseline. The performance gate stays outside ordinary `npm run ci` because it requires Windows Electron and a live service.

### 6.1 Higher-cardinality watcher soak

Use the optional production Electron soak after changing background Run ownership, ordered replay, Session projection, notification delivery, or long-running resource behavior:

```powershell
npm run test:desktop:soak:quick
npm run test:desktop:soak
npm run test:desktop:soak:resilience
npm run test:desktop:soak:release
```

The quick gate holds eight independent Session/Run readers for two minutes; the standard gate holds them for ten. Both inject one eight-second outage. The resilience gate holds sixteen readers for twelve minutes and injects three non-overlapping 30/45/60-second outages. The scheduled release gate holds sixteen readers for two hours with 1/2/3/5-minute outages. Custom runs accept `--soak-ms=<duration>`, `--soak-runs=<2..16>`, and comma-separated `--soak-outages=<startMs>:<durationMs>,...`; invoke them through npm so the Harness owns the production build step.

Public `run.progress` events arrive at five different rates. During outages both SSE readers disconnect and polling receives real `503` responses. Every configured window records its own failed/recovered Run set, and every reader must recover from its existing sequence without executing or cancelling a Run. The foreground Session must remain selected and interactive, every background Session must converge through its own public terminal event, per-Run replay/stream fanout stays bounded, and the Electron process tree/Renderer heap remain within absolute and retained-growth budgets. Because the soak starts after the full Harness has loaded Settings, Markdown, Diff, Artifact, Developer, and other lazy chunks, Windows aggregate working set—which double-counts shared Chromium pages—has a wider ≤570 MB maximum and ≤565 MB p95 observation bound for eight readers. The fully loaded sixteen-reader resilience/release gate uses ≤580/575 MB; private memory remains ≤250 MB and Renderer heap ≤64 MB in both tiers. Peak growth remains ≤48/48/8 MB and final retained growth ≤24/24/4 MB respectively. The separate startup/restore gate keeps the stricter ≤525 MB working-set budget for its lighter product state.

Only two prioritized background readers may reserve SSE; approval and visited tasks win that budget, while overflow and Snapshot recovery use five-second ordered polling. SSE fallback also retains the five-second interval. All event replays for one Control Plane client share a two-permit foreground-priority coordinator; response headers for SSE and replay each have a five-second abortable deadline, and later failures keep capped exponential backoff with jitter. Repeated failures update the user-visible transport state every time, while the technical Electron console records only the first failure and the transition to maximum backoff. If a background AsyncIterable unexpectedly ends or throws before terminal, the registry preserves the desired target and restarts it with bounded backoff from the published cursor; terminal, explicit stop, and target removal never restart. This leaves connection-pool and native-buffer capacity for ordinary Control Plane requests without creating a second Run authority or allowing a blocked fetch to hold a permit forever. Background consumption keeps an exact reducer-local cursor, but only publishes the first cursor, 32-Event checkpoints, terminal, and stop to global state. Unchanged Session activity reaches React at most every 15 seconds; status, approval, and terminal changes remain immediate. The report at `.local/desktop-long-running-soak-artifacts/latest.json` is scanned for known identifiers, task text, paths, and the Harness token before writing. Active/complete screenshots remain separate visual evidence and must be inspected after the run.

## 7. Which layer should I run?

| Change | Minimum useful checks |
| --- | --- |
| Docs only | `npm test` if smoke tests assert the edited docs/scripts; otherwise manual review. |
| Renderer-only UI logic | `npm run typecheck` + `npm test` |
| Streaming/chat/run state | `npm run typecheck` + `npm test` + `npm run test:desktop:harness` |
| Electron main/preload/IPC | `npm run typecheck` + `npm test` + `npm run build` + `npm run test:desktop:harness` |
| Model config/credential handling | Full local checks + `npm run test:desktop:harness`; add live model acceptance with a valid provider key. |
| Packaging/install scripts | `npm run ci` + `npm run desktop:build-install` |
| Startup, restore, or resource-footprint release work | `npm run build` + `npm run test:desktop:performance` on the release Windows baseline. |

Do not mark live model/tool integration as fixed if the evidence shows backend/provider failures. Report the real failure and the responsible boundary.
