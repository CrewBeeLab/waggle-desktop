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
npm run desktop:start:current
```

## Hard rules

- Prefer `npm run desktop:start:current` for development acceptance; use installer/package paths only for packaging or release tasks.
- Do not hide backend/model/tool failures; show real `401`, `tool.call.failed`, schema, and workspace-view errors.
- Never write raw model API keys to Waggle config, renderer localStorage, git, traces, evidence, or ordinary metadata. Config stores only `{env:...}` or `{waggle_auth:...}`.
- Renderer must stay on the Waggle SDK HTTP/SSE boundary and must not import Waggle core/runtime/database/tool-provider modules.
- Session-first behavior: route/select/archive Sessions, not Runs.
