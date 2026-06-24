# Waggle Desktop E2E Test Cases

Based on PRD v0.4, these test cases verify the Workbench-first, Low-noise, Session-based Direct Mode workflows.

For the full current frontend feature projection and test-design matrix, see [`frontend-feature-test-matrix.md`](./frontend-feature-test-matrix.md).

## TC-01: Session-Based Chat History (Session > Run)
**Goal:** Verify the UI is session-centric, keeping history across multiple runs.
1. Connect to Control Plane and open a Local Project.
2. Select AgentPackage and enter task `Hello, list files`.
3. Agent completes task.
4. Refresh the page or click another project, then return to this session.
5. Verify: The chat history shows the previous request and response.
6. Enter follow-up task `Now create a new file config.json`.
7. Verify: URL remains session-centric (`/session/:id`), chat UI appends new User message and new Assistant execution blocks without losing history.

## TC-02: OpenCode-style Chat Interface
**Goal:** Verify message streams separate user intents from agent executions clearly.
1. Start a task.
2. Verify: User's input is distinctly formatted (e.g., right-aligned or bold bubble).
3. Verify: Agent execution steps (tool calls) are grouped under the Assistant's turn.
4. Verify: Raw events (`run.context_packed`, `run.worker_scheduled`) are hidden or collapsed by default.
5. Verify: The final Assistant message is readable, does not duplicate streamed partial text, and renders safe inline Markdown / fenced code blocks without raw HTML injection.

## TC-03: Governance Approval (Direct Mode)
**Goal:** Verify Tool Proxy boundaries pause runs and require human confirmation.
1. Send task: `Refactor src/middleware/auth.ts to use standard fetch`.
2. Agent reads the file, then requests `workspace.patch`.
3. Verify: The run pauses (`Waiting for your approval`).
4. Verify: An inline Approval Card appears in the chat stream, explaining the risk (not just raw tool name).
5. User clicks "Review diff".
6. Verify: Changes/Diff opens for the affected path; if live diff content is unavailable, the UI states that clearly instead of faking a diff.
7. User clicks "Approve".
8. Verify: Run resumes, applies patch, and finishes.

## TC-04: Model & Control Plane Error Handling
**Goal:** Verify graceful degradation when setup or streaming fails.
1. Disconnect the Control Plane (or configure an invalid API key).
2. Send task `Test error`.
3. Verify: UI catches the 500/401 error.
4. Verify: A clear failure notice appears in the Chat or Composer.
5. Verify: The exact raw error (for example `401`, `invalid_api_key`, or provider-specific text) remains visible and is not replaced with a fake success state.
6. User fixes the key/model configuration and sends again. Run succeeds.

## TC-05: Model Config and Credential Safety
**Goal:** Verify Desktop uses Waggle config/auth fallback without leaking raw keys.
1. Open Model provider settings.
2. Configure provider `zai`, model `glm-5.1`, baseURL, and either Env ref or Local API key.
3. Verify: `~/.config/waggle/config.json` contains only `{env:...}` or `{waggle_auth:zai}`.
4. Verify: local API key mode stores the raw key only in `~/.local/share/waggle/auth.json`.
5. Start a run.
6. Verify: run request uses `modelRequest.credential.type=inline_api_key` with `persist=false` for `{waggle_auth:zai}`, or `env_ref` for env mode.
7. Verify: evidence, trace, UI, and ordinary metadata do not contain the raw key.

## TC-06: Tool Failure Transparency
**Goal:** Verify frontend does not hide backend/tool failures.
1. Run a task that uses a workspace tool such as `workspace.artifact.create`.
2. If the tool succeeds, verify `tool.call.completed` and the expected artifact/change surface.
3. If the tool fails, verify UI displays `Tool failed` and shows the real detail such as schema errors or `run_workspace_view_required`.
4. Verify: run-level `succeeded` does not hide a `tool.call.failed` event.
