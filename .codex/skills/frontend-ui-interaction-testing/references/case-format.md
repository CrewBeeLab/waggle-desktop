# Case File Format

Store project cases outside the skill, commonly at `tests/ui/<project>.cases.json`. Use the bundled `ui-case.schema.json` and `validate-ui-cases.mjs`.

```json
{
  "$schema": "../../.codex/skills/frontend-ui-interaction-testing/references/ui-case.schema.json",
  "version": 1,
  "suite": "Project interaction acceptance",
  "target": {
    "discoveryUrl": "http://127.0.0.1:9222/json",
    "page": { "titleIncludes": "Project", "urlIncludes": "#/workspace" }
  },
  "defaults": { "timeoutMs": 10000, "screenshotOnFailure": true },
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
| `assertNoHorizontalOverflow` | optional `selector`, `tolerance` | Reject document or container overflow. |
| `assertUrl` | `includes` and/or `notIncludes` | Check routing state. |
| `assertExpression` | `expression`, optional `equals`, `message` | Escape hatch for a project-specific read-only assertion. |
| `assertNetworkCount` | `urlPattern`, `count` and/or `minCount`/`maxCount`, optional `method`, `resourceType` | Count matching requests since the last clear; reports retain only redacted URL paths/query keys. |
| `setViewport`, `resetViewport` | width/height/device options | Exercise responsive behavior; failure cleanup resets overrides. |
| `screenshot` | `name`, optional `fullPage` | Wait for fonts and a stable compositor frame, then write a PNG artifact for visual inspection. |

Use `assertExpression` sparingly. If several projects need the same assertion, promote it into a named generic action.

Network capture never stores headers, request bodies, or query values. Match stable paths rather than credentials or business payloads.

The runner synchronizes screenshots with Chromium paint. A case should still wait on the user-visible state that proves an asynchronous operation completed; it should not add a sleep merely to make a React layout paint.
