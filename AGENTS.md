# Waggle Desktop Agent Notes

Read `docs/README.md` for the full documentation map.

## Code map

- `src/electron/`: Electron main/preload/shared desktop APIs.
- `src/app/`: shell, layout, navigation, UI state.
- `src/features/`: projects, workbench, runs/chat, models, settings.
- `src/shared/waggle/`: Waggle SDK boundary, runtime store, projections.
- `scripts/`: build/start/install and test harness scripts.
- `docs/`: task-focused engineering docs.

## Default validation

Use the smallest set that proves the change:

```bash
npm run typecheck
npm test
npm run build
npm run build:web
npm run test:desktop:harness
```

For live backend verification:

```bash
node scripts/tests/live-ui-send.mjs
npm run build
npm run desktop:start:current
```

## UI interaction testing skill

- Use `.codex/skills/frontend-ui-interaction-testing/SKILL.md` when designing or executing click, input, keyboard, focus, responsive-layout, geometry, overflow, network-causality, or screenshot tests.
- Keep the reusable CDP runner project-neutral. Waggle Desktop requirements and selectors belong in `tests/ui/waggle-desktop.cases.json` and `docs/frontend-feature-test-matrix.md`.
- Run `npm run test:ui-toolkit` after changing the skill or case format.
- Start the current production Desktop on debug port `19224`, then run `npm run test:desktop:ui-cases` for reusable live interaction cases or `npm run test:desktop:project-picker` for the Project-list Network gate. Inspect the generated PNGs under `.local/ui-test-artifacts` rather than treating DOM assertions as complete visual proof. Network reports retain only redacted URL paths/query keys; never add headers, bodies, credentials, or raw query values.

## Hard rules

- Prefer `npm run desktop:start:current` for development acceptance; use installer/package paths only for packaging or release tasks. When source changed, run `npm run build` first because the start command launches the existing `dist-electron` output and does not compile it.
- Do not hide backend/model/tool failures; show real `401`, `tool.call.failed`, schema, and workspace-view errors.
- Never write raw model API keys to Waggle config, renderer localStorage, git, traces, evidence, or ordinary metadata. Config stores only `{env:...}` or `{waggle_auth:...}`.
- Renderer must stay on the Waggle SDK HTTP/SSE boundary and must not import Waggle core/runtime/database/tool-provider modules.
- Session-first behavior: route/select/archive Sessions, not Runs.
