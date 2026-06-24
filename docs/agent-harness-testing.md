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
```

Use these when changing bundling, Electron main/preload code, renderer imports, CSS, routing, or runtime code used by production builds.

## 3. Electron Desktop harness

```bash
npm run test:desktop:harness
```

The harness starts a mock Waggle Control Plane, builds the Electron app, opens the real Electron renderer through Chrome DevTools Protocol, and drives the main workbench flow.

It verifies:

1. connection to a Control Plane profile;
2. Project Workbench navigation;
3. Sessions / Files / Changes surfaces;
4. composer submission;
5. session-scoped run creation;
6. streaming `message.delta` rendering without repeated full partial text;
7. collapsed tool activity;
8. inline approval card and decision flow;
9. diff/change navigation;
10. Developer Mode scope data;
11. Diagnostics and Settings access;
12. Waggle model config/auth fallback: temp config uses `{waggle_auth:zai}`, local auth stores the raw key, run payload carries `modelRequest.credential.type="inline_api_key"` with `persist=false`, and config does not contain the raw key.

This test does not require a live backend or external model provider. It is the local regression guard for frontend, Electron shell, IPC, routing, and run request behavior.

## 4. Live Control Plane smoke

```bash
node scripts/tests/live-ui-send.mjs
```

Requirements:

- a live Waggle Control Plane at `http://127.0.0.1:8787` unless overridden by environment;
- at least one usable project;
- a working model configuration.

What this proves:

- Electron UI can connect to a real Control Plane;
- a real user message can create a session run;
- SSE stream emits `message.delta`;
- UI receives assistant output;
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
