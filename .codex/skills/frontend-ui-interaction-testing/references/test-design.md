# Interaction Test Design

## Design From Risk

For each requirement, record:

1. **Actor and goal**: what the person is trying to accomplish.
2. **Starting state**: route, data, connection, viewport, and active task state.
3. **Action path**: pointer, keyboard, typing, scroll, or resize.
4. **Observable oracle**: visible text/state, focus, geometry, network-backed outcome, or screenshot.
5. **Failure mode**: stale state, hidden action, accidental submission, clipping, delayed feedback, duplicate event, unsafe disclosure, or backend error.
6. **Evidence layer**: static, mock production renderer, live backend, screenshot, or a combination.

Use stable case IDs that map to the project's feature matrix. One case may contain several steps, but it should prove one coherent user outcome.

## Required UX Dimensions

Apply the relevant dimensions instead of testing only the happy path:

| Dimension | Questions and useful oracles |
| --- | --- |
| Discoverability | Can the user find the action without explanatory prose? Accessible name and visible affordance exist. |
| Feedback | Does click/type/send immediately produce a truthful visible state? Assert text/state before durable completion when streaming. |
| Causality | Does one action produce one result? Count requests/events in project harnesses and reject duplicates. |
| Keyboard | Can focus enter, move, activate, dismiss, and return predictably? Use `press` and `assertFocus`. |
| Pointer | Are high-frequency targets forgiving and stable? Use `assertGeometry`. |
| Layout | Do overlays stay in the viewport? Does narrow width avoid overlap and horizontal overflow? |
| Content | Cover empty, loading, failure, long Markdown, long paths, and large lists. |
| Recovery | Test reconnect, retry, clear, cancel, denied approval, and reload where applicable. |
| Safety | Verify secrets, raw payloads, and internal-only controls remain absent from ordinary UI. |
| Cognitive load | Capture screenshots and inspect hierarchy, repetition, density, competing actions, and unnecessary terminology. |

## Evidence Strategy

- Use semantic assertions for deterministic pass/fail.
- Use geometry for target size, clipping, viewport containment, and overflow.
- Use screenshots for visual hierarchy and human judgment; inspect them after execution.
- Use a mock backend for deterministic event order, errors, and large fixtures.
- Use a real backend when correctness depends on SSE timing, tool execution, model credentials, permissions, or public projections.
- Keep source-string smoke tests as inexpensive guardrails, not as proof of runtime UX.

## Case Quality Checklist

- The title describes a user outcome, not a component implementation.
- Preconditions are reproducible and do not depend on hidden local state unless explicitly a live case.
- Every action has a meaningful label.
- Selectors are semantic and uniquely identify the intended control.
- The case cleans up overlays, viewport overrides, and temporary input when it passes.
- A failure screenshot is safe to retain.
- The expected result can distinguish a real regression from a slow machine.
- Backend failures are attributed rather than patched around.
