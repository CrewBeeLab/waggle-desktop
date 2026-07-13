---
name: frontend-ui-interaction-testing
description: Design, execute, and diagnose interaction-focused UI/UX tests for Chromium web apps and Electron renderers. Use when an agent must validate clicks, React-controlled input, keyboard behavior, focus restoration, overlays, responsive layouts, target sizing, overflow, network request causality/fanout, screenshots, or user-visible feedback; when converting product requirements into reusable frontend cases; or when integrating the same UI test driver into another project while keeping project-specific cases separate.
---

# Frontend UI Interaction Testing

Build evidence from the production UI, not only component source. Keep the reusable CDP driver in this skill and keep each project's requirements, selectors, and expected outcomes in a versioned JSON case file.

## Workflow

1. Read the project's `AGENTS.md`, architecture notes, launch command, and existing test matrix.
2. Derive user journeys and observable oracles. Read [test-design.md](references/test-design.md) before adding or materially changing cases.
3. Choose the smallest useful layer:
   - source/static checks for contracts and forbidden imports;
   - mock-backed production renderer for deterministic flows;
   - running app plus real backend for transport/model/tool truth;
   - visual inspection of captured PNGs for balance, clipping, hierarchy, and cognitive load.
4. Add project cases to a JSON file outside this skill. In a newly integrated project, scaffold the catalog first, then replace the generic smoke case with product requirements:

   ```bash
   node .codex/skills/frontend-ui-interaction-testing/scripts/init-ui-test-project.mjs \
     --project-root /path/to/product \
     --suite "Product interaction acceptance" \
     --title-includes "Product"
   ```

   Follow [case-format.md](references/case-format.md) and the bundled schema.
5. Validate cases before launching anything:

   ```bash
   node .codex/skills/frontend-ui-interaction-testing/scripts/validate-ui-cases.mjs tests/ui/project.cases.json
   ```

6. Build the production target after source changes, then start Electron/Chromium with a remote debugging port. Verify that the running asset hash or visible behavior comes from the new build. Read [adapters.md](references/adapters.md) when adding a new stack or launch adapter.
7. Execute selected cases or the suite:

   ```bash
   node .codex/skills/frontend-ui-interaction-testing/scripts/run-ui-cases.mjs \
     --cases tests/ui/project.cases.json \
     --case CASE-ID
   ```

8. Inspect every relevant screenshot with the available image viewer. Passing DOM assertions do not prove visual quality.
9. Classify failures at the responsible boundary: frontend, Electron shell, API/stream, model/provider, or fixture. Preserve real backend failures rather than masking them in UI code.
10. Update the project's feature matrix and regression command after a verified fix.

## Test Design Rules

- Assert user-visible state, causality, focus, feedback timing, and recovery. Do not merely assert that a component exists.
- Prefer stable semantic selectors in this order: role + accessible name, `aria-label`, associated label, durable title, project-owned `data-*`; use CSS structure only when no semantic hook exists.
- Exercise pointer, keyboard, and scrolling paths for high-frequency, modal, or vertically distributed actions.
- Test controlled inputs through the runner's `input` action; it uses the native value setter and bubbling events required by React.
- Pair screenshots with geometric or semantic assertions. Screenshots alone are hard to gate; DOM assertions alone miss imbalance and overlap.
- Use the `scroll` action for off-screen content instead of hiding scroll side effects in `assertExpression`.
- The `screenshot` action waits for fonts and a stable compositor frame, then captures once. It retries a transient CDP capture failure once, while permanent errors and exhausted retries remain test failures. For transient overlays, set the screenshot step's optional `selector`; the runner verifies that checkpoint before capture and again before a retry so evidence cannot silently outlive the tested UI state. Do not scatter arbitrary sleeps before screenshots; add a bounded `wait` only when the product itself has an asynchronous transition with no observable DOM state.
- Inspect case preconditions and end state when composing suites. Do not classify a route/precondition mismatch as a product regression.
- Test narrow viewports, long content, empty/error/loading states, and active streaming updates for surfaces that can change size.
- Keep secrets and raw production payloads out of case files, reports, screenshots, and selectors.
- Use `clearNetworkLog` plus `assertNetworkCount` to prove request causality or prevent N+1 regressions; the runner records only redacted URL paths and query keys.
- Never add project names, routes, or product-specific assumptions to the reusable scripts.

## Tool Boundaries

The runner connects to an already-running Chromium target over CDP. It intentionally does not own app startup, backend fixtures, authentication, or business data. Projects provide those adapters and can replace the driver later without rewriting case intent.

Keep the integration split explicit:

- **Reusable kernel**: this skill's schema, validator, CDP runner, screenshot/report writer, and test-design guidance.
- **Project contract**: versioned case catalogs outside the skill, with feature IDs, selectors, expected outcomes, and safe screenshot checkpoints.
- **Project adapter**: target-owned build/start commands, CDP port, fixture seeding, authentication, mock/live backend orchestration, and cleanup.

To integrate another repository, copy this complete skill folder to that repository's `.codex/skills/frontend-ui-interaction-testing`, run `init-ui-test-project.mjs --project-root <target-repository>`, and keep the generated catalog under the target repository's `tests/ui`. Do not copy another product's cases or fixtures as the generic baseline.

Artifacts are written under `.local/ui-test-artifacts` by default. A run produces PNG screenshots and a machine-readable `report.json`. Use `--artifacts`, `--cdp`, `--case`, `--list`, `--validate-only`, or `--no-screenshots` as needed.

## Resources

- [test-design.md](references/test-design.md): turn requirements into interaction cases and choose evidence.
- [case-format.md](references/case-format.md): case-file contract and supported actions.
- [adapters.md](references/adapters.md): Electron, web, React, mock, and live-backend integration.
- [ui-case.schema.json](references/ui-case.schema.json): editor/schema support.
- `scripts/init-ui-test-project.mjs`: project-neutral case catalog scaffolder.
- `scripts/run-ui-cases.mjs`: generic CDP executor and screenshot/report producer.
- `scripts/validate-ui-cases.mjs`: project case validator.
- `scripts/test-toolkit.mjs`: deterministic toolkit self-test.
