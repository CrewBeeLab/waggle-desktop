# Case File Format

Store project cases outside the skill, commonly at `tests/ui/<project>.cases.json`. Use the bundled `ui-case.schema.json` and `validate-ui-cases.mjs`.

For a new project, generate a minimal catalog whose schema path points to that project's local skill copy:

```bash
node .codex/skills/frontend-ui-interaction-testing/scripts/init-ui-test-project.mjs \
  --cases tests/ui/product.cases.json \
  --suite "Product interaction acceptance" \
  --title-includes "Product"
```

The generated smoke case is a wiring check, not a product acceptance specification. Replace or extend it with requirement-derived cases.

```json
{
  "$schema": "../../.codex/skills/frontend-ui-interaction-testing/references/ui-case.schema.json",
  "version": 1,
  "suite": "Project interaction acceptance",
  "target": {
    "discoveryUrl": "http://127.0.0.1:9222/json",
    "page": { "titleIncludes": "Project", "urlIncludes": "#/workspace" }
  },
  "defaults": {
    "timeoutMs": 10000,
    "screenshotOnFailure": true,
    "viewport": { "width": 1440, "height": 900 }
  },
  "cases": [
    {
      "id": "UI-NAV-01",
      "title": "Command menu restores trigger focus",
      "risk": "high",
      "tags": ["keyboard", "focus"],
      "steps": [
        { "action": "click", "selector": "button[aria-label=\"Commands\"]" },
        { "action": "assertFocus", "selector": "input[aria-label=\"Search commands\"]" },
        { "action": "screenshot", "name": "command-menu" },
        { "action": "press", "key": "Escape" },
        { "action": "assertFocus", "selector": "button[aria-label=\"Commands\"]" }
      ]
    }
  ]
}
```

## Actions

| Action | Main fields | Purpose |
| --- | --- | --- |
| `wait` | `ms` | Bounded settling delay when no observable event exists. |
| `clearNetworkLog` | none | Reset the in-memory CDP request log before a causality or fanout check. |
| `reload` | optional `ignoreCache` | Reload the current page and wait for the CDP load event. |
| `waitForSelector` | `selector`, optional `state` | Wait for visible/hidden/attached/detached DOM state. |
| `waitForText` | `text`, optional `selector`, `exact`, `absent` | Wait for user-visible content. |
| `click` | `selector`, optional zero-based `index` | Scroll to and activate a visible element. Selectors must be unique unless the case explicitly chooses a visible match by index. |
| `input` | `selector`, `value` | Update native/React controlled input and dispatch input/change. |
| `press` | `key`, optional `selector`, `modifiers` | Focus a target and send a real CDP key event. |
| `scroll` | `selector`, optional `block`, `inline` | Scroll one attached target into view and wait for stable layout frames. |
| `assertVisible`, `assertHidden` | `selector` | Check rendered state with timeout. |
| `assertText`, `assertNotText` | `text`, optional `selector`, `exact` | Check content with timeout. |
| `assertAttribute` | `selector`, `name`, `value` | Check semantic state such as `aria-expanded`. |
| `assertValue` | `selector`, `value` | Check input state, including an empty value. |
| `assertFocus` | `selector` | Check active element. |
| `assertGeometry` | `selector`, min/max width/height | Check target size and responsive compaction. |
| `assertInViewport` | `selector` | Reject clipped or off-screen overlays. |
| `assertUnoccluded` | `selector` | Require the target or one of its descendants to win hit testing at the target center; catches overlays hidden by stacking contexts. |
| `assertNoHorizontalOverflow` | optional `selector`, `tolerance` | Reject document or container overflow. |
| `assertUrl` | `includes` and/or `notIncludes` | Check routing state. |
| `assertExpression` | `expression`, optional `equals`, `message` | Escape hatch for a project-specific read-only assertion. |
| `waitForExpression` | `expression`, optional `timeoutMs`, `intervalMs`, `equals`, `message` | Poll a read-only condition until asynchronous UI state reaches the expected value. |
| `assertStableExpression` | `expression`, `durationMs`, optional `intervalMs`, `equals`, `message` | Sample a read-only invariant for a bounded period and fail on any transient regression. |
| `assertNetworkCount` | `urlPattern`, `count` and/or `minCount`/`maxCount`, optional `method`, `resourceType` | Count matching requests since the last clear; reports retain only redacted URL paths/query keys. |
| `setViewport`, `resetViewport` | width/height/device options | Exercise responsive behavior; failure cleanup resets overrides. |
| `screenshot` | `name`, optional `fullPage`, optional `selector` | Wait for fonts and stable frames, optionally require a transient checkpoint to remain visible, capture the Chromium compositor surface, then write a PNG artifact for visual inspection. |

Use `assertExpression` sparingly. If several projects need the same assertion, promote it into a named generic action.

Network capture never stores headers, request bodies, or query values. Match stable paths rather than credentials or business payloads.

The runner synchronizes screenshots with Chromium paint and retries one transient CDP capture failure. Before retrying a screenshot with `selector`, it confirms the checkpoint is still visible instead of recording stale or misleading evidence. Permanent capture errors and an exhausted retry still fail the case. A case should still wait on the user-visible state that proves an asynchronous operation completed; it should not add a sleep merely to make a React layout paint.

For desktop products, declare `defaults.viewport` so acceptance behavior does not depend on how the operator sized the native window. The runner restores that baseline before and after every case; `setViewport` remains a case-local responsive override.

Each case must establish its own route and visible starting state. Do not rely on a previous case leaving navigation, search, disclosure, focus, or viewport state behind; selecting one case by ID must remain a supported debugging workflow.
