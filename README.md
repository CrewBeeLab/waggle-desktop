# Waggle Desktop

Waggle Desktop is Waggle's governed, Session-first agent workbench. Today it is the reference desktop client and Direct Mode console for AgentRuns, streaming chat, tool calls, confirmations, RunPermissionBoundaries, evidence, diagnostics, and model configuration. Its product direction is to become the durable control surface for parallel, explicitly orchestrated work across local and remote Waggle runtimes without moving execution authority into the renderer.

## Start here

- Full engineering documentation map: [`docs/README.md`](./docs/README.md)
- Product positioning and iteration direction: [`docs/product-direction.md`](./docs/product-direction.md)
- Build/install details: [`docs/build-install-implementation.md`](./docs/build-install-implementation.md)
- Test and integration acceptance: [`docs/agent-harness-testing.md`](./docs/agent-harness-testing.md)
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
- Config stores only `{env:...}` or `{waggle_auth:...}` references; raw API keys must not be committed or written to ordinary metadata.
