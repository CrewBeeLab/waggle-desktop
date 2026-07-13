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
20. Developer Mode scope data;
21. lazy Settings route loading through Electron `file://`;
22. Diagnostics and Settings access;
23. an injected new-task `500` rendered as one accessible, transparent error notice with the real backend code, user impact, preserved draft, no fake Conversation, Diagnostics focus management, and a stable idempotency key across SDK retries;
24. a configured default model with a missing `{waggle_auth:...}` credential blocks Run creation, preserves the draft, exposes one accessible recovery alert, opens model provider settings with contained focus, and restores the Composer trigger on Esc;
25. Waggle model config/auth fallback: temp config uses `{waggle_auth:zai}`, local auth stores the raw key, run payload carries `modelRequest.credential.type="inline_api_key"` with `persist=false`, and config does not contain the raw key; Markdown and Electron external navigation share an `http/https/mailto` protocol allowlist.

This test does not require a live backend or external model provider. It is the local regression guard for frontend, Electron shell, IPC, routing, and run request behavior.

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
npm run test:desktop:ui-cases
npm run test:desktop:project-picker
```

`desktop-start-current.ps1` launches the existing `dist-electron` output. It does not compile changed source, so production UI acceptance after a code change must build first. Confirm the target route/precondition before running a selected suite: Workbench cases require a restored Workbench, while Project-picker cases finish on `/start`.

The suite covers semantic click/input/keyboard operations, focus restoration, target geometry, viewport containment, responsive emulation, overflow, redacted CDP Network request counts, and PNG capture. Artifacts and `report.json` are written below `.local/ui-test-artifacts`. Agents must inspect relevant screenshots; a green DOM report is not a substitute for visual QA. Network evidence stores URL paths and query keys only, never headers, bodies, credentials, or query values.

Add or change cases by following the skill's `references/test-design.md` and `references/case-format.md`. Keep backend fixture orchestration in this repository's harness and keep the reusable skill project-neutral.

## 4. Live Control Plane smoke

```bash
node scripts/tests/live-ui-send.mjs
```

To require proof that the rendered Conversation changes before the durable
assistant message is available:

```powershell
$env:WAGGLE_DESKTOP_LIVE_REQUIRE_REALTIME_UI='1'; node scripts/tests/live-ui-send.mjs
```

This mode samples visible Thinking and Waggle answer blocks every 120 ms and
fails unless it observes at least two distinct non-empty snapshots before the
Session history contains the final assistant message. It catches buffering in
the renderer even when the Network panel shows continuously arriving SSE
events.

To exercise a real confirmation decision through the Desktop UI:

```powershell
$env:WAGGLE_DESKTOP_LIVE_DECISION='approve'; node scripts/tests/live-ui-send.mjs
$env:WAGGLE_DESKTOP_LIVE_DECISION='deny'; node scripts/tests/live-ui-send.mjs
```

`WAGGLE_DESKTOP_LIVE_DECISION` accepts `approve` or `deny`. The legacy
`WAGGLE_DESKTOP_LIVE_AUTO_APPROVE=1` remains an approve-only compatibility
switch.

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
comparison against `stdoutPreview`. Waggle `a51aa4e` introduced the required public preview surface with SDK 0.8.10; the current SDK 0.8.11 baseline satisfies
this gate using bounded Direct Mode previews while Product Mode remains hidden.

Known boundary: if a backend tool returns `run_workspace_view_required` or a tool output schema failure, Desktop should display it. Tool success requires the Waggle runtime/Control Plane to provide the required workspace view and valid tool output.

## 6. Which layer should I run?

| Change | Minimum useful checks |
| --- | --- |
| Docs only | `npm test` if smoke tests assert the edited docs/scripts; otherwise manual review. |
| Renderer-only UI logic | `npm run typecheck` + `npm test` |
| Streaming/chat/run state | `npm run typecheck` + `npm test` + `npm run test:desktop:harness` |
| Electron main/preload/IPC | `npm run typecheck` + `npm test` + `npm run build` + `npm run test:desktop:harness` |
| Model config/credential handling | Full local checks + `npm run test:desktop:harness`; add live model acceptance with a valid provider key. |
| Packaging/install scripts | `npm run ci` + `npm run desktop:build-install` |

Do not mark live model/tool integration as fixed if the evidence shows backend/provider failures. Report the real failure and the responsible boundary.
