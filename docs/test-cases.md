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
5. Verify: The final Assistant message is readable, does not duplicate streamed partial text, and renders GFM tables, lists, inline Markdown, and fenced code blocks without raw HTML injection.
6. Open a Composer `/` or `@` suggestion menu, then use a Chinese/Japanese/Korean IME to navigate and confirm a candidate with Arrow/Enter.
7. Verify: composition keys remain owned by the IME; Waggle does not move or execute its suggestion, submit a Run, dismiss the menu, or cancel the active task. After composition ends, normal Enter and Shift+Enter resume their documented behavior.

## TC-03: Governance Approval (Direct Mode)
**Goal:** Verify Tool Proxy boundaries pause runs and require human confirmation.
1. Send task: `Refactor src/middleware/auth.ts to use standard fetch`.
2. Agent reads the file, then requests `workspace.patch`.
3. Verify: The run pauses (`Waiting for your approval`).
4. Verify: An inline Approval Card appears in the chat stream, explaining the risk (not just raw tool name).
5. User clicks "Review diff".
6. Verify: Changes/Diff opens for the affected path and renders the governed patch or bounded before/after content.
7. Verify: If live diff content is unavailable, the UI states that clearly and "Approve once" remains disabled; record the backend/API defect and do not bypass review.
8. User clicks "Approve once" only after reviewable content is visible.
9. Verify: Run resumes, applies the reviewed patch exactly once, and finishes.

## TC-03A: Replay-First Event Stream Recovery
**Goal:** Verify a task remains readable and current across initial load, SSE interruption, and polling fallback.
1. Open a completed Run whose public events contain Assistant text, thinking, and tool activity.
2. Verify: Ordered event replay restores those segments once, in sequence, without requiring a new SSE event.
3. Start an active Run and confirm replay catches up before the client subscribes to SSE from the last applied sequence.
4. Interrupt the SSE response before the Run reaches a terminal event.
5. Make one or two polling replay requests fail transiently.
6. Verify: The compact status changes to `Reconnecting events` without replacing the conversation with an error.
7. Verify: The client retries from the last applied sequence, changes to `Polling fallback`, and renders remaining text/tool/diff/approval events once in order.
8. Verify: Three consecutive replay failures escalate to a visible actionable error; a later successful replay clears it.

## TC-03B: User-Visible Realtime Streaming
**Goal:** Verify backend SSE activity becomes visible immediately rather than appearing only after final persistence.
1. Use Waggle SDK 0.8.9+ and start a live Run whose response takes several deltas.
2. Run `$env:WAGGLE_DESKTOP_LIVE_REQUIRE_REALTIME_UI='1'; node scripts/tests/live-ui-send.mjs`.
3. Verify: before Session history exposes a durable final assistant message, the Conversation shows at least two distinct non-empty Thinking or Waggle answer snapshots.
4. Verify: slim public deltas are correlated by `messagePartId`, separated by `kind`, and applied even when public `sequence` values are sparse.
5. Verify: no public event contains cumulative/raw `message`, `assistantMessageEvent`, `partial`, tool arguments, or patch text.
6. Verify: the final stable Markdown response replaces only its matching live segment without duplication or a one-shot jump.

## TC-04: Model & Control Plane Error Handling
**Goal:** Verify graceful, safe recovery when setup, streaming, or the model provider fails.
1. Disconnect the Control Plane and attempt to send task `Test error`.
2. Verify: the setup notice exposes the bounded Control Plane error, explains that the message was not sent, keeps the draft, and offers Diagnostics with modal focus restoration.
3. Replay one structured `run.failed` event for each public model category: authentication, quota, rate limit, connection, timeout, invalid response, and adapter failure.
4. Verify: Chat uses the public normalized `message/reason`; raw Provider bodies, Headers, Tokens, credential-bearing URLs, and unbounded exception text never appear.
5. Verify: recovery guidance is selected from `category`, not by parsing message text. Authentication opens model settings; Quota explains balance/plan/resource-package recovery; invalid response and adapter failures lead to Diagnostics.
6. Verify: `Retry task` exists only when the server-owned `retryable` value is `true`. Authentication, Quota, invalid response, and adapter failures do not expose a blind Retry.
7. Enter a Composer draft, then retry a retryable failed Run. Verify: the exact original failed task starts once, the draft remains unchanged, and rapid repeated activation cannot create concurrent Runs.
8. Enable Developer Mode and verify only the public `code/category/retryable/upstreamStatus/providerCode` fields appear. Disable it and confirm those technical badges disappear.
9. User fixes the credential/account/model configuration and returns from Settings to the same Session. A later Run succeeds without replacing or hiding the earlier failure.

## TC-05: Model Config and Credential Safety
**Goal:** Verify Desktop uses Waggle config/auth fallback without leaking raw keys.
1. Open Model provider settings.
2. Configure provider `zai`, model `glm-5.2`, choose the explicit Coding Plan or Standard API endpoint (or a custom baseURL), and use either Env ref or Local API key.
3. Verify: `~/.config/waggle/config.json` contains only `{env:...}` or `{waggle_auth:zai}`.
4. Verify: local API key mode stores the raw key only in `~/.local/share/waggle/auth.json`.
5. Remove the referenced local-auth entry while keeping the configured model selected, then reload Desktop.
6. Verify: Sending opens model provider settings, keeps the draft, creates no Run, and restores Composer focus when settings close.
5. Start a run.
6. Verify: run request uses `modelRequest.credential.type=inline_api_key` with `persist=false` for `{waggle_auth:zai}`, or `env_ref` for env mode.
7. Verify: evidence, trace, UI, and ordinary metadata do not contain the raw key.

## TC-05A: Control Plane Token Lifecycle
**Goal:** Verify Control Plane authentication is recoverable and never makes credential replacement or deletion ambiguous.
1. Connect to a Control Plane that requires a Bearer Token and save a new Token from Desktop Settings.
2. Verify: the password field clears after save, the profile contains only Electron `safe:` ciphertext, and renderer localStorage, diagnostics, screenshots, and reports contain no raw Token.
3. Leave the Token field blank and choose Save & Connect. Verify: the existing encrypted Token is preserved and reused instead of being silently cleared.
4. Reload Desktop. Verify: the encrypted Token restores authentication without being rendered into the password field.
5. Choose `Clear saved token`. Verify: the ciphertext is removed, the current in-memory client immediately stops using the old Token, and an authentication-required server truthfully becomes disconnected with a recovery path.
6. Enter a replacement Token and reconnect. Verify: Start Window, Settings, and Edit connection all treat blank as keep and a non-empty value as replacement.

## TC-06: Tool Failure Transparency
**Goal:** Verify frontend does not hide backend/tool failures.
1. Run a task that uses a workspace tool such as `workspace.artifact.create`.
2. If the tool succeeds, verify `tool.call.completed` and the expected artifact/change surface.
3. If the tool fails, verify UI displays `Tool failed` and shows the real detail such as schema errors or `run_workspace_view_required`.
4. Verify: run-level `succeeded` does not hide a `tool.call.failed` event.
5. For `shell.exec`, verify the compact row and expanded details are built only from `ToolCallPublicView` / `ToolPreview` and never raw Trace, persistence list output, or Developer routes.
6. Verify a successful Direct Mode call shows its governed command/cwd and bounded stdout/stderr preview when supplied, plus exit code and truncation state; missing preview data is stated honestly rather than inferred from the assistant response.
7. Verify Product Mode continues to hide tool/command internals and secret-like values are redacted in every mode.

## TC-07: Production Startup and Session Restore Budget
**Goal:** Verify the production Desktop becomes usable and restores durable work without unacceptable resource growth.
1. Build with `npm run build` and keep a live Control Plane available with at least one active Project and Session.
2. Run `npm run test:desktop:performance` on the Windows release baseline.
3. Verify three isolated cold launches become connected and interactive within 2 seconds.
4. Verify restarting each matching temporary profile automatically restores its last Session and composer within 4 seconds.
5. Verify the full Electron process tree stays within 525 MB working set and 250 MB private memory, while renderer JS heap stays within 64 MB.
6. Inspect `.local/desktop-performance-artifacts/latest.json` and verify it contains only aggregate performance values, budgets, platform metadata, and pass/fail state—never Project/Session identifiers, paths, prompts, or credentials.

## TC-08: Independent Concurrent Session Runs
**Goal:** Verify leaving a running Session does not stop observation or let another Run overwrite its state.
1. Open a Project with two active Sessions and one active Run in each Session.
2. Keep Session A selected while Session B continues in the background.
3. Verify both Runs open independent public event streams and retain separate `runId`, cursor, transport, and terminal state.
4. Complete Run B. Verify Session B changes from Running to Done without navigating away from Session A or moving Composer focus.
5. Cancel Run A. Verify Session A changes to Stopped and Session B remains Done.
6. Switch between both Sessions and confirm each Timeline replays only its own events with no duplicated text, confirmations, tool state, or transport warning.
7. Repeat with Session B in another Project. After returning to Project A, verify Run B transfers from the foreground stream to one background stream, completes without a cancel or route change, appears in Task activity without internal IDs, and opens only after one authoritative Project access check.
8. Close and reopen Desktop while otherwise unknown cross-Project Runs remain active. Verify one capability-gated `activeTasks.pages` sequence restores their minimal summaries without per-Project Session requests.
9. Verify each retained Run watcher starts after its snapshot `eventSequence`; recovered watchers use low-frequency ordered polling while foreground/recently visited Runs keep realtime SSE. Recovery sends no execute, cancel, acknowledgement, or automatic rerun request.
10. Repeat with 27 items over three stable pages. Verify all 27 are enumerated without duplicate/omission before the explicit device watcher budget retains the newest 24 and shows `Task watch limit`; approval/terminal discovery for older tasks remains authoritative through Attention Feed.
11. Force snapshot pagination failure. Verify Status Bar and Task activity expose recoverable task-recovery feedback instead of silently pretending all tasks are observed.

## TC-09: Incremental Resource Cost of a Second Active Run
**Goal:** Verify background observation has a bounded marginal cost and does not retain unbounded state while events are idle.
1. Build and run the production Electron Harness with one foreground Session Run active.
2. Force renderer garbage collection, then record full Electron process-tree working set/private memory and renderer JS heap as the one-watcher baseline.
3. Add a second active Session and keep its public SSE stream open for 15 seconds without changing the foreground route.
4. After the watcher is connected, collect the same resources and verify incremental working set is at most 32 MB, private memory at most 24 MB, and renderer heap at most 2 MB.
5. Keep both watchers active for another 8 seconds, collect again, and verify further working/private growth is at most 12 MB and renderer heap growth at most 4 MB.
6. Inspect `.local/desktop-run-watch-performance-artifacts/latest.json`; it must contain only platform, watcher counts, durations, budgets, aggregate samples/deltas, and pass/fail state. The Harness must reject any known Project/Session/Run ID, path, prompt, or Token in the serialized report.

## TC-10: Cached Attention Access Revalidation
**Goal:** Verify a saved task update locates server-owned work but never becomes an offline authorization grant.
1. Recover a terminal task into Task activity, then open it successfully while its Project is active.
2. Archive that Project through the Control Plane while retaining a safe copy of the bounded local attention metadata.
3. Restore the prior cache item from that copy, reload Desktop on a different active Project, and choose `Open task`.
4. Verify Desktop re-reads the target Project before navigation, stays on the current route, removes the stale card, and explains that archive or changed access made the task unavailable without showing internal identifiers.
5. Repeat the access classifier with 403, 404, and 410 responses; each fails closed. Repeat with offline, 401, and transient failures; the card remains available for retry and the real connection/status class remains visible.
6. Repeat steps 3–5 by activating a previously delivered native desktop notification. Verify Main only restores/focuses the window and forwards its bounded ID; Renderer performs the same Project check before changing route. If the local locator was evicted, Task activity explains that the update is no longer available instead of silently doing nothing.
7. Inspect `.local/desktop-live-attention-recovery-artifacts/latest.json` and the FE-ATTN-04 screenshot; neither may contain Project, Session, Run, cursor, prompt, model output, path, or credential data.

## TC-11: Strict Live Model Completion Recovery
**Goal:** Distinguish a working Desktop recovery path from a genuinely usable default model connection.
1. Verify the deployed Control Plane is healthy and the active `mconn_desktop_glm52_0721` Connection is the regional Coding Plan endpoint with `zai/glm-5.2` and `env_ref:ZAI_API_KEY`, without reading the credential value. The gate must send this Connection explicitly rather than relying on the mutable server default.
2. Run `npm run test:desktop:live-attention-recovery:success`.
3. Verify Desktop is closed before the persistent Session/Run is created and executed, then restarts with the same isolated Profile and recovers the target terminal task. A shared deployment may contain unrelated outcomes; the gate must locate and open only its own Run without dismissing the others.
4. Require terminal status `succeeded`; a truthful `failed`, `cancelled`, or `expired` outcome must fail this strict command even when all recovery and routing assertions pass.
5. Before execution, verify the accepted RunModelSurface confirms the requested Connection, `zai/glm-5.2`, env credential source, and `run_model_request` authority. On mismatch, cancel the non-terminal Run and fail without fallback. On provider failure, `latest.json` may retain only the public bounded `code/category/retryable/upstreamStatus/providerCode` classification plus model-verification booleans. It must not retain the failure reason/message, entity IDs, cursor, prompt, output, URL, path, or credential.
6. Archive both disposable Projects before exiting and verify the strict report separately records recovery-gate success and model-completion success.

## TC-12: Independent Session Composer Choices
**Goal:** Verify concurrent Sessions cannot overwrite each other's Agent, model, or reasoning policy.
1. Open Session A and select an AgentPackage, a governed server Connection/model, and High reasoning.
2. Open Session B. Verify it inherits the new-Session defaults once and does not copy Session A's choices.
3. Select a different model and Low reasoning in Session B, then switch between A and B repeatedly.
4. Verify each Session restores its exact Agent/Model/Reasoning triple without changing the foreground Run route, canceling either Run, or changing Attention read state.
5. Reload the production Renderer and repeat the assertions. Inspect `waggle.desktop.composerPreferences.v1`: it contains only authority/project/session keys plus non-secret IDs/enums, rejects malformed values, and retains at most 100 Sessions.
6. Configure a Device Provider from Settings. Verify it explicitly becomes the default for new Sessions and the current Session, but does not rewrite other existing Session preferences.
7. Start with a fresh live Desktop that has a device Provider but no explicit model preference. Verify Control Plane Default remains selected and the first Run omits `modelRequest`.
8. Switch to another Control Plane with colliding Project/Session IDs. Verify preferences from the first authority are not reused.

## TC-13: Encrypted Independent Session Drafts
**Goal:** Verify unfinished work survives navigation and reload without leaking draft content across Sessions or into plaintext Desktop storage.
1. Open Session A, type an unsent draft, wait for the bounded save debounce, then open Session B.
2. Verify Session B starts with its own draft state. Type a different message, switch back to A, and verify A restores exactly its original draft.
3. Reload the production Renderer and revisit both Sessions. Verify each exact draft restores without changing model policy, Run route, approval state, or Attention read state.
4. Inspect renderer `localStorage` and `sessionStorage`: neither contains either draft in Electron. Inspect `composer-drafts.json`: entries use 64-character SHA-256 scope keys and `safe:` ciphertext, contain no authority/Project/Session identifiers or raw text, and are capped at 100 entries.
5. Submit a draft successfully. Verify only that Session's draft clears after Run creation is accepted. Inject a transient creation failure and verify the draft remains editable and recoverable.
6. Clear Session B and reload. Verify B stays empty while A remains unaffected.
7. Simulate unavailable OS encryption. Verify the Composer explicitly warns that secure recovery is unavailable and does not write a plaintext fallback file.
