# Waggle Desktop UI Cases

This directory owns Waggle Desktop-specific interaction requirements. The reusable CDP driver, case schema, and Agent workflow live in `.codex/skills/frontend-ui-interaction-testing` and must remain free of Waggle routes, labels, selectors, and backend assumptions.

## Case asset

`waggle-desktop.cases.json` is the executable test catalog. Each case uses a stable `FE-*` ID that maps to `docs/frontend-feature-test-matrix.md` and stores:

- the user outcome and risk;
- semantic selectors and interaction steps;
- focus, geometry, responsive, overflow, network, and visual oracles;
- screenshot checkpoints for Agent visual inspection.

Keep deterministic mock transport and fixture logic in `scripts/desktop-harness-smoke.mjs`. Keep real Control Plane, model, SSE, approval, and tool acceptance in `scripts/tests/live-ui-send.mjs`. The declarative cases should operate the UI and verify browser-observable outcomes without embedding credentials or raw product payloads.

## Run

Build and start the current production renderer before executing cases:

```powershell
npm run build
powershell -ExecutionPolicy Bypass -File scripts/desktop-start-current.ps1 -StopExisting -PreserveState -DebugPort 19224
npm run test:desktop:ui-cases
```

Run one case while iterating:

```powershell
node .codex/skills/frontend-ui-interaction-testing/scripts/run-ui-cases.mjs --cases tests/ui/waggle-desktop.cases.json --case FE-SES-12
```

Artifacts are written to `.local/ui-test-artifacts/<run>/`. Inspect the relevant PNG files after every visual or layout change; `report.json` is the machine-readable interaction result.

## Add a case

1. Add or update the requirement in `docs/frontend-feature-test-matrix.md`.
2. Read the skill's `references/test-design.md` and `references/case-format.md`.
3. Add a project-specific case with stable semantic selectors.
4. Run `npm run test:ui-toolkit` to validate the schema and generic runner.
5. Execute the selected case against the production Desktop and inspect screenshots.
6. Run the broader harness or live acceptance when the behavior depends on mocked or real backend events.

For another Chromium or Electron project, copy the reusable skill directory, create that project's own `tests/ui/*.cases.json`, and supply a project-owned launch/fixture adapter. Do not copy Waggle's case file as a generic template for product behavior.

Bootstrap a new target repository after copying the skill:

```bash
node .codex/skills/frontend-ui-interaction-testing/scripts/init-ui-test-project.mjs \
  --project-root /path/to/product \
  --cases tests/ui/product.cases.json \
  --suite "Product interaction acceptance" \
  --title-includes "Product"
```
