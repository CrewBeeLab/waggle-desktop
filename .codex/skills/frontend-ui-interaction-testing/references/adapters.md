# Runtime Adapters

## Project Integration

Copy the complete `frontend-ui-interaction-testing` skill folder into the target repository's `.codex/skills`, then run its `scripts/init-ui-test-project.mjs`. Commit the skill and the target project's `tests/ui/*.cases.json` together so future Agents receive both the generic execution capability and the project's independent acceptance contract.

Keep startup, fixture seeding, authentication, cleanup, and backend truth checks in target-owned scripts. The generated case catalog and generic CDP runner should remain runnable even if those adapters are replaced.

## Electron

Launch the production build with a fixed remote debugging port, then point the case file at `http://127.0.0.1:<port>/json`. Keep user-data and backend setup in project scripts. The generic runner must not know Electron executable paths or application state.

Example project-owned launch sequence:

```bash
npm run build
npm run ui:start:cdp
npm run ui:test
```

Define those commands in the target repository. The launch adapter should select an isolated or explicitly preserved user-data directory, start the current production artifact with a known CDP port, and wait for the discovery endpoint. Rebuild after source changes before claiming that a production screenshot or CDP result represents current code.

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
