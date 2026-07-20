# Waggle Desktop

Waggle Desktop is the reference desktop client and Direct Mode workbench for Waggle. It provides a Session-first UI for AgentRuns, streaming chat, tool calls, confirmations, RunPermissionBoundaries, evidence, diagnostics, and model configuration.

## Start here

- Full engineering documentation map: [`docs/README.md`](./docs/README.md)
- Build/install details: [`docs/build-install-implementation.md`](./docs/build-install-implementation.md)
- Test and integration acceptance: [`docs/agent-harness-testing.md`](./docs/agent-harness-testing.md)
- Model Catalog/Connection frontend integration: [`docs/model-catalog-connection-integration.md`](./docs/model-catalog-connection-integration.md)
- CI/CD and release artifacts: [`docs/cicd.md`](./docs/cicd.md)

## Fast local development start

Prerequisites: Node.js and a Waggle Control Plane at `http://127.0.0.1:8787` for live integration.

```bash
npm install
npm run build
npm run desktop:start:current
```

`desktop:start:current` launches the current repository build directly, writes a fixed local server profile for `http://127.0.0.1:8787`, and avoids installer/package version drift. Use this for normal development acceptance.

For Vite/Electron hot iteration only:

```bash
npm run dev
```

## Default validation

```bash
npm run typecheck
npm test
npm run build
npm run build:web
npm run test:desktop:harness
```

For live backend acceptance:

```bash
node scripts/tests/live-ui-send.mjs
```

## Runtime configuration contract

- Default Control Plane URL: `http://127.0.0.1:8787`.
- Waggle model config: `~/.config/waggle/config.json`.
- Local auth fallback: `~/.local/share/waggle/auth.json`.
- Server Catalog/Connections: loaded through `@crewbeelab/waggle-sdk` `client.models.*`; Catalog rows are discovery-only and active Connections are executable.
- Config stores only `{env:...}` or `{waggle_auth:...}` references; raw API keys must not be committed or written to ordinary metadata.
