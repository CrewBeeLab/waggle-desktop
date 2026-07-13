# Runtime Adapters

## Electron

Launch the production build with a fixed remote debugging port, then point the case file at `http://127.0.0.1:<port>/json`. Keep user-data and backend setup in project scripts. The generic runner must not know Electron executable paths or application state.

For Waggle Desktop:

```powershell
npm run build
powershell -ExecutionPolicy Bypass -File scripts/desktop-start-current.ps1 -StopExisting -PreserveState -DebugPort 19224
npm run test:desktop:ui-cases
```

The launch script uses the existing `dist-electron` artifacts. Rebuild after source changes before claiming that a production screenshot or CDP result represents current code.

## Chromium Web App

Start the app normally, then launch Chrome/Chromium with `--remote-debugging-port=9222` and a disposable user-data directory. Set `target.page.urlIncludes` to select the app tab. Override discovery without editing cases:

```bash
node .codex/skills/frontend-ui-interaction-testing/scripts/run-ui-cases.mjs \
  --cases tests/ui/app.cases.json \
  --cdp http://127.0.0.1:9222/json
```

## React and Similar Frameworks

The `input` action calls the native value setter and dispatches bubbling `input` and `change` events. This keeps React-controlled inputs synchronized. Do not replace it with direct `element.value = ...` in project cases.

Use roles and accessible names for selectors. Add a durable `data-*` hook only when the UI has no meaningful semantic selector; avoid generated class names and DOM ancestry chains.

## Mock and Live Backends

- Project harnesses should own deterministic mock data, request logs, event streams, retries, and destructive cleanup.
- Live cases should use non-secret markers and governed public APIs. Do not encode credentials or real customer data in case JSON.
- Use the generic runner for UI operation and evidence; keep transport-specific assertions in the project's mock/live adapter when CDP cannot observe the authoritative result.

## Screenshots

The runner writes viewport PNGs and `report.json` under `.local/ui-test-artifacts` by default. After a run, inspect relevant PNGs with the agent's image viewer. Use semantic/geometry assertions as the gate and screenshots as visual evidence.

Node.js 22 or newer is required because the toolkit uses built-in `fetch` and `WebSocket` and has no third-party runtime dependencies.
