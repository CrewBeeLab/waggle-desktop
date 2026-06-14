# Waggle Desktop E2E Test Cases

Based on PRD v0.4, these test cases verify the Workbench-first, Low-noise, Session-based Direct Mode workflows.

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
5. Verify: The final Assistant message (text output) is rendered as readable Markdown.

## TC-03: Governance Approval (Direct Mode)
**Goal:** Verify Tool Proxy boundaries pause runs and require human confirmation.
1. Send task: `Refactor src/middleware/auth.ts to use standard fetch`.
2. Agent reads the file, then requests `workspace.patch`.
3. Verify: The run pauses (`Waiting for your approval`).
4. Verify: An inline Approval Card appears in the chat stream, explaining the risk (not just raw tool name).
5. User clicks "Review diff".
6. Verify: Changes Activity opens showing the proposed diff.
7. User clicks "Approve".
8. Verify: Run resumes, applies patch, and finishes.

## TC-04: Model & Control Plane Error Handling
**Goal:** Verify graceful degradation when setup or streaming fails.
1. Disconnect the Control Plane (or configure an invalid API key).
2. Send task `Test error`.
3. Verify: UI catches the 500/401 error.
4. Verify: A clear "Run setup failed" or "Live task updates are unavailable" notice appears in the Chat or Composer.
5. Verify: The exact raw error (e.g., "invalid_api_key") is available inside the "Technical Details" toggle.
6. User fixes the key and clicks "Retry". Run succeeds.
