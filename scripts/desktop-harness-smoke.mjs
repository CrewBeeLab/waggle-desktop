import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import electronPath from 'electron';
import { captureScreenshotWithRetry } from '../.codex/skills/frontend-ui-interaction-testing/scripts/lib/screenshot-retry.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const configuredMockPort = process.env.WAGGLE_DESKTOP_HARNESS_PORT ? Number(process.env.WAGGLE_DESKTOP_HARNESS_PORT) : 0;
const debugPort = Number(process.env.WAGGLE_DESKTOP_DEBUG_PORT ?? 19223);
if (!Number.isSafeInteger(debugPort) || debugPort < 1 || debugPort > 65_535) throw new Error('WAGGLE_DESKTOP_DEBUG_PORT must be an integer TCP port.');
const soakArgument = process.argv.find((argument) => argument.startsWith('--soak-ms='));
const soakDurationMs = Number(soakArgument?.slice('--soak-ms='.length) ?? process.env.WAGGLE_DESKTOP_HARNESS_SOAK_MS ?? 0);
const soakRunsArgument = process.argv.find((argument) => argument.startsWith('--soak-runs='));
const soakRunCount = Number(soakRunsArgument?.slice('--soak-runs='.length) ?? process.env.WAGGLE_DESKTOP_HARNESS_SOAK_RUNS ?? 8);
const soakOutagesArgument = process.argv.find((argument) => argument.startsWith('--soak-outages='));
if (!Number.isSafeInteger(soakDurationMs) || soakDurationMs < 0) throw new Error('Soak duration must be a non-negative integer number of milliseconds.');
if (!Number.isSafeInteger(soakRunCount) || soakRunCount < 2 || soakRunCount > 16) throw new Error('Soak Run count must be an integer between 2 and 16.');
let baseUrl = 'http://127.0.0.1:0';

const now = () => new Date().toISOString();
const historicalRunActivityAt = new Date(Date.now() - 2 * 60 * 60 * 1_000).toISOString();
const projectId = 'project_harness_1';
const sessionId = 'desktop_session_harness_1';
const runId = 'run_harness_1';
const backgroundSessionId = 'desktop_session_harness_background';
const preferenceSessionId = 'desktop_session_harness_preferences';
const backgroundRunId = 'run_harness_background';
const crossProjectId = 'project_harness_cross';
const recoveredStopProjectId = 'project_harness_recovered_stop';
const crossProjectSessionId = 'desktop_session_harness_cross';
const crossProjectRunId = 'run_harness_cross';
const recoveredRunIds = ['run_harness_recovered_a', 'run_harness_recovered_b', 'run_harness_recovered_c'];
const recoveredSessionIds = ['desktop_session_harness_recovered_a', 'desktop_session_harness_recovered_b', 'desktop_session_harness_recovered_c'];
const recoveredEventSequences = [41, 57, 73];
const soakEventIntervalsMs = [250, 500, 1_000, 2_000, 4_000];
const soakOutageStartMs = Math.min(30_000, Math.max(10_000, Math.floor(soakDurationMs / 10)));
const soakOutageDurationMs = 8_000;
const parseSoakOutageWindows = () => {
  if (soakDurationMs <= 0) return [];
  const configured = soakOutagesArgument?.slice('--soak-outages='.length) ?? process.env.WAGGLE_DESKTOP_HARNESS_SOAK_OUTAGES;
  const windows = configured
    ? configured.split(',').map((entry) => {
      const [startsAtMs, durationMs, ...extra] = entry.split(':').map(Number);
      if (extra.length > 0 || !Number.isSafeInteger(startsAtMs) || !Number.isSafeInteger(durationMs) || startsAtMs < 1_000 || durationMs < 1_000) {
        throw new Error(`Invalid soak outage window "${entry}". Use startMs:durationMs with positive integers.`);
      }
      return { startsAtMs, durationMs, endsAtMs: startsAtMs + durationMs };
    })
    : [{ startsAtMs: soakOutageStartMs, durationMs: soakOutageDurationMs, endsAtMs: soakOutageStartMs + soakOutageDurationMs }];
  windows.sort((left, right) => left.startsAtMs - right.startsAtMs);
  for (let index = 0; index < windows.length; index += 1) {
    const window = windows[index];
    if (window.endsAtMs > soakDurationMs - 10_000) throw new Error(`Soak outage ${index + 1} must leave at least 10 seconds for recovery before terminal convergence.`);
    if (index > 0 && windows[index - 1].endsAtMs > window.startsAtMs) throw new Error(`Soak outage ${index + 1} overlaps the previous outage.`);
  }
  return windows;
};
const soakOutageWindows = parseSoakOutageWindows();
const retryableTask = 'Retry the exact harness task after a temporary timeout';
const outputLimitTask = 'Produce a long report that exceeded the configured output budget';
const staleModelTask = 'Keep this task while the server model changes';
const confirmationId = 'confirmation_harness_patch';
const diffId = 'diff_harness_patch';
const changedPath = 'src/middleware/auth.ts';
const harnessBearerToken = randomUUID();
const changedFiles = [
  { path: changedPath, status: 'modified', additions: 2, deletions: 1 },
  ...Array.from({ length: 99 }, (_, index) => ({ path: `src/generated/module-${String(index + 1).padStart(3, '0')}.ts`, status: 'modified', additions: 1, deletions: 0 })),
];

const state = {
  projects: [
    {
      projectId,
      displayName: 'Harness Project',
      status: 'active',
      workspaceSummary: { classification: 'local_folder', displayPath: root },
      metadata: { labels: ['desktop', 'local-filesystem', 'process-local'] },
      createdAt: '2026-07-01T08:00:00.000Z',
      updatedAt: '2026-07-01T09:00:00.000Z',
    },
    {
      projectId: crossProjectId,
      displayName: 'Cross-project Harness',
      status: 'active',
      workspaceSummary: { classification: 'managed_workspace', displayPath: 'Managed workspace' },
      metadata: { labels: ['desktop', 'managed-workspace'] },
      createdAt: '2026-07-01T08:30:00.000Z',
      updatedAt: '2026-07-01T09:30:00.000Z',
    },
    {
      projectId: recoveredStopProjectId,
      displayName: 'Recovery Harness',
      status: 'active',
      workspaceSummary: { classification: 'managed_workspace', displayPath: 'Recovered workspace' },
      metadata: { labels: ['desktop', 'recovered-task'] },
      createdAt: '2026-07-01T08:45:00.000Z',
      updatedAt: '2026-07-01T09:45:00.000Z',
    },
  ],
  sessions: [],
  runs: new Map(),
  decisions: [],
  decisionAttempts: 0,
  sessionRunRequests: [],
  projectRunRequests: [],
  currentSessionId: sessionId,
  eventRequests: [],
  backgroundEventRequests: [],
  backgroundRunCompleted: false,
  backgroundCompletionDelayMs: 700,
  soakRuns: new Map(),
  soakEventRequests: [],
  soakStartedAt: 0,
  soakReplayActive: 0,
  soakReplayMaxActive: 0,
  soakOutageFailures: 0,
  soakOutageStreamDisconnects: 0,
  soakOutageFailuresByIndex: [],
  soakOutageStreamDisconnectsByIndex: [],
  soakFailedRunIndexesByOutage: [],
  soakRecoveredRunIndexesByOutage: [],
  crossProjectRunCompleted: false,
  crossProjectEventRequests: [],
  crossProjectGetRequests: 0,
  activeTaskSnapshotItems: [],
  activeTaskSnapshotRequests: [],
  recoveredEventRequests: [],
  recoveredEventStreams: new Map(),
  recoveredRunStatuses: new Map(),
  recoveredRunGetRequests: [],
  recoveredSessionGetRequests: [],
  recoveredCancelRequests: [],
  recoveredStopProjectGetRequests: [],
  failNextRecoveredCancel: false,
  projectSessionListRequests: [],
  eventReplayAttempts: 0,
  productActivityFailuresRemaining: 0,
  governedEvidenceRequests: [],
  governedEvidenceFailuresRemaining: 0,
  diffSummaryRequests: 0,
  diffFileRequests: [],
  denyDiffFile: true,
  failedDiffFileRequests: 0,
  confirmationListRequests: 0,
  confirmationListRequestFlows: new Map(),
  currentUserFlow: undefined,
  attentionFlowConfirmationListRequests: 0,
  notificationFlowConfirmationListRequests: 0,
  crossProjectFlowConfirmationListRequests: 0,
  retryConfirmationListRequests: 0,
  outputLimitRecoveryConfirmationListRequests: 0,
  modelPolicyRecoveryConfirmationListRequests: 0,
  activeTaskSnapshotFlowConfirmationListRequests: 0,
  sessionPreferenceConfirmationListRequests: 0,
  sessionDraftConfirmationListRequests: 0,
  capabilityRefreshConfirmationListRequests: 0,
  rightContextConfirmationListRequests: 0,
  rendererReloads: 0,
  toolPublicViewRequests: [],
  executeRequests: 0,
  cancelRequests: 0,
  failNextCancel: false,
  archiveRequests: 0,
  projectArchiveRequests: 0,
  projectFilesystemRequests: 0,
  projectFileListRequests: 0,
  denyProjectFiles: false,
  projectArtifactListRequests: 0,
  failedProjectArtifactRequests: 0,
  denyProjectArtifacts: false,
  artifactContentRequests: [],
  artifactPreviewUnsupportedRequests: 0,
  artifactPreviewFailuresRemaining: 0,
  artifactProvenanceFlow: 'idle',
  artifactProvenanceRequests: [],
  failNextSessionRun: false,
  failedSessionRunRequests: 0,
  failNextModelPolicyDenied: false,
  modelPolicyDeniedIdempotencyKey: undefined,
  modelPolicyDeniedRequests: 0,
  runFixture: 'approval',
  failBootstrapRequests: false,
  bootstrapFailureRequests: 0,
  requireBearerToken: false,
  authorizedBearerRequests: 0,
  unauthorizedBearerRequests: 0,
  modelCatalogRequests: 0,
  modelConnectionRequests: 0,
  agentPackageRequests: 0,
  capabilityRefreshDelayMs: 0,
  denySessionRefresh: false,
  modelConnectionValidationFailures: 0,
  modelConnectionMutations: [],
  modelConnections: [
    {
      id: 'harness-team', displayName: 'Harness Team', providerId: 'harness-provider', providerKind: 'openai-responses',
      scope: { type: 'system' }, models: {
        'harness-model': { name: 'Harness team model' },
        'harness-fast': { name: 'Harness fast model' },
      }, defaultModelId: 'harness-model',
      credential: { type: 'env_ref', envKey: 'HARNESS_TEAM_KEY' }, status: 'active', source: 'catalog',
      catalogVersion: 'sha256:harness-model-catalog', createdAt: now(), updatedAt: now(),
    },
    {
      id: 'harness-gateway', displayName: 'Harness Gateway', providerId: 'harness-provider', providerKind: 'openai-chat-completions',
      scope: { type: 'system' }, baseURL: 'https://gateway.example.test/v1', models: { 'harness-model': { name: 'Harness gateway model' } },
      credential: { type: 'secret_ref', secretRef: 'harness/gateway' }, status: 'active', source: 'custom', createdAt: now(), updatedAt: now(),
    },
  ],
  requestLog: [],
};

function json(response, status, body) {
  response.writeHead(status, {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    'access-control-allow-headers': 'authorization,content-type,accept,user-agent',
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

function text(response, status, body, contentType = 'text/plain; charset=utf-8') {
  response.writeHead(status, {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    'access-control-allow-headers': 'authorization,content-type,accept,user-agent',
    'content-type': contentType,
    'cache-control': 'no-store',
  });
  response.end(body);
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

const sessionView = (id = state.currentSessionId, title = 'Harness task session') => ({
  id,
  sessionId: id,
  projectId,
  actorUserId: 'desktop:user',
  status: 'active',
  packageRef: { id: 'pkg_harness_default', version: '1.0.0' },
  metadata: { title },
  updatedAt: historicalRunActivityAt,
});

const backgroundSessionView = () => ({
  ...sessionView(backgroundSessionId, 'Background harness task'),
  latestRunSummary: {
    runId: backgroundRunId,
    status: state.backgroundRunCompleted ? 'succeeded' : 'running',
    pendingConfirmationCount: 0,
    updatedAt: state.backgroundRunCompleted ? now() : historicalRunActivityAt,
  },
});

const backgroundRunEvents = () => [
  {
    id: 'event_harness_background_started',
    runId: backgroundRunId,
    sessionId: backgroundSessionId,
    sequence: 1,
    type: 'run.started',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    payload: {},
  },
  ...(state.backgroundRunCompleted ? [{
    id: 'event_harness_background_succeeded',
    runId: backgroundRunId,
    sessionId: backgroundSessionId,
    sequence: 2,
    type: 'run.succeeded',
    timestamp: now(),
    visibility: 'product',
    payload: {},
  }] : []),
];

const soakSessionId = (index) => `desktop_session_harness_soak_${index + 1}`;
const soakRunId = (index) => `run_harness_soak_${index + 1}`;

const soakSessionView = (index) => {
  const run = state.soakRuns.get(soakRunId(index));
  return {
    ...sessionView(soakSessionId(index), `Long-running task ${index + 1}`),
    latestRunSummary: {
      runId: soakRunId(index),
      status: run?.completed ? 'succeeded' : 'running',
      pendingConfirmationCount: 0,
      updatedAt: run?.completed ? run.completedAt : historicalRunActivityAt,
    },
  };
};

const initializeSoakRuns = () => {
  state.soakRuns.clear();
  state.soakStartedAt = Date.now();
  state.soakReplayActive = 0;
  state.soakReplayMaxActive = 0;
  state.soakOutageFailures = 0;
  state.soakOutageStreamDisconnects = 0;
  state.soakOutageFailuresByIndex = soakOutageWindows.map(() => 0);
  state.soakOutageStreamDisconnectsByIndex = soakOutageWindows.map(() => 0);
  state.soakFailedRunIndexesByOutage = soakOutageWindows.map(() => new Set());
  state.soakRecoveredRunIndexesByOutage = soakOutageWindows.map(() => new Set());
  for (let index = 0; index < soakRunCount; index += 1) {
    const runIdValue = soakRunId(index);
    const sessionIdValue = soakSessionId(index);
    state.soakRuns.set(runIdValue, {
      index,
      runId: runIdValue,
      sessionId: sessionIdValue,
      intervalMs: soakEventIntervalsMs[index % soakEventIntervalsMs.length],
      startedAt: state.soakStartedAt,
      completed: false,
      completedAt: undefined,
      events: [{
        id: `event_harness_soak_${index + 1}_started`,
        runId: runIdValue,
        sessionId: sessionIdValue,
        sequence: 1,
        type: 'run.started',
        timestamp: now(),
        visibility: 'product',
        payload: {},
      }],
    });
  }
};

const activeSoakOutageIndex = (time = Date.now()) => soakOutageWindows.findIndex((window) => (
  time >= state.soakStartedAt + window.startsAtMs && time < state.soakStartedAt + window.endsAtMs
));

const recordSoakRecovery = (runIndex, time = Date.now()) => {
  soakOutageWindows.forEach((window, outageIndex) => {
    if (time >= state.soakStartedAt + window.endsAtMs) state.soakRecoveredRunIndexesByOutage[outageIndex]?.add(runIndex);
  });
};

const completeSoakRun = (run) => {
  if (run.completed) return run.events.at(-1);
  run.completed = true;
  run.completedAt = now();
  const terminal = {
    id: `event_harness_soak_${run.index + 1}_succeeded`,
    runId: run.runId,
    sessionId: run.sessionId,
    sequence: run.events.length + 1,
    type: 'run.succeeded',
    timestamp: run.completedAt,
    visibility: 'product',
    payload: {},
  };
  run.events.push(terminal);
  state.sessions = state.sessions.map((session) => session.sessionId === run.sessionId ? soakSessionView(run.index) : session);
  return terminal;
};

const appendSoakProgress = (run) => {
  const progress = {
    id: `event_harness_soak_${run.index + 1}_progress_${run.events.length}`,
    runId: run.runId,
    sessionId: run.sessionId,
    sequence: run.events.length + 1,
    type: 'run.progress',
    timestamp: now(),
    visibility: 'product',
    payload: {
      phase: ['preparing', 'model', 'tool', 'finalizing'][(run.events.length - 1) % 4],
      lastProgressAt: now(),
    },
  };
  run.events.push(progress);
  return progress;
};

const materializeSoakEvents = (run) => {
  const elapsedMs = Math.max(0, Date.now() - run.startedAt);
  const targetProgressCount = Math.floor(Math.min(elapsedMs, Math.max(0, soakDurationMs - 1)) / run.intervalMs);
  let progressCount = run.events.filter((event) => event.type === 'run.progress').length;
  while (!run.completed && progressCount < targetProgressCount) {
    appendSoakProgress(run);
    progressCount += 1;
  }
  if (elapsedMs >= soakDurationMs) completeSoakRun(run);
  return run.events;
};

const crossProjectSessionView = () => ({
  id: crossProjectSessionId,
  sessionId: crossProjectSessionId,
  projectId: crossProjectId,
  actorUserId: 'desktop:user',
  status: 'active',
  packageRef: { id: 'pkg_harness_default', version: '1.0.0' },
  metadata: { title: 'Cross-project harness task' },
  updatedAt: historicalRunActivityAt,
  latestRunSummary: {
    runId: crossProjectRunId,
    status: state.crossProjectRunCompleted ? 'succeeded' : 'running',
    pendingConfirmationCount: 0,
    updatedAt: state.crossProjectRunCompleted ? now() : historicalRunActivityAt,
  },
});

const crossProjectRunEvents = () => [
  {
    id: 'event_harness_cross_started',
    runId: crossProjectRunId,
    sessionId: crossProjectSessionId,
    sequence: 1,
    type: 'run.started',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    payload: {},
  },
  ...(state.crossProjectRunCompleted ? [{
    id: 'event_harness_cross_succeeded',
    runId: crossProjectRunId,
    sessionId: crossProjectSessionId,
    sequence: 2,
    type: 'run.succeeded',
    timestamp: now(),
    visibility: 'product',
    payload: {},
  }] : []),
];

const crossProjectRunView = () => ({
  id: crossProjectRunId,
  runId: crossProjectRunId,
  sessionId: crossProjectSessionId,
  projectId: crossProjectId,
  status: state.crossProjectRunCompleted ? 'succeeded' : 'running',
  createdAt: historicalRunActivityAt,
  updatedAt: state.crossProjectRunCompleted ? now() : historicalRunActivityAt,
});

const confirmation = () => ({
  id: confirmationId,
  confirmationId,
  runId,
  status: state.decisions.length > 0 ? 'decided' : 'pending',
  toolName: 'workspace.patch',
  title: 'Approve file modification',
  summary: 'The agent wants to modify src/middleware/auth.ts.',
  requestedAction: 'Apply a minimal patch to the authentication middleware.',
  path: changedPath,
  target: changedPath,
  requiredReview: 'diff',
  diffRef: { diffId, path: changedPath },
  runPermissionBoundaryId: 'boundary_harness_1',
  createdAt: historicalRunActivityAt,
  ...(state.decisions.at(-1) ? { decision: state.decisions.at(-1) } : {}),
});

const retryableFailureEvents = () => [
  {
    id: 'event_harness_retryable_started',
    runId,
    sessionId: state.currentSessionId,
    sequence: 1,
    type: 'run.started',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    payload: { input: { task: retryableTask } },
  },
  {
    id: 'event_harness_retryable_failed',
    runId,
    sessionId: state.currentSessionId,
    sequence: 2,
    type: 'run.failed',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    payload: {
      code: 'model_provider_timeout',
      category: 'timeout',
      message: 'The model provider did not respond before the deadline.',
      reason: 'The model provider did not respond before the deadline.',
      retryable: true,
      upstreamStatus: 504,
      providerCode: 'TIMEOUT',
    },
  },
];

const retrySucceededEvents = () => [
  {
    id: 'event_harness_retry_succeeded_started',
    runId,
    sessionId: state.currentSessionId,
    sequence: 1,
    type: 'run.started',
    timestamp: now(),
    visibility: 'product',
    payload: { input: { task: retryableTask } },
  },
  {
    id: 'event_harness_retry_succeeded_message',
    runId,
    sessionId: state.currentSessionId,
    sequence: 2,
    type: 'message.completed',
    timestamp: now(),
    visibility: 'product',
    payload: { messageId: 'message_harness_retry_success', kind: 'text', finalText: 'The retry completed successfully.', status: 'completed', renderHint: 'markdown' },
    correlation: { messageId: 'message_harness_retry_success' },
  },
  {
    id: 'event_harness_retry_succeeded',
    runId,
    sessionId: state.currentSessionId,
    sequence: 3,
    type: 'run.succeeded',
    timestamp: now(),
    visibility: 'product',
    payload: { status: 'succeeded' },
  },
];

const outputLimitFailureEvents = () => [
  {
    id: 'event_harness_output_limit_started',
    runId,
    sessionId: state.currentSessionId,
    sequence: 1,
    type: 'run.started',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    payload: { input: { task: outputLimitTask } },
  },
  {
    id: 'event_harness_output_limit_failed',
    runId,
    sessionId: state.currentSessionId,
    sequence: 2,
    type: 'run.failed',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    payload: {
      code: 'model_output_limit_reached',
      category: 'output_limit',
      message: 'The model response reached its configured output limit.',
      reason: 'The model response reached its configured output limit.',
      retryable: false,
    },
  },
];

const runEvents = () => state.runFixture === 'retryable_failure'
  ? retryableFailureEvents()
  : state.runFixture === 'output_limit_failure'
    ? outputLimitFailureEvents()
  : state.runFixture === 'retry_succeeded'
    ? retrySucceededEvents()
    : [
  {
    id: 'event_harness_context',
    runId,
    sessionId: state.currentSessionId,
    sequence: 1,
    type: 'run.context_packed',
    timestamp: historicalRunActivityAt,
    visibility: 'dev_console',
    payload: { summary: 'Collected project context for Agent Harness smoke test.' },
  },
  {
    id: 'event_harness_message_delta_1',
    runId,
    sessionId: state.currentSessionId,
    sequence: 2,
    type: 'message.delta',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    payload: {
      messageId: 'message_harness_answer',
      messagePartId: 'message_part_harness_answer',
      kind: 'text',
      delta: 'I will inspect the project',
      renderHint: 'plain_streaming',
    },
    correlation: { messageId: 'message_harness_answer', messagePartId: 'message_part_harness_answer' },
  },
  {
    id: 'event_harness_message_delta_2',
    runId,
    sessionId: state.currentSessionId,
    sequence: 3,
    type: 'message.delta',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    payload: {
      messageId: 'message_harness_answer',
      messagePartId: 'message_part_harness_answer',
      kind: 'text',
      delta: ' and use the governed workspace tools',
      renderHint: 'plain_streaming',
    },
    correlation: { messageId: 'message_harness_answer', messagePartId: 'message_part_harness_answer' },
  },
  {
    id: 'event_harness_message_delta_3',
    runId,
    sessionId: state.currentSessionId,
    sequence: 4,
    type: 'message.delta',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    payload: {
      messageId: 'message_harness_answer',
      messagePartId: 'message_part_harness_answer',
      kind: 'text',
      delta: ' before proposing changes.\n\n```ts\nconst harnessCopy = true;\n```\n\n[Harness docs](https://example.com/harness) [Local secret](file:///C:/secret.txt)',
      renderHint: 'plain_streaming',
    },
    correlation: { messageId: 'message_harness_answer', messagePartId: 'message_part_harness_answer' },
  },
  {
    id: 'event_harness_message_completed',
    runId,
    sessionId: state.currentSessionId,
    sequence: 5,
    type: 'message.completed',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    payload: {
      messageId: 'message_harness_answer',
      messagePartId: 'message_part_harness_answer',
      kind: 'text',
      finalText: 'I will inspect the project and use the governed workspace tools before proposing changes.\n\n| Surface | Status | Governed capability | Evidence | Recovery | Notes |\n| --- | --- | --- | --- | --- | --- |\n| Conversation | Ready | `message.part.delta` | Ordered public events | Replay from sequence | Low-noise timeline rendering |\n| Workspace changes | Review required | `workspace.patch` | Immutable diff snapshot | Deny without mutation | Review before approval |\n\n```ts\nconst harnessCopy = true;\n```\n\n[Harness docs](https://example.com/harness) [Local secret](file:///C:/secret.txt)',
      status: 'completed',
      renderHint: 'markdown',
    },
    correlation: { messageId: 'message_harness_answer', messagePartId: 'message_part_harness_answer' },
  },
  {
    id: 'event_harness_tool_read',
    runId,
    sessionId: state.currentSessionId,
    sequence: 6,
    type: 'tool.started',
    timestamp: historicalRunActivityAt,
    visibility: 'dev_console',
    payload: { toolName: 'workspace.read', path: changedPath, text: `Read ${changedPath}` },
  },
  {
    id: 'event_harness_progress_tool',
    runId,
    sessionId: state.currentSessionId,
    sequence: 7,
    type: 'run.progress',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    payload: { phase: 'tool', lastProgressAt: historicalRunActivityAt },
  },
  {
    id: 'event_harness_tool_denied_started',
    runId,
    sessionId: state.currentSessionId,
    sequence: 8,
    type: 'tool.call.started',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    correlation: { toolCallId: 'tool_harness_denied' },
    payload: {
      toolCallId: 'tool_harness_denied',
      publicView: {
        toolCallId: 'tool_harness_denied',
        toolName: 'shell.exec',
        displayName: 'Shell',
        title: 'Run command',
        summary: 'Running python3 long-running-example.py',
        target: 'python3 long-running-example.py',
        status: 'running',
        effect: 'execute',
        riskLevel: 'medium',
        inputPreview: { kind: 'terminal', label: 'Input', content: 'python3 long-running-example.py' },
      },
    },
  },
  {
    id: 'event_harness_diff',
    runId,
    sessionId: state.currentSessionId,
    sequence: 9,
    type: 'diff.created',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    correlation: { toolCallId: 'tool_harness_patch', diffId },
    payload: {
      diffId,
      toolCallId: 'tool_harness_patch',
      changedFiles,
      diffSummary: '100 files changed',
    },
  },
  {
    id: 'event_harness_tool_denied',
    runId,
    sessionId: state.currentSessionId,
    sequence: 10,
    type: 'tool.call.denied',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    correlation: { toolCallId: 'tool_harness_denied' },
    payload: {
      toolCallId: 'tool_harness_denied',
      publicView: {
        toolCallId: 'tool_harness_denied',
        toolName: 'shell.exec',
        displayName: 'Shell',
        title: 'Run command',
        summary: 'Denied: shell_policy_default_deny',
        target: 'python3 long-running-example.py',
        status: 'denied',
        effect: 'execute',
        riskLevel: 'medium',
        inputPreview: { kind: 'terminal', label: 'Input', content: 'python3 long-running-example.py' },
        outputPreview: { kind: 'terminal', label: 'Output', content: 'Denied: shell_policy_default_deny' },
        failure: { category: 'policy', code: 'shell_policy_default_deny', reason: 'This command is outside the current permission policy.', recoveryAction: 'request_permission', retryable: false, inputFingerprint: 'sha256:harness-redacted' },
      },
    },
  },
  {
    id: 'event_harness_confirmation',
    runId,
    sessionId: state.currentSessionId,
    sequence: 11,
    type: 'run.waiting_for_confirmation',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    payload: { text: 'Patch approval is required before the run continues.', businessEffectProposal: confirmation() },
  },
  ...(state.decisions.length > 0 ? [{
    id: 'event_harness_confirmation_resolved',
    runId,
    sessionId: state.currentSessionId,
    sequence: 12,
    type: 'confirmation.resolved',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    correlation: { confirmationId, toolCallId: 'tool_harness_patch' },
    payload: {
      confirmationId,
      toolCallId: 'tool_harness_patch',
      decision: state.decisions.at(-1)?.decision === 'deny' ? 'rejected' : 'approved',
      confirmedBy: 'harness:user',
    },
  }, {
    id: 'event_harness_progress_finalizing',
    runId,
    sessionId: state.currentSessionId,
    sequence: 13,
    type: 'run.progress',
    timestamp: historicalRunActivityAt,
    visibility: 'product',
    payload: { phase: 'finalizing', lastProgressAt: historicalRunActivityAt },
  }] : []),
];

const evidenceEvents = () => [
  ...runEvents(),
  ...Array.from({ length: 1_000 - runEvents().length }, (_, index) => ({
    id: `event_harness_evidence_${index + 9}`,
    runId,
    sessionId: state.currentSessionId,
    sequence: index + runEvents().length + 1,
    type: 'message.part.delta',
    timestamp: historicalRunActivityAt,
    visibility: 'developer',
    payload: { delta: `developer evidence event ${index + 8} ${'x'.repeat(400)}` },
  })),
];

const runView = () => ({
  id: runId,
  runId,
  projectId,
  sessionId: state.currentSessionId,
  status: state.runFixture === 'retryable_failure' || state.runFixture === 'output_limit_failure' ? 'failed' : state.runFixture === 'retry_succeeded' ? 'succeeded' : state.decisions.length > 0 ? 'running' : 'waiting_for_confirmation',
  input: { task: state.runFixture === 'output_limit_failure' ? outputLimitTask : state.runFixture === 'retryable_failure' || state.runFixture === 'retry_succeeded' ? retryableTask : 'Explain this project and identify the key entry points.' },
  ...(state.runFixture === 'retryable_failure' ? { failure: retryableFailureEvents().at(-1).payload } : state.runFixture === 'output_limit_failure' ? { failure: outputLimitFailureEvents().at(-1).payload } : {}),
  createdAt: historicalRunActivityAt,
  updatedAt: historicalRunActivityAt,
});

const boundaryView = () => ({
  boundaryId: 'boundary_harness_1',
  runId,
  allowedTools: ['workspace.read', 'workspace.search'],
  askTools: ['workspace.patch'],
  deniedTools: ['network.fetch'],
  explanation: 'Harness boundary mirrors an OpenCode-style read-then-ask patch flow.',
});

const providerSurface = () => ({
  runProviderSurface: {
    id: 'surface_harness_1',
    runId,
    tools: [{ toolName: 'workspace.patch', defaultDecision: 'ask', confirmationOwner: 'waggle' }],
    contexts: [{ name: 'workspace.files' }],
    callbacks: [],
    confirmations: [{ name: 'waggle.confirmation' }],
    explain: [{ code: 'harness_surface_ready', message: 'Harness provider surface is available.' }],
  },
});

async function writeServerProfile(userDataDir, url) {
  const nowValue = now();
  await mkdir(userDataDir, { recursive: true });
  await writeFile(path.join(userDataDir, 'server-profiles.json'), JSON.stringify({
    activeProfileId: 'waggle-desktop-default',
    profiles: [{ id: 'waggle-desktop-default', label: 'Default Control Plane', baseUrl: url, createdAt: nowValue, updatedAt: nowValue }],
    tokens: {},
  }, null, 2), 'utf8');
}

async function writeHarnessWaggleModelConfig(configHome, dataHome) {
  const configDir = path.join(configHome, 'waggle');
  const authDir = path.join(dataHome, 'waggle');
  await mkdir(configDir, { recursive: true });
  await mkdir(authDir, { recursive: true });
  await writeFile(path.join(configDir, 'config.json'), JSON.stringify({
    $schema: 'https://waggle.dev/config.json',
    model: 'zai/glm-5.2',
    small_model: 'zai/glm-5.2',
    provider: {
      zai: {
        name: 'Z.ai',
        kind: 'openai-compatible',
        options: { baseURL: 'https://open.bigmodel.cn/api/coding/paas/v4', apiKey: '{waggle_auth:zai}' },
        models: { 'glm-5.2': { name: 'GLM-5.2' } },
      },
    },
  }, null, 2), 'utf8');
  await writeFile(path.join(authDir, 'auth.json'), JSON.stringify({
    version: 1,
    providers: { zai: { apiKey: 'harness-zai-secret', updatedAt: now() } },
  }, null, 2), 'utf8');
}

async function writeHarnessMissingCredentialModelConfig(configHome) {
  const configDir = path.join(configHome, 'waggle');
  await mkdir(configDir, { recursive: true });
  await writeFile(path.join(configDir, 'config.json'), JSON.stringify({
    $schema: 'https://waggle.dev/config.json',
    model: 'missing/no-key-model',
    small_model: 'missing/no-key-model',
    provider: {
      missing: {
        name: 'Missing Credentials',
        kind: 'openai-compatible',
        options: { baseURL: 'https://models.invalid.example/v1', apiKey: '{waggle_auth:missing}' },
        models: { 'no-key-model': { name: 'No-key model' } },
      },
    },
  }, null, 2), 'utf8');
}

const modelSurface = () => ({
  runModelSurface: {
    id: 'model_surface_harness_1',
    runId,
    providerId: 'ollama',
    modelId: 'llama3.1',
    credentialSource: 'none',
    explain: [{ code: 'harness_model_selected', message: 'Harness uses the local default model selection.' }],
  },
});

function createMockControlPlane() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', baseUrl);
    const pathname = url.pathname;
    state.requestLog.push({ method: request.method, pathname, at: Date.now() });
    if (state.requestLog.length > 200) state.requestLog.shift();
    if (request.method === 'POST' && pathname.endsWith('/execute')) state.executeRequests += 1;

    if (request.method === 'OPTIONS') {
      json(response, 204, {});
      return;
    }

    if (state.requireBearerToken) {
      if (request.headers.authorization !== `Bearer ${harnessBearerToken}`) {
        state.unauthorizedBearerRequests += 1;
        return json(response, 401, { error: 'HARNESS_BEARER_TOKEN_REQUIRED', message: 'A valid harness token is required.' });
      }
      state.authorizedBearerRequests += 1;
    }

    try {
      if (request.method === 'GET' && pathname === '/waggle/v1/health') return json(response, 200, { ok: true });
      if (request.method === 'GET' && pathname === '/waggle/v1/active-tasks') {
        state.activeTaskSnapshotRequests.push({ pathname, search: url.search, at: now() });
        return json(response, 200, { items: state.activeTaskSnapshotItems, snapshotAt: '2026-07-22T02:00:00.000Z', hasMore: false });
      }
      if (request.method === 'GET' && pathname === '/waggle/v1/attention') return json(response, 200, {
        items: [], nextCursor: 'harness-attention-baseline', hasMore: false,
        retention: { mode: 'source_event_history', latestCursor: 'harness-attention-baseline' },
      });
      if (request.method === 'GET' && pathname === '/waggle/v1/client/bootstrap') {
        if (state.failBootstrapRequests) {
          state.bootstrapFailureRequests += 1;
          return json(response, 401, { error: 'HARNESS_CONTROL_PLANE_UNAUTHORIZED', message: 'Harness token expired.' });
        }
        return json(response, 200, {
          server: { version: 'harness-1.0.0', protocolVersion: 'v1.3' },
          capabilities: {
            eventStream: 'sse',
            confirmation: true,
            permissionExplain: true,
            activeTaskSnapshot: true,
            artifactCenter: true,
            artifactContent: true,
            artifactDownload: true,
            artifactRichPreview: false,
            artifactExport: false,
            governedRunEvidence: { version: 'v1', maximumPageSize: 50 },
          },
        });
      }
      if (request.method === 'GET' && pathname === '/waggle/v1/client/compatibility') {
        return json(response, 200, { status: 'compatible', warnings: [], compatibility: { runProviderSurface: true }, storage: {}, runtime: {} });
      }
      if (request.method === 'GET' && pathname === '/waggle/v1/doctor') {
        return json(response, 200, { template: 'desktop-default', filesystem: 'process_local', placement: 'desktop_local', capabilityBinding: true, runProviderSurface: true, businessEffectProposal: true, authToken: 'HARNESS_DIAGNOSTIC_SECRET', nested: { authorization: 'Bearer HARNESS_BEARER_SECRET' } });
      }
      if (request.method === 'GET' && pathname === '/waggle/v1/model-catalog') {
        state.modelCatalogRequests += 1;
        if (state.capabilityRefreshDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, state.capabilityRefreshDelayMs));
        return json(response, 200, {
          version: 'sha256:harness-model-catalog',
          generatedAt: now(),
          source: { id: 'harness-pi-registry', version: '1.0.0' },
          providers: [{
            id: 'harness-provider',
            displayName: 'Harness catalog provider',
            kind: 'openai-responses',
            credentialEnvKeys: ['HARNESS_PROVIDER_API_KEY'],
            models: {
              'harness-model': { name: 'Harness catalog model', supportsReasoning: true, supportsToolCalling: true },
              'harness-fast': { name: 'Harness fast model', supportsReasoning: false, supportsToolCalling: true },
            },
          }],
        });
      }
      if (request.method === 'GET' && pathname === '/waggle/v1/model-connections') {
        state.modelConnectionRequests += 1;
        if (state.capabilityRefreshDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, state.capabilityRefreshDelayMs));
        return json(response, 200, { modelConnections: state.modelConnections });
      }
      if (request.method === 'POST' && pathname === '/waggle/v1/model-connections') {
        const body = await readJson(request);
        if (body.baseURL === 'https://blocked.example.test/v1') {
          state.modelConnectionValidationFailures += 1;
          return json(response, 400, { error: 'unsafe_model_base_url', message: 'Harness rejected the unsafe model endpoint.' });
        }
        const existingIndex = body.id ? state.modelConnections.findIndex((connection) => connection.id === body.id) : -1;
        const existing = existingIndex >= 0 ? state.modelConnections[existingIndex] : undefined;
        const connection = {
          ...body,
          id: body.id ?? `harness-created-${state.modelConnectionMutations.length + 1}`,
          status: existing?.status ?? 'active',
          createdAt: existing?.createdAt ?? now(),
          updatedAt: now(),
        };
        if (existingIndex >= 0) state.modelConnections[existingIndex] = connection;
        else state.modelConnections.push(connection);
        state.modelConnectionMutations.push({ method: 'POST', body });
        return json(response, 200, connection);
      }
      const modelConnectionStatusMatch = pathname.match(/^\/waggle\/v1\/model-connections\/([^/]+)$/);
      if (request.method === 'PATCH' && modelConnectionStatusMatch) {
        const body = await readJson(request);
        const connection = state.modelConnections.find((item) => item.id === modelConnectionStatusMatch[1]);
        if (!connection) return json(response, 404, { error: 'model_connection_not_found' });
        connection.status = body.status;
        connection.updatedAt = now();
        state.modelConnectionMutations.push({ method: 'PATCH', connectionId: connection.id, body });
        return json(response, 200, connection);
      }
      if (request.method === 'GET' && pathname === '/waggle/v1/projects') return json(response, 200, { projects: state.projects });
      if (request.method === 'POST' && pathname === '/waggle/v1/projects') return json(response, 200, { project: state.projects[0] });
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}`) {
        if (state.artifactProvenanceFlow !== 'idle') state.artifactProvenanceRequests.push({ phase: state.artifactProvenanceFlow, kind: 'project' });
        if (state.artifactProvenanceFlow === 'deny') return json(response, 403, { error: 'HARNESS_ARTIFACT_SOURCE_ACCESS_REVOKED', message: 'Harness source access changed.' });
        return json(response, 200, { project: state.projects[0] });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${crossProjectId}`) {
        state.crossProjectGetRequests += 1;
        return json(response, 200, { project: state.projects[1] });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${recoveredStopProjectId}`) {
        state.recoveredStopProjectGetRequests.push(pathname);
        return json(response, 200, { project: state.projects[2] });
      }
      if (request.method === 'POST' && pathname === `/waggle/v1/projects/${projectId}/archive`) {
        state.projectArchiveRequests += 1;
        return json(response, 200, { archived: true });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/filesystem`) {
        state.projectFilesystemRequests += 1;
        return json(response, 200, { projectId, filesystem: { id: 'fs_harness_1', projectId, capabilityProviderId: 'waggle.filesystem', driver: 'process_local', placement: 'desktop_local', rootRef: root, displayPath: root, stateRootRef: 'waggle://projects/project_harness_1/state', accessMode: 'staged_write', shellMode: 'ask', secretPolicyRef: 'default', retentionPolicyRef: 'default', status: 'active', createdAt: '2026-07-01T08:00:00.000Z', updatedAt: '2026-07-01T09:00:00.000Z' } });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/files`) {
        state.projectFileListRequests += 1;
        if (state.denyProjectFiles) {
          return json(response, 403, { error: 'HARNESS_WORKSPACE_FILES_DENIED', message: 'Harness project file access denied by policy.' });
        }
        return json(response, 200, {
          projectId,
          path: url.searchParams.get('path') ?? '.',
          entries: [
            { path: 'README.md', name: 'README.md', kind: 'file', size: 72, modifiedAt: now() },
            { path: 'src', name: 'src', kind: 'directory', modifiedAt: now() },
            { path: 'src/middleware', name: 'middleware', kind: 'directory', modifiedAt: now() },
            { path: changedPath, name: 'auth.ts', kind: 'file', size: 96, modifiedAt: now() },
          ],
          truncated: false,
        });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/files/content`) {
        const path = url.searchParams.get('path');
        if (path !== 'README.md' && path !== changedPath) return json(response, 404, { error: 'not_found' });
        const content = path === changedPath
          ? "export async function authenticate(request) {\n  return fetch(request.url);\n}\n"
          : '# Harness Project\n\nGoverned file preview from Waggle SDK 0.8.7.\n';
        return json(response, 200, { projectId, path, content, encoding: 'utf-8', contentHash: `sha256:harness-${path === changedPath ? 'auth' : 'readme'}`, startLine: 1, endLine: 3, totalLines: 3, truncated: false });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/artifacts`) {
        state.projectArtifactListRequests += 1;
        if (state.denyProjectArtifacts) {
          state.failedProjectArtifactRequests += 1;
          return json(response, 503, { error: 'HARNESS_PROJECT_ARTIFACTS_UNAVAILABLE', message: 'Harness Project outputs are temporarily unavailable.' });
        }
        const cursor = url.searchParams.get('cursor');
        const commonSecurity = { activeContent: 'blocked', scripts: 'blocked', externalResources: 'blocked' };
        if (!cursor) return json(response, 200, {
          projectId,
          artifacts: [{
            artifactId: 'artifact_harness_auth', projectId, path: changedPath, runId, toolCallId: 'tool_harness_patch',
            displayName: 'Authentication report', kind: 'document', mediaType: 'text/markdown', sizeBytes: 87, revision: 1, status: 'available',
            preview: { mode: 'safe_text', maxBytes: 65_536, ...commonSecurity }, download: { available: true, maxChunkBytes: 4_194_304 },
            provenance: { agentPackage: { id: 'pkg_harness_default', version: '1.0.0', displayName: 'Harness Default Agent' }, runSummary: { status: 'succeeded', createdAt: now(), completedAt: now() }, runRef: { runId }, toolCallRef: { runId, toolCallId: 'tool_harness_patch' }, evidenceRef: { runId, artifactId: 'artifact_harness_auth' }, diffRef: { runId, diffId } },
            packageRef: { id: 'pkg_harness_default', version: '1.0.0' }, contentHash: 'sha256:harness-artifact-auth', createdAt: now(),
          }],
          truncated: true,
          nextCursor: 'harness-artifacts-page-2',
        });
        if (cursor === 'harness-artifacts-page-2') return json(response, 200, {
          projectId,
          artifacts: [{
            artifactId: 'artifact_harness_html', projectId, path: 'artifacts/dashboard.html', runId, toolCallId: 'tool_harness_dashboard',
            displayName: 'Interactive dashboard', kind: 'document', mediaType: 'text/html', sizeBytes: 128, revision: 1, status: 'available',
            preview: { mode: 'download_only', ...commonSecurity }, download: { available: true, maxChunkBytes: 4_194_304 },
            provenance: { agentPackage: { id: 'pkg_harness_default', version: '1.0.0', displayName: 'Harness Default Agent' }, runSummary: { status: 'succeeded', createdAt: now(), completedAt: now() }, runRef: { runId }, toolCallRef: { runId, toolCallId: 'tool_harness_dashboard' }, evidenceRef: { runId, artifactId: 'artifact_harness_html' } },
            contentHash: 'sha256:harness-artifact-html', createdAt: new Date(Date.now() - 1000).toISOString(),
          }],
          truncated: false,
        });
        return json(response, 400, { error: 'artifact_cursor_invalid', message: 'Harness artifact cursor is invalid.' });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/artifacts/artifact_harness_auth/content`) {
        const purpose = url.searchParams.get('purpose') ?? 'preview';
        const offset = Number(url.searchParams.get('offset') ?? '0');
        const content = Buffer.from('# Authentication report\n\nexport async function authenticate(request) {\n  return request;\n}\n', 'utf8');
        const length = Math.min(40, content.byteLength - offset);
        const endOffset = offset + length;
        state.artifactContentRequests.push({ artifactId: 'artifact_harness_auth', purpose, offset, actorRef: url.searchParams.get('actorRef') });
        if (purpose === 'preview' && state.artifactPreviewFailuresRemaining > 0) {
          state.artifactPreviewFailuresRemaining -= 1;
          return json(response, 503, { error: 'HARNESS_ARTIFACT_PREVIEW_UNAVAILABLE', message: 'Harness Artifact preview is temporarily unavailable.' });
        }
        return json(response, 200, {
          projectId, artifactId: 'artifact_harness_auth', displayName: 'Authentication report', kind: 'document', mediaType: 'text/markdown', revision: 1,
          purpose, encoding: 'base64', content: content.subarray(offset, endOffset).toString('base64'), contentHash: 'sha256:harness-artifact-auth',
          range: { offset, endOffset: Math.max(offset, endOffset - 1), length, totalBytes: content.byteLength, truncated: endOffset < content.byteLength, ...(endOffset < content.byteLength ? { nextOffset: endOffset } : {}) },
          contentDisposition: { type: purpose === 'download' ? 'attachment' : 'inline', filename: 'authentication-report.md' },
          security: { rendering: purpose === 'download' ? 'download_only' : 'text_only', activeContent: 'blocked', scripts: 'blocked', externalResources: 'blocked' },
        });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/artifacts/artifact_harness_html/content`) {
        const purpose = url.searchParams.get('purpose') ?? 'preview';
        if (purpose === 'preview') {
          state.artifactPreviewUnsupportedRequests += 1;
          return json(response, 415, { error: 'artifact_preview_unsupported', message: 'HTML preview is blocked.' });
        }
        return json(response, 500, { error: 'HARNESS_DOWNLOAD_NOT_EXPECTED', message: 'Native download is not exercised by this UI checkpoint.' });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/agent-packages`) {
        state.agentPackageRequests += 1;
        if (state.capabilityRefreshDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, state.capabilityRefreshDelayMs));
        return json(response, 200, { packages: [{ packageId: 'pkg_harness_default', displayName: 'Harness Default AgentPackage', version: '1.0.0', status: 'available', defaultAgentId: 'default', agents: [{ agentId: 'default', runnable: { default: true, fromRunRequest: true } }], mission: 'Exercise OpenCode-style Agent Harness flow.' }] });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${crossProjectId}/files`) {
        return json(response, 200, { projectId: crossProjectId, path: '.', entries: [], truncated: false });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${crossProjectId}/artifacts`) {
        return json(response, 200, { projectId: crossProjectId, artifacts: [] });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${crossProjectId}/agent-packages`) {
        return json(response, 200, { packages: [{ packageId: 'pkg_harness_default', displayName: 'Harness Default AgentPackage', version: '1.0.0', status: 'available', defaultAgentId: 'default', agents: [{ agentId: 'default', runnable: { default: true, fromRunRequest: true } }] }] });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/sessions`) {
        state.projectSessionListRequests.push(pathname);
        if (state.capabilityRefreshDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, state.capabilityRefreshDelayMs));
        if (state.denySessionRefresh) return json(response, 503, { error: 'HARNESS_SESSION_REFRESH_UNAVAILABLE', message: 'Harness Session refresh is temporarily unavailable.' });
        return json(response, 200, { sessions: state.sessions });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${crossProjectId}/sessions`) {
        state.projectSessionListRequests.push(pathname);
        return json(response, 200, { sessions: [crossProjectSessionView()] });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${crossProjectId}/sessions/${crossProjectSessionId}`) return json(response, 200, { session: crossProjectSessionView() });
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${recoveredStopProjectId}/sessions/${recoveredSessionIds[2]}`) {
        state.recoveredSessionGetRequests.push(pathname);
        return json(response, 200, { session: { ...sessionView(recoveredSessionIds[2], 'Background task'), projectId: recoveredStopProjectId, latestRunSummary: { runId: recoveredRunIds[2], status: state.recoveredRunStatuses.get(recoveredRunIds[2]) ?? 'running', pendingConfirmationCount: 0, updatedAt: now() } } });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${crossProjectId}/sessions/${recoveredSessionIds[0]}`) {
        const recoveredSessionId = recoveredSessionIds.find((candidate) => pathname === `/waggle/v1/projects/${crossProjectId}/sessions/${candidate}`);
        const index = recoveredSessionIds.indexOf(recoveredSessionId);
        state.recoveredSessionGetRequests.push(pathname);
        return json(response, 200, { session: { ...crossProjectSessionView(), id: recoveredSessionId, sessionId: recoveredSessionId, latestRunSummary: { runId: recoveredRunIds[index], status: state.recoveredRunStatuses.get(recoveredRunIds[index]) ?? 'running', pendingConfirmationCount: 0, updatedAt: now() } } });
      }
      if (request.method === 'POST' && pathname === `/waggle/v1/projects/${projectId}/sessions`) {
        const body = await readJson(request);
        const created = sessionView(body.id ?? sessionId, body.metadata?.title ?? 'Harness task session');
        state.currentSessionId = created.sessionId;
        state.sessions = [created];
        return json(response, 200, { session: created });
      }
      if (request.method === 'GET' && pathname.match(new RegExp(`^/waggle/v1/projects/${projectId}/sessions/[^/]+$`))) {
        if (state.artifactProvenanceFlow !== 'idle') state.artifactProvenanceRequests.push({ phase: state.artifactProvenanceFlow, kind: 'session' });
        return json(response, 200, { session: state.sessions[0] ?? sessionView() });
      }
      if (request.method === 'POST' && pathname.match(new RegExp(`^/waggle/v1/projects/${projectId}/sessions/[^/]+/archive$`))) {
        state.archiveRequests += 1;
        return json(response, 200, { archived: true });
      }
      if (request.method === 'POST' && pathname.match(new RegExp(`^/waggle/v1/projects/${projectId}/sessions/[^/]+/close$`))) return json(response, 200, { archived: true, deprecated: 'Use /archive.' });
      if (request.method === 'PATCH' && pathname.match(/^\/waggle\/v1\/sessions\/[^/]+$/)) {
        const body = await readJson(request);
        const nextTitle = body?.metadata?.title;
        if (typeof nextTitle === 'string' && state.sessions[0]) {
          state.sessions = [{ ...state.sessions[0], metadata: { ...state.sessions[0].metadata, ...body.metadata, title: nextTitle }, updatedAt: now() }];
        }
        return json(response, 200, { session: state.sessions[0] ?? sessionView() });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/sessions/${crossProjectSessionId}/runs`) return json(response, 200, { runs: [crossProjectRunView()] });
      if (request.method === 'GET' && pathname.match(/^\/waggle\/v1\/sessions\/[^/]+\/runs$/)) return json(response, 200, { runs: state.runs.has(runId) ? [runView()] : [] });
      if (request.method === 'POST' && pathname.match(/^\/waggle\/v1\/sessions\/[^/]+\/runs$/)) {
        const body = await readJson(request);
        state.sessionRunRequests.push(body);
        if (state.failNextModelPolicyDenied || (state.modelPolicyDeniedIdempotencyKey && body?.runOptions?.idempotencyKey === state.modelPolicyDeniedIdempotencyKey)) {
          state.failNextModelPolicyDenied = false;
          state.modelPolicyDeniedIdempotencyKey = body?.runOptions?.idempotencyKey;
          state.modelPolicyDeniedRequests += 1;
          state.modelConnections = state.modelConnections.map((connection) => connection.id === 'harness-team'
            ? { ...connection, status: 'disabled', updatedAt: now() }
            : connection);
          return json(response, 409, {
            error: 'run_model_policy_denied',
            message: 'HARNESS_PRIVATE_MODEL_POLICY_BODY',
            details: { reason: 'model_connection_disabled', connectionId: 'harness-team', privateDetail: 'HARNESS_PRIVATE_MODEL_POLICY_BODY' },
          });
        }
        // Keep creation open long enough to verify immediate submission
        // feedback before the Control Plane returns a canonical Run id.
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        if (state.failNextSessionRun || body?.input?.task === 'Trigger a transparent run setup failure') {
          state.failNextSessionRun = false;
          state.failedSessionRunRequests += 1;
          return json(response, 500, { error: 'HARNESS_RUN_SETUP_FAILURE', message: 'Harness run setup rejected.' });
        }
        if (state.runFixture === 'retryable_failure' && body?.input?.task === retryableTask) {
          state.runFixture = 'retry_succeeded';
        }
        state.runs.set(runId, runView());
        return json(response, 200, { id: runId, runId, sessionId: state.currentSessionId, status: 'created' });
      }
      if (request.method === 'POST' && pathname === '/waggle/v1/runs') {
        state.projectRunRequests.push(await readJson(request));
        state.runs.set(runId, runView());
        return json(response, 200, { runId, status: 'created' });
      }
      if (request.method === 'GET' && recoveredRunIds.some((candidate) => pathname === `/waggle/v1/runs/${candidate}/events`)) {
        state.recoveredEventRequests.push({ pathname, search: url.search, at: now() });
        const recoveredRunId = recoveredRunIds.find((candidate) => pathname === `/waggle/v1/runs/${candidate}/events`);
        let afterSequence = Number(url.searchParams.get('afterSequence') ?? url.searchParams.get('fromSequence') ?? 0);
        const index = recoveredRunIds.indexOf(recoveredRunId);
        const sequence = recoveredEventSequences[index] + 1;
        const cancelled = recoveredRunId && state.recoveredRunStatuses.get(recoveredRunId) === 'cancelled';
        return json(response, 200, { events: cancelled && afterSequence < sequence ? [{ id: `event_${recoveredRunId}_cancelled`, runId: recoveredRunId, sessionId: recoveredSessionIds[index], projectId: index === 1 ? 'project_harness_recovered_b' : index === 2 ? recoveredStopProjectId : crossProjectId, sequence, type: 'run.cancelled', timestamp: now(), visibility: 'product', payload: {} }] : [] });
      }
      if (request.method === 'GET' && recoveredRunIds.some((candidate) => pathname === `/waggle/v1/runs/${candidate}/events:stream` || pathname === `/waggle/v1/runs/${candidate}/events/stream`)) {
        state.recoveredEventRequests.push({ pathname, search: url.search, at: now() });
        const recoveredRunId = recoveredRunIds.find((candidate) => pathname === `/waggle/v1/runs/${candidate}/events:stream` || pathname === `/waggle/v1/runs/${candidate}/events/stream`);
        response.writeHead(200, {
          'access-control-allow-origin': '*',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
          'content-type': 'text/event-stream; charset=utf-8',
        });
        if (recoveredRunId) state.recoveredEventStreams.set(recoveredRunId, response);
        await new Promise((resolve) => request.once('close', resolve));
        if (recoveredRunId) state.recoveredEventStreams.delete(recoveredRunId);
        return;
      }
      if (request.method === 'GET' && recoveredRunIds.some((candidate) => pathname === `/waggle/v1/runs/${candidate}`)) {
        const recoveredRunId = recoveredRunIds.find((candidate) => pathname === `/waggle/v1/runs/${candidate}`);
        state.recoveredRunGetRequests.push(pathname);
        const index = recoveredRunIds.indexOf(recoveredRunId);
        return json(response, 200, { id: recoveredRunId, runId: recoveredRunId, projectId: index === 1 ? 'project_harness_recovered_b' : index === 2 ? recoveredStopProjectId : crossProjectId, sessionId: recoveredSessionIds[index], status: state.recoveredRunStatuses.get(recoveredRunId) ?? (index === 1 ? 'waiting_for_confirmation' : 'running'), createdAt: historicalRunActivityAt, updatedAt: now() });
      }
      if (request.method === 'POST' && recoveredRunIds.some((candidate) => pathname === `/waggle/v1/runs/${candidate}/cancel`)) {
        const recoveredRunId = recoveredRunIds.find((candidate) => pathname === `/waggle/v1/runs/${candidate}/cancel`);
        const body = await readJson(request);
        state.cancelRequests += 1;
        state.recoveredCancelRequests.push({ pathname, body });
        await new Promise((resolve) => setTimeout(resolve, 150));
        if (recoveredRunId === recoveredRunIds[2] && state.failNextRecoveredCancel) {
          state.failNextRecoveredCancel = false;
          return json(response, 503, { error: 'HARNESS_ACTIVE_TASK_CANCEL_UNAVAILABLE', message: 'Harness could not stop the active Run.' });
        }
        state.recoveredRunStatuses.set(recoveredRunId, 'cancelled');
        const stream = state.recoveredEventStreams.get(recoveredRunId);
        if (stream && !stream.destroyed) {
          const index = recoveredRunIds.indexOf(recoveredRunId);
          const event = { id: `event_${recoveredRunId}_cancelled`, runId: recoveredRunId, sessionId: recoveredSessionIds[index], projectId: index === 1 ? 'project_harness_recovered_b' : index === 2 ? recoveredStopProjectId : crossProjectId, sequence: recoveredEventSequences[index] + 1, type: 'run.cancelled', timestamp: now(), visibility: 'product', payload: {} };
          stream.write(`id: ${event.sequence}\n`);
          stream.write(`event: ${event.type}\n`);
          stream.write(`data: ${JSON.stringify(event)}\n\n`);
          stream.end();
        }
        return json(response, 200, { runId: recoveredRunId, status: 'cancelled' });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${crossProjectRunId}`) return json(response, 200, crossProjectRunView());
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${crossProjectRunId}/events`) {
        state.crossProjectEventRequests.push({ method: request.method, pathname, search: url.search, at: now() });
        const afterSequence = Number(url.searchParams.get('afterSequence') ?? url.searchParams.get('fromSequence') ?? 0);
        return json(response, 200, { events: crossProjectRunEvents().filter((event) => event.sequence > afterSequence) });
      }
      if (request.method === 'GET' && (pathname === `/waggle/v1/runs/${crossProjectRunId}/events:stream` || pathname === `/waggle/v1/runs/${crossProjectRunId}/events/stream`)) {
        state.crossProjectEventRequests.push({ method: request.method, pathname, search: url.search, at: now() });
        const streamNumber = state.crossProjectEventRequests.filter((entry) => entry.pathname.includes('stream')).length;
        response.writeHead(200, {
          'access-control-allow-origin': '*',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
          'content-type': 'text/event-stream; charset=utf-8',
        });
        if (streamNumber === 1) {
          await new Promise((resolve) => request.once('close', resolve));
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 900));
        state.crossProjectRunCompleted = true;
        const completed = crossProjectRunEvents().at(-1);
        response.write(`id: ${completed.sequence}\n`);
        response.write(`event: ${completed.type}\n`);
        response.write(`data: ${JSON.stringify(completed)}\n\n`);
        response.end();
        return;
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}`) {
        if (state.artifactProvenanceFlow !== 'idle') state.artifactProvenanceRequests.push({ phase: state.artifactProvenanceFlow, kind: 'run' });
        return json(response, 200, runView());
      }
      if (request.method === 'POST' && pathname === `/waggle/v1/runs/${runId}/execute`) {
        return json(response, 200, { runId, accepted: true });
      }
      if (request.method === 'POST' && pathname === `/waggle/v1/runs/${runId}/cancel`) {
        state.cancelRequests += 1;
        await new Promise((resolve) => setTimeout(resolve, 150));
        if (state.failNextCancel) {
          state.failNextCancel = false;
          return json(response, 500, { error: 'HARNESS_CANCEL_REJECTED', message: 'Harness kept the task running.' });
        }
        return json(response, 200, { runId, status: 'cancelled' });
      }
      const soakEventRoute = pathname.match(/^\/waggle\/v1\/runs\/(run_harness_soak_\d+)\/events(?:(:stream)|(\/stream))?$/);
      if (request.method === 'GET' && soakEventRoute) {
        const soakRun = state.soakRuns.get(soakEventRoute[1]);
        if (!soakRun) return json(response, 404, { error: 'run_not_found' });
        const isStream = Boolean(soakEventRoute[2] || soakEventRoute[3]);
        let afterSequence = Number(url.searchParams.get('afterSequence') ?? url.searchParams.get('fromSequence') ?? 0);
        state.soakEventRequests.push({ runIndex: soakRun.index, kind: isStream ? 'stream' : 'replay', afterSequence, at: Date.now() });
        if (!isStream) {
          state.soakReplayActive += 1;
          state.soakReplayMaxActive = Math.max(state.soakReplayMaxActive, state.soakReplayActive);
          try {
            await new Promise((resolve) => setTimeout(resolve, 125));
            const outageIndex = activeSoakOutageIndex();
            if (outageIndex >= 0) {
              state.soakOutageFailures += 1;
              state.soakOutageFailuresByIndex[outageIndex] += 1;
              state.soakFailedRunIndexesByOutage[outageIndex].add(soakRun.index);
              return json(response, 503, { error: 'harness_soak_control_plane_unavailable' });
            }
            recordSoakRecovery(soakRun.index);
            return json(response, 200, { events: materializeSoakEvents(soakRun).filter((event) => event.sequence > afterSequence) });
          } finally {
            state.soakReplayActive -= 1;
          }
        }

        response.writeHead(200, {
          'access-control-allow-origin': '*',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
          'content-type': 'text/event-stream; charset=utf-8',
        });
        let closed = false;
        response.once('close', () => { closed = true; });
        while (!closed && Date.now() - soakRun.startedAt < soakDurationMs) {
          await new Promise((resolve) => setTimeout(resolve, soakRun.intervalMs));
          if (closed || Date.now() - soakRun.startedAt >= soakDurationMs) break;
          const outageIndex = activeSoakOutageIndex();
          if (outageIndex >= 0) {
            state.soakOutageStreamDisconnects += 1;
            state.soakOutageStreamDisconnectsByIndex[outageIndex] += 1;
            response.end();
            return;
          }
          const pending = materializeSoakEvents(soakRun).filter((event) => event.sequence > afterSequence);
          for (const progress of pending) {
            response.write(`id: ${progress.sequence}\n`);
            response.write(`event: ${progress.type}\n`);
            response.write(`data: ${JSON.stringify(progress)}\n\n`);
            afterSequence = progress.sequence;
          }
        }
        if (!closed) {
          const terminal = completeSoakRun(soakRun);
          if (terminal.sequence > afterSequence) {
            response.write(`id: ${terminal.sequence}\n`);
            response.write(`event: ${terminal.type}\n`);
            response.write(`data: ${JSON.stringify(terminal)}\n\n`);
          }
          response.end();
        }
        return;
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${backgroundRunId}/events`) {
        state.backgroundEventRequests.push({ method: request.method, pathname, search: url.search, at: now() });
        const afterSequence = Number(url.searchParams.get('afterSequence') ?? url.searchParams.get('fromSequence') ?? 0);
        return json(response, 200, { events: backgroundRunEvents().filter((event) => event.sequence > afterSequence) });
      }
      if (request.method === 'GET' && (pathname === `/waggle/v1/runs/${backgroundRunId}/events:stream` || pathname === `/waggle/v1/runs/${backgroundRunId}/events/stream`)) {
        state.backgroundEventRequests.push({ method: request.method, pathname, search: url.search, at: now() });
        response.writeHead(200, {
          'access-control-allow-origin': '*',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
          'content-type': 'text/event-stream; charset=utf-8',
        });
        await new Promise((resolve) => setTimeout(resolve, state.backgroundCompletionDelayMs));
        state.backgroundRunCompleted = true;
        state.sessions = state.sessions.map((session) => session.sessionId === backgroundSessionId ? backgroundSessionView() : session);
        const completed = backgroundRunEvents().at(-1);
        response.write(`id: ${completed.sequence}\n`);
        response.write(`event: ${completed.type}\n`);
        response.write(`data: ${JSON.stringify(completed)}\n\n`);
        response.end();
        return;
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/events`) {
        state.eventRequests.push({ method: request.method, pathname, search: url.search, at: now() });
        state.eventReplayAttempts += 1;
        if (state.eventReplayAttempts <= 1) return json(response, 503, { error: 'harness_transient_event_replay_failure' });
        const productActivityRequest = url.searchParams.get('limit') === '2000'
          && url.searchParams.get('includeDeveloperEvents') !== 'true';
        if (productActivityRequest && state.productActivityFailuresRemaining > 0) {
          state.productActivityFailuresRemaining -= 1;
          return json(response, 503, { error: 'HARNESS_PRODUCT_ACTIVITY_TEMPORARILY_UNAVAILABLE', message: 'Task history is temporarily unavailable.' });
        }
        return json(response, 200, { events: url.searchParams.get('includeDeveloperEvents') === 'true' ? evidenceEvents() : runEvents() });
      }
      if (request.method === 'GET' && (pathname === `/waggle/v1/runs/${runId}/events:stream` || pathname === `/waggle/v1/runs/${runId}/events/stream`)) {
        state.eventRequests.push({ method: request.method, pathname, search: url.search, at: now() });
        response.writeHead(200, {
          'access-control-allow-origin': '*',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
          'content-type': 'text/event-stream; charset=utf-8',
        });
        // Deliver only the beginning of the timeline, then close SSE. The
        // remaining text/tool/diff/approval events must arrive via replay.
        for (const event of runEvents().slice(0, 2)) {
          response.write(`id: ${event.sequence}\n`);
          response.write(`event: ${event.type}\n`);
          response.write(`data: ${JSON.stringify(event)}\n\n`);
        }
        response.end();
        return;
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/confirmations`) {
        state.confirmationListRequests += 1;
        const flow = state.currentUserFlow ?? 'between flows';
        state.confirmationListRequestFlows.set(flow, (state.confirmationListRequestFlows.get(flow) ?? 0) + 1);
        return json(response, 200, { confirmations: [confirmation()] });
      }
      if (request.method === 'POST' && pathname === `/waggle/v1/runs/${runId}/confirmations/${confirmationId}/decide`) {
        const body = await readJson(request);
        state.decisionAttempts += 1;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (state.decisionAttempts === 1) {
          return json(response, 500, { error: 'harness_transient_confirmation_failure' });
        }
        state.decisions.push({ ...body, confirmationId, decidedAt: now() });
        return json(response, 200, { confirmationId, decision: body.decision, accepted: true });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/tool-calls`) return json(response, 200, { toolCalls: [{ id: 'tool_harness_patch' }, { id: 'tool_harness_denied' }] });
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/tool-calls/tool_harness_patch`) {
        state.toolPublicViewRequests.push('tool_harness_patch');
        return json(response, 200, {
          toolCallId: 'tool_harness_patch', toolName: 'workspace.patch', displayName: 'Prepare file change', title: 'Prepare file change',
          summary: 'Prepared a governed file change', target: changedPath, status: 'needs_approval', effect: 'write', riskLevel: 'medium',
          diffRef: { diffId, path: changedPath },
        });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/tool-calls/tool_harness_denied`) {
        state.toolPublicViewRequests.push('tool_harness_denied');
        return json(response, 200, {
          toolCallId: 'tool_harness_denied', toolName: 'shell.exec', displayName: 'Run command', title: 'Run command',
          summary: 'Run command denied', target: 'python3 long-running-example.py', status: 'denied', effect: 'execute', riskLevel: 'medium',
          inputPreview: { kind: 'terminal', label: 'Input', content: 'python3 long-running-example.py' },
          outputPreview: { kind: 'terminal', label: 'Output', content: 'shell_policy_default_deny' },
          failure: { category: 'policy', code: 'shell_policy_default_deny', reason: 'This command is outside the current permission policy.', recoveryAction: 'request_permission', retryable: false, inputFingerprint: 'sha256:harness-redacted' },
        });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/diffs/${diffId}`) {
        state.diffSummaryRequests += 1;
        return json(response, 200, {
          diffId,
          toolCallId: 'tool_harness_patch',
          changedFiles,
          diffSummary: '100 files changed',
        });
      }
      if (request.method === 'GET' && pathname.startsWith(`/waggle/v1/runs/${runId}/diffs/${diffId}/files/`)) {
        state.diffFileRequests.push(pathname);
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/diffs/${diffId}/files/${encodeURIComponent(changedPath)}` && state.denyDiffFile) {
        state.failedDiffFileRequests += 1;
        return json(response, 503, { error: 'HARNESS_DIFF_TEMPORARILY_UNAVAILABLE', message: 'Harness governed diff is temporarily unavailable.' });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/diffs/${diffId}/files/${encodeURIComponent(changedPath)}`) return json(response, 200, {
        diffId,
        file: {
          path: changedPath,
          status: 'modified',
          additions: 2,
          deletions: 1,
          patch: "@@ -1,2 +1,3 @@\n-import fetch from 'node-fetch';\n+const response = await fetch(requestUrl);\n+return response;",
        },
      });
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/evidence`) return json(response, 200, { events: evidenceEvents(), confirmations: [confirmation()] });
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/governed-evidence`) {
        state.governedEvidenceRequests.push({ pathname, search: url.search });
        if (state.governedEvidenceFailuresRemaining > 0) {
          state.governedEvidenceFailuresRemaining -= 1;
          return json(response, 410, { error: 'governed_evidence_gone', message: 'Harness governed evidence is no longer authorized.' });
        }
        const cursor = url.searchParams.get('cursor');
        const common = {
          schemaVersion: 'waggle.governed_evidence.v1',
          capability: { id: 'governed_run_evidence', version: 'v1' },
          scope: { projectId, sessionId: state.currentSessionId, runId },
          status: 'succeeded', createdAt: historicalRunActivityAt, availableAt: now(), availability: 'complete',
          summary: {
            outcome: 'succeeded', validation: 'passed', stageCount: 2,
            approvalCounts: { required: 1, approved: 1, denied: 0, pending: 0 },
            policyCounts: { allowed: 2, confirmationRequired: 1, denied: 0 },
            artifactCount: 2, changeCount: 1,
          },
          detailCount: 3,
          retention: { mode: 'project_lifecycle', projectStatus: 'active' },
          redaction: { secretsIncluded: false, promptsIncluded: false, rawTraceIncluded: false, toolPayloadsIncluded: false, fileContentIncluded: false, internalExecutionIdsIncluded: false },
        };
        if (!cursor) return json(response, 200, {
          ...common,
          details: [
            { kind: 'stage', stage: 'executing', status: 'passed', occurredAt: historicalRunActivityAt },
            { kind: 'verification', category: 'tool_execution', status: 'passed', count: 2, occurredAt: historicalRunActivityAt },
          ],
          truncated: true,
          nextCursor: 'harness-governed-evidence-page-2',
        });
        if (cursor !== 'harness-governed-evidence-page-2') return json(response, 400, { error: 'governed_evidence_cursor_invalid' });
        return json(response, 200, {
          ...common,
          details: [{ kind: 'change', resource: 'run_changes', status: 'available', occurredAt: historicalRunActivityAt }],
          truncated: false,
        });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/permission-decisions`) return json(response, 200, { decisions: state.decisions });
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/permissions`) return json(response, 200, { permissionDecisions: state.decisions, effective: boundaryView() });
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/run-permission-boundary`) return json(response, 200, boundaryView());
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/trace`) return json(response, 200, { runId, events: runEvents(), harness: true });
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/audit`) return json(response, 200, { runId, records: [{ type: 'harness.audit', path: changedPath }] });
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/provider-surface`) return json(response, 200, providerSurface());
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/provider-surface/explain`) return json(response, 200, providerSurface().runProviderSurface.explain);
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/run-model-surface`) return json(response, 200, modelSurface());
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/run-model-surface/explain`) return json(response, 200, modelSurface().runModelSurface.explain);

      text(response, 404, `Mock Control Plane route not found: ${request.method} ${pathname}`);
    } catch (error) {
      json(response, 500, { error: error instanceof Error ? error.message : String(error) });
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(configuredMockPort, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Unable to resolve mock Control Plane port.'));
        return;
      }
      baseUrl = `http://127.0.0.1:${address.port}`;
      resolve(server);
    });
  });
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', shell: false, ...options });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`${command} ${args.join(' ')} exited with ${code}`)));
  });
}

async function waitForJson(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError instanceof Error ? lastError.message : 'no response'}`);
}

class CdpClient {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject, timer } = this.pending.get(message.id);
        this.pending.delete(message.id);
        clearTimeout(timer);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      }
    });
    const rejectPending = (reason) => {
      for (const [id, { reject, timer, method }] of this.pending) {
        clearTimeout(timer);
        reject(new Error(`CDP websocket ${reason} while waiting for ${method} (request ${id}).`));
      }
      this.pending.clear();
    };
    this.socket.addEventListener('close', () => rejectPending('closed'));
    this.socket.addEventListener('error', () => rejectPending('failed'));
  }

  static connect(url, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      const timer = setTimeout(() => {
        socket.close();
        reject(new Error(`Timed out connecting CDP websocket after ${timeoutMs}ms: ${url}`));
      }, timeoutMs);
      socket.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(new CdpClient(socket));
      }, { once: true });
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error(`Unable to connect CDP websocket: ${url}`));
      }, { once: true });
    });
  }

  send(method, params = {}, timeoutMs = 30000) {
    if (this.socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`Cannot send CDP ${method}: websocket is not open.`));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timed out after ${timeoutMs}ms (request ${id}).`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      try {
        this.socket.send(JSON.stringify({ id, method, params }));
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  async eval(expression, timeoutMs = 30000) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      timeout: timeoutMs,
    }, Math.max(timeoutMs + 5000, 15000));
    if (result.exceptionDetails) {
      const details = result.exceptionDetails;
      throw new Error(details.exception?.description ?? details.text ?? 'Runtime.evaluate failed');
    }
    return result.result?.value;
  }

  close() {
    this.socket.close();
  }
}

async function captureHarnessArtifact(cdp, name, requiredSelector) {
  const ensureCheckpoint = async () => {
    if (!requiredSelector) return;
    const visible = await cdp.eval(`(() => {
      const element = document.querySelector(${JSON.stringify(requiredSelector)});
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0;
    })()`);
    if (!visible) throw new Error(`Harness screenshot checkpoint is not visible: ${requiredSelector}`);
  };

  const settle = async () => {
    await cdp.send('Page.bringToFront');
    await ensureCheckpoint();
    await cdp.eval(`(async () => {
      if (document.fonts?.ready) await Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 1000))]);
      await Promise.race([
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        new Promise((resolve) => setTimeout(resolve, 500)),
      ]);
    })()`);
  };

  await settle();
  const screenshot = await captureScreenshotWithRetry(
    () => cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true }),
    { attempts: 2, retryDelayMs: 250, onRetry: settle },
  );
  const artifactDir = path.join(root, '.local', 'desktop-harness-artifacts');
  const artifactPath = path.join(artifactDir, `${name}.png`);
  await mkdir(artifactDir, { recursive: true });
  await writeFile(artifactPath, Buffer.from(screenshot.data, 'base64'));
  console.log(`[harness:artifact] ${artifactPath}`);
  return artifactPath;
}

const pageHelpers = String.raw`
(() => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const textOf = () => document.body?.innerText ?? '';
  const visible = (element) => {
    if (!element) return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  const byText = (text) => Array.from(document.querySelectorAll('button,a,[role="button"]')).find((element) => visible(element) && (element.innerText || element.textContent || '').includes(text));
  const waitText = async (text, timeout = 12000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (textOf().includes(text)) return true;
      await sleep(100);
    }
    const titled = Array.from(document.querySelectorAll('[title]')).map((element) => element.getAttribute('title')).filter(Boolean);
    throw new Error('Text not found: ' + text + '\nVisible text:\n' + textOf().slice(0, 2000) + '\nTitles:\n' + titled.slice(-20).join('\n'));
  };
  const waitSelector = async (selector, timeout = 12000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const element = document.querySelector(selector);
      if (visible(element)) return element;
      await sleep(100);
    }
    throw new Error('Selector not found: ' + selector);
  };
  const clickText = async (text) => {
    await waitText(text);
    const element = byText(text);
    if (!element) throw new Error('Clickable text not found: ' + text);
    element.click();
    await sleep(120);
  };
  const clickSelector = async (selector) => {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
      const element = document.querySelector(selector);
      if (visible(element)) {
        element.click();
        await sleep(120);
        return true;
      }
      await sleep(100);
    }
    throw new Error('Selector not found: ' + selector);
  };
  const setTextarea = async (value) => {
    const textarea = document.querySelector('textarea');
    if (!textarea) throw new Error('No textarea found');
    textarea.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    if (!setter) throw new Error('Textarea value setter is unavailable');
    setter.call(textarea, value);
    textarea.setSelectionRange(value.length, value.length);
    textarea.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
    textarea.dispatchEvent(new Event('change', { bubbles: true }));
    textarea.dispatchEvent(new Event('select', { bubbles: true }));
    await sleep(120);
  };
  const setInput = async (selector, value) => {
    const input = document.querySelector(selector);
    if (!input) throw new Error('Input not found: ' + selector);
    input.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!setter) throw new Error('Input value setter is unavailable');
    setter.call(input, value);
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(120);
  };
  const pressKey = async (selector, key, options = {}) => {
    const element = document.querySelector(selector);
    if (!element) throw new Error('Key target not found: ' + selector);
    element.focus();
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }));
    await sleep(120);
  };
  return { waitText, waitSelector, clickText, clickSelector, setTextarea, setInput, pressKey, textOf };
})()
`;

async function runUserFlowStep(ids, name, action) {
  console.log(`[harness:user-flow] ${ids.join(', ')} - ${name}`);
  state.currentUserFlow = `${ids.join(', ')} - ${name}`;
  try {
    await action();
  } finally {
    state.currentUserFlow = undefined;
  }
}

async function waitForConfirmationRequestsToSettle(quietMs = 300, timeoutMs = 3_000) {
  const deadline = Date.now() + timeoutMs;
  let observed = state.confirmationListRequests;
  let quietSince = Date.now();
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    if (state.confirmationListRequests !== observed) {
      observed = state.confirmationListRequests;
      quietSince = Date.now();
    }
    if (Date.now() - quietSince >= quietMs) return;
  }
  throw new Error('Confirmation requests did not reach a quiet boundary before capability refresh.');
}

async function driveHarness(cdp, configHome, dataHome, userDataDir, electronPid) {
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');

  const call = (body) => cdp.eval(`(async () => { const h = ${pageHelpers}; ${body} })()`);

  await runUserFlowStep(['FE-CON-02', 'FE-CON-04', 'FE-PRJ-03', 'FE-A11Y-01'], 'Search Projects and guard archive before opening one', async () => {
    const projectArchiveRequestsBefore = state.projectArchiveRequests;
    await call(`
      await h.waitSelector('button[title="Connection & Runtime"], button[title="Connection & Runtime diagnostics"]', 20000);
      location.hash = '#/start';
      await h.waitText('Recent Projects', 20000);
      await h.waitText('Harness Project', 20000);
      const gateway = document.querySelector('[data-testid="gateway-scroll-container"]');
      if (!gateway) throw new Error('Start window project surface is missing');
      if (gateway.querySelector('#gateway-server-url')) throw new Error('Connected Start window repeated the connection form');
      if (gateway.textContent?.includes('Default Agent')) throw new Error('Connected Start window exposed redundant default-agent explanation');
      if (gateway.querySelector('button button, button [role="button"]')) throw new Error('Start window contains nested interactive controls');
      const search = gateway.querySelector('input[aria-label="Search projects"]');
      if (!search) throw new Error('Project search is unavailable');
      await h.waitText(${JSON.stringify(root)}, 20000);
      await h.setInput('input[aria-label="Search projects"]', 'waggle-desktop');
      await h.waitText('Harness Project', 12000);
      await h.setInput('input[aria-label="Search projects"]', 'does-not-exist');
      await h.waitText('No projects match', 12000);
      await h.pressKey('input[aria-label="Search projects"]', 'Escape');
      await h.waitText('Harness Project', 12000);
      const archive = gateway.querySelector('button[aria-label="Archive project Harness Project"]');
      if (!archive) throw new Error('Independent project archive action is unavailable');
      archive.focus();
      archive.click();
      await h.waitText('The project will leave your active list', 12000);
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="project-archive-dialog-title"]');
      const cancel = Array.from(dialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Cancel');
      if (!dialog || document.activeElement !== cancel) throw new Error('Project archive dialog did not place safe focus on Cancel');
      cancel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 140));
      if (document.querySelector('[role="dialog"][aria-labelledby="project-archive-dialog-title"]') || document.activeElement !== archive) throw new Error('Project archive Escape did not close and restore focus');
      return true;
    `);
    if (state.projectArchiveRequests !== projectArchiveRequestsBefore) throw new Error(`Cancelling Project archive sent a request. before=${projectArchiveRequestsBefore} after=${state.projectArchiveRequests}`);
    if (state.projectFilesystemRequests !== 0) throw new Error(`Project list loaded the full filesystem instead of using workspaceSummary. requests=${state.projectFilesystemRequests}`);
    await call(`if (!h.textOf().includes('New Session')) await h.clickText('Harness Project'); await h.waitText('New Session', 20000); const rail = document.querySelector('nav[aria-label="Workbench activities"]'); if (!rail) throw new Error('Workbench activity rail not found'); for (const label of ['Sessions', 'Files', 'Changes', 'Doctor']) { if (!rail.querySelector('button[aria-label="' + label + '"]')) throw new Error('Workbench activity missing: ' + label); } return true;`);
    if (state.projectFilesystemRequests !== 0) throw new Error(`Opening a Project bypassed the public workspace summary/files surface. requests=${state.projectFilesystemRequests}`);
  });
  await runUserFlowStep(['FE-VIS-05'], 'Keep the empty Inspector out of the default workspace', async () => {
    await call(`if (document.querySelector('[data-workbench-inspector-mode]')) throw new Error('Empty Inspector occupied the default Workbench'); const show = document.querySelector('button[aria-label="Show Inspector"]'); if (!show) throw new Error('Stable Show Inspector control is missing'); show.click(); await new Promise((resolve) => setTimeout(resolve, 100)); const inspector = document.querySelector('[data-workbench-inspector-mode="docked"]'); const close = document.querySelector('button[aria-label="Close Inspector"]'); if (!inspector || !close || document.querySelector('button[aria-label="Show Inspector"]')) throw new Error('Inspector did not replace the top-bar Show action with one local Close action'); close.click(); await new Promise((resolve) => setTimeout(resolve, 100)); if (document.querySelector('[data-workbench-inspector-mode]') || !document.querySelector('button[aria-label="Show Inspector"]')) throw new Error('Inspector did not return to the low-noise collapsed state'); return true;`);
  });
  await runUserFlowStep(['FE-RUN-01', 'FE-RUN-05', 'FE-RUN-06', 'FE-RUN-11'], 'Reference a governed file and start task', async () => {
    await call(`await h.setTextarea('Review @auth'); await h.waitText('Governed Project view', 12000); await h.waitText('${changedPath}', 12000); await h.pressKey('textarea', 'Enter'); const selectedValue = document.querySelector('textarea')?.value ?? ''; if (!selectedValue.includes('@${changedPath} ')) throw new Error('File mention was not inserted with the keyboard: ' + selectedValue); await h.setTextarea('Review @${changedPath} and identify the key entry points. Then propose a minimal safe patch.'); await h.clickSelector('button[title="Start task"]'); const starting = document.querySelector('[data-run-submission-status="starting"]'); const action = document.querySelector('button[title="Starting task"]'); const sending = document.querySelector('[data-message-delivery-status="sending"]'); const taskAccepted = h.textOf().includes('Review @${changedPath} and identify the key entry points') && document.querySelector('button[title="Stop task"]'); const acknowledged = (starting?.textContent?.match(/Starting (a governed task|response)/) && (action?.getAttribute('aria-busy') === 'true' || document.querySelector('[data-conversation-route-fallback]'))) || sending || taskAccepted; if (!acknowledged) throw new Error('New task did not acknowledge submission before Run creation: ' + h.textOf().slice(0, 1200)); return true;`);
    await call(`await h.waitText('Review @${changedPath} and identify the key entry points', 12000); if (!location.href.includes('runId=')) throw new Error('Run route did not include runId: ' + location.href); return true;`);
  });
  await runUserFlowStep(['FE-CHAT-01', 'FE-CHAT-05', 'FE-CHAT-09', 'FE-APP-01', 'FE-SES-07'], 'Recover an interrupted SSE stream through ordered polling', async () => {
    try {
      await call(`const transientText = h.textOf(); if (transientText.includes('harness_transient_event_replay_failure')) throw new Error('An initial replay failure produced a high-noise error banner'); const transportDeadline = Date.now() + 20000; let liveUpdateStatus; while (Date.now() < transportDeadline) { liveUpdateStatus = document.querySelector('[data-live-update-status]'); if (liveUpdateStatus?.dataset.liveUpdateStatus === 'Using backup updates') break; await new Promise((resolve) => setTimeout(resolve, 80)); } if (liveUpdateStatus?.dataset.liveUpdateStatus !== 'Using backup updates') throw new Error('Fallback transport status did not converge: ' + JSON.stringify(liveUpdateStatus?.dataset)); if (liveUpdateStatus?.dataset.liveUpdateTechnicalStatus !== 'Polling fallback') throw new Error('Fallback transport truth was not preserved for Developer Mode: ' + JSON.stringify(liveUpdateStatus?.dataset)); if (document.querySelector('[data-run-live-update-status]')) throw new Error('Normal mode duplicated live-update transport state in both Run Header and Status Bar'); window.__waggleHarnessOriginalRaf = window.requestAnimationFrame; window.requestAnimationFrame = () => 424242; await h.waitText('I will inspect the project and use the governed workspace tools', 20000); await h.waitText('Approve file modification', 20000); if (document.querySelector('[data-run-visible-update-freshness]')) throw new Error('Approval pause was incorrectly labeled Still running'); const originalRaf = window.__waggleHarnessOriginalRaf; if (typeof originalRaf !== 'function') throw new Error('Harness rAF pause was not installed'); window.requestAnimationFrame = originalRaf; delete window.__waggleHarnessOriginalRaf; await h.waitText('Review diff', 20000); await h.waitText('${changedPath}', 20000); await h.waitText('+95 more files', 12000); const conversation = document.querySelector('[data-conversation-content]'); const reviewDiffActions = Array.from(conversation?.querySelectorAll('button') ?? []).filter((button) => button.textContent?.trim() === 'Review diff'); if (reviewDiffActions.length !== 1) throw new Error('Pending diff exposed duplicate Review diff actions: ' + reviewDiffActions.length); const deadline = Date.now() + 12000; let selectedSession; while (Date.now() < deadline) { selectedSession = document.querySelector('[aria-current="page"]'); if (selectedSession?.textContent?.includes('1 action required')) return true; await new Promise((resolve) => setTimeout(resolve, 100)); } throw new Error('Sidebar Session status did not follow the latest Run approval state: ' + selectedSession?.textContent);`);
    } catch (error) {
      throw new Error(`${error instanceof Error ? error.message : String(error)}; eventRequests=${JSON.stringify(state.eventRequests)}; replayAttempts=${state.eventReplayAttempts}`);
    }
    await call(`const text = h.textOf(); const phrase = 'I will inspect the project and use the governed workspace tools'; const count = text.split(phrase).length - 1; if (count !== 1) throw new Error('Assistant streaming text repeated full partial content: ' + count + ' -- ' + text.slice(0, 2000)); return true;`);
    await call(`for (let i = 0; i < 12; i += 1) { const text = h.textOf(); if (text.includes('Composing')) throw new Error('Synthetic Composing bubble appeared in conversation: ' + text.slice(0, 2000)); const thinkingIndex = text.indexOf('Thinking'); const answerIndex = text.indexOf('I will inspect the project'); if (thinkingIndex >= 0 && answerIndex >= 0 && thinkingIndex > answerIndex) throw new Error('Thinking appeared after assistant answer: ' + text.slice(0, 2000)); await new Promise((resolve) => setTimeout(resolve, 100)); } return true;`);
  });
  await runUserFlowStep(['FE-LIFE-01', 'FE-A11Y-01'], 'Explain active task behavior before closing Waggle', async () => {
    const cancelRequestsBefore = state.cancelRequests;
    await call(`
      const currentHref = location.href;
      const textarea = document.querySelector('textarea');
      if (!textarea) throw new Error('Active task Composer is unavailable before exit guard test');
      textarea.focus();
      window.__waggleHarnessExitGuardHref = currentHref;
      await window.waggleDesktop.lifecycle.requestWindowClose();
      await h.waitText('Tasks are still running', 5000);
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="active-tasks-exit-title"]');
      const keepOpen = Array.from(dialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Keep Waggle open');
      const exit = Array.from(dialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Exit Waggle');
      const text = dialog?.textContent ?? '';
      if (!dialog || !keepOpen || !exit || document.activeElement !== keepOpen) throw new Error('Active-task exit guard did not use a safe focused default');
      if (!text.includes('continue on the Control Plane') || !text.includes('does not stop or cancel') || !text.includes('Desktop notifications stop until you reopen Waggle')) throw new Error('Exit guard did not explain server and notification behavior: ' + text);
      if (text.includes('${runId}') || text.includes('${state.currentSessionId}') || text.includes('${changedPath}')) throw new Error('Exit guard leaked task identifiers or paths: ' + text);
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-life-01-active-task-exit-guard', '[role="dialog"][aria-labelledby="active-tasks-exit-title"]');
    await call(`
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="active-tasks-exit-title"]');
      dialog?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline && document.querySelector('[role="dialog"][aria-labelledby="active-tasks-exit-title"]')) await new Promise((resolve) => setTimeout(resolve, 50));
      if (document.querySelector('[role="dialog"][aria-labelledby="active-tasks-exit-title"]')) throw new Error('Escape did not keep Waggle open');
      if (document.activeElement?.tagName !== 'TEXTAREA') throw new Error('Exit guard did not restore Composer focus: ' + document.activeElement?.outerHTML);
      if (location.href !== window.__waggleHarnessExitGuardHref) throw new Error('Cancelling exit changed the active task route: ' + location.href);
      delete window.__waggleHarnessExitGuardHref;
      return true;
    `);
    if (state.cancelRequests !== cancelRequestsBefore) throw new Error(`Closing Waggle implicitly cancelled the active Run. before=${cancelRequestsBefore} after=${state.cancelRequests}`);
  });
  await runUserFlowStep(['FE-NOTIFY-01', 'FE-A11Y-01', 'FE-SEC-10'], 'Configure private desktop task notifications without losing the active task', async () => {
    const confirmationRequestsBefore = state.confirmationListRequests;
    await call(`
      const currentHref = location.href;
      const supported = await window.waggleDesktop?.notification.isSupported();
      if (supported !== true) throw new Error('Harness platform does not support production desktop notifications');
      location.hash = '#/settings';
      await h.waitText('Task notifications', 12000);
      const section = document.querySelector('[data-task-notification-settings]');
      const delivery = section?.querySelector('[role="group"][aria-label="Task notification delivery"]');
      const always = Array.from(delivery?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Always');
      const names = section?.querySelector('[role="switch"][aria-label="Show task names in notifications"]');
      if (!section || !always || !names || names.getAttribute('aria-checked') !== 'false') throw new Error('Privacy-safe notification controls are unavailable: ' + section?.textContent);
      const supportDeadline = Date.now() + 5000;
      while (Date.now() < supportDeadline && always.disabled) await new Promise((resolve) => setTimeout(resolve, 50));
      if (always.disabled) throw new Error('Notification controls did not become operable after capability detection');
      always.click();
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (always.getAttribute('aria-pressed') !== 'true' || names.getAttribute('aria-checked') !== 'false') throw new Error('Always delivery did not preserve generic notification privacy');
      const stored = JSON.parse(localStorage.getItem('waggle.desktop.taskNotifications') ?? '{}');
      if (stored.mode !== 'always' || stored.showNames !== false) throw new Error('Notification preference did not persist without task content: ' + JSON.stringify(stored));
      window.__waggleHarnessTaskHref = currentHref;
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-notify-01-task-notification-settings', '[data-task-notification-settings]');
    await call(`
      const currentHref = window.__waggleHarnessTaskHref;
      history.back();
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline && location.href !== currentHref) await new Promise((resolve) => setTimeout(resolve, 50));
      if (location.href !== currentHref || !document.querySelector('textarea')) throw new Error('Returning from notification settings did not restore the exact active task: ' + location.href);
      await new Promise((resolve) => setTimeout(resolve, 500));
      delete window.__waggleHarnessTaskHref;
      return true;
    `);
    state.notificationFlowConfirmationListRequests = state.confirmationListRequests - confirmationRequestsBefore;
    if (state.notificationFlowConfirmationListRequests > 6) {
      throw new Error(`Notification settings route caused confirmation refresh fanout. requests=${state.notificationFlowConfirmationListRequests}`);
    }
  });
  await runUserFlowStep(['FE-SES-15'], 'Keep a second Session Run live without leaving the current task', async () => {
    state.backgroundCompletionDelayMs = 15_000;
    state.backgroundRunCompleted = false;
    const baselineResources = await runWatchResourceSample(cdp, electronPid);
    state.sessions = [...state.sessions.filter((session) => session.sessionId !== backgroundSessionId), backgroundSessionView()];
    await call(`
      const currentHref = location.href;
      await h.clickSelector('button[title="Refresh workbench"]');
      const backgroundSelector = 'button[data-session-id="${backgroundSessionId}"]';
      await h.waitSelector(backgroundSelector, 12000);
      const background = document.querySelector(backgroundSelector);
      if (background?.dataset.sessionStatusLabel !== 'Working') throw new Error('Background Session did not remain active for resource sampling: ' + JSON.stringify(background?.dataset));
      const selected = document.querySelector('[aria-current="page"]');
      if (!selected || selected.dataset.sessionId === '${backgroundSessionId}' || location.href !== currentHref) throw new Error('Background completion stole foreground Session focus: ' + JSON.stringify({ selected: selected?.dataset.sessionId, href: location.href, currentHref }));
      return true;
    `);
    const streamDeadline = Date.now() + 5_000;
    while (Date.now() < streamDeadline && !state.backgroundEventRequests.some((entry) => entry.pathname.includes('events:stream') || entry.pathname.includes('events/stream'))) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (!state.backgroundEventRequests.some((entry) => entry.pathname.includes('events:stream') || entry.pathname.includes('events/stream'))) {
      throw new Error(`Background Run never opened its independent event stream: ${JSON.stringify(state.backgroundEventRequests)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    const concurrentResources = await runWatchResourceSample(cdp, electronPid);
    await new Promise((resolve) => setTimeout(resolve, 8_000));
    const steadyResources = await runWatchResourceSample(cdp, electronPid);
    await writeRunWatchPerformanceReport({ baseline: baselineResources, concurrent: concurrentResources, steady: steadyResources });
    await call(`
      const deadline = Date.now() + 12000;
      let background = document.querySelector('button[data-session-id="${backgroundSessionId}"]');
      while (Date.now() < deadline && background?.dataset.sessionStatusLabel !== 'Done') {
        await new Promise((resolve) => setTimeout(resolve, 80));
        background = document.querySelector('button[data-session-id="${backgroundSessionId}"]');
      }
      if (background?.dataset.sessionStatusLabel !== 'Done') throw new Error('Background Session did not converge from its own Run stream: ' + JSON.stringify(background?.dataset));
      const notificationDeadline = Date.now() + 3000;
      const notificationId = '${backgroundRunId}:completed';
      let sent = [];
      while (Date.now() < notificationDeadline) {
        sent = JSON.parse(localStorage.getItem('waggle.desktop.taskNotificationSent') ?? '[]');
        if (sent.includes(notificationId)) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (!sent.includes(notificationId)) throw new Error('Background completion did not reach the production desktop notification bridge: ' + JSON.stringify(sent));
      if ((localStorage.getItem('waggle.desktop.taskNotificationSent') ?? '').includes('Background harness task')) throw new Error('Generic desktop notification persistence leaked a task name');
      return true;
    `);
    state.backgroundCompletionDelayMs = 700;
    await captureHarnessArtifact(
      cdp,
      'fe-ses-15-background-run-complete',
      `button[data-session-id="${backgroundSessionId}"][data-session-status-label="Done"]`,
    );
  });
  await runUserFlowStep(['FE-SES-19', 'FE-A11Y-04'], 'Keep Agent, model, and reasoning choices independent per Session', async () => {
    const confirmationRequestsBefore = state.confirmationListRequests;
    const foregroundHref = await call(`return location.href;`);
    state.sessions = [...state.sessions.filter((session) => session.sessionId !== preferenceSessionId), sessionView(preferenceSessionId, 'Independent model choices')];
    await call(`
      await h.clickSelector('button[title="Refresh workbench"]');
      await h.waitSelector('button[data-session-id="${preferenceSessionId}"]', 12000);
      const composer = document.querySelector('[data-composer-preferences]');
      if (composer?.dataset.composerPreferenceScope !== 'session') throw new Error('Existing Session did not expose Session-scoped composer choices');
      const agent = document.querySelector('button[aria-label="Agent package"]');
      agent?.click();
      const packageDeadline = Date.now() + 3000;
      let packageOption;
      while (Date.now() < packageDeadline && !packageOption) {
        packageOption = Array.from(document.querySelectorAll('[role="option"]')).find((option) => option.textContent?.includes('Harness Default AgentPackage'));
        if (!packageOption) await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (!packageOption) throw new Error('Harness AgentPackage option is unavailable');
      packageOption.click();
      const model = document.querySelector('button[aria-label="Choose model"]');
      model?.click();
      const teamDeadline = Date.now() + 3000;
      let teamModel;
      while (Date.now() < teamDeadline && !teamModel) {
        teamModel = document.querySelector('button[title="Use Harness team model"]');
        if (!teamModel) await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (!teamModel) throw new Error('Harness team model is unavailable');
      teamModel.click();
      const reasoning = document.querySelector('button[aria-label="Reasoning effort"]');
      reasoning?.click();
      const highDeadline = Date.now() + 3000;
      let high;
      while (Date.now() < highDeadline && !high) {
        high = Array.from(document.querySelectorAll('[role="option"]')).find((option) => option.textContent?.trim().startsWith('High'));
        if (!high) await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (!high) throw new Error('High reasoning option is unavailable');
      high.click();
      const highSettledDeadline = Date.now() + 3000;
      while (Date.now() < highSettledDeadline && !reasoning?.textContent?.includes('High')) await new Promise((resolve) => setTimeout(resolve, 50));
      if (!agent?.textContent?.includes('Harness Default AgentPackage') || !model?.textContent?.includes('Harness Team') || !model.textContent.includes('Harness team model') || !reasoning?.textContent?.includes('High')) throw new Error('Session A choices did not settle: ' + composer?.textContent);
      document.querySelector('button[data-session-id="${preferenceSessionId}"]')?.click();
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline && !location.href.includes('/session/${preferenceSessionId}')) await new Promise((resolve) => setTimeout(resolve, 50));
      if (!location.href.includes('/session/${preferenceSessionId}')) throw new Error('Second Session did not open');
      await new Promise((resolve) => setTimeout(resolve, 200));
      const secondAgent = document.querySelector('button[aria-label="Agent package"]');
      const secondModel = document.querySelector('button[aria-label="Choose model"]');
      const secondReasoning = document.querySelector('button[aria-label="Reasoning effort"]');
      if (!secondAgent?.textContent?.includes('Default assistant') || secondModel?.textContent?.includes('Harness Team') || secondReasoning?.textContent?.includes('High')) throw new Error('Session A choices leaked into Session B: ' + document.querySelector('[data-composer-preferences]')?.textContent);
      secondModel?.click();
      const fastDeadline = Date.now() + 3000;
      let fastModel;
      while (Date.now() < fastDeadline && !fastModel) {
        fastModel = document.querySelector('button[title="Use Harness fast model"]');
        if (!fastModel) await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (!fastModel) throw new Error('Harness fast model is unavailable');
      fastModel.click();
      secondReasoning?.click();
      const lowDeadline = Date.now() + 3000;
      let low;
      while (Date.now() < lowDeadline && !low) {
        low = Array.from(document.querySelectorAll('[role="option"]')).find((option) => option.textContent?.trim().startsWith('Low'));
        if (!low) await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (!low) throw new Error('Low reasoning option is unavailable');
      low.click();
      const lowSettledDeadline = Date.now() + 3000;
      while (Date.now() < lowSettledDeadline && !secondReasoning?.textContent?.includes('Low')) await new Promise((resolve) => setTimeout(resolve, 50));
      document.querySelector('button[data-session-id="${state.currentSessionId}"]')?.click();
      const returnDeadline = Date.now() + 8000;
      while (Date.now() < returnDeadline && !location.href.includes('/session/${state.currentSessionId}')) await new Promise((resolve) => setTimeout(resolve, 50));
      await new Promise((resolve) => setTimeout(resolve, 200));
      const restored = document.querySelector('[data-composer-preferences]');
      if (!restored?.textContent?.includes('Harness Default AgentPackage') || !restored.textContent.includes('Harness Team') || !restored.textContent.includes('Harness team model') || !restored.textContent.includes('High')) throw new Error('Session A choices were not restored after switching back: ' + restored?.textContent);
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-ses-19-session-composer-preferences', '[data-composer-preferences]');
    state.rendererReloads += 1;
    await call(`
      location.reload();
      await h.waitText('Harness Default AgentPackage', 20000);
      const restored = document.querySelector('[data-composer-preferences]');
      if (!restored?.textContent?.includes('Harness Team') || !restored.textContent.includes('Harness team model') || !restored.textContent.includes('High')) throw new Error('Session choices did not survive a full renderer reload: ' + restored?.textContent);
      const stored = JSON.parse(localStorage.getItem('waggle.desktop.composerPreferences.v1') ?? '{}');
      const serialized = JSON.stringify(stored);
      if (stored.version !== 1 || !Array.isArray(stored.sessions) || stored.sessions.length < 2 || serialized.includes('HARNESS_TEAM_KEY') || serialized.includes('harness-zai-secret')) throw new Error('Bounded Session preference persistence is missing or contains credential material');
      document.querySelector('button[data-session-id="${preferenceSessionId}"]')?.click();
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline && !location.href.includes('/session/${preferenceSessionId}')) await new Promise((resolve) => setTimeout(resolve, 50));
      await new Promise((resolve) => setTimeout(resolve, 200));
      const second = document.querySelector('[data-composer-preferences]');
      if (!second?.textContent?.includes('Harness fast model') || !second.textContent.includes('Low') || second.textContent.includes('Harness Default AgentPackage')) throw new Error('Session B choices were not independently restored after reload: ' + second?.textContent);
      document.querySelector('button[data-session-id="${state.currentSessionId}"]')?.click();
      const returnDeadline = Date.now() + 8000;
      while (Date.now() < returnDeadline && !location.href.includes('/session/${state.currentSessionId}')) await new Promise((resolve) => setTimeout(resolve, 50));
      if (!location.href.includes('/session/${state.currentSessionId}')) throw new Error('Harness did not return to the original Session');
      return true;
    `);
    await call(`
      location.href = ${JSON.stringify(foregroundHref)};
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline && location.href !== ${JSON.stringify(foregroundHref)}) await new Promise((resolve) => setTimeout(resolve, 50));
      if (location.href !== ${JSON.stringify(foregroundHref)}) throw new Error('Session preference test did not restore the exact foreground Run route: ' + location.href);
      const reasoning = document.querySelector('button[aria-label="Reasoning effort"]');
      reasoning?.click();
      const autoDeadline = Date.now() + 3000;
      let auto;
      while (Date.now() < autoDeadline && !auto) {
        auto = Array.from(document.querySelectorAll('[role="option"]')).find((option) => option.textContent?.trim().startsWith('Auto'));
        if (!auto) await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (!auto) throw new Error('Could not restore the keyboard case Reasoning precondition');
      auto.click();
      const autoSettledDeadline = Date.now() + 3000;
      while (Date.now() < autoSettledDeadline && !reasoning?.textContent?.includes('Auto')) await new Promise((resolve) => setTimeout(resolve, 50));
      if (!reasoning?.textContent?.includes('Auto')) throw new Error('Reasoning precondition did not return to Auto');
      // Attribute the RunConsole's bounded 250 ms confirmation refresh to this
      // route-switch case, not to the following Task activity request budget.
      await new Promise((resolve) => setTimeout(resolve, 400));
      return true;
    `);
    state.sessionPreferenceConfirmationListRequests = state.confirmationListRequests - confirmationRequestsBefore;
    if (state.sessionPreferenceConfirmationListRequests > 10) {
      throw new Error(`Session preference switching caused confirmation refresh fanout. requests=${state.sessionPreferenceConfirmationListRequests}`);
    }
  });
  await runUserFlowStep(['FE-SES-20', 'FE-SEC-10'], 'Recover encrypted drafts independently for each Session', async () => {
    const confirmationRequestsBefore = state.confirmationListRequests;
    const foregroundHref = await call(`return location.href;`);
    const firstDraft = 'Draft A stays with the current approval Session';
    const secondDraft = 'Draft B stays with the independent model Session';
    await call(`
      await h.setTextarea(${JSON.stringify('Draft A stays with the current approval Session')});
      await new Promise((resolve) => setTimeout(resolve, 500));
      document.querySelector('button[data-session-id="${preferenceSessionId}"]')?.click();
      const openDeadline = Date.now() + 8000;
      while (Date.now() < openDeadline && !location.href.includes('/session/${preferenceSessionId}')) await new Promise((resolve) => setTimeout(resolve, 50));
      const emptyDeadline = Date.now() + 5000;
      while (Date.now() < emptyDeadline && document.querySelector('textarea')?.value !== '') await new Promise((resolve) => setTimeout(resolve, 50));
      if (document.querySelector('textarea')?.value !== '') throw new Error('Session A draft leaked into Session B');
      await h.setTextarea(${JSON.stringify('Draft B stays with the independent model Session')});
      await new Promise((resolve) => setTimeout(resolve, 500));
      document.querySelector('button[data-session-id="${state.currentSessionId}"]')?.click();
      const returnDeadline = Date.now() + 8000;
      while (Date.now() < returnDeadline && !location.href.includes('/session/${state.currentSessionId}')) await new Promise((resolve) => setTimeout(resolve, 50));
      const restoreDeadline = Date.now() + 5000;
      while (Date.now() < restoreDeadline && document.querySelector('textarea')?.value !== ${JSON.stringify('Draft A stays with the current approval Session')}) await new Promise((resolve) => setTimeout(resolve, 50));
      if (document.querySelector('textarea')?.value !== ${JSON.stringify('Draft A stays with the current approval Session')}) throw new Error('Session A draft did not restore after switching back');
      const rendererStorage = JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } });
      if (rendererStorage.includes(${JSON.stringify('Draft A stays with the current approval Session')}) || rendererStorage.includes(${JSON.stringify('Draft B stays with the independent model Session')})) throw new Error('Raw Composer draft entered renderer storage in Electron');
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-ses-20-session-draft-recovery', 'textarea');
    state.rendererReloads += 1;
    await call(`
      location.reload();
      await h.waitText('Control Plane connected', 20000);
      const restoreDeadline = Date.now() + 8000;
      while (Date.now() < restoreDeadline && document.querySelector('textarea')?.value !== ${JSON.stringify('Draft A stays with the current approval Session')}) await new Promise((resolve) => setTimeout(resolve, 50));
      if (document.querySelector('textarea')?.value !== ${JSON.stringify('Draft A stays with the current approval Session')}) throw new Error('Session A draft did not survive a full renderer reload');
      return true;
    `);
    const draftStore = JSON.parse(await readFile(path.join(userDataDir, 'composer-drafts.json'), 'utf8'));
    const serializedDraftStore = JSON.stringify(draftStore);
    if (draftStore.version !== 1 || !Array.isArray(draftStore.drafts) || draftStore.drafts.length < 2) throw new Error('Encrypted Composer draft store is missing bounded Session entries.');
    if (draftStore.drafts.some((entry) => typeof entry.key !== 'string' || !/^[a-f0-9]{64}$/.test(entry.key) || typeof entry.encryptedText !== 'string' || !entry.encryptedText.startsWith('safe:'))) throw new Error('Composer draft store contains a non-encrypted or unhashed entry.');
    for (const forbidden of [firstDraft, secondDraft, state.currentSessionId, preferenceSessionId, baseUrl]) {
      if (serializedDraftStore.includes(forbidden)) throw new Error(`Composer draft store leaked raw scope or content: ${forbidden}`);
    }
    await call(`
      location.href = ${JSON.stringify(foregroundHref)};
      const foregroundDeadline = Date.now() + 8000;
      while (Date.now() < foregroundDeadline && (!location.href.includes('/session/${state.currentSessionId}') || !document.querySelector('textarea'))) await new Promise((resolve) => setTimeout(resolve, 50));
      if (!document.querySelector('textarea')) throw new Error('Original Session Composer was unavailable during draft cleanup');
      await h.setTextarea('');
      await new Promise((resolve) => setTimeout(resolve, 400));
      document.querySelector('button[data-session-id="${preferenceSessionId}"]')?.click();
      const openDeadline = Date.now() + 8000;
      while (Date.now() < openDeadline && !location.href.includes('/session/${preferenceSessionId}')) await new Promise((resolve) => setTimeout(resolve, 50));
      const restoreDeadline = Date.now() + 5000;
      while (Date.now() < restoreDeadline && document.querySelector('textarea')?.value !== ${JSON.stringify('Draft B stays with the independent model Session')}) await new Promise((resolve) => setTimeout(resolve, 50));
      if (document.querySelector('textarea')?.value !== ${JSON.stringify('Draft B stays with the independent model Session')}) throw new Error('Session B draft did not independently survive renderer reload');
      await h.setTextarea('');
      await new Promise((resolve) => setTimeout(resolve, 400));
      location.href = ${JSON.stringify(foregroundHref)};
      const finalDeadline = Date.now() + 8000;
      while (Date.now() < finalDeadline && location.href !== ${JSON.stringify(foregroundHref)}) await new Promise((resolve) => setTimeout(resolve, 50));
      if (location.href !== ${JSON.stringify(foregroundHref)}) throw new Error('Draft recovery test did not restore the exact foreground Run route');
      await new Promise((resolve) => setTimeout(resolve, 500));
      return true;
    `);
    state.sessionDraftConfirmationListRequests = state.confirmationListRequests - confirmationRequestsBefore;
    if (state.sessionDraftConfirmationListRequests > 12) {
      throw new Error(`Session draft switching caused confirmation refresh fanout. requests=${state.sessionDraftConfirmationListRequests}`);
    }
  });
  await runUserFlowStep(['FE-CAP-01', 'FE-A11Y-01'], 'Refresh Project data and runtime capabilities without losing usable state', async () => {
    await waitForConfirmationRequestsToSettle();
    const confirmationRequestsBefore = state.confirmationListRequests;
    const baseline = {
      sessions: state.projectSessionListRequests.length,
      catalog: state.modelCatalogRequests,
      connections: state.modelConnectionRequests,
      packages: state.agentPackageRequests,
    };
    state.capabilityRefreshDelayMs = 250;
    await call(`
      let refresh = document.querySelector('button[aria-label="Refresh workbench"]');
      const selected = document.querySelector('button[data-session-id][aria-current="page"]');
      if (!refresh || !selected) throw new Error('Capability refresh precondition is unavailable');
      window.__waggleRefreshHarness = { href: location.href, sessionId: selected.dataset.sessionId, draft: document.querySelector('textarea')?.value ?? '', sawInFlight: false };
      const observeRefreshState = () => {
        const current = document.querySelector('button[aria-label="Refresh workbench"]');
        if (current?.disabled && current.getAttribute('aria-busy') === 'true' && current.querySelector('.animate-spin')) window.__waggleRefreshHarness.sawInFlight = true;
      };
      const refreshObserver = new MutationObserver(observeRefreshState);
      refreshObserver.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-busy', 'class', 'disabled'] });
      refresh.click();
      refresh.click();
      const inFlightDeadline = Date.now() + 1000;
      while (Date.now() < inFlightDeadline && !window.__waggleRefreshHarness.sawInFlight) await new Promise((resolve) => setTimeout(resolve, 10));
      refreshObserver.disconnect();
      refresh = document.querySelector('button[aria-label="Refresh workbench"]');
      if (!window.__waggleRefreshHarness.sawInFlight) throw new Error('Refresh did not expose one truthful in-flight state: ' + refresh?.outerHTML);
      if (!document.querySelector('button[data-session-id="' + window.__waggleRefreshHarness.sessionId + '"]')) throw new Error('Refresh removed usable Session state while requests were pending');
      await h.waitText('Project data and capabilities refreshed.', 12000);
      if (location.href !== window.__waggleRefreshHarness.href || document.querySelector('textarea')?.value !== window.__waggleRefreshHarness.draft) throw new Error('Successful capability refresh changed the active task or draft');
      return true;
    `);
    state.capabilityRefreshDelayMs = 0;
    const successfulDelta = {
      sessions: state.projectSessionListRequests.length - baseline.sessions,
      catalog: state.modelCatalogRequests - baseline.catalog,
      connections: state.modelConnectionRequests - baseline.connections,
      packages: state.agentPackageRequests - baseline.packages,
    };
    if (Object.values(successfulDelta).some((count) => count !== 1)) throw new Error(`One refresh fanned out or skipped a capability request: ${JSON.stringify(successfulDelta)}`);

    const failedSessionBaseline = state.projectSessionListRequests.length;
    state.denySessionRefresh = true;
    await call(`
      const refresh = document.querySelector('button[aria-label="Refresh workbench"]');
      refresh.click();
      await h.waitText('HARNESS_SESSION_REFRESH_UNAVAILABLE', 20000);
      const snapshot = window.__waggleRefreshHarness;
      const selected = document.querySelector('button[data-session-id="' + snapshot.sessionId + '"]');
      const alert = document.querySelector('[role="alert"][data-workbench-refresh-status="error"]');
      if (!selected || !alert?.textContent?.includes('Diagnostics')) throw new Error('Failed refresh did not preserve Sessions with actionable recovery: ' + alert?.textContent);
      if (location.href !== snapshot.href || document.querySelector('textarea')?.value !== snapshot.draft) throw new Error('Failed capability refresh changed the active task or draft');
      return true;
    `);
    const failedSessionRequests = state.projectSessionListRequests.length - failedSessionBaseline;
    if (failedSessionRequests < 1 || failedSessionRequests > 4) throw new Error(`Failed Session refresh exceeded its bounded transport attempts: ${failedSessionRequests}`);
    await captureHarnessArtifact(cdp, 'fe-cap-01-capability-refresh-recovery', '[data-workbench-refresh-status="error"]');

    state.denySessionRefresh = false;
    await call(`
      const refresh = document.querySelector('button[aria-label="Refresh workbench"]');
      refresh.click();
      await h.waitText('Project data and capabilities refreshed.', 12000);
      if (document.querySelector('[data-workbench-refresh-status="error"]')) throw new Error('Capability refresh error did not clear after recovery');
      return true;
    `);
    state.capabilityRefreshConfirmationListRequests = state.confirmationListRequests - confirmationRequestsBefore;
    if (state.capabilityRefreshConfirmationListRequests > 3) throw new Error(`Capability refresh caused confirmation fanout. requests=${state.capabilityRefreshConfirmationListRequests}`);
  });
  await runUserFlowStep(['FE-SES-21', 'FE-ATTN-01', 'FE-A11Y-01'], 'Prioritize and recover background outcomes from the Session attention surface', async () => {
    const confirmationRequestsBefore = state.confirmationListRequests;
    await call(`
      const attentionGroup = document.querySelector('[data-session-group="attention"]');
      const backgroundSession = attentionGroup?.querySelector('button[data-session-id="${backgroundSessionId}"]');
      const foregroundSession = attentionGroup?.querySelector('button[data-session-id="${state.currentSessionId}"]');
      const badge = backgroundSession?.querySelector('[data-session-attention-label]');
      if (!attentionGroup || !backgroundSession || !foregroundSession || backgroundSession.dataset.sessionAttentionKind !== 'completed' || badge?.textContent?.trim() !== 'New result') throw new Error('Session list did not prioritize actionable and unread work: ' + attentionGroup?.textContent);
      if (backgroundSession.getAttribute('aria-label') !== 'Background harness task, New completed result, Done') throw new Error('Unread Session result did not expose a concise accessible label: ' + backgroundSession.getAttribute('aria-label'));
      if (attentionGroup.textContent.includes('${backgroundSessionId}') || attentionGroup.textContent.includes('${backgroundRunId}') || attentionGroup.textContent.includes('${runId}')) throw new Error('Session attention surface leaked task identifiers: ' + attentionGroup.textContent);
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-ses-21-session-attention', '[data-session-group="attention"]');
    await call(`
      const trigger = document.querySelector('button[title="Open task activity"]');
      if (!trigger || Number(trigger.dataset.taskAttentionCount) < 2) throw new Error('Task activity did not combine the foreground approval and background outcome: ' + JSON.stringify({ found: Boolean(trigger), count: trigger?.dataset.taskAttentionCount }));
      trigger.focus();
      trigger.click();
      await h.waitText('Task activity', 5000);
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]');
      const outcome = dialog?.querySelector('[data-task-attention-kind="completed"]');
      if (!dialog || !outcome?.textContent?.includes('Background harness task') || !outcome.textContent.includes('Completed') || !dialog.textContent?.includes('Approve file modification')) throw new Error('Task activity did not render deduplicated cross-Session attention: ' + dialog?.textContent);
      if (dialog.textContent.includes('${backgroundRunId}') || dialog.textContent.includes('${runId}') || dialog.textContent.includes('boundary_harness_1')) throw new Error('Task activity leaked identifiers in normal mode: ' + dialog.textContent);
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-attn-01-task-activity', '[role="dialog"][aria-labelledby="drawer-task-activity"]');
    await call(`
      const trigger = document.querySelector('button[title="Open task activity"]');
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]');
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (document.activeElement !== trigger) throw new Error('Task activity did not restore trigger focus');
      location.reload();
      return true;
    `);
    await call(`
      await h.waitText('Control Plane connected', 12000);
      const trigger = document.querySelector('button[title="Open task activity"]');
      if (!trigger || Number(trigger.dataset.taskAttentionCount) < 1) throw new Error('Task activity did not recover after reload: ' + trigger?.dataset.taskAttentionCount);
      await h.waitSelector('button[data-session-id="${backgroundSessionId}"][data-session-attention-kind="completed"]', 12000);
      const attentionGroup = document.querySelector('[data-session-group="attention"]');
      const backgroundSession = attentionGroup?.querySelector('button[data-session-id="${backgroundSessionId}"][data-session-attention-kind="completed"]');
      if (!backgroundSession?.textContent?.includes('New result')) throw new Error('Unread Session outcome did not survive reload: ' + attentionGroup?.textContent);
      backgroundSession.click();
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline && !location.hash.includes('${backgroundSessionId}')) await new Promise((resolve) => setTimeout(resolve, 50));
      if (!location.hash.includes('${backgroundSessionId}')) throw new Error('Session attention row did not open the background task: ' + location.href);
      const readDeadline = Date.now() + 3000;
      let readIds = [];
      while (Date.now() < readDeadline) {
        readIds = JSON.parse(localStorage.getItem('waggle.desktop.taskAttentionRead') ?? '[]');
        if (readIds.includes('${backgroundRunId}:completed')) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (!readIds.includes('${backgroundRunId}:completed')) throw new Error('Opening the Session outcome did not persist its read marker: ' + JSON.stringify(readIds));
      history.back();
      const returnDeadline = Date.now() + 5000;
      while (Date.now() < returnDeadline && (!location.hash.includes('${state.currentSessionId}') || !location.hash.includes('runId=${runId}'))) await new Promise((resolve) => setTimeout(resolve, 50));
      if (!location.hash.includes('${state.currentSessionId}') || !location.hash.includes('runId=${runId}')) throw new Error('Returning from task activity did not restore the exact foreground Run route: ' + location.href);
      const attentionDeadline = Date.now() + 5000;
      let remaining;
      while (Date.now() < attentionDeadline) {
        remaining = document.querySelector('button[title="Open task activity"]');
        if (Number(remaining?.dataset.taskAttentionCount) === 1) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (!remaining || Number(remaining.dataset.taskAttentionCount) !== 1) {
        remaining?.click();
        await new Promise((resolve) => setTimeout(resolve, 300));
        const activity = document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]');
        const cards = Array.from(activity?.querySelectorAll('[data-task-attention-kind]') ?? []).map((card) => ({ kind: card.dataset.taskAttentionKind, text: card.textContent }));
        throw new Error('Opening the outcome did not mark only that item read: ' + JSON.stringify({ count: remaining?.dataset.taskAttentionCount, cards, storage: localStorage.getItem('waggle.desktop.taskAttention'), read: localStorage.getItem('waggle.desktop.taskAttentionRead') }));
      }
      // Include the RunConsole's bounded 250 ms confirmation refresh debounce in
      // this route flow's own request budget instead of misattributing it later.
      await new Promise((resolve) => setTimeout(resolve, 400));
      return true;
    `);
    state.attentionFlowConfirmationListRequests = state.confirmationListRequests - confirmationRequestsBefore;
    if (state.attentionFlowConfirmationListRequests > 8) {
      throw new Error(`Task activity caused confirmation refresh fanout. requests=${state.attentionFlowConfirmationListRequests}`);
    }
  });
  await runUserFlowStep(['FE-SES-17', 'FE-ATTN-01'], 'Keep a visited Run live after switching Projects', async () => {
    const cancelRequestsBefore = state.cancelRequests;
    const confirmationRequestsBefore = state.confirmationListRequests;
    state.crossProjectRunCompleted = false;
    state.crossProjectEventRequests = [];
    state.crossProjectGetRequests = 0;
    await call(`
      window.__waggleHarnessMainProjectHref = location.href;
      location.hash = '#/workbench/${crossProjectId}/session/${crossProjectSessionId}?runId=${crossProjectRunId}';
      const deadline = Date.now() + 12000;
      while (Date.now() < deadline && (!location.hash.includes('${crossProjectSessionId}') || !document.querySelector('textarea'))) await new Promise((resolve) => setTimeout(resolve, 50));
      if (!location.hash.includes('${crossProjectSessionId}') || !document.querySelector('textarea')) throw new Error('Cross-project active Session did not open: ' + location.href);
      return true;
    `);
    const foregroundStreamDeadline = Date.now() + 5_000;
    while (Date.now() < foregroundStreamDeadline && !state.crossProjectEventRequests.some((entry) => entry.pathname.includes('stream'))) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (!state.crossProjectEventRequests.some((entry) => entry.pathname.includes('stream'))) {
      throw new Error(`Cross-project foreground Run never opened its event stream: ${JSON.stringify(state.crossProjectEventRequests)}`);
    }
    await call(`
      location.href = window.__waggleHarnessMainProjectHref;
      const deadline = Date.now() + 12000;
      while (Date.now() < deadline && (!location.hash.includes('${state.currentSessionId}') || !location.hash.includes('runId=${runId}') || !document.querySelector('textarea'))) await new Promise((resolve) => setTimeout(resolve, 50));
      if (!location.hash.includes('${state.currentSessionId}') || !location.hash.includes('runId=${runId}')) throw new Error('Switching back did not restore the foreground Project task: ' + location.href);
      return true;
    `);
    const backgroundStreamDeadline = Date.now() + 8_000;
    while (Date.now() < backgroundStreamDeadline && state.crossProjectEventRequests.filter((entry) => entry.pathname.includes('stream')).length < 2) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (state.crossProjectEventRequests.filter((entry) => entry.pathname.includes('stream')).length < 2) {
      throw new Error(`Cross-project Run was dropped instead of transferring to a background watcher: ${JSON.stringify(state.crossProjectEventRequests)}`);
    }
    await call(`
      const mainHref = location.href;
      const deadline = Date.now() + 8000;
      let outcome;
      while (Date.now() < deadline) {
        const trigger = document.querySelector('button[title="Open task activity"]');
        if (trigger) {
          trigger.click();
          await new Promise((resolve) => setTimeout(resolve, 80));
          outcome = Array.from(document.querySelectorAll('[data-task-attention-kind="completed"]')).find((card) => card.textContent?.includes('Cross-project harness task'));
          if (outcome) break;
          document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        }
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
      if (!outcome || location.href !== mainHref) throw new Error('Cross-project completion did not surface without stealing the foreground route: ' + JSON.stringify({ found: Boolean(outcome), href: location.href, mainHref }));
      if (outcome.textContent?.includes('${crossProjectRunId}') || outcome.textContent?.includes('${crossProjectSessionId}') || outcome.textContent?.includes('${crossProjectId}')) throw new Error('Cross-project task card leaked internal identifiers: ' + outcome.textContent);
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-ses-17-cross-project-run-complete', '[role="dialog"][aria-labelledby="drawer-task-activity"]');
    await call(`
      const outcome = Array.from(document.querySelectorAll('[data-task-attention-kind="completed"]')).find((card) => card.textContent?.includes('Cross-project harness task'));
      const openTask = Array.from(outcome?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Open task');
      if (!openTask) throw new Error('Cross-project outcome did not expose Open task');
      openTask.click();
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline && (!location.hash.includes('${crossProjectSessionId}') || document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]'))) await new Promise((resolve) => setTimeout(resolve, 50));
      if (!location.hash.includes('${crossProjectSessionId}')) throw new Error('Cross-project outcome did not open its exact Session: ' + location.href);
      history.back();
      const returnDeadline = Date.now() + 8000;
      let restoredSession;
      while (Date.now() < returnDeadline) {
        restoredSession = document.querySelector('button[data-session-id="${state.currentSessionId}"][aria-current="page"]');
        if (location.hash.includes('${state.currentSessionId}') && location.hash.includes('runId=${runId}') && restoredSession) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (!location.hash.includes('${state.currentSessionId}') || !location.hash.includes('runId=${runId}') || !restoredSession) throw new Error('Cross-project task return did not restore the original foreground Session authority: ' + JSON.stringify({ href: location.href, restored: Boolean(restoredSession) }));
      delete window.__waggleHarnessMainProjectHref;
      return true;
    `);
    if (state.crossProjectGetRequests !== 1) {
      throw new Error(`Cross-project attention must revalidate Project access exactly once before navigation. requests=${state.crossProjectGetRequests}`);
    }
    if (state.cancelRequests !== cancelRequestsBefore) {
      throw new Error(`Cross-project watcher transfer cancelled a Run. before=${cancelRequestsBefore} after=${state.cancelRequests}`);
    }
    state.crossProjectFlowConfirmationListRequests = state.confirmationListRequests - confirmationRequestsBefore;
    if (state.crossProjectFlowConfirmationListRequests > 12) {
      throw new Error(`Cross-project watcher transfer caused confirmation refresh fanout. requests=${state.crossProjectFlowConfirmationListRequests}`);
    }
  });
  await runUserFlowStep(['FE-CHAT-05', 'FE-CHAT-06', 'FE-CHAT-17', 'FE-SEC-08', 'FE-A11Y-01'], 'Keep denied tool details compact and developer events out of Conversation', async () => {
    await call(`await h.waitText('shell_policy_default_deny', 12000); const conversation = document.querySelector('[data-conversation-content]'); if (conversation?.textContent?.includes('developer evidence event')) throw new Error('Developer event leaked into normal Conversation'); const tool = document.querySelector('button[data-tool-call-id="tool_harness_denied"]'); if (!tool) throw new Error('Denied tool row not found'); const card = tool.parentElement; if (tool.getAttribute('aria-expanded') !== 'false' || card?.querySelectorAll('pre').length !== 0 || !card?.textContent?.includes('shell_policy_default_deny') || !tool.textContent?.includes('denied')) throw new Error('Denied tool did not start as a compact, understandable row: ' + card?.textContent); tool.click(); await new Promise((resolve) => setTimeout(resolve, 120)); const recovery = card?.querySelector('[data-tool-failure-recovery]'); if (tool.getAttribute('aria-expanded') !== 'true' || card?.querySelectorAll('pre').length !== 2 || !recovery?.textContent?.includes('Review the required permission')) throw new Error('Denied tool details did not expose the structured recovery action: ' + card?.textContent); const inspector = document.querySelector('[data-workbench-inspector-mode]'); const inspectorRecovery = inspector?.querySelector('[data-tool-failure-recovery]'); if (!inspectorRecovery?.textContent?.includes('Review the required permission')) throw new Error('Tool Inspector lost the structured recovery action'); if (inspector?.querySelector('[data-inspector-empty-hint]') || Array.from(inspector?.querySelectorAll('div.rounded.border') ?? []).some((element) => !(element.textContent ?? '').trim())) throw new Error('Populated Tool Inspector retained an empty placeholder card'); return true;`);
    await captureHarnessArtifact(cdp, 'fe-chat-17-structured-tool-recovery', '[data-workbench-inspector-mode] [data-tool-failure-recovery]');
    await call(`const tool = document.querySelector('button[data-tool-call-id="tool_harness_denied"]'); const card = tool?.parentElement; tool?.click(); await new Promise((resolve) => setTimeout(resolve, 120)); if (tool?.getAttribute('aria-expanded') !== 'false' || card?.querySelectorAll('pre').length !== 0) throw new Error('Denied tool details did not collapse again'); document.querySelector('button[aria-label="Close Inspector"]')?.click(); return true;`);
  });
  await runUserFlowStep(['FE-EVID-01', 'FE-VIS-05', 'FE-VIS-09'], 'Review a plain-language product task history through a non-duplicated Inspector entry', async () => {
    const eventRequestStart = state.eventRequests.length;
    state.productActivityFailuresRemaining = 3;
    await call(`const visible = (selector) => Array.from(document.querySelectorAll(selector)).filter((element) => element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0); const show = document.querySelector('button[aria-label="Show Inspector"]'); if (!show || visible('button[aria-label="Close Inspector"]').length !== 0) throw new Error('Hidden Inspector did not expose one Show action'); if (visible('button[title="Developer Mode"]').length !== 1 || visible('button[title="Diagnostics"]').length !== 0 || visible('a[aria-label="Settings"]').length !== 1) throw new Error('Workbench global actions were duplicated before opening Inspector'); show.click(); const deadline = Date.now() + 12000; let inspector; while (Date.now() < deadline) { inspector = document.querySelector('[data-workbench-inspector-mode]'); if (inspector) break; await new Promise((resolve) => setTimeout(resolve, 50)); } if (visible('button[aria-label="Show Inspector"]').length !== 0 || visible('button[aria-label="Close Inspector"]').length !== 1) throw new Error('Open Inspector did not replace Show with one local Close action'); const tabs = inspector?.querySelector('.no-scrollbar'); const tabButtons = Array.from(tabs?.querySelectorAll('button') ?? []); const activity = tabButtons.find((button) => button.textContent?.trim() === 'Activity'); const changes = tabButtons.find((button) => button.textContent?.trim() === 'Changes'); if (!activity || !changes) throw new Error('Ordinary Activity/Changes tabs are unavailable'); if (tabs.scrollWidth > tabs.clientWidth + 1 || changes.getBoundingClientRect().right > tabs.getBoundingClientRect().right + 1) throw new Error('Ordinary Inspector tabs overflow or clip: ' + JSON.stringify({ scrollWidth: tabs.scrollWidth, clientWidth: tabs.clientWidth, changesRight: changes.getBoundingClientRect().right, tabsRight: tabs.getBoundingClientRect().right })); activity.click(); await h.waitText('Task activity unavailable', 12000); const failedSurface = inspector.querySelector('[data-product-task-activity]'); const retry = Array.from(failedSurface?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Retry activity'); if (!retry || !failedSurface.querySelector('[role="alert"]') || failedSurface.querySelector('ol')) throw new Error('Product task history did not expose a fail-closed retry state'); return true;`);
    state.productActivityFailuresRemaining = 0;
    await call(`const surface = document.querySelector('[data-product-task-activity]'); const retry = Array.from(surface?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Retry activity'); if (!retry) throw new Error('Product task history retry is unavailable after service recovery'); retry.click(); await h.waitText('Response completed', 12000); await h.waitText('Action started', 12000); const text = surface?.textContent ?? ''; if (!surface || !surface.querySelector('ol[aria-label="Task activity timeline"]')) throw new Error('Product task history did not recover to a semantic timeline'); for (const forbidden of ['I will inspect the project', 'Collected project context', 'message.delta', 'run_harness_1', 'event_harness_', 'developer evidence event']) { if (text.includes(forbidden)) throw new Error('Technical or payload detail leaked into product task history: ' + forbidden); } if (surface.querySelector('[data-product-activity-tone="success"]') === null) throw new Error('Product task history did not expose a meaningful completion state'); return true;`);
    const refreshRequestStart = state.eventRequests.length;
    await call(`const refresh = document.querySelector('button[aria-label="Refresh task activity"]'); if (!refresh || refresh.disabled) throw new Error('Task activity refresh is unavailable'); refresh.click(); return true;`);
    const refreshDeadline = Date.now() + 12_000;
    while (Date.now() < refreshDeadline && state.eventRequests.length === refreshRequestStart) await new Promise((resolve) => setTimeout(resolve, 50));
    const refreshRequests = state.eventRequests.slice(refreshRequestStart).filter((request) => request.pathname === `/waggle/v1/runs/${runId}/events` && new URLSearchParams(request.search).get('limit') === '2000');
    if (refreshRequests.length !== 1 || refreshRequests[0].search.includes('includeDeveloperEvents=true')) throw new Error(`Task activity refresh did not cause one product-only replay: ${JSON.stringify(refreshRequests)}`);
    await call(`await h.waitText('Response completed', 12000); const surface = document.querySelector('[data-product-task-activity]'); if (!surface?.querySelector('ol[aria-label="Task activity timeline"]')) throw new Error('Task activity refresh did not restore the semantic timeline'); return true;`);
    const productRequests = state.eventRequests.slice(eventRequestStart).filter((request) => request.pathname === `/waggle/v1/runs/${runId}/events` && new URLSearchParams(request.search).get('limit') === '2000');
    if (productRequests.length < 2 || productRequests.length > 5 || productRequests.some((request) => request.search.includes('includeDeveloperEvents=true'))) {
      throw new Error(`Ordinary Activity did not use bounded product-only replay attempts: ${JSON.stringify(productRequests)}`);
    }
    await captureHarnessArtifact(cdp, 'fe-evid-01-product-task-history', '[data-product-task-activity]');
    await call(`document.querySelector('button[aria-label="Close Inspector"]')?.click(); return true;`);
  });
  await runUserFlowStep(['FE-EVID-02', 'FE-VIS-05', 'FE-A11Y-01'], 'Review redacted governed evidence only on explicit disclosure', async () => {
    const requestsBefore = state.governedEvidenceRequests.length;
    state.governedEvidenceFailuresRemaining = 1;
    await call(`
      document.querySelector('button[aria-label="Show Inspector"]')?.click();
      const inspector = await h.waitSelector('[data-workbench-inspector-mode]', 12000);
      const tabs = Array.from(inspector.querySelectorAll('.no-scrollbar button'));
      if (tabs.some((button) => button.textContent?.trim() === 'Evidence')) throw new Error('Governed Evidence added a redundant fifth Inspector tab');
      const activity = tabs.find((button) => button.textContent?.trim() === 'Activity');
      activity?.click();
      const disclosure = await h.waitSelector('[data-governed-evidence-disclosure] button', 12000);
      if (disclosure.getAttribute('aria-expanded') !== 'false') throw new Error('Governed Evidence was not collapsed by default');
      if (document.querySelector('[data-governed-evidence]')) throw new Error('Governed Evidence prefetched before explicit disclosure');
      disclosure.click();
      await h.waitText('Governed Evidence unavailable', 12000);
      const alert = document.querySelector('[data-governed-evidence-disclosure] [role="alert"]');
      if (!alert?.textContent?.includes('410') || !alert.textContent.includes('governed_evidence_gone')) throw new Error('Governed Evidence did not expose the real fail-closed 410: ' + alert?.textContent);
      if (document.querySelector('[data-governed-evidence]')) throw new Error('Governed Evidence retained stale details after 410');
      return true;
    `);
    state.governedEvidenceFailuresRemaining = 0;
    await call(`
      const disclosure = document.querySelector('[data-governed-evidence-disclosure] > button');
      if (!disclosure || disclosure.getAttribute('aria-expanded') !== 'true') throw new Error('Governed Evidence disclosure was unavailable after 410');
      disclosure.click();
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (disclosure.getAttribute('aria-expanded') !== 'false' || document.querySelector('[data-governed-evidence-disclosure] [role="alert"]')) throw new Error('Hiding Governed Evidence did not clear the expired detail surface');
      disclosure.click();
      return true;
    `);
    const retryDeadline = Date.now() + 12_000;
    while (Date.now() < retryDeadline && state.governedEvidenceRequests.length < requestsBefore + 2) await new Promise((resolve) => setTimeout(resolve, 50));
    if (state.governedEvidenceRequests.length < requestsBefore + 2) throw new Error(`Reopening Governed Evidence did not issue another public request. requests=${JSON.stringify(state.governedEvidenceRequests.slice(requestsBefore))}`);
    await call(`
      const readyDeadline = Date.now() + 12000;
      let evidence;
      while (Date.now() < readyDeadline) { evidence = document.querySelector('[data-governed-evidence]'); if (evidence) break; await new Promise((resolve) => setTimeout(resolve, 100)); }
      if (!evidence) throw new Error('Governed Evidence retry did not recover: ' + (document.querySelector('[data-governed-evidence-disclosure]')?.textContent ?? 'disclosure missing'));
      await h.waitText('Tool Execution · Passed · 2', 12000);
      const text = evidence.textContent ?? '';
      for (const forbidden of ['${runId}', '${projectId}', '${changedPath}', 'tool_harness', 'harness-governed-evidence-page-2']) if (text.includes(forbidden)) throw new Error('Ordinary Governed Evidence leaked an identifier or payload: ' + forbidden);
      if (!text.includes('Succeeded') || !text.includes('Passed') || !text.includes('2 outputs') || !text.includes('1 change')) throw new Error('Governed Evidence summary is incomplete: ' + text);
      const more = Array.from(evidence.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Load more evidence');
      more?.click();
      more?.click();
      await h.waitText('Governed changes available', 12000);
      return true;
    `);
    const requests = state.governedEvidenceRequests.slice(requestsBefore);
    if (requests.length !== 3
      || !requests[0].search.includes('limit=20')
      || !requests[0].search.includes('actorRef=desktop%3Auser')
      || requests[0].search.includes('cursor=')
      || requests[1].search.includes('cursor=')
      || !requests[2].search.includes('cursor=harness-governed-evidence-page-2')) {
      throw new Error(`Governed Evidence did not preserve explicit bounded request causality: ${JSON.stringify(requests)}`);
    }
    await captureHarnessArtifact(cdp, 'fe-evid-02-governed-run-evidence', '[data-governed-evidence-disclosure]');
    await call(`document.querySelector('button[aria-label="Close Inspector"]')?.click(); return true;`);
  });
  await runUserFlowStep(['FE-RUN-13'], 'Keep active-Run drafts without creating or cancelling another Run', async () => {
    const runRequestsBefore = state.sessionRunRequests.length;
    const cancelRequestsBefore = state.cancelRequests;
    await call(`const draft = 'Keep this follow-up as a draft while the current task runs'; await h.setTextarea(draft); const textarea = document.querySelector('textarea'); if (!textarea?.placeholder.includes('Current task is running')) throw new Error('Active Run did not expose draft-safe Composer state: ' + textarea?.placeholder); await h.pressKey('textarea', 'Enter'); if (textarea.value !== draft) throw new Error('Enter discarded the active-Run draft: ' + textarea.value); return true;`);
    if (state.sessionRunRequests.length !== runRequestsBefore) throw new Error(`Enter created a concurrent Session Run. before=${runRequestsBefore} after=${state.sessionRunRequests.length}`);
    if (state.cancelRequests !== cancelRequestsBefore) throw new Error(`Enter implicitly cancelled the active Run. before=${cancelRequestsBefore} after=${state.cancelRequests}`);
    await call(`await h.setTextarea(''); return true;`);
  });
  await runUserFlowStep(['FE-SES-09'], 'Keep historical Session activity time honest through replay', async () => {
    await call(`const assertHistorical = () => { const selected = document.querySelector('[aria-current="page"]'); const text = selected?.textContent ?? ''; if (!text.includes('2h ago')) throw new Error('Historical Run replay was shown as recent Session activity: ' + text); }; assertHistorical(); await new Promise((resolve) => setTimeout(resolve, 1800)); assertHistorical(); return true;`);
  });
  await runUserFlowStep(['FE-CHAT-04', 'FE-CHAT-10', 'FE-A11Y-01', 'FE-SEC-07'], 'Render accessible tables, copy code, and enforce safe Markdown links', async () => {
    await call(`await h.waitText('const harnessCopy = true;', 12000); const tableDeadline = Date.now() + 2000; let tableRegion; while (Date.now() < tableDeadline) { tableRegion = document.querySelector('[data-markdown-table-scroll][data-scrollable="true"]'); if (tableRegion) break; await new Promise((resolve) => setTimeout(resolve, 25)); } const table = tableRegion?.querySelector('table'); const headers = table?.querySelectorAll('th') ?? []; if (!tableRegion || !table || tableRegion.getAttribute('role') !== 'region' || tableRegion.getAttribute('aria-label') !== 'Scrollable table' || tableRegion.tabIndex !== 0 || headers.length !== 6) throw new Error('Wide GFM table did not become an accessible scroll region'); if (tableRegion.scrollWidth <= tableRegion.clientWidth) throw new Error('Wide Markdown table did not establish local horizontal overflow'); tableRegion.focus(); if (document.activeElement !== tableRegion) throw new Error('Markdown table scroll region could not receive keyboard focus'); if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) throw new Error('Markdown table leaked horizontal overflow into the Workbench'); const nativeClipboard = navigator.clipboard; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('browser_clipboard_must_not_be_used_in_electron'); } } }); const copy = document.querySelector('button[data-code-block-copy]'); if (!copy || copy.getAttribute('aria-label') !== 'Copy code') throw new Error('Markdown code copy action is unavailable'); copy.focus(); copy.click(); await new Promise((resolve) => setTimeout(resolve, 100)); if (copy.getAttribute('aria-label') !== 'Copied') throw new Error('Markdown code did not use the Electron clipboard boundary: ' + copy.getAttribute('aria-label')); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: nativeClipboard }); const external = document.querySelector('a[href="https://example.com/harness"]'); if (!external || external.target !== '_blank' || external.rel !== 'noreferrer noopener') throw new Error('Allowed Markdown URL is not marked for safe external navigation'); const blocked = Array.from(document.querySelectorAll('[title="Unsupported external link"]')).find((element) => element.textContent?.includes('Local secret')); if (!blocked || blocked.closest('a')) throw new Error('Disallowed file URL remained clickable'); return true;`);
    await captureHarnessArtifact(cdp, 'fe-chat-04-markdown-timeline', '[data-markdown-table-scroll][data-scrollable="true"]');
  });
  await runUserFlowStep(['FE-APP-05', 'FE-VIS-02', 'FE-A11Y-01'], 'Keep task activity focused and fail-closed before review', async () => {
    await call(`const trigger = document.querySelector('button[title="Open task activity"]'); if (!trigger) throw new Error('Task activity trigger is unavailable'); trigger.focus(); trigger.click(); await h.waitText('Task activity', 12000); const dialog = document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]'); const deadline = Date.now() + 3000; while (Date.now() < deadline && dialog && !dialog.contains(document.activeElement)) await new Promise((resolve) => setTimeout(resolve, 50)); if (!dialog || !dialog.contains(document.activeElement)) throw new Error('Task activity did not acquire modal focus'); const text = dialog.textContent ?? ''; if (!text.includes('Approve file modification') || !text.includes('${changedPath}')) throw new Error('Pending action summary or target is missing: ' + text); if (text.includes('${runId}') || text.includes('boundary_harness_1') || text.includes('RunPermissionBoundary')) throw new Error('Raw governance identifiers leaked into normal Task activity: ' + text); const approve = Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Approve Once'); const deny = Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Deny'); const review = Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Review'); if (!approve?.disabled || !deny || deny.disabled || !review) throw new Error('Task activity did not keep approve locked while preserving safe actions'); dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 140)); if (document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]') || document.activeElement !== trigger) throw new Error('Task activity Escape did not close and restore trigger focus'); return true;`);
  });
  await runUserFlowStep(['FE-ART-01', 'FE-A11Y-01', 'FE-VIS-10'], 'Browse, recover, search, and inspect governed Project outputs', async () => {
    // Let the preceding route/attention refreshes finish so this count measures
    // only the explicit Outputs refresh and its recovery request.
    await new Promise((resolve) => setTimeout(resolve, 750));
    const requestsBefore = state.projectArtifactListRequests;
    const failedRequestsBefore = state.failedProjectArtifactRequests;
    state.denyProjectArtifacts = true;
    await call(`
      await h.clickSelector('nav[aria-label="Workbench activities"] button[aria-label="Outputs"]');
      document.querySelector('button[aria-label="Refresh workbench"]')?.click();
      await h.waitText('HARNESS_PROJECT_ARTIFACTS_UNAVAILABLE', 12000);
      const alert = Array.from(document.querySelectorAll('[role="alert"]')).find((element) => element.textContent?.includes('HARNESS_PROJECT_ARTIFACTS_UNAVAILABLE'));
      if (!alert?.textContent?.includes('503') || !alert.textContent.includes('Could not load Project outputs')) throw new Error('Output failure did not expose the real Control Plane response: ' + alert?.textContent);
      if (!Array.from(alert.querySelectorAll('button')).some((button) => button.textContent?.trim() === 'Retry outputs')) throw new Error('Output failure did not expose in-place retry');
      if (!Array.from(alert.querySelectorAll('button')).some((button) => button.textContent?.trim() === 'Diagnostics')) throw new Error('Output failure did not expose Diagnostics');
      if (document.querySelector('button[aria-label^="Output "]')) throw new Error('Failed output refresh retained stale output rows');
      return true;
    `);
    state.denyProjectArtifacts = false;
    state.artifactPreviewFailuresRemaining = 3;
    await call(`
      const retry = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Retry outputs');
      if (!retry) throw new Error('Output retry action disappeared before recovery');
      retry.click();
      await h.waitSelector('button[aria-label="Output Authentication report"]', 12000);
      const output = document.querySelector('button[aria-label="Output Authentication report"]');
      const asideText = output?.closest('aside')?.textContent ?? '';
      if (!output || !asideText.includes('Harness Default Agent') || !asideText.includes('document') || !asideText.includes('87 B') || !asideText.includes('2 outputs') || !asideText.includes('newest first')) throw new Error('Recovered Artifact Center did not show authoritative metadata and ordering context: ' + asideText);
      for (const identifier of ['artifact_harness_auth', 'artifact_harness_html', '${runId}', 'tool_harness_patch', 'sha256:harness-artifact-auth']) if (asideText.includes(identifier)) throw new Error('Ordinary Outputs leaked internal provenance: ' + identifier);
      await h.setInput('input[aria-label="Search outputs"]', 'missing-output');
      await h.waitText('No outputs match', 5000);
      document.querySelector('button[aria-label="Clear search"]')?.click();
      await h.setInput('input[aria-label="Search outputs"]', 'text/html');
      if (!document.querySelector('button[aria-label="Output Interactive dashboard"]') || document.querySelector('button[aria-label="Output Authentication report"]')) throw new Error('Output search did not match authoritative media type');
      document.querySelector('button[aria-label="Clear search"]')?.click();
      await h.waitSelector('button[aria-label="Output Authentication report"]', 5000);
      const href = location.href;
      const draft = document.querySelector('textarea')?.value ?? '';
      document.querySelector('button[aria-label="Output Authentication report"]')?.click();
      await h.waitText('HARNESS_ARTIFACT_PREVIEW_UNAVAILABLE', 12000);
      if (document.querySelector('[data-workbench-context-side="right"]') || document.querySelectorAll('[data-workbench-inspector-mode]').length !== 1 || !document.querySelector('[data-workbench-context-side="left"]')) throw new Error('Selecting a governed output did not replace the right list with one Inspector and restore Sessions');
      const previewAlert = Array.from(document.querySelectorAll('[role="alert"]')).find((element) => element.textContent?.includes('HARNESS_ARTIFACT_PREVIEW_UNAVAILABLE'));
      const retryPreview = Array.from(previewAlert?.querySelectorAll('button') ?? []).find((button) => button.textContent?.includes('Retry preview'));
      if (!previewAlert?.textContent?.includes('503') || !retryPreview || !previewAlert.textContent.includes('Diagnostics') || document.querySelector('pre[aria-label="Text preview of Authentication report"]')) throw new Error('Artifact preview failure was not fail-closed and recoverable: ' + previewAlert?.textContent);
      retryPreview.click();
      await h.waitText('Safe text preview', 12000);
      const preview = document.querySelector('pre[aria-label="Text preview of Authentication report"]');
      if (!preview?.textContent?.includes('# Authentication report') || preview.querySelector('h1, a, script, iframe, object, embed')) throw new Error('Safe Artifact preview was not rendered as inert text: ' + preview?.innerHTML);
      const loadMore = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.includes('Load more preview'));
      loadMore?.click();
      await h.waitText('export async function authenticate(request)', 12000);
      preview.focus();
      if (document.activeElement !== preview) throw new Error('Artifact text preview was not keyboard-scrollable');
      if (location.href !== href || document.querySelector('textarea')?.value !== draft) throw new Error('Inspecting an Artifact changed the active task or draft');
      const ordinaryText = document.querySelector('[data-artifact-details]')?.textContent ?? '';
      for (const identifier of ['artifact_harness_auth', '${runId}', 'tool_harness_patch', 'sha256:harness-artifact-auth']) if (ordinaryText.includes(identifier)) throw new Error('Artifact details leaked internal provenance: ' + identifier);
      if (!Array.from(document.querySelectorAll('[data-artifact-provenance-actions] button')).some((button) => button.textContent?.includes('Open source task')) || !Array.from(document.querySelectorAll('[data-artifact-provenance-actions] button')).some((button) => button.textContent?.includes('Review changes'))) throw new Error('Artifact provenance actions are not discoverable: ' + ordinaryText);
      return true;
    `);
    const listRequestsBeforeProvenance = state.projectArtifactListRequests;
    const initialRequestDelta = listRequestsBeforeProvenance - requestsBefore;
    const failedRequestDelta = state.failedProjectArtifactRequests - failedRequestsBefore;
    if (initialRequestDelta !== 5 || failedRequestDelta !== 3) throw new Error(`Artifact pagination or failure/retry escaped its bounded policy. requests=${initialRequestDelta} failed=${failedRequestDelta}`);
    state.artifactProvenanceFlow = 'allow';
    await call(`
      const reviewChanges = Array.from(document.querySelectorAll('[data-artifact-provenance-actions] button')).find((button) => button.textContent?.includes('Review changes'));
      if (!reviewChanges) throw new Error('Review changes action disappeared');
      reviewChanges.click();
      await h.waitSelector('button[aria-label="Change ${changedPath}"][aria-current="true"]', 12000);
      if (document.querySelector('nav[aria-label="Workbench activities"] button[aria-label="Changes"]')?.getAttribute('aria-pressed') !== 'true') throw new Error('Artifact change link did not open the governed Changes surface');
      await h.clickSelector('nav[aria-label="Workbench activities"] button[aria-label="Outputs"]');
      await h.waitSelector('button[aria-label="Output Authentication report"]', 12000);
      document.querySelector('button[aria-label="Output Authentication report"]')?.click();
      await h.waitText('Open source task', 12000);
      return true;
    `);
    state.artifactProvenanceFlow = 'deny';
    await call(`
      const before = location.href;
      const openSource = Array.from(document.querySelectorAll('[data-artifact-provenance-actions] button')).find((button) => button.textContent?.includes('Open source task'));
      openSource?.click();
      await h.waitText('Could not open output provenance', 12000);
      const alert = Array.from(document.querySelectorAll('[role="alert"]')).find((element) => element.textContent?.includes('Could not open output provenance'));
      if (!alert?.textContent?.includes('access has changed') || !alert.textContent.includes('Retry') || !alert.textContent.includes('Diagnostics') || location.href !== before) throw new Error('Revoked Artifact provenance did not fail closed in place: ' + alert?.textContent);
      return true;
    `);
    state.artifactProvenanceFlow = 'allow';
    await call(`
      const retry = Array.from(document.querySelectorAll('[role="alert"] button')).find((button) => button.textContent?.trim() === 'Retry');
      retry?.click();
      const expected = '/workbench/${projectId}/session/${state.currentSessionId}?runId=${encodeURIComponent(runId)}';
      const deadline = Date.now() + 12000;
      while (Date.now() < deadline && !location.href.includes(expected)) await new Promise((resolve) => setTimeout(resolve, 50));
      if (!location.href.includes(expected)) throw new Error('Artifact source task did not navigate to the authoritative Session and Run: ' + location.href);
      if ((document.body.textContent ?? '').includes('artifact_harness_auth') || (document.body.textContent ?? '').includes('sha256:harness-artifact-auth')) throw new Error('Source task navigation exposed Artifact internals in ordinary UI');
      await h.clickSelector('nav[aria-label="Workbench activities"] button[aria-label="Outputs"]');
      await h.waitSelector('button[aria-label="Output Interactive dashboard"]', 12000);
      document.querySelector('button[aria-label="Output Interactive dashboard"]')?.click();
      await h.waitText('Preview blocked', 5000);
      const blockedDetails = document.querySelector('[data-artifact-details]');
      if (!blockedDetails?.textContent?.includes('download-only') || !blockedDetails.textContent.includes('Download output') || blockedDetails.querySelector('iframe, object, embed, script')) throw new Error('Download-only Artifact did not stay inert: ' + blockedDetails?.textContent);
      await h.clickSelector('nav[aria-label="Workbench activities"] button[aria-label="Outputs"]');
      await h.waitSelector('button[aria-label="Output Authentication report"]', 12000);
      document.querySelector('button[aria-label="Output Authentication report"]')?.click();
      await h.waitText('Safe text preview', 5000);
      return true;
    `);
    state.artifactProvenanceFlow = 'idle';
    const provenanceListDelta = state.projectArtifactListRequests - listRequestsBeforeProvenance;
    // Each return from the single-detail Inspector deliberately revalidates the
    // authoritative paginated list. The three right-context openings remain
    // bounded to seven requests across provenance, active-content, and text flows.
    if (provenanceListDelta !== 7) throw new Error(`Artifact provenance navigation caused unexpected list fanout. requests=${provenanceListDelta}`);
    if (state.artifactPreviewUnsupportedRequests !== 0) throw new Error('Desktop attempted to preview download-only active content.');
    if (state.artifactContentRequests.length < 5 || state.artifactContentRequests.some((entry) => entry.purpose !== 'preview' || entry.actorRef !== 'desktop:user')) throw new Error(`Artifact preview did not use actor-scoped bounded retries and sequential content ranges: ${JSON.stringify(state.artifactContentRequests)}`);
    const allowedProvenanceKinds = state.artifactProvenanceRequests.filter((entry) => entry.phase === 'allow').map((entry) => entry.kind);
    const deniedProvenanceKinds = state.artifactProvenanceRequests.filter((entry) => entry.phase === 'deny').map((entry) => entry.kind);
    for (const kind of ['project', 'run', 'session']) if (!allowedProvenanceKinds.includes(kind)) throw new Error(`Artifact provenance navigation skipped authoritative ${kind} revalidation: ${JSON.stringify(state.artifactProvenanceRequests)}`);
    if (!deniedProvenanceKinds.includes('project') || deniedProvenanceKinds.includes('session')) throw new Error(`Revoked Artifact provenance did not stop before Session navigation: ${JSON.stringify(state.artifactProvenanceRequests)}`);
    await captureHarnessArtifact(cdp, 'fe-art-02-artifact-center-preview', '[data-artifact-details]');
  });
  const rightContextConfirmationRequestsBefore = state.confirmationListRequests;
  await runUserFlowStep(['FE-APP-02', 'FE-FILE-04', 'FE-CHG-02', 'FE-VIS-10'], 'Review requested change through the right governed-workspace context', async () => {
    await call(`await h.clickSelector('nav[aria-label="Workbench activities"] button[aria-label="Changes"]'); await h.waitText('100 changes', 12000); const context = document.querySelector('[data-workbench-context-side="right"]'); const primary = document.querySelector('[data-workbench-primary]'); const contextRect = context?.getBoundingClientRect(); const primaryRect = primary?.getBoundingClientRect(); if (!context || !contextRect || !primaryRect || contextRect.left < primaryRect.right - 1 || document.querySelector('[data-workbench-inspector-mode]') || document.querySelector('button[aria-label="Show Inspector"]')) throw new Error('Changes did not occupy one exclusive right governed-context pane'); const change = document.querySelector('button[aria-label="Change ${changedPath}"]'); if (!change) throw new Error('Governed changed file is missing from Changes'); change.click(); const deadline = Date.now() + 12000; let inspector; let error; while (Date.now() < deadline) { inspector = document.querySelector('[data-workbench-inspector-mode]'); error = inspector?.querySelector('[role="alert"]'); if (error?.textContent?.includes('Could not load governed diff')) break; await new Promise((resolve) => setTimeout(resolve, 100)); } if (document.querySelector('[data-workbench-context-side="right"]') || document.querySelectorAll('[data-workbench-inspector-mode]').length !== 1 || !document.querySelector('[data-workbench-context-side="left"]')) throw new Error('Selecting a governed change did not replace the right list with one Inspector and restore Sessions'); const retry = Array.from(inspector?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Retry diff'); if (!error?.textContent?.includes('Could not load governed diff') || !error.textContent.includes('503 HARNESS_DIFF_TEMPORARILY_UNAVAILABLE') || !retry) throw new Error('Transient diff failure did not expose an understandable retry state: ' + JSON.stringify({ inspector: inspector?.textContent, alerts: Array.from(inspector?.querySelectorAll('[role="alert"]') ?? []).map((item) => item.textContent) })); const reviewApproval = Array.from(inspector.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Review approval'); if (!reviewApproval) throw new Error('Diff failure did not preserve the related approval'); reviewApproval.click(); await h.waitText('The governed diff could not be reviewed', 5000); const approve = Array.from(inspector.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Approve once'); if (!approve?.disabled) throw new Error('Diff-required approval was enabled before a reviewable diff loaded'); const changesTab = Array.from(inspector.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Changes'); if (!changesTab) throw new Error('Inspector Changes tab is unavailable'); changesTab.click(); await new Promise((resolve) => setTimeout(resolve, 100)); if (!Array.from(inspector.querySelectorAll('button')).some((button) => button.textContent?.trim() === 'Retry diff')) throw new Error('Retry diff action disappeared after returning to Changes'); return true;`);
    if (state.failedDiffFileRequests < 1) throw new Error('Desktop did not request the governed diff while the failure fixture was active.');
    state.denyDiffFile = false;
    await call(`const inspector = document.querySelector('[data-workbench-inspector-mode]'); const retry = Array.from(inspector?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Retry diff'); if (!retry) throw new Error('Retry diff action is unavailable after service recovery'); retry.click(); await h.waitText("-import fetch from 'node-fetch';", 12000); await h.waitText('+const response = await fetch(requestUrl);', 12000); await h.waitText('Copy path', 12000); const trigger = document.querySelector('button[title="Open task activity"]'); trigger?.click(); await h.waitText('Task activity', 5000); const dialog = document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]'); const approve = Array.from(dialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Approve Once'); if (!approve || approve.disabled) throw new Error('Task activity approval did not unlock after governed diff review: ' + JSON.stringify({ dialog: dialog?.textContent, approveFound: Boolean(approve), disabled: approve?.disabled })); const close = dialog?.querySelector('button[aria-label="Close Task activity"]'); close?.click(); await new Promise((resolve) => setTimeout(resolve, 120)); await h.clickSelector('nav[aria-label="Workbench activities"] button[aria-label="Sessions"]'); return true;`);
  });
  state.rightContextConfirmationListRequests = state.confirmationListRequests - rightContextConfirmationRequestsBefore;
  if (state.rightContextConfirmationListRequests > 1) throw new Error(`Right governed-context review caused confirmation refresh fanout. requests=${state.rightContextConfirmationListRequests}`);
  await runUserFlowStep(['FE-CHG-04'], 'Copy a selected changed path with honest feedback', async () => {
    await cdp.send('Page.bringToFront');
    await call(`window.focus(); await new Promise((resolve) => setTimeout(resolve, 80)); const nativeClipboard = navigator.clipboard; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('browser_clipboard_must_not_be_used_in_electron'); } } }); await h.clickSelector('nav[aria-label="Workbench activities"] button[aria-label="Changes"]'); const first = document.querySelector('button[aria-label="Change ${changedPath}"]'); if (!first) throw new Error('Primary changed path is unavailable'); first.click(); await h.waitText('Copy path', 12000); const copy = document.querySelector('button[aria-label="Copy path"]'); if (!copy || copy.dataset.copyPathStatus !== 'idle') throw new Error('Copy path did not start idle'); copy.click(); const copiedDeadline = Date.now() + 2000; while (Date.now() < copiedDeadline && copy.dataset.copyPathStatus !== 'copied') await new Promise((resolve) => setTimeout(resolve, 25)); if (copy.dataset.copyPathStatus !== 'copied' || copy.getAttribute('aria-label') !== 'Path copied' || copy.textContent?.trim() !== 'Copied' || document.querySelector('[data-copy-path-error]')) throw new Error('Electron clipboard write lacked accurate feedback: ' + JSON.stringify({ status: copy.dataset.copyPathStatus, label: copy.getAttribute('aria-label'), text: copy.textContent })); await h.clickSelector('nav[aria-label="Workbench activities"] button[aria-label="Files"]'); const next = document.querySelector('button[aria-label="File README.md"]'); if (!next) throw new Error('Governed README file is unavailable'); next.click(); const resetDeadline = Date.now() + 2000; let reset; while (Date.now() < resetDeadline) { reset = document.querySelector('button[aria-label="Copy path"]'); if (reset?.dataset.copyPathStatus === 'idle') break; await new Promise((resolve) => setTimeout(resolve, 25)); } if (!reset || reset.dataset.copyPathStatus !== 'idle' || document.querySelector('[data-copy-path-error]')) throw new Error('Copy feedback leaked to a different file path'); reset.click(); const retryDeadline = Date.now() + 2000; while (Date.now() < retryDeadline && reset.dataset.copyPathStatus !== 'copied') await new Promise((resolve) => setTimeout(resolve, 25)); if (reset.dataset.copyPathStatus !== 'copied' || document.querySelector('[data-copy-path-error]')) throw new Error('Second Electron clipboard write did not complete'); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: nativeClipboard }); return true;`);
    await captureHarnessArtifact(cdp, 'fe-chg-04-copy-path', 'button[data-copy-path-status="copied"]');
    await call(`await h.clickSelector('nav[aria-label="Workbench activities"] button[aria-label="Sessions"]'); return true;`);
  });
  await runUserFlowStep(['FE-APP-03', 'FE-APP-07'], 'Deduplicate approval and recover from a transient failure', async () => {
    await call(`const approve = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Approve once' && !button.disabled); if (!approve) throw new Error('Enabled inline Approve once button not found'); approve.click(); approve.click(); await h.waitText('Approving…', 2000); const busyCard = approve.closest('[aria-busy="true"]'); if (!busyCard) throw new Error('Approval card did not expose aria-busy while submitting'); return true;`);
    await call(`await h.waitText('harness_transient_confirmation_failure', 5000); const retry = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Approve once' && !button.disabled); if (!retry) throw new Error('Approval did not become retryable after failure'); retry.click(); await h.waitText('Approving…', 2000); return true;`);
    const decisionDeadline = Date.now() + 5000;
    while (state.decisions.length === 0 && Date.now() < decisionDeadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (state.decisions.length !== 1) throw new Error(`Successful approval retry was not recorded before continuing. attempts=${state.decisionAttempts} decisions=${state.decisions.length}`);
    await call(`await h.waitText('Permission approved', 12000); const resolved = document.querySelector('[data-confirmation-status="approved"]'); if (!resolved) throw new Error('Resolved approval summary did not replace the action card'); const conversation = document.querySelector('[data-conversation-content]'); const remainingApprove = Array.from(conversation?.querySelectorAll('button') ?? []).some((button) => button.textContent?.trim() === 'Approve once'); if (remainingApprove) throw new Error('Resolved approval still exposed an Approve once action'); return true;`);
  });
  await runUserFlowStep(['FE-CHAT-16', 'FE-CHAT-17', 'FE-A11Y-01'], 'Show truthful public-update age and authoritative phase without overflowing the Run header', async () => {
    await call(`
      await h.waitSelector('[data-run-visible-update-freshness]', 12000);
      const freshness = document.querySelector('[data-run-visible-update-freshness]');
      if (!freshness) throw new Error('Active Run did not expose stale public-update freshness');
      if (!/^Still running · last visible update 2h ago$/.test(freshness.textContent?.trim() ?? '')) throw new Error('Unexpected public-update freshness: ' + freshness.textContent);
      if (!freshness.getAttribute('title')?.includes('Some model work may not produce visible events')) throw new Error('Freshness did not explain the public-event boundary');
      const status = document.querySelector('[data-run-header-status-label]');
      if (!status || status.textContent?.trim() !== 'Using tools') throw new Error('The delivered public run.progress phase was not reflected in the Run header: ' + status?.textContent);
      const detailRow = freshness.parentElement;
      const header = detailRow?.parentElement?.parentElement;
      if (!detailRow || !header) throw new Error('Run header freshness geometry is unavailable');
      if (detailRow.scrollWidth > detailRow.clientWidth + 1) throw new Error('Run header detail row overflowed horizontally: ' + detailRow.scrollWidth + '/' + detailRow.clientWidth);
      const rect = freshness.getBoundingClientRect();
      if (rect.left < 0 || rect.right > window.innerWidth + 1 || rect.top < 0 || rect.bottom > window.innerHeight + 1) throw new Error('Freshness is outside the viewport: ' + JSON.stringify(rect.toJSON()));
      if ((detailRow.textContent ?? '').includes('Generating response')) throw new Error('Stale freshness duplicated the generic generating detail');
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-chat-16-public-update-freshness', '[data-run-visible-update-freshness]');
  });
  await runUserFlowStep(['FE-SES-05', 'FE-CHAT-03'], 'Reload Session route without losing selection or conversation', async () => {
    const assertSessionSelection = `const switcher = document.querySelector('button[title="Switch session"]'); const label = switcher?.querySelector('span')?.textContent?.trim(); if (!label || label === 'No session') throw new Error('Top bar did not resolve the routed Session: ' + label); const selectedRow = document.querySelector('[aria-current="page"]'); if (!selectedRow || !selectedRow.textContent?.includes(label)) throw new Error('Sidebar and top bar Session selection disagree: label=' + label + ' row=' + selectedRow?.textContent); if (!location.href.includes('/session/') || !location.href.includes('runId=')) throw new Error('Session-first route was not preserved: ' + location.href); return label;`;
    const beforeReload = await call(assertSessionSelection);
    const beforeSnapshot = await call(`return { href: location.href, selection: localStorage.getItem('waggle.desktop.lastWorkbenchSelection') };`);
    state.rendererReloads += 1;
    await cdp.send('Page.reload', { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 1200));
    const afterSnapshot = await call(`return { href: location.href, selection: localStorage.getItem('waggle.desktop.lastWorkbenchSelection'), text: h.textOf().slice(0, 500) };`);
    console.log(`[harness:reload] ${JSON.stringify({ beforeSnapshot, afterSnapshot })}`);
    if (!afterSnapshot.href.includes('/session/')) throw new Error(`Session route redirected during reload: ${JSON.stringify({ beforeSnapshot, afterSnapshot, recentRequests: state.requestLog.slice(-40) })}`);
    await call(`await h.waitSelector('button[title="Connection & Runtime"], button[title="Connection & Runtime diagnostics"]', 20000); await h.waitText('I will inspect the project and use the governed workspace tools', 20000); const reopened = document.querySelector('button[data-session-id="${backgroundSessionId}"][data-session-attention-kind="completed"]'); if (reopened) throw new Error('A read background outcome became unread again after renderer reload: ' + reopened.textContent); return true;`);
    const afterReload = await call(assertSessionSelection);
    if (beforeReload !== afterReload) throw new Error(`Session label changed across reload: before=${beforeReload} after=${afterReload}`);
  });
  await runUserFlowStep(['FE-SES-03', 'FE-SES-08', 'FE-A11Y-01'], 'Rename safely and cancel Session archive', async () => {
    const archiveRequestsBefore = state.archiveRequests;
    await call(`const trigger = document.querySelector('[aria-current="page"] + button[data-session-actions-trigger]'); if (!trigger) throw new Error('Selected Session action trigger not found'); trigger.focus({ preventScroll: true }); trigger.click(); const menuDeadline = Date.now() + 3000; let menu; let rename; while (Date.now() < menuDeadline) { menu = document.querySelector('[role="menu"][data-session-actions-menu]'); rename = Array.from(menu?.querySelectorAll('[role="menuitem"]') ?? []).find((item) => item.textContent?.trim() === 'Rename session'); if (menu && rename && document.activeElement === rename) break; await new Promise((resolve) => setTimeout(resolve, 50)); } const menuRect = menu?.getBoundingClientRect(); if (!menu || !rename || document.activeElement !== rename || !menuRect || menuRect.top < 0 || menuRect.left < 0 || menuRect.right > innerWidth || menuRect.bottom > innerHeight) throw new Error('Session action menu was not focused or fully visible: ' + JSON.stringify({ menu: Boolean(menu), rename: Boolean(rename), active: document.activeElement?.textContent?.trim(), menuRect: menuRect && { top: menuRect.top, left: menuRect.left, right: menuRect.right, bottom: menuRect.bottom }, viewport: { width: innerWidth, height: innerHeight } })); rename.click(); const deadline = Date.now() + 3000; let dialog; let input; let save; while (Date.now() < deadline) { dialog = document.querySelector('[role="dialog"][aria-labelledby="session-action-dialog-title"]'); input = document.querySelector('#session-title-input'); save = Array.from(dialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Save title'); if (dialog && document.activeElement === input && input.selectionStart === 0 && input.selectionEnd === input.value.length && save?.disabled) break; await new Promise((resolve) => setTimeout(resolve, 50)); } if (!dialog || document.activeElement !== input || input.selectionStart !== 0 || input.selectionEnd !== input.value.length || !save?.disabled) throw new Error('Rename dialog did not select the current title or guard unchanged save: ' + JSON.stringify({ dialog: Boolean(dialog), active: document.activeElement?.id || document.activeElement?.getAttribute?.('aria-label'), value: input?.value, selectionStart: input?.selectionStart, selectionEnd: input?.selectionEnd, saveDisabled: save?.disabled })); await h.setInput('#session-title-input', 'Harness renamed session'); save.click(); await h.waitText('Harness renamed session', 12000); return true;`);
    await call(`const trigger = document.querySelector('[aria-current="page"] + button[data-session-actions-trigger]'); if (!trigger) throw new Error('Selected Session action trigger not found'); trigger.focus(); trigger.click(); const menuDeadline = Date.now() + 3000; let archive; while (Date.now() < menuDeadline) { const menu = document.querySelector('[role="menu"][data-session-actions-menu]'); archive = Array.from(menu?.querySelectorAll('[role="menuitem"]') ?? []).find((item) => item.textContent?.trim() === 'Archive session'); if (archive) break; await new Promise((resolve) => setTimeout(resolve, 50)); } if (!archive) throw new Error('Archive session menu item not found'); archive.click(); await h.waitText('This removes the session from your active list. It does not delete its recorded run history.', 12000); const dialog = document.querySelector('[role="dialog"][aria-labelledby="session-action-dialog-title"]'); const cancel = Array.from(dialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Cancel'); if (!dialog || document.activeElement !== cancel) throw new Error('Archive dialog did not place safe focus on Cancel'); cancel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 140)); if (document.querySelector('[role="dialog"][aria-labelledby="session-action-dialog-title"]') || document.activeElement !== trigger) throw new Error('Archive Escape did not close and restore action-trigger focus'); return true;`);
    if (state.archiveRequests !== archiveRequestsBefore) throw new Error(`Cancelling archive sent a request. before=${archiveRequestsBefore} after=${state.archiveRequests}`);
  });
  await runUserFlowStep(['FE-SES-10', 'FE-A11Y-01'], 'Search and clear grouped Session history', async () => {
    await call(`const group = document.querySelector('section[aria-labelledby="session-group-today"]'); if (!group || !document.querySelector('#session-group-today')) throw new Error('Today Session group is not semantically labelled'); const search = document.querySelector('input[aria-label="Search sessions"]'); if (!search) throw new Error('Session search has no accessible name'); await h.setInput('input[aria-label="Search sessions"]', 'does-not-exist'); await h.waitText('No sessions match your search.', 12000); await h.pressKey('input[aria-label="Search sessions"]', 'Escape'); await h.waitText('Harness renamed session', 12000); await h.setInput('input[aria-label="Search sessions"]', 'Harness'); const clear = document.querySelector('button[aria-label="Clear search"]'); if (!clear) throw new Error('Clear Session search action is unavailable'); clear.click(); await new Promise((resolve) => setTimeout(resolve, 100)); if (search.value !== '') throw new Error('Clear Session search did not reset the query: ' + search.value); return true;`);
  });
  await runUserFlowStep(['FE-CHAT-11', 'FE-A11Y-01'], 'Preserve reading position and jump to latest', async () => {
    await call(`const scroll = document.querySelector('[data-conversation-scroll]'); const content = document.querySelector('[data-conversation-content]'); if (!scroll || !content || scroll.scrollHeight <= scroll.clientHeight) throw new Error('Long Conversation fixture is not scrollable'); const previousScrollBehavior = scroll.style.scrollBehavior; scroll.style.scrollBehavior = 'auto'; scroll.scrollTop = 0; await Promise.race([new Promise((resolve) => requestAnimationFrame(resolve)), new Promise((resolve) => setTimeout(resolve, 100))]); scroll.style.scrollBehavior = previousScrollBehavior; scroll.dispatchEvent(new Event('scroll', { bubbles: true })); const revealDeadline = Date.now() + 3000; let jump; while (Date.now() < revealDeadline && !jump) { jump = document.querySelector('button[aria-label="Jump to latest"]'); if (!jump) await new Promise((resolve) => setTimeout(resolve, 50)); } if (!jump) throw new Error('Jump to latest did not appear after leaving the bottom: ' + JSON.stringify({ scrollTop: scroll.scrollTop, scrollHeight: scroll.scrollHeight, clientHeight: scroll.clientHeight })); const marker = document.createElement('div'); marker.style.height = '240px'; marker.dataset.harnessResize = 'true'; content.appendChild(marker); await new Promise((resolve) => setTimeout(resolve, 180)); if (scroll.scrollTop > 8) throw new Error('New content forced the user away from their reading position: ' + scroll.scrollTop); marker.remove(); jump.click(); const deadline = Date.now() + 5000; let distance = Infinity; while (Date.now() < deadline) { distance = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight; if (distance < 96 && !document.querySelector('button[aria-label="Jump to latest"]')) return true; await new Promise((resolve) => setTimeout(resolve, 100)); } throw new Error('Jump to latest did not restore bottom tracking: ' + distance);`);
  });
  await runUserFlowStep(['FE-RUN-03', 'FE-RUN-10', 'FE-A11Y-01'], 'Keep IME composition safe and use Composer slash commands with the keyboard', async () => {
    const runRequestsBeforeKeyboard = state.sessionRunRequests.length;
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await call(`
      await h.setTextarea('/fil');
      await h.waitText('Browse known project files', 12000);
      const textarea = document.querySelector('textarea');
      const selectedBefore = document.querySelector('[role="listbox"][aria-label="Composer commands"] [role="option"][aria-selected="true"]')?.textContent;
      if (!textarea || !selectedBefore) throw new Error('IME precondition did not expose the focused command menu');
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true, cancelable: true, isComposing: true }));
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true, isComposing: true }));
      await new Promise((resolve) => setTimeout(resolve, 80));
      const selectedAfterComposition = document.querySelector('[role="listbox"][aria-label="Composer commands"] [role="option"][aria-selected="true"]')?.textContent;
      if (selectedAfterComposition !== selectedBefore) throw new Error('IME candidate navigation moved the Waggle command selection');
      if (textarea.value !== '/fil' || !document.querySelector('[role="listbox"][aria-label="Composer commands"]')) throw new Error('IME candidate confirmation executed or dismissed a Waggle command');
      const legacyCompositionEnter = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true });
      Object.defineProperty(legacyCompositionEnter, 'keyCode', { value: 229 });
      textarea.dispatchEvent(legacyCompositionEnter);
      await new Promise((resolve) => setTimeout(resolve, 80));
      if (textarea.value !== '/fil' || !document.querySelector('[role="listbox"][aria-label="Composer commands"]')) throw new Error('Legacy IME Enter executed or dismissed a Waggle command');
      return true;
    `);
    await call(`const unnamedButtons = Array.from(document.querySelectorAll('button')).filter((button) => button.getBoundingClientRect().width > 0 && button.getBoundingClientRect().height > 0 && !button.textContent?.trim() && !button.getAttribute('aria-label') && !button.getAttribute('title')); if (unnamedButtons.length > 0) throw new Error('Visible icon buttons lack accessible names: ' + unnamedButtons.map((button) => button.outerHTML.slice(0, 160)).join(' | ')); await h.setTextarea('/fil'); const textarea = document.querySelector('textarea'); const focusStyle = textarea ? getComputedStyle(textarea) : undefined; if (!textarea?.matches(':focus-visible') || !focusStyle || focusStyle.outlineStyle === 'none' || Number.parseFloat(focusStyle.outlineWidth) < 1.5) throw new Error('Composer keyboard focus is not visibly outlined: ' + JSON.stringify({ matches: textarea?.matches(':focus-visible'), style: focusStyle?.outlineStyle, width: focusStyle?.outlineWidth })); await h.waitText('Browse known project files', 12000); const menu = document.querySelector('[role="listbox"][aria-label="Composer commands"]'); if (!menu) throw new Error('Composer command menu did not open'); await h.pressKey('textarea', 'Escape'); if (document.querySelector('[role="listbox"][aria-label="Composer commands"]')) throw new Error('Escape did not close the Composer menu'); if (document.querySelector('textarea')?.value !== '/fil') throw new Error('Escape unexpectedly changed the draft'); await h.setTextarea('first line\\nsecond line'); await h.pressKey('textarea', 'Enter', { shiftKey: true }); return true;`);
    if (state.cancelRequests !== 0) throw new Error(`Escape closed a menu but also cancelled the active run. requests=${state.cancelRequests}`);
    if (state.sessionRunRequests.length !== runRequestsBeforeKeyboard) throw new Error('Shift+Enter submitted a new Run instead of keeping the draft.');
    await call(`await h.setTextarea('/fil'); await h.waitText('Browse known project files', 12000); await h.pressKey('textarea', 'Enter'); await h.waitText('README.md', 12000); const filesButton = document.querySelector('nav[aria-label="Workbench activities"] button[aria-label="Files"]'); if (filesButton?.getAttribute('aria-pressed') !== 'true') throw new Error('Files activity was not selected by the slash command'); if (document.querySelector('textarea')?.value) throw new Error('Slash command was sent as a message instead of being cleared'); return true;`);
  });
  await runUserFlowStep(['FE-FILE-02', 'FE-FILE-03', 'FE-SEC-04', 'FE-VIS-10'], 'Read governed file content in Inspector', async () => {
    await call(`const fileButton = (kind, path) => document.querySelector('button[aria-label="' + kind + ' ' + path + '"]'); if (!fileButton('File', '${changedPath}')) throw new Error('Mock file descendant was not rendered before collapse'); fileButton('Folder', 'src')?.click(); await new Promise((resolve) => setTimeout(resolve, 250)); if (fileButton('File', '${changedPath}')) throw new Error('Collapsed directory still shows descendants'); fileButton('Folder', 'src')?.click(); await new Promise((resolve) => setTimeout(resolve, 250)); const srcState = fileButton('Folder', 'src')?.getAttribute('aria-expanded'); if (!fileButton('File', '${changedPath}')) throw new Error('Expanded directory did not restore descendants; src aria-expanded=' + srcState); fileButton('File', 'README.md')?.click(); await h.waitText('Governed file preview from Waggle SDK 0.8.7.', 12000); await h.waitText('Lines 1-3 of 3', 12000); if (document.querySelector('[data-workbench-context-side="right"]') || document.querySelectorAll('[data-workbench-inspector-mode]').length !== 1 || !document.querySelector('[data-workbench-context-side="left"]')) throw new Error('Selecting a governed file did not replace the right list with one Inspector and restore Sessions'); return true;`);
  });
  await runUserFlowStep(['FE-FILE-05'], 'Search governed files with a clear empty state', async () => {
    await call(`await h.clickSelector('nav[aria-label="Workbench activities"] button[aria-label="Files"]'); await h.setInput('input[placeholder="Search files"]', 'does-not-exist'); await h.waitText('No project files match "does-not-exist".', 12000); await h.setInput('input[placeholder="Search files"]', 'auth.ts'); await h.waitText('${changedPath}', 12000); const visibleFiles = Array.from(document.querySelectorAll('button[aria-label^="File "]')).filter((button) => button.getBoundingClientRect().height > 0); if (visibleFiles.length !== 1 || visibleFiles[0].getAttribute('aria-label') !== 'File ${changedPath}') throw new Error('File search did not produce one exact governed match'); await h.setInput('input[placeholder="Search files"]', ''); return true;`);
  });
  await runUserFlowStep(['FE-RUN-12', 'FE-A11Y-04'], 'Operate Composer selectors with the keyboard', async () => {
    await call(`const agent = document.querySelector('button[aria-label="Agent package"]'); if (!agent) throw new Error('Agent picker trigger not found'); agent.focus(); agent.click(); await new Promise((resolve) => setTimeout(resolve, 100)); const agentList = document.querySelector('[role="listbox"][aria-label="Agent package"]'); if (!agentList || agentList.getBoundingClientRect().bottom > agent.getBoundingClientRect().top + 2) throw new Error('Agent picker did not open above Composer'); const initialAgentOptionId = agent.getAttribute('aria-activedescendant'); agent.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 50)); const nextAgentOptionId = agent.getAttribute('aria-activedescendant'); const nextAgentOption = nextAgentOptionId ? document.getElementById(nextAgentOptionId) : null; const nextAgentLabel = nextAgentOption?.querySelector('span.block.truncate')?.textContent?.trim(); if (!nextAgentOptionId || nextAgentOptionId === initialAgentOptionId || !nextAgentLabel) throw new Error('Agent ArrowDown did not change active option: ' + JSON.stringify({ initialAgentOptionId, nextAgentOptionId, options: Array.from(agentList.querySelectorAll('[role="option"]')).map((item) => ({ text: item.textContent, disabled: item.hasAttribute('disabled') })) })); agent.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 100)); if (!agent.textContent?.includes(nextAgentLabel)) throw new Error('Agent keyboard selection did not apply: expected=' + nextAgentLabel + ' actual=' + agent.textContent); agent.click(); await new Promise((resolve) => setTimeout(resolve, 60)); const originalAgentOption = initialAgentOptionId ? document.getElementById(initialAgentOptionId) : null; if (!originalAgentOption) throw new Error('Original Agent option was not restored in listbox'); originalAgentOption.click(); await new Promise((resolve) => setTimeout(resolve, 80)); const reasoning = document.querySelector('button[aria-label="Reasoning effort"]'); if (!reasoning) throw new Error('Reasoning picker trigger not found'); reasoning.focus(); reasoning.click(); await new Promise((resolve) => setTimeout(resolve, 50)); reasoning.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 50)); reasoning.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 80)); if (!reasoning.textContent?.includes('Low')) throw new Error('Reasoning keyboard selection did not apply'); reasoning.click(); await new Promise((resolve) => setTimeout(resolve, 50)); reasoning.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 80)); if (document.querySelector('[role="listbox"][aria-label="Reasoning effort"]')) throw new Error('Reasoning Escape did not close picker'); reasoning.click(); await new Promise((resolve) => setTimeout(resolve, 50)); reasoning.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 50)); reasoning.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 80)); const model = document.querySelector('button[title="Choose model"]'); if (!model) throw new Error('Model picker trigger not found'); model.focus(); model.click(); await new Promise((resolve) => setTimeout(resolve, 120)); const modelDialog = document.querySelector('[role="dialog"][aria-label="Choose model"]'); const search = document.querySelector('input[aria-label="Search models"]'); if (!modelDialog || document.activeElement !== search) throw new Error('Model picker did not focus search'); if (modelDialog.getBoundingClientRect().bottom > model.getBoundingClientRect().top + 2) throw new Error('Compact model picker did not open above Composer'); search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 50)); if (!document.activeElement?.matches('button[data-model-option]')) throw new Error('ArrowDown did not enter model results'); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 100)); if (document.querySelector('[role="dialog"][aria-label="Choose model"]') || document.activeElement !== model) throw new Error('Model Escape did not close and restore focus'); model.click(); await new Promise((resolve) => setTimeout(resolve, 100)); document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await new Promise((resolve) => setTimeout(resolve, 80)); if (document.querySelector('[role="dialog"][aria-label="Choose model"]')) throw new Error('Outside pointer did not close model picker'); return true;`);
    if (state.cancelRequests !== 0) throw new Error(`Closing a Composer selector cancelled the active Run. requests=${state.cancelRequests}`);
  });
  await runUserFlowStep(['FE-RUN-12', 'FE-A11Y-04'], 'Recover Model search and return focus from settings', async () => {
    await call(`const model = document.querySelector('button[title="Choose model"]'); if (!model) throw new Error('Model picker trigger not found'); model.focus(); model.click(); await new Promise((resolve) => setTimeout(resolve, 120)); await h.setInput('input[aria-label="Search models"]', 'does-not-exist'); await h.waitText('No models match "does-not-exist".', 12000); const modelDialog = document.querySelector('[role="dialog"][aria-label="Choose model"]'); const clear = Array.from(modelDialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Clear search'); if (!clear) throw new Error('Model no-results state did not offer Clear search'); clear.click(); await new Promise((resolve) => setTimeout(resolve, 120)); const search = document.querySelector('input[aria-label="Search models"]'); if (search?.value !== '' || document.activeElement !== search || !document.querySelector('button[data-model-option]')) throw new Error('Clear search did not restore model results and search focus'); const settings = document.querySelector('button[title="Model settings"]'); if (!settings) throw new Error('Model settings action not found'); settings.click(); await new Promise((resolve) => setTimeout(resolve, 160)); if (document.querySelector('[role="dialog"][aria-label="Choose model"]')) throw new Error('Model picker remained behind Model settings'); const settingsDialog = document.querySelector('[role="dialog"][aria-labelledby="model-settings-dialog-title"]'); const close = settingsDialog?.querySelector('button[aria-label="Close model settings"]'); if (!settingsDialog || !close || document.activeElement !== close) throw new Error('Model settings did not open with close-button focus'); close.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 140)); if (document.querySelector('[role="dialog"][aria-labelledby="model-settings-dialog-title"]') || document.activeElement !== model) throw new Error('Model settings Escape did not close and restore Model trigger focus'); return true;`);
    if (state.cancelRequests !== 0) throw new Error(`Model settings interaction cancelled the active Run. requests=${state.cancelRequests}`);
  });
  await runUserFlowStep(['FE-A11Y-03'], 'Navigate the focused Session switcher without management noise', async () => {
    await call(`const trigger = document.querySelector('button[title="Switch session"]'); if (!trigger) throw new Error('Session menu trigger not found'); trigger.focus(); trigger.click(); await new Promise((resolve) => setTimeout(resolve, 120)); const menu = document.querySelector('[role="menu"][aria-label="Sessions"]'); if (!menu) throw new Error('Session menu did not open'); if (/\b(?:Rename|Archive)\b/.test(menu.textContent ?? '')) throw new Error('Session switcher mixed navigation with management actions: ' + menu.textContent); const first = menu.querySelector('button:not([disabled])'); if (!first || document.activeElement !== first || first.textContent?.trim() !== 'New Session') throw new Error('Session menu did not focus New Session first'); first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 50)); if (document.activeElement === first || document.activeElement?.getAttribute('role') !== 'menuitem') throw new Error('ArrowDown did not move directly to a Session'); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 120)); if (document.querySelector('[role="menu"][aria-label="Sessions"]')) throw new Error('Escape did not close Session menu'); if (document.activeElement !== trigger) throw new Error('Session menu did not restore trigger focus'); trigger.click(); await new Promise((resolve) => setTimeout(resolve, 100)); if (!document.querySelector('[role="menu"][aria-label="Sessions"]')) throw new Error('Session menu did not reopen'); document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await new Promise((resolve) => setTimeout(resolve, 100)); if (document.querySelector('[role="menu"][aria-label="Sessions"]')) throw new Error('Outside pointer did not close Session menu'); return true;`);
    if (state.cancelRequests !== 0) throw new Error(`Closing Session menu cancelled the active Run. requests=${state.cancelRequests}`);
  });
  await runUserFlowStep(['FE-VIS-01', 'FE-A11Y-01'], 'Use searchable Command Palette with modal focus management', async () => {
    await call(`const trigger = document.querySelector('button[title="Open command palette"]'); if (!trigger) throw new Error('Command Palette trigger not found'); trigger.focus(); trigger.click(); await h.waitText('Open Doctor', 12000); const dialog = document.querySelector('[role="dialog"][aria-label="Command Palette"]'); const search = document.querySelector('input[aria-label="Search commands"]'); if (!dialog || document.activeElement !== search) throw new Error('Command Palette did not move focus to search'); const focusable = Array.from(dialog.querySelectorAll('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')); const first = focusable[0]; const last = focusable[focusable.length - 1]; last.focus(); last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 80)); if (document.activeElement !== first) throw new Error('Command Palette did not trap Tab at its boundary'); search.focus(); search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 120)); if (document.querySelector('[role="dialog"][aria-label="Command Palette"]')) throw new Error('Escape did not close Command Palette'); if (document.activeElement !== trigger) throw new Error('Command Palette did not restore trigger focus'); return true;`);
    await call(`const trigger = document.querySelector('button[title="Open command palette"]'); if (!trigger) throw new Error('Command Palette trigger was lost after dismissal'); trigger.click(); await h.waitText('Open Doctor', 12000); await h.setInput('input[aria-label="Search commands"]', 'doctor'); await h.clickText('Open Doctor'); await h.waitText('Runtime checks', 12000); return true;`);
    await call(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); await h.waitText('Show Sessions', 12000); await h.setInput('input[aria-label="Search commands"]', 'sessions'); await h.clickText('Show Sessions'); await h.waitText('New Session', 12000); return true;`);
  });
  await runUserFlowStep(['FE-VIS-06', 'FE-VIS-09', 'FE-A11Y-01'], 'Collapse and restore the left sidebar without losing Conversation space or Settings access', async () => {
    await call(`const nav = document.querySelector('nav[aria-label="Workbench activities"]'); const pane = document.querySelector('[data-workbench-context-side="left"]'); const conversation = document.querySelector('[data-conversation-content]'); const toggle = document.querySelector('button[aria-label="Hide left sidebar"]'); if (!nav || !pane || !conversation || !toggle) throw new Error('Visible Session navigation control was not available'); const sidebarWidth = nav.getBoundingClientRect().width + pane.getBoundingClientRect().width; const widthBefore = conversation.getBoundingClientRect().width; if (sidebarWidth < 250 || toggle.getAttribute('aria-pressed') !== 'true' || document.querySelectorAll('a[aria-label="Settings"]').length !== 1) throw new Error('Initial sidebar state or single Settings entry was not reflected semantically'); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 120)); if (document.querySelector('nav[aria-label="Workbench activities"]')) throw new Error('Ctrl+B did not collapse the left sidebar'); const show = document.querySelector('button[aria-label="Show left sidebar"]'); const widthAfter = document.querySelector('[data-conversation-content]')?.getBoundingClientRect().width ?? 0; if (!show || show.getAttribute('aria-pressed') !== 'false' || widthAfter < widthBefore + sidebarWidth - 2 || localStorage.getItem('waggle.desktop.sidebarCollapsed') !== '1' || document.querySelectorAll('a[aria-label="Settings"]').length !== 1) throw new Error('Collapsed sidebar did not persist, return width, or preserve one Settings fallback: ' + JSON.stringify({ widthBefore, widthAfter, sidebarWidth, pressed: show?.getAttribute('aria-pressed'), stored: localStorage.getItem('waggle.desktop.sidebarCollapsed') })); return true;`);
    state.rendererReloads += 1;
    await cdp.send('Page.reload', { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await call(`await h.waitSelector('button[title="Connection & Runtime"], button[title="Connection & Runtime diagnostics"]', 20000); const show = document.querySelector('button[aria-label="Show left sidebar"]'); if (document.querySelector('nav[aria-label="Workbench activities"]') || !show || show.getAttribute('aria-pressed') !== 'false' || localStorage.getItem('waggle.desktop.sidebarCollapsed') !== '1') throw new Error('Collapsed sidebar preference did not survive reload'); show.click(); await new Promise((resolve) => setTimeout(resolve, 120)); const restored = document.querySelector('nav[aria-label="Workbench activities"]'); const hide = document.querySelector('button[aria-label="Hide left sidebar"]'); if (!restored || !hide || hide.getAttribute('aria-pressed') !== 'true' || localStorage.getItem('waggle.desktop.sidebarCollapsed') !== '0') throw new Error('Left sidebar did not restore or clear its collapsed preference'); return true;`);
  });
  await runUserFlowStep(['FE-A11Y-05'], 'Keep dense toolbar and status actions easy to target', async () => {
    await call(`if (document.querySelector('button[title="Connection & Runtime"]')) throw new Error('Healthy connection state was duplicated in the top bar'); const toolbarSelectors = ['button[aria-label="Developer Mode"]', 'button[aria-label="Hide left sidebar"]', 'button[aria-label="Show Inspector"]', 'a[aria-label="Settings"]', 'a[aria-label="Project settings"]', 'button[aria-label="Refresh workbench"]']; for (const selector of toolbarSelectors) { const element = document.querySelector(selector); const rect = element?.getBoundingClientRect(); if (!element || !rect || rect.width < 28 || rect.height < 28) throw new Error('Dense action target is smaller than 28px: ' + JSON.stringify({ selector, width: rect?.width, height: rect?.height })); } for (const selector of ['button[title="Connection & Runtime diagnostics"]', 'button[data-live-update-status]']) { const element = document.querySelector(selector); const rect = element?.getBoundingClientRect(); if (!element || !rect || rect.height < 24) throw new Error('Status action target is smaller than 24px: ' + JSON.stringify({ selector, height: rect?.height })); } return true;`);
  });
  await runUserFlowStep(['FE-A11Y-06'], 'Keep visible small text readable across Workbench surfaces', async () => {
    await call(`const parseColor = (value) => { const parts = value.match(/[0-9.]+/g)?.map(Number) ?? []; return parts.length >= 3 ? { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 } : null; }; const luminance = (color) => { const convert = (channel) => { const value = channel / 255; return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4); }; return 0.2126 * convert(color.r) + 0.7152 * convert(color.g) + 0.0722 * convert(color.b); }; const contrast = (foreground, background) => { const first = luminance(foreground); const second = luminance(background); return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05); }; const opaqueBackground = (element) => { for (let current = element; current; current = current.parentElement) { const color = parseColor(getComputedStyle(current).backgroundColor); if (color && color.a >= 0.95) return color; } return { r: 0, g: 0, b: 0, a: 1 }; }; const violations = []; for (const element of document.querySelectorAll('body *')) { const text = element.childElementCount === 0 ? element.textContent?.trim() : ''; const rect = element.getBoundingClientRect(); const style = getComputedStyle(element); if (!text || text.length > 120 || rect.width < 1 || rect.height < 1 || style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.9 || element.closest('[disabled],[aria-disabled="true"]')) continue; const foreground = parseColor(style.color); if (!foreground || foreground.a < 0.95) continue; const fontSize = Number.parseFloat(style.fontSize); const fontWeight = Number.parseInt(style.fontWeight, 10) || 400; const required = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700) ? 3 : 4.5; const ratio = contrast(foreground, opaqueBackground(element)); if (ratio + 0.01 < required) violations.push({ text: text.slice(0, 60), ratio: Number(ratio.toFixed(2)), required, color: style.color, background: getComputedStyle(element.parentElement ?? document.body).backgroundColor }); } if (violations.length > 0) throw new Error('Visible Workbench text failed contrast: ' + JSON.stringify(violations.slice(0, 12))); return true;`);
  });
  await runUserFlowStep(['FE-A11Y-07'], 'Keep high-frequency task controls comfortably targetable', async () => {
    await call(`await h.clickSelector('nav[aria-label="Workbench activities"] button[aria-label="Sessions"]'); const selectors = ['a[title="Open start window"]', 'input[aria-label="Search sessions"]', 'button[aria-label="Agent package"]', 'button[aria-label="Choose model"]', 'button[aria-label="Reasoning effort"]']; for (const selector of selectors) { const element = document.querySelector(selector); const rect = element?.getBoundingClientRect(); const minimum = selector.includes('Open start window') || selector.includes('Search sessions') ? 32 : 28; if (!element || !rect || rect.height < minimum) throw new Error('High-frequency control is too short: ' + JSON.stringify({ selector, minimum, width: rect?.width, height: rect?.height })); } const composerAction = document.querySelector('button[title="Stop current response"], button[title="Send message"], button[title="Start task"]'); const composerRect = composerAction?.getBoundingClientRect(); if (!composerAction || !composerRect || composerRect.width < 32 || composerRect.height < 32) throw new Error('Composer action target is smaller than 32px: ' + JSON.stringify({ width: composerRect?.width, height: composerRect?.height })); await h.setInput('input[aria-label="Search sessions"]', 'Harness'); const clear = document.querySelector('button[aria-label="Clear search"]'); const clearRect = clear?.getBoundingClientRect(); if (!clear || !clearRect || clearRect.width < 28 || clearRect.height < 28) throw new Error('Search clear target is smaller than 28px: ' + JSON.stringify({ width: clearRect?.width, height: clearRect?.height })); clear.click(); return true;`);
  });
  await runUserFlowStep(['FE-VIS-03', 'FE-VIS-07'], 'Keep context and Conversation usable at the minimum window width', async () => {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1027, height: 638, deviceScaleFactor: 1, mobile: false });
    await new Promise((resolve) => setTimeout(resolve, 250));
    await call(`const inspector = document.querySelector('[data-workbench-inspector-mode]'); if (inspector) throw new Error('Compact Workbench did not initially collapse Inspector'); const command = document.querySelector('button[aria-label="Open command palette"]'); const projectLabel = document.querySelector('a[href="#/start"] span.truncate'); if (!command || command.getBoundingClientRect().width > 40) throw new Error('Compact command entry did not reduce to an icon: ' + command?.getBoundingClientRect().width); if (!projectLabel || projectLabel.textContent?.trim() !== 'Harness Project' || projectLabel.scrollWidth > projectLabel.clientWidth + 1) throw new Error('Compact top bar obscured Project context: ' + JSON.stringify({ text: projectLabel?.textContent, clientWidth: projectLabel?.clientWidth, scrollWidth: projectLabel?.scrollWidth })); const textarea = document.querySelector('textarea'); const widthBefore = textarea?.getBoundingClientRect().width ?? 0; if (widthBefore < 500) throw new Error('Compact Conversation remained too narrow: ' + widthBefore); await h.clickSelector('nav[aria-label="Workbench activities"] button[aria-label="Changes"]'); await h.waitText('100 changes', 12000); const change = document.querySelector('button[aria-label="Change ${changedPath}"]'); if (!change) throw new Error('Compact Changes row not found'); change.click(); const overlayDeadline = Date.now() + 3000; let overlay; while (Date.now() < overlayDeadline && !overlay) { overlay = document.querySelector('[data-workbench-inspector-mode="overlay"]'); if (!overlay) await new Promise((resolve) => setTimeout(resolve, 50)); } if (!overlay) throw new Error('Explicit compact detail action did not open overlay Inspector: ' + JSON.stringify({ innerWidth, mediaMatches: matchMedia('(max-width: 1180px)').matches, selected: change.getAttribute('aria-current'), inspectorMode: document.querySelector('[data-workbench-inspector-mode]')?.getAttribute('data-workbench-inspector-mode'), activeSidebar: document.querySelector('nav[aria-label="Workbench activities"] button[aria-current="page"]')?.getAttribute('aria-label') })); const widthAfter = document.querySelector('textarea')?.getBoundingClientRect().width ?? 0; if (Math.abs(widthAfter - widthBefore) > 2) throw new Error('Overlay Inspector reflowed Conversation: ' + JSON.stringify({ widthBefore, widthAfter })); const close = overlay.querySelector('button[aria-label="Close Inspector"]'); if (!close) throw new Error('Compact Inspector close button not found'); close.click(); const closeDeadline = Date.now() + 3000; while (Date.now() < closeDeadline && document.querySelector('[data-workbench-inspector-mode]')) await new Promise((resolve) => setTimeout(resolve, 50)); if (document.querySelector('[data-workbench-inspector-mode]')) throw new Error('Compact Inspector did not close'); return true;`);
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
  await runUserFlowStep(['FE-CHG-01', 'FE-FILE-01', 'FE-CHG-04', 'FE-PERF-02', 'FE-VIS-10'], 'Search and select within 100 right-side changed files', async () => {
    await call(`await h.clickSelector('nav[aria-label="Workbench activities"] button[aria-label="Changes"]'); await h.waitText('100 changes', 12000); if (!document.querySelector('[data-workbench-context-side="right"]')) throw new Error('Changes list did not open on the right'); await h.setInput('input[placeholder="Search changes"]', 'module-099.ts'); await h.waitText('src/generated/module-099.ts', 12000); const visibleChangeButtons = Array.from(document.querySelectorAll('button[aria-label^="Change "]')).filter((button) => button.getBoundingClientRect().height > 0); if (visibleChangeButtons.length !== 1) throw new Error('Expected one filtered changed file, found ' + visibleChangeButtons.length); visibleChangeButtons[0].click(); await h.waitText('Copy path', 12000); if (!document.querySelector('[data-workbench-context-side="left"]') || document.querySelector('[data-workbench-context-side="right"]') || document.querySelectorAll('[data-workbench-inspector-mode]').length !== 1) throw new Error('Selected changed file did not restore Sessions and one right Inspector'); return true;`);
  });
  if (state.requestLog.some((entry) => entry.method === 'GET' && entry.pathname === `/waggle/v1/runs/${runId}/tool-calls`)) {
    throw new Error('Normal Conversation or Changes requested the raw ToolCall list before Developer Mode.');
  }
  await runUserFlowStep(['FE-DEV-02', 'FE-DEV-03', 'FE-DEV-04', 'FE-DEV-05', 'FE-SEC-08'], 'Enable Developer Mode without turning Conversation into an event log', async () => {
    await call(`await h.clickSelector('button[title="Developer Mode"]'); await h.waitText('Permissions & Scope', 12000); const conversation = document.querySelector('[data-conversation-content]'); if (conversation?.textContent?.includes('developer evidence event')) throw new Error('Developer event leaked into Conversation after enabling Developer Mode'); const nativeClipboard = navigator.clipboard; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('browser_clipboard_must_not_be_used_in_electron'); } } }); const copyIds = document.querySelector('button[title="Copy selected identifiers"]'); if (!copyIds) throw new Error('Developer identifier copy action is unavailable'); copyIds.click(); await new Promise((resolve) => setTimeout(resolve, 100)); if (copyIds.getAttribute('aria-label') !== 'Identifiers copied') throw new Error('Identifier copy did not use the Electron clipboard boundary'); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: nativeClipboard }); await h.clickText('Permissions & Scope'); await h.waitText('RUNPERMISSIONBOUNDARY', 12000); return true;`);
  });
  await runUserFlowStep(['FE-PERF-03'], 'Keep large Activity and Raw developer payloads bounded', async () => {
    await call(`await h.clickText('Activity Log'); const deadline = Date.now() + 12000; let reveal; while (Date.now() < deadline) { reveal = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.startsWith('Show 100 earlier events')); if (reveal) break; await new Promise((resolve) => setTimeout(resolve, 80)); } const hidden = Number.parseInt(reveal?.textContent?.match(/([0-9]+) hidden/)?.[1] ?? '0', 10); if (!reveal || hidden < 899) throw new Error('Large Activity fixture was not bounded as expected: ' + reveal?.textContent); const activityRows = document.querySelectorAll('[data-developer-activity-row]'); if (activityRows.length > 100) throw new Error('Activity Log mounted too many rows: ' + activityRows.length); await h.clickText('Raw'); await h.waitText('Screen preview is bounded for responsiveness', 12000); const rawPreview = document.querySelector('pre[aria-label="Bounded raw developer preview"]'); if (!rawPreview) throw new Error('Bounded raw preview not found'); if ((rawPreview.textContent?.length ?? 0) > 120100) throw new Error('Raw preview exceeded display budget: ' + rawPreview.textContent.length); return true;`);
  });
  await runUserFlowStep(['FE-RUN-04', 'FE-A11Y-01'], 'Recover when stopping the active Run is rejected', async () => {
    state.failNextCancel = true;
    await call(`
      const draft = 'Keep this draft while Stop is retried';
      await h.setTextarea(draft);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await h.waitText('HARNESS_CANCEL_REJECTED', 12000);
      await h.waitText('The task may still be running.', 12000);
      const alert = document.querySelector('[role="alert"]');
      const stop = document.querySelector('button[title="Stop current response"]');
      if (!alert?.textContent?.includes('Could not stop the current task.')) throw new Error('Stop rejection did not expose a structured error');
      if (!alert.textContent?.includes('Retry Stop or open Diagnostics')) throw new Error('Stop rejection did not offer recovery guidance');
      if (!stop || stop.disabled) throw new Error('Stop rejection did not restore the retry action');
      if (document.querySelector('textarea')?.value !== draft) throw new Error('Stop rejection discarded the follow-up draft');
      return true;
    `);
    if (state.cancelRequests !== 1) throw new Error(`Concurrent Escape presses sent duplicate cancel requests. requests=${state.cancelRequests}`);
    await call(`
      const stop = document.querySelector('button[title="Stop current response"]');
      stop?.click();
      stop?.click();
      await new Promise((resolve) => setTimeout(resolve, 350));
      if (document.querySelector('[role="alert"]')?.textContent?.includes('HARNESS_CANCEL_REJECTED')) throw new Error('Successful Stop retry left the previous error visible');
      if (document.querySelector('textarea')?.value !== 'Keep this draft while Stop is retried') throw new Error('Successful Stop retry discarded the follow-up draft');
      return true;
    `);
    if (state.cancelRequests !== 2) throw new Error(`Stop retry was missing or duplicated. requests=${state.cancelRequests}`);
  });
  await runUserFlowStep(['FE-VIS-04'], 'Keep the idle Status Bar quiet and actionable', async () => {
    await call(`if (document.body.innerText.includes('No action required')) throw new Error('Idle action placeholder is still visible'); if (document.body.innerText.includes('0 warnings')) throw new Error('Zero-warning placeholder is still visible'); const developerMode = document.querySelector('nav[aria-label="Workbench activities"] button[title="Developer Mode"]'); if (!developerMode || developerMode.getAttribute('aria-pressed') !== 'true') throw new Error('Developer Mode activity is not actionable'); if (document.querySelector('button[title="Exit Developer Mode"]')) throw new Error('Status Bar duplicated the Developer Mode control'); developerMode.click(); await new Promise((resolve) => setTimeout(resolve, 100)); if (developerMode.getAttribute('aria-pressed') !== 'false') throw new Error('Developer Mode activity did not exit the mode'); const transport = document.querySelector('button[data-live-update-status]'); if (!transport || transport.title !== 'Open live update status') throw new Error('Live update status has no ordinary-mode action'); transport.click(); await h.waitText('Connection & Runtime', 12000); const dialog = document.querySelector('[role="dialog"][aria-labelledby="drawer-connection-runtime"]'); if (!dialog) throw new Error('Live update status did not open diagnostics'); dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 120)); return true;`);
  });
  await runUserFlowStep(['FE-SET-02'], 'Open Connection and Runtime diagnostics', async () => {
    await call(`const trigger = document.querySelector('button[title="Connection & Runtime diagnostics"]'); if (!trigger) throw new Error('Status Bar diagnostics trigger not found'); if (document.querySelector('button[title="Diagnostics"]')) throw new Error('Title Bar duplicated the diagnostics entry'); trigger.focus(); trigger.click(); await h.waitText('Connection & Runtime', 12000); await h.waitText('ProjectTemplate recipes', 12000); const dialog = document.querySelector('[role="dialog"][aria-labelledby="drawer-connection-runtime"]'); if (!dialog || !dialog.contains(document.activeElement)) throw new Error('Diagnostics drawer did not contain focus'); const nativeClipboard = navigator.clipboard; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('browser_clipboard_must_not_be_used_in_electron'); } } }); const copy = dialog.querySelector('button[title="Copy diagnostics"]'); if (!copy || copy.getAttribute('aria-label') !== 'Copy diagnostics') throw new Error('Safe diagnostics copy action is unavailable'); copy.click(); await h.waitText('Copied', 2000); if (copy.getAttribute('aria-label') !== 'Diagnostics copied') throw new Error('Diagnostics did not use the Electron clipboard boundary'); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: nativeClipboard }); dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 120)); if (document.querySelector('[role="dialog"][aria-labelledby="drawer-connection-runtime"]')) throw new Error('Escape did not close Diagnostics drawer'); if (document.activeElement !== trigger) throw new Error('Diagnostics drawer did not restore trigger focus'); return true;`);
  });
  await runUserFlowStep(['FE-PRJ-03', 'FE-DEV-01', 'FE-DEV-02', 'FE-A11Y-01'], 'Keep Project settings task-oriented and archive-safe', async () => {
    const projectArchiveRequestsBefore = state.projectArchiveRequests;
    await call(`
      location.hash = '#/workbench/${projectId}/settings';
      await h.waitText('Project settings', 12000);
      await h.waitText('Workspace access', 12000);
      await h.waitText(${JSON.stringify(root)}, 12000);
      const page = document.querySelector('[data-project-settings-page]');
      if (!page) throw new Error('Project settings root is unavailable');
      const ordinaryText = page.textContent ?? '';
      for (const internalTerm of ['Typeless Project', 'RunProviderSurface', 'CapabilityBinding', 'process_local']) {
        if (ordinaryText.includes(internalTerm)) throw new Error('Ordinary Project settings leaked an implementation term: ' + internalTerm);
      }
      const archive = Array.from(page.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Archive project');
      if (!archive) throw new Error('Project archive action is unavailable in Project settings');
      archive.focus();
      archive.click();
      await h.waitText('The project will leave your active list', 12000);
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="project-archive-dialog-title"]');
      const cancel = Array.from(dialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Cancel');
      if (!dialog || document.activeElement !== cancel) throw new Error('Project settings archive dialog did not focus Cancel');
      cancel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 140));
      if (document.querySelector('[role="dialog"][aria-labelledby="project-archive-dialog-title"]') || document.activeElement !== archive) throw new Error('Project settings archive dialog did not restore focus');
      const developerToggle = document.querySelector('button[title="Developer Mode"]');
      if (!developerToggle) throw new Error('Developer Mode control is unavailable on Project settings');
      developerToggle.click();
      await h.waitText('Advanced project details', 12000);
      if (!page.textContent?.includes('Run-scoped boundary with staged file writes')) throw new Error('Developer project details did not appear');
      if (developerToggle.getAttribute('aria-pressed') !== 'true') throw new Error('Developer Mode activity did not expose its selected state');
      developerToggle.click();
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (page.textContent?.includes('Advanced project details')) throw new Error('Advanced project details remained visible after leaving Developer Mode');
      return true;
    `);
    if (state.projectArchiveRequests !== projectArchiveRequestsBefore) throw new Error(`Cancelling Project settings archive sent a request. before=${projectArchiveRequestsBefore} after=${state.projectArchiveRequests}`);
  });
  await runUserFlowStep(['FE-SET-05', 'FE-SEC-03', 'FE-SEC-06', 'FE-PERF-04'], 'Open lazy Settings route and verify credential behavior', async () => {
    await call(`
      await h.clickSelector('a[title="Settings"]');
      await h.waitText('Desktop settings', 12000);
      await h.waitText('Selected for new runs', 12000);
      const settings = document.querySelector('[data-settings-page]');
      if (!settings) throw new Error('Settings page root is unavailable');
      const ordinaryText = settings.textContent ?? '';
      for (const expectedModelSurface of ['Harness Team', 'Harness Gateway']) {
        if (!ordinaryText.includes(expectedModelSurface)) throw new Error('Settings did not merge server model surface: ' + expectedModelSurface + ' -- ' + ordinaryText);
      }
      if (ordinaryText.includes('Harness catalog provider') || settings.querySelector('[data-model-provider-source="server-catalog"]')) throw new Error('Settings expanded the discovery Catalog before the user requested it');
      const browseCatalog = settings.querySelector('button[aria-label="Browse model catalog"]');
      if (!browseCatalog || browseCatalog.getAttribute('aria-expanded') !== 'false') throw new Error('Settings did not expose a collapsed model Catalog browser');
      browseCatalog.click();
      await h.waitSelector('[data-model-catalog-browser]');
      const expandedModelText = settings.textContent ?? '';
      for (const expectedModelSurface of ['Harness catalog provider', 'Discovery only']) {
        if (!expandedModelText.includes(expectedModelSurface)) throw new Error('Expanded Catalog did not expose discovery metadata: ' + expectedModelSurface);
      }
      browseCatalog.click();
      await new Promise((resolve) => setTimeout(resolve, 80));
      if (browseCatalog.getAttribute('aria-expanded') !== 'false' || settings.querySelector('[data-model-catalog-browser]')) throw new Error('Settings did not return the Catalog browser to its collapsed state');
      if (settings.querySelector('[data-model-discovery-status]')?.getAttribute('data-model-discovery-status') !== 'ready') throw new Error('Server model discovery did not reach ready state');
      const addServerConnection = settings.querySelector('button[aria-label="Add server connection"]');
      if (!addServerConnection) throw new Error('Server Connection management was unavailable for a compatible live Control Plane');
      addServerConnection.click();
      await h.waitSelector('[role="dialog"][aria-labelledby="server-model-connection-title"]', 12000);
      let serverConnectionDialog = document.querySelector('[role="dialog"][aria-labelledby="server-model-connection-title"]');
      if (!serverConnectionDialog || serverConnectionDialog.querySelector('input[type="password"]')) throw new Error('Server Connection form is missing or accepts a raw key');
      await h.setInput('input[aria-label="Server connection name"]', 'Harness Created');
      const scope = serverConnectionDialog.querySelector('select[aria-label="Server connection scope"]');
      const scopeSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
      if (!scope || !scopeSetter) throw new Error('Server Connection scope selector is unavailable');
      scopeSetter.call(scope, 'user');
      scope.dispatchEvent(new Event('change', { bubbles: true }));
      await h.waitSelector('input[aria-label="Server connection user ID"]');
      const scopedUser = serverConnectionDialog.querySelector('input[aria-label="Server connection user ID"]');
      if (scopedUser?.value !== 'desktop:user') throw new Error('User-scoped Connection did not start from the current Desktop actor');
      const fastModel = serverConnectionDialog.querySelector('input[aria-label="Include Harness fast model"]');
      if (!fastModel || fastModel.checked) throw new Error('Server Connection form did not expose an independent second Catalog model');
      fastModel.click();
      await h.setInput('input[aria-label="Server connection Base URL"]', 'https://blocked.example.test/v1');
      let saveServerConnection = Array.from(serverConnectionDialog.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Save connection');
      if (!saveServerConnection) throw new Error('Server Connection save action is unavailable');
      saveServerConnection.click();
      await h.waitText('Use HTTPS, or HTTP only for a local endpoint.', 12000);
      const baseURLInput = serverConnectionDialog.querySelector('input[aria-label="Server connection Base URL"]');
      if (!baseURLInput || document.activeElement !== baseURLInput || baseURLInput.getAttribute('aria-invalid') !== 'true' || baseURLInput.value !== 'https://blocked.example.test/v1') {
        throw new Error('Unsafe server Connection error did not preserve and focus the Base URL field');
      }
      await h.setInput('input[aria-label="Server connection Base URL"]', 'https://gateway.example.test/v1');
      await new Promise((resolve) => setTimeout(resolve, 80));
      serverConnectionDialog = document.querySelector('[role="dialog"][aria-labelledby="server-model-connection-title"]');
      saveServerConnection = Array.from(serverConnectionDialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Save connection');
      if (!saveServerConnection?.isConnected) throw new Error('Server Connection save action was not restored after field recovery');
      saveServerConnection.click();
      await h.waitText('Harness Created', 12000);
      let createdRow = Array.from(settings.querySelectorAll('[data-model-provider-source="server-connection"]')).find((row) => row.textContent?.includes('Harness Created'));
      if (!createdRow) throw new Error('Created server Connection did not refresh into Settings');
      if (!createdRow.textContent?.includes('Harness catalog model') || !createdRow.textContent?.includes('Harness fast model')) throw new Error('Created server Connection did not retain both selected models');
      if (!settings.textContent?.includes('Selected for new runs: Harness Created / Harness catalog model')) throw new Error('New server Connection did not become the selected model through its returned stable id and default model: ' + settings.textContent);
      const editCreated = Array.from(createdRow.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Edit');
      if (!editCreated) throw new Error('Server Connection edit action is unavailable');
      editCreated.click();
      await h.waitText('Edit server connection', 12000);
      await h.setInput('input[aria-label="Server connection name"]', 'Harness Edited');
      serverConnectionDialog = document.querySelector('[role="dialog"][aria-labelledby="server-model-connection-title"]');
      saveServerConnection = Array.from(serverConnectionDialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Save connection');
      if (!saveServerConnection) throw new Error('Edited server Connection cannot be saved');
      saveServerConnection.click();
      await h.waitText('Harness Edited', 12000);
      createdRow = Array.from(settings.querySelectorAll('[data-model-provider-source="server-connection"]')).find((row) => row.textContent?.includes('Harness Edited'));
      if (!createdRow?.textContent?.includes('Harness catalog model') || !createdRow.textContent?.includes('Harness fast model')) throw new Error('Editing a server Connection discarded a non-default model');
      if (!settings.textContent?.includes('Selected for new runs: Harness Edited / Harness catalog model')) throw new Error('Editing the selected Connection did not retain its stable-id selection while updating the display name');
      const disableCreated = Array.from(createdRow?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Disable');
      if (!disableCreated) throw new Error('Server Connection disable action is unavailable');
      disableCreated.click();
      await new Promise((resolve) => setTimeout(resolve, 350));
      createdRow = Array.from(settings.querySelectorAll('[data-model-provider-source="server-connection"]')).find((row) => row.textContent?.includes('Harness Edited'));
      if (!createdRow?.textContent?.includes('disabled')) throw new Error('Disabled server Connection did not refresh its status');
      for (const internalTerm of ['SDK over HTTP/SSE', 'P1 / not implemented', 'ProviderAvailability', 'RunPermissionBoundary', 'process_local']) {
        if (ordinaryText.includes(internalTerm)) throw new Error('Ordinary Settings leaked an implementation term: ' + internalTerm);
      }
      const developerSwitch = settings.querySelector('button[role="switch"][aria-label="Developer Mode"]');
      if (!developerSwitch || developerSwitch.getAttribute('aria-checked') !== 'false') throw new Error('Developer Mode switch did not default off');
      developerSwitch.click();
      await h.waitText('Advanced runtime', 12000);
      await h.waitText('Local folder boundary', 12000);
      await h.waitText('Product integrations', 12000);
      if (developerSwitch.getAttribute('aria-checked') !== 'true') throw new Error('Developer Mode switch did not expose its checked state');
      developerSwitch.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (settings.textContent?.includes('Advanced runtime')) throw new Error('Advanced runtime remained visible after disabling Developer Mode');
      const transport = document.querySelector('[role="group"][aria-label="Live update transport"]');
      const polling = Array.from(transport?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Polling only');
      const automatic = Array.from(transport?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Automatic');
      if (!polling || !automatic || automatic.getAttribute('aria-pressed') !== 'true') throw new Error('Live-update preference did not default to Automatic');
      polling.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (polling.getAttribute('aria-pressed') !== 'true' || localStorage.getItem('waggle.desktop.eventPreference') !== 'polling') throw new Error('Polling-only preference did not apply or persist');
      automatic.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (automatic.getAttribute('aria-pressed') !== 'true' || localStorage.getItem('waggle.desktop.eventPreference') !== 'auto') throw new Error('Automatic live-update preference did not restore');
      return true;
    `);
  });
  await runUserFlowStep(['FE-SET-01', 'FE-SEC-02', 'FE-A11Y-01'], 'Store, restore, and explicitly clear a Control Plane token', async () => {
    state.requireBearerToken = true;
    const authorizedBeforeSave = state.authorizedBearerRequests;
    await call(`
      const tokenInput = document.querySelector('#settings-bearer-token');
      if (!tokenInput || tokenInput.value) throw new Error('Stored Control Plane token was exposed in the Settings input');
      await h.setInput('#settings-bearer-token', '${harnessBearerToken}');
      const save = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Save & Connect');
      if (!save) throw new Error('Control Plane Save & Connect action is unavailable');
      save.click();
      await h.waitText('Connection saved. A new token was stored securely only when entered.', 20000);
      if (tokenInput.value) throw new Error('Control Plane token remained in the Settings input after save');
      if (!tokenInput.placeholder.includes('Saved token configured')) throw new Error('Saved-token state was not disclosed without revealing the token');
      if (!Array.from(document.querySelectorAll('button')).some((button) => button.textContent?.trim() === 'Clear saved token')) throw new Error('Saved token has no explicit clear action');
      if (Object.values(localStorage).some((value) => String(value).includes('${harnessBearerToken}'))) throw new Error('Control Plane token leaked into renderer localStorage');
      return true;
    `);
    if (state.authorizedBearerRequests <= authorizedBeforeSave) throw new Error('Saving the Control Plane token did not authenticate a real Control Plane request.');
    const profilePath = path.join(userDataDir, 'server-profiles.json');
    let profileText = await readFile(profilePath, 'utf8');
    let profileStore = JSON.parse(profileText);
    const activeProfileId = profileStore.activeProfileId;
    if (!activeProfileId || !String(profileStore.tokens?.[activeProfileId] ?? '').startsWith('safe:')) throw new Error('Control Plane token was not persisted through Electron safeStorage.');
    if (profileText.includes(harnessBearerToken)) throw new Error('Raw Control Plane token leaked into the Desktop server profile.');

    const authorizedBeforeBlankSave = state.authorizedBearerRequests;
    await call(`
      const input = document.querySelector('#settings-bearer-token');
      const save = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Save & Connect');
      if (!input || input.value || !save) throw new Error('Blank-save token preservation precondition failed');
      save.click();
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline && (save.disabled || save.textContent?.trim() !== 'Save & Connect')) await new Promise((resolve) => setTimeout(resolve, 50));
      if (save.disabled) throw new Error('Blank token save did not settle');
      if (!input.placeholder.includes('Saved token configured')) throw new Error('Blank save cleared the saved-token disclosure');
      return true;
    `);
    const blankAuthDeadline = Date.now() + 5000;
    while (state.authorizedBearerRequests <= authorizedBeforeBlankSave && Date.now() < blankAuthDeadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (state.authorizedBearerRequests <= authorizedBeforeBlankSave) throw new Error('Leaving the token blank did not reuse the saved token for connection validation.');
    profileText = await readFile(profilePath, 'utf8');
    profileStore = JSON.parse(profileText);
    if (!String(profileStore.tokens?.[activeProfileId] ?? '').startsWith('safe:') || profileText.includes(harnessBearerToken)) throw new Error('Leaving the token blank changed or exposed the encrypted token.');
    await captureHarnessArtifact(cdp, 'fe-set-01-secure-control-plane-token', '#settings-bearer-token');

    const authorizedBeforeReload = state.authorizedBearerRequests;
    await cdp.send('Page.reload', { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await call(`await h.waitText('Desktop settings', 20000); await h.waitText('Connected', 20000); const input = document.querySelector('#settings-bearer-token'); if (!input || input.value || !input.placeholder.includes('Saved token configured')) throw new Error('Reload did not restore the saved-token state safely'); return true;`);
    if (state.authorizedBearerRequests <= authorizedBeforeReload) throw new Error('Reload did not restore the encrypted Control Plane token for authenticated requests.');

    const unauthorizedBeforeClear = state.unauthorizedBearerRequests;
    await call(`
      const clear = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Clear saved token');
      if (!clear) throw new Error('Explicit token clear action disappeared after reload');
      clear.click();
      await h.waitText('Saved token cleared. Enter a new token to reconnect to this Control Plane.', 20000);
      if (Array.from(document.querySelectorAll('button')).some((button) => button.textContent?.trim() === 'Clear saved token')) throw new Error('Cleared token still appears configured');
      if (Object.values(localStorage).some((value) => String(value).includes('${harnessBearerToken}'))) throw new Error('Cleared Control Plane token leaked into renderer localStorage');
      return true;
    `);
    profileText = await readFile(profilePath, 'utf8');
    profileStore = JSON.parse(profileText);
    if (profileStore.tokens?.[activeProfileId] || profileText.includes(harnessBearerToken)) throw new Error('Explicit token clear left credential material in the Desktop server profile.');
    if (state.unauthorizedBearerRequests <= unauthorizedBeforeClear) throw new Error('Clearing the token did not replace the in-memory authenticated client.');

    await call(`
      await h.setInput('#settings-bearer-token', '${harnessBearerToken}');
      const save = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Save & Connect');
      save?.click();
      await h.waitText('Connection saved. A new token was stored securely only when entered.', 20000);
      await h.waitText('Connected', 20000);
      return true;
    `);
  });
  await runUserFlowStep(['FE-SET-04', 'FE-SET-11', 'FE-SEC-03', 'FE-A11Y-01'], 'Edit a device provider while preserving its stored credential', async () => {
    const authPath = path.join(dataHome, 'waggle', 'auth.json');
    const authBeforeEdit = await readFile(authPath, 'utf8');
    await call(`
      const settings = document.querySelector('[data-settings-page]');
      const deviceRow = settings?.querySelector('[data-model-provider-source="device"][data-model-provider-id="zai"]');
      const edit = Array.from(deviceRow?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Edit');
      if (!deviceRow || !edit) throw new Error('Device provider row-level Edit action is unavailable');
      edit.focus();
      edit.click();
      await h.waitText('Edit device provider', 12000);
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="model-provider-dialog-title"]');
      const storedMode = Array.from(dialog?.querySelectorAll('[role="group"][aria-label="Credential mode"] button') ?? []).find((button) => button.textContent?.trim() === 'Stored key');
      const providerId = dialog?.querySelector('input[placeholder="zai"]');
      const replaceMode = Array.from(dialog?.querySelectorAll('[role="group"][aria-label="Credential mode"] button') ?? []).find((button) => button.textContent?.trim() === 'Replace key');
      if (!dialog || !providerId || !providerId.readOnly || providerId.value !== 'zai') throw new Error('Edit mode did not preserve and lock the provider credential identity');
      if (!storedMode || storedMode.getAttribute('aria-pressed') !== 'true' || !replaceMode || dialog.querySelector('input[type="password"]')) throw new Error('Stored-key edit mode exposed a secret input or lacked explicit replacement');
      if (!dialog.querySelector('[data-stored-device-credential]')?.textContent?.includes('never loaded into this window')) throw new Error('Stored credential preservation is not clearly disclosed');
      if (dialog.textContent?.includes('harness-zai-secret') || Object.values(localStorage).some((value) => String(value).includes('harness-zai-secret'))) throw new Error('Raw device model credential reached the renderer');
      const baseURL = dialog.querySelector('input[aria-label="Device provider Base URL"]');
      const modelId = dialog.querySelector('input[aria-label="Device provider model ID"]');
      if (baseURL?.value !== 'https://open.bigmodel.cn/api/coding/paas/v4' || modelId?.value !== 'glm-5.2') throw new Error('Device provider edit form did not prefill its safe endpoint and model fields');
      await h.setInput('input[aria-label="Device provider display name"]', 'Z.ai Coding Plan preserved');
      const save = Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Save changes');
      if (!save) throw new Error('Device provider edit form has no Save changes action');
      save.click();
      await h.waitText('The existing device credential was retained without exposing or rewriting it.', 5000);
      if (dialog.querySelector('input[type="password"]') || dialog.textContent?.includes('harness-zai-secret')) throw new Error('Credential material appeared after preserving the stored key');
      return true;
    `);
    const authAfterEdit = await readFile(authPath, 'utf8');
    if (authAfterEdit !== authBeforeEdit) throw new Error('Preserving a stored device credential rewrote the auth file.');
    const preservedConfigText = await readFile(path.join(configHome, 'waggle', 'config.json'), 'utf8');
    const preservedConfig = JSON.parse(preservedConfigText);
    if (preservedConfig.provider?.zai?.name !== 'Z.ai Coding Plan preserved' || preservedConfig.provider?.zai?.options?.apiKey !== '{waggle_auth:zai}' || preservedConfigText.includes('harness-zai-secret')) {
      throw new Error(`Stored-key edit did not preserve a reference-only model config: ${preservedConfigText}`);
    }
    await captureHarnessArtifact(cdp, 'fe-set-11-device-provider-preserve-key', '[role="dialog"][aria-labelledby="model-provider-dialog-title"]');
    await call(`
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="model-provider-dialog-title"]');
      const cancel = dialog?.querySelector('button[data-cancel-device-provider]');
      if (!cancel) throw new Error('Edited device provider cannot be closed');
      cancel.click();
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (dialog?.isConnected) throw new Error('Edited device provider dialog did not close');
      return true;
    `);
  });
  await runUserFlowStep(['FE-SET-04', 'FE-SET-11', 'FE-SEC-03', 'FE-A11Y-01'], 'Choose the GLM-5.2 endpoint and switch a provider to an environment reference', async () => {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1027, height: 638, deviceScaleFactor: 1, mobile: false });
    await new Promise((resolve) => setTimeout(resolve, 200));
    await call(`
      const settings = document.querySelector('[data-settings-page]');
      const trigger = Array.from(settings?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Add device provider');
      if (!trigger) throw new Error('Add provider action is unavailable');
      trigger.focus();
      trigger.click();
      await h.waitText('Add device provider', 12000);
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="model-provider-dialog-title"]');
      const endpoint = dialog?.querySelector('select[aria-label="Z.ai endpoint"]');
      const baseURL = dialog?.querySelector('input[aria-label="Device provider Base URL"]');
      const displayName = dialog?.querySelector('input[aria-label="Device provider display name"]');
      const modelId = dialog?.querySelector('input[aria-label="Device provider model ID"]');
      const modelName = dialog?.querySelector('input[aria-label="Device provider model name"]');
      if (!endpoint || endpoint.value !== 'coding_plan' || baseURL?.value !== 'https://open.bigmodel.cn/api/coding/paas/v4' || modelId?.value !== 'glm-5.2' || modelName?.value !== 'GLM-5.2') {
        throw new Error('Z.ai device defaults did not expose GLM-5.2 Coding Plan explicitly');
      }
      const endpointSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
      if (!endpointSetter) throw new Error('Z.ai endpoint selector cannot be controlled');
      endpointSetter.call(endpoint, 'standard');
      endpoint.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 80));
      if (baseURL.value !== 'https://open.bigmodel.cn/api/paas/v4' || displayName?.value !== 'Z.ai Standard API') throw new Error('Standard API preset did not update the endpoint and display name');
      endpointSetter.call(endpoint, 'custom');
      endpoint.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 80));
      if (endpoint.value !== 'custom' || baseURL.value !== '' || displayName?.value !== 'Z.ai Custom') throw new Error('Custom endpoint choice did not clear inherited authority');
      endpointSetter.call(endpoint, 'coding_plan');
      endpoint.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 80));
      if (baseURL.value !== 'https://open.bigmodel.cn/api/coding/paas/v4' || displayName?.value !== 'Z.ai Coding Plan') throw new Error('Coding Plan preset did not restore the independent endpoint and display name');
      await h.setInput('input[aria-label="Device provider Base URL"]', 'https://open.bigmodel.cn/api/coding/paas/v4?region=test');
      const save = Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Save provider');
      if (!save) throw new Error('Save provider action is unavailable');
      save.click();
      await h.waitText('Remove credentials and query parameters from the Base URL.', 5000);
      const title = dialog.querySelector('#model-provider-dialog-title');
      const close = dialog.querySelector('button[aria-label="Close model provider dialog"]');
      const cancel = dialog.querySelector('button[data-cancel-device-provider]');
      const scroll = dialog.querySelector('[data-device-provider-form-scroll]');
      const inViewport = (element) => { const rect = element?.getBoundingClientRect(); return Boolean(rect && rect.top >= 15 && rect.bottom <= innerHeight - 15 && rect.left >= 15 && rect.right <= innerWidth - 15); };
      if (document.activeElement !== baseURL || baseURL.getAttribute('aria-invalid') !== 'true') throw new Error('Unsafe device endpoint did not focus and mark the Base URL field');
      if (!inViewport(title) || !inViewport(close) || !inViewport(cancel) || !inViewport(save)) throw new Error('Device provider field recovery hid dialog context or actions: ' + JSON.stringify({ title: title?.getBoundingClientRect(), close: close?.getBoundingClientRect(), cancel: cancel?.getBoundingClientRect(), save: save?.getBoundingClientRect(), viewport: { width: innerWidth, height: innerHeight } }));
      if (!scroll || getComputedStyle(scroll).overflowY !== 'auto' || scroll.scrollHeight <= scroll.clientHeight || scroll.scrollWidth > scroll.clientWidth + 1) throw new Error('Device provider form did not keep one bounded vertical scroll region: ' + JSON.stringify({ scrollHeight: scroll?.scrollHeight, clientHeight: scroll?.clientHeight, scrollWidth: scroll?.scrollWidth, clientWidth: scroll?.clientWidth }));
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-set-11-device-provider-field-recovery', '[role="dialog"][aria-labelledby="model-provider-dialog-title"]');
    await call(`
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="model-provider-dialog-title"]');
      const baseURL = dialog?.querySelector('input[aria-label="Device provider Base URL"]');
      if (!dialog || !baseURL) throw new Error('Device provider form was lost after field recovery');
      await h.setInput('input[aria-label="Device provider Base URL"]', 'https://open.bigmodel.cn/api/coding/paas/v4');
      const envMode = Array.from(dialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Env ref');
      const localMode = Array.from(dialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Local API key');
      if (!dialog || !envMode || !localMode || localMode.getAttribute('aria-pressed') !== 'true' || envMode.getAttribute('aria-pressed') !== 'false') throw new Error('Credential mode did not expose its initial selection');
      envMode.click();
      await new Promise((resolve) => setTimeout(resolve, 80));
      if (envMode.getAttribute('aria-pressed') !== 'true' || localMode.getAttribute('aria-pressed') !== 'false') throw new Error('Env ref selection was not exposed semantically');
      await h.setInput('input[aria-label="Environment variable"]', 'INVALID ENV KEY');
      const save = Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Save provider');
      if (!save) throw new Error('Save provider action is unavailable');
      save.click();
      await h.waitText('Environment variable must start with a letter or underscore', 5000);
      const validation = dialog.querySelector('[role="alert"]');
      if (!validation || save.disabled) throw new Error('Invalid Env ref did not produce a retryable accessible error');
      await h.setInput('input[aria-label="Environment variable"]', 'WAGGLE_HARNESS_ENV_KEY');
      save.click();
      await h.waitText('Saved. New tasks will read the API key from WAGGLE_HARNESS_ENV_KEY; no key was stored by Waggle Desktop.', 5000);
      const success = dialog.querySelector('[role="status"]');
      if (!success || dialog.querySelector('[role="alert"]') || success.textContent?.includes('local API key is kept')) throw new Error('Env ref success feedback was inaccurate: ' + dialog.textContent);
      const rect = dialog.getBoundingClientRect();
      if (rect.top < 15 || rect.bottom > innerHeight - 15 || rect.left < 15 || rect.right > innerWidth - 15) throw new Error('Model provider dialog escaped the viewport safety margin: ' + JSON.stringify({ rect: { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left }, viewport: { width: innerWidth, height: innerHeight } }));
      const scroll = dialog.querySelector('[data-device-provider-form-scroll]');
      if (!scroll || scroll.scrollHeight <= scroll.clientHeight) throw new Error('Tall provider form did not establish bounded local scrolling at the harness viewport');
      return true;
    `);
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    await new Promise((resolve) => setTimeout(resolve, 200));
    const envConfigText = await readFile(path.join(configHome, 'waggle', 'config.json'), 'utf8');
    const envAuthText = await readFile(path.join(dataHome, 'waggle', 'auth.json'), 'utf8');
    const envConfig = JSON.parse(envConfigText);
    const envAuth = JSON.parse(envAuthText);
    if (envConfig.provider?.zai?.options?.apiKey !== '{env:WAGGLE_HARNESS_ENV_KEY}' || envConfig.provider?.zai?.options?.baseURL !== 'https://open.bigmodel.cn/api/coding/paas/v4' || envConfig.model !== 'zai/glm-5.2' || envConfig.small_model !== 'zai/glm-5.2') {
      throw new Error(`Env-ref provider was not persisted as the selected default: ${envConfigText}`);
    }
    if (envConfigText.includes('harness-zai-secret') || envAuth.providers?.zai || envAuthText.includes('harness-zai-secret')) {
      throw new Error('Switching to Env ref retained the obsolete local API key.');
    }
    await captureHarnessArtifact(cdp, 'fe-set-04-env-ref', '[role="dialog"][aria-labelledby="model-provider-dialog-title"]');
    await call(`
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="model-provider-dialog-title"]');
      await h.setInput('input[aria-label="Device provider display name"]', 'Unsaved device provider draft');
      const cancel = dialog?.querySelector('button[data-cancel-device-provider]');
      if (!cancel) throw new Error('Device provider form has no visible Cancel action');
      cancel.click();
      await h.waitText('Discard provider changes?', 5000);
      const prompt = document.querySelector('[role="alertdialog"][data-unsaved-changes-context="device-model-provider"]');
      const keepEditing = prompt?.querySelector('button[data-unsaved-changes-keep]');
      if (!prompt || document.activeElement !== keepEditing) throw new Error('Changed device provider form did not default to keeping unsaved values');
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-set-11-device-provider-unsaved-changes', '[role="alertdialog"][data-unsaved-changes-context="device-model-provider"]');
    await call(`
      let prompt = document.querySelector('[role="alertdialog"][data-unsaved-changes-context="device-model-provider"]');
      prompt?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 140));
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="model-provider-dialog-title"]');
      const displayName = dialog?.querySelector('input[aria-label="Device provider display name"]');
      if (!dialog || displayName?.value !== 'Unsaved device provider draft' || document.querySelector('[role="alertdialog"][data-unsaved-changes-context="device-model-provider"]')) throw new Error('Escape did not preserve the changed device provider form');
      dialog.querySelector('button[data-cancel-device-provider]')?.click();
      await h.waitText('Discard provider changes?', 5000);
      prompt = document.querySelector('[role="alertdialog"][data-unsaved-changes-context="device-model-provider"]');
      const discard = prompt?.querySelector('button[data-unsaved-changes-discard]');
      if (!discard) throw new Error('Device provider form has no explicit discard action');
      discard.click();
      await new Promise((resolve) => setTimeout(resolve, 140));
      const trigger = Array.from(document.querySelectorAll('[data-settings-page] button')).find((button) => button.textContent?.trim() === 'Add device provider');
      if (dialog?.isConnected || document.activeElement !== trigger) throw new Error('Provider dialog did not close and restore Add provider focus');
      const settingsText = document.querySelector('[data-settings-page]')?.textContent ?? '';
      if (!settingsText.includes('Environment variable') || !settingsText.includes('Selected for new runs: Z.ai Coding Plan / GLM-5.2')) throw new Error('Settings did not reflect the saved Env-ref provider: ' + settingsText);
      return true;
    `);
    const envConfigAfterDiscard = await readFile(path.join(configHome, 'waggle', 'config.json'), 'utf8');
    if (envConfigAfterDiscard !== envConfigText) throw new Error('Discarding an unsaved device provider draft changed the persisted model config.');
  });
  await runUserFlowStep(['FE-CHAT-07', 'FE-A11Y-01'], 'Expose a failed task start and open Diagnostics without losing the draft', async () => {
    await call(`
      location.hash = '#/workbench/${projectId}/session/${state.currentSessionId}?runId=${runId}';
      await h.waitSelector('[data-run-header-status-label]', 12000);
      await h.clickSelector('button[title="Open command palette"]');
      await h.waitText('Open Doctor', 12000);
      await h.clickText('New Session');
      await h.waitText('New Session', 12000);
      if (!location.href.includes('/workbench/${projectId}?draft=1')) throw new Error('New Session did not enter explicit draft mode: ' + location.href);
      if (!document.querySelector('button[title="Start task"]') || document.querySelector('button[title="Stop current response"]')) throw new Error('New Session did not expose the empty task Composer');
      const draft = 'Trigger a transparent run setup failure';
      await h.setTextarea(draft);
      await h.clickSelector('button[title="Start task"]');
      await h.waitText('Control Plane request failed: 500 Internal Server Error', 12000);
      await h.waitText('Run setup failed on the Control Plane.', 12000);
      await h.waitText('Task was not started.', 12000);
      await h.waitText('Open Diagnostics or check Control Plane logs.', 12000);
      const alert = document.querySelector('[role="alert"]');
      if (!alert || !alert.textContent?.includes('HARNESS_RUN_SETUP_FAILURE')) throw new Error('Run setup failure did not expose the real backend error: ' + alert?.textContent);
      if (document.querySelectorAll('[role="alert"]').length !== 1) throw new Error('Run setup failure produced duplicate alerts');
      const textarea = document.querySelector('textarea');
      if (textarea?.value !== draft) throw new Error('Failed task start discarded the user draft: ' + textarea?.value);
      if (document.querySelector('[data-conversation-content]')) throw new Error('Failed task start created a fake Conversation');
      const diagnostics = Array.from(alert.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Diagnostics');
      if (!diagnostics || diagnostics.disabled) throw new Error('Run setup failure did not offer Diagnostics');
      diagnostics.focus();
      diagnostics.click();
      await h.waitText('Connection & Runtime', 12000);
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="drawer-connection-runtime"]');
      if (!dialog || !dialog.contains(document.activeElement)) throw new Error('Error recovery Diagnostics did not contain focus');
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (document.querySelector('[role="dialog"][aria-labelledby="drawer-connection-runtime"]')) throw new Error('Escape did not close error recovery Diagnostics');
      if (document.activeElement !== diagnostics) throw new Error('Error recovery Diagnostics did not restore trigger focus');
      return true;
    `);
    if (state.failedSessionRunRequests < 1) throw new Error('Expected the injected failed Session Run request.');
    const failedRequests = state.sessionRunRequests.filter((request) => request?.input?.task === 'Trigger a transparent run setup failure');
    const idempotencyKeys = new Set(failedRequests.map((request) => request?.runOptions?.idempotencyKey).filter(Boolean));
    if (failedRequests.length !== state.failedSessionRunRequests || idempotencyKeys.size !== 1) {
      throw new Error(`Run setup retries did not preserve one idempotency key. failed=${state.failedSessionRunRequests} matching=${failedRequests.length} keys=${idempotencyKeys.size}`);
    }
  });
  await runUserFlowStep(['FE-RUN-07', 'FE-A11Y-01', 'FE-SEC-03'], 'Block a task when the configured model credential is missing', async () => {
    const runRequestsBefore = state.sessionRunRequests.length;
    await writeHarnessMissingCredentialModelConfig(configHome);
    await cdp.send('Page.reload', { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await call(`
      await h.waitSelector('button[title="Connection & Runtime"], button[title="Connection & Runtime diagnostics"]', 20000);
      await h.waitText('No-key model', 12000);
      const draft = 'Keep this draft while I reconnect the configured model';
      await h.setTextarea(draft);
      const trigger = document.querySelector('button[title="Choose or connect a model"]');
      if (!trigger || trigger.disabled) throw new Error('Missing credential did not expose a model recovery action');
      trigger.focus();
      trigger.click();
      await h.waitText('Add device provider', 12000);
      await h.waitText('Choose or connect a model before starting this task.', 12000);
      const alert = document.querySelector('[role="alert"]');
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="model-provider-dialog-title"]');
      const providerInput = dialog?.querySelector('input');
      const focusDeadline = Date.now() + 3000;
      while (Date.now() < focusDeadline && document.activeElement !== providerInput) await new Promise((resolve) => setTimeout(resolve, 25));
      if (!alert || !dialog || document.activeElement !== providerInput) throw new Error('Missing-model recovery did not expose an accessible alert and focused settings dialog');
      if (document.querySelector('textarea')?.value !== draft) throw new Error('Missing-model recovery discarded the user draft');
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 140));
      if (document.querySelector('[role="dialog"][aria-labelledby="model-provider-dialog-title"]')) throw new Error('Escape did not close model provider settings');
      if (document.activeElement !== trigger) throw new Error('Model provider settings did not restore the recovery trigger focus');
      return true;
    `);
    if (state.sessionRunRequests.length !== runRequestsBefore) throw new Error('Missing model credential still submitted a Session Run request.');
    await writeHarnessWaggleModelConfig(configHome, dataHome);
  });
  await runUserFlowStep(['FE-CON-03', 'FE-CON-05', 'FE-A11Y-01', 'FE-SEC-03'], 'Recover from an unauthorized Control Plane connection without fake success', async () => {
    await cdp.send('Page.reload', { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await call(`
      await h.waitSelector('button[title="Connection & Runtime"], button[title="Connection & Runtime diagnostics"]', 20000);
      const connection = document.querySelector('button[title="Connection & Runtime diagnostics"]');
      if (!connection || document.querySelector('button[title="Connection & Runtime"]')) throw new Error('Connected state did not expose one low-noise diagnostics entry');
      connection.focus();
      connection.click();
      await h.waitText('Connection & Runtime', 12000);
      const edit = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Edit connection');
      if (!edit) throw new Error('Diagnostics did not expose Edit connection');
      edit.click();
      await h.waitText('Connect to Waggle Control Plane', 12000);
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="control-plane-dialog-title"]');
      const urlInput = dialog?.querySelector('input:not([type="password"])');
      if (!dialog || !urlInput || document.activeElement !== urlInput) throw new Error('Connection editor did not focus the server URL');
      if (urlInput.value !== '${baseUrl}') throw new Error('Connection editor did not preserve the current URL: ' + urlInput.value);
      return true;
    `);
    state.failBootstrapRequests = true;
    await call(`
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="control-plane-dialog-title"]');
      const connect = Array.from(dialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Save and Connect');
      if (!connect) throw new Error('Connection editor did not expose Save and Connect');
      connect.click();
      await h.waitText('HARNESS_CONTROL_PLANE_UNAUTHORIZED', 20000);
      const alert = dialog.querySelector('[role="alert"]');
      const urlInput = dialog.querySelector('input:not([type="password"])');
      if (!alert?.textContent?.includes('401') || !alert.textContent.includes('HARNESS_CONTROL_PLANE_UNAUTHORIZED')) throw new Error('Connection failure did not expose the real 401 response: ' + alert?.textContent);
      if (urlInput?.value !== '${baseUrl}') throw new Error('Failed connection discarded the server URL: ' + urlInput?.value);
      if (!Array.from(dialog.querySelectorAll('button')).some((button) => button.textContent?.trim() === 'Diagnostics')) throw new Error('Failed connection did not preserve the Diagnostics recovery path');
      if (!Array.from(dialog.querySelectorAll('button')).some((button) => button.textContent?.trim() === 'Save and Connect')) throw new Error('Failed connection did not preserve the retry action');
      const headerStatus = document.querySelector('button[title="Connect Control Plane"]');
      if (!headerStatus || headerStatus.textContent?.includes('Connected')) throw new Error('Failed connection produced a fake connected state');
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 140));
      if (document.querySelector('[role="dialog"][aria-labelledby="control-plane-dialog-title"]')) throw new Error('Escape did not close the failed connection editor');
      location.hash = '#/workbench/${projectId}/session/${state.currentSessionId}?runId=${runId}';
      await h.waitText('Unable to connect to this Workbench', 12000);
      if (!location.hash.includes('/workbench/${projectId}/session/${state.currentSessionId}')) throw new Error('Offline recovery displaced the deep Session route: ' + location.hash);
      if (document.body.innerText.includes('Demo data')) throw new Error('A real connection failure was mislabeled as Demo data');
      if (!document.body.innerText.includes('Control Plane unavailable')) throw new Error('Offline status did not identify the unavailable Control Plane');
      const retry = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Retry connection');
      const startWindow = Array.from(document.querySelectorAll('a')).find((link) => link.textContent?.trim() === 'Open Start Window');
      if (!retry || !startWindow) throw new Error('Workbench recovery did not expose retry and Start Window actions');
      retry.focus();
      return true;
    `);
    state.failBootstrapRequests = false;
    await call(`
      const routeBeforeRetry = location.hash;
      const retry = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Retry connection');
      if (!retry || document.activeElement !== retry) throw new Error('Workbench recovery retry action was not focused');
      retry.click();
      await h.waitSelector('button[title="Connection & Runtime"], button[title="Connection & Runtime diagnostics"]', 20000);
      await h.waitSelector('[data-run-header-status-label]', 20000);
      if (location.hash !== routeBeforeRetry) throw new Error('Successful retry changed the preserved Session route: ' + location.hash);
      if (document.body.innerText.includes('Unable to connect to this Workbench')) throw new Error('Successful retry left the recovery page visible');
      if (document.body.innerText.includes('Demo data')) throw new Error('Successful retry retained fixture labeling');
      return true;
    `);
    if (state.bootstrapFailureRequests < 1) throw new Error('Expected at least one injected bootstrap authorization failure.');
  });
  await runUserFlowStep(['FE-FILE-03', 'FE-A11Y-01'], 'Recover governed Files after a policy denial', async () => {
    const requestsBefore = state.projectFileListRequests;
    state.denyProjectFiles = true;
    await call(`
      location.hash = '#/workbench/${projectId}/session/${state.currentSessionId}?runId=${runId}';
      await h.waitSelector('[data-run-header-status-label]', 12000);
      const files = document.querySelector('nav[aria-label="Workbench activities"] button[aria-label="Files"]');
      files?.click();
      const refresh = document.querySelector('button[aria-label="Refresh workbench"]');
      refresh?.click();
      await h.waitText('HARNESS_WORKSPACE_FILES_DENIED', 12000);
      const denied = Array.from(document.querySelectorAll('[role="status"]')).find((element) => element.textContent?.includes('HARNESS_WORKSPACE_FILES_DENIED'));
      if (!denied?.textContent?.includes('File access denied')) throw new Error('Denied Files did not render an explicit policy state');
      if (!Array.from(denied.querySelectorAll('button')).some((button) => button.textContent?.trim() === 'Retry files')) throw new Error('Denied Files did not expose an in-place retry');
      if (!Array.from(denied.querySelectorAll('button')).some((button) => button.textContent?.trim() === 'Diagnostics')) throw new Error('Denied Files did not expose Diagnostics');
      if (document.querySelector('button[aria-label="File README.md"]')) throw new Error('Denied Files retained a stale governed file list');
      if (!location.href.includes('/session/${state.currentSessionId}')) throw new Error('File denial displaced the active Session route');
      return true;
    `);
    if (state.projectFileListRequests <= requestsBefore) throw new Error('Denied Files flow did not call the governed file-list endpoint.');
    state.denyProjectFiles = false;
    await call(`
      const denied = Array.from(document.querySelectorAll('[role="status"]')).find((element) => element.textContent?.includes('HARNESS_WORKSPACE_FILES_DENIED'));
      const retry = Array.from(denied?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Retry files');
      retry?.click();
      await h.waitText('README.md', 12000);
      if (Array.from(document.querySelectorAll('[role="status"]')).some((element) => element.textContent?.includes('File access denied'))) throw new Error('Successful file retry left the denial state visible');
      if (!location.href.includes('/session/${state.currentSessionId}')) throw new Error('Successful file retry changed the active Session route');
      return true;
    `);
  });
  await runUserFlowStep(['FE-RUN-14', 'FE-A11Y-01'], 'Retry one server-authorized model failure without losing the current draft', async () => {
    const requestsBefore = state.sessionRunRequests.length;
    const confirmationRequestsBefore = state.confirmationListRequests;
    state.runFixture = 'retryable_failure';
    state.runs.set(runId, runView());
    await call(`
      location.hash = '#/start';
      await h.waitText('Recent Projects', 12000);
      location.hash = '#/workbench/${projectId}/session/${state.currentSessionId}?runId=${runId}';
      await h.waitText('Model response timed out', 12000);
      await h.waitText('${retryableTask}', 12000);
      const draft = 'Keep this unrelated composer draft during retry';
      await h.setTextarea(draft);
      const retry = document.querySelector('button[data-run-failure-action="retry"]');
      if (!retry || retry.disabled || retry.textContent?.trim() !== 'Retry task') throw new Error('Retryable model failure did not expose one enabled Retry task action');
      retry.click();
      retry.click();
      await h.waitText('Retrying…', 2000);
      if (document.querySelector('textarea')?.value !== draft) throw new Error('Retry discarded or replaced the unrelated Composer draft');
      const card = document.querySelector('[data-run-failure-category="timeout"][data-run-failure-retryable="true"]');
      if (!card?.querySelector('button[data-run-failure-action="retry"]:disabled')) throw new Error('Retry action did not become synchronously unavailable while submitting');
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-run-14-retryable-model-recovery', '[data-run-failure-category="timeout"][data-run-failure-retryable="true"]');
    const deadline = Date.now() + 3_000;
    while (state.sessionRunRequests.length === requestsBefore && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 25));
    const retryRequests = state.sessionRunRequests.slice(requestsBefore);
    if (retryRequests.length !== 1) throw new Error(`One retry click sequence created ${retryRequests.length} Session Runs.`);
    if (retryRequests[0]?.input?.task !== retryableTask) throw new Error(`Retry did not reuse the exact failed task. request=${JSON.stringify(retryRequests[0]).slice(0, 800)}`);
    await new Promise((resolve) => setTimeout(resolve, 1_650));
    await call(`
      if (document.querySelector('textarea')?.value !== 'Keep this unrelated composer draft during retry') throw new Error('Completed retry changed the unrelated Composer draft');
      return true;
    `);
    state.retryConfirmationListRequests = state.confirmationListRequests - confirmationRequestsBefore;
    if (state.retryConfirmationListRequests > 2) {
      throw new Error(`Retry caused confirmation refresh fanout. requests=${state.retryConfirmationListRequests}`);
    }
  });
  await runUserFlowStep(['FE-RUN-15', 'FE-A11Y-01', 'FE-SEC-03'], 'Revise an output-limited task without retrying or overwriting a draft', async () => {
    const confirmationRequestsBefore = state.confirmationListRequests;
    state.runFixture = 'output_limit_failure';
    state.runs.set(runId, runView());
    await call(`
      location.hash = '#/start';
      await h.waitText('Recent Projects', 12000);
      location.hash = '#/workbench/${projectId}/session/${state.currentSessionId}?runId=${runId}';
      await h.waitText('Response limit reached', 12000);
      await h.waitText('did not accept the partial response as finished work', 12000);
      const card = document.querySelector('[data-run-failure-category="output_limit"][data-run-failure-retryable="false"]');
      const revise = card?.querySelector('button[data-run-failure-action="revise"]');
      if (!revise || revise.textContent?.trim() !== 'Revise task') throw new Error('Output-limit failure did not expose the dedicated Revise task action');
      if (card.querySelector('button[data-run-failure-action="retry"]')) throw new Error('Non-retryable output-limit failure exposed a blind Retry action');
      const bounds = revise.getBoundingClientRect();
      if (bounds.height < 32 || bounds.width < 32) throw new Error('Revise task action is smaller than the 32px high-frequency target');
      const draft = 'Keep this newer unsent draft instead of replacing it';
      await h.setTextarea(draft);
      revise.click();
      if (document.querySelector('textarea')?.value !== draft) throw new Error('Revise task overwrote a newer Composer draft');
      if (document.activeElement !== document.querySelector('textarea')) throw new Error('Revise task did not move focus to the Composer');
      return true;
    `);
    const mutationCountAfterPreservedDraft = state.requestLog.filter((entry) => entry.method === 'POST' && (/\/sessions\/[^/]+\/runs$/.test(entry.pathname) || /\/runs\/[^/]+\/(execute|cancel)$/.test(entry.pathname))).length;
    await call(`
      await h.setTextarea('');
      document.querySelector('button[data-run-failure-action="revise"]')?.click();
      const recoveryDeadline = Date.now() + 2000;
      while (Date.now() < recoveryDeadline && document.querySelector('textarea')?.value !== '${outputLimitTask}') {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      if (document.querySelector('textarea')?.value !== '${outputLimitTask}') throw new Error('Revise task did not recover the original task into an empty Composer');
      if (document.activeElement !== document.querySelector('textarea')) throw new Error('Recovered task did not retain Composer focus');
      return true;
    `);
    await new Promise((resolve) => setTimeout(resolve, 250));
    const mutationCountAfterRecoveredTask = state.requestLog.filter((entry) => entry.method === 'POST' && (/\/sessions\/[^/]+\/runs$/.test(entry.pathname) || /\/runs\/[^/]+\/(execute|cancel)$/.test(entry.pathname))).length;
    if (mutationCountAfterRecoveredTask !== mutationCountAfterPreservedDraft) {
      throw new Error(`Revise task caused a Run mutation. before=${mutationCountAfterPreservedDraft} after=${mutationCountAfterRecoveredTask}`);
    }
    await captureHarnessArtifact(cdp, 'fe-run-15-output-limit-recovery', '[data-run-failure-category="output_limit"][data-run-failure-retryable="false"]');
    await call(`await h.setTextarea(''); return true;`);
    state.runFixture = 'retry_succeeded';
    state.runs.set(runId, runView());
    state.outputLimitRecoveryConfirmationListRequests = state.confirmationListRequests - confirmationRequestsBefore;
    if (state.outputLimitRecoveryConfirmationListRequests > 2) {
      throw new Error(`Output-limit recovery caused confirmation refresh fanout. requests=${state.outputLimitRecoveryConfirmationListRequests}`);
    }
  });
  await runUserFlowStep(['FE-RUN-16', 'FE-A11Y-01', 'FE-SEC-03'], 'Recover a stale server model selection without losing the draft or leaking policy details', async () => {
    const catalogRequestsBefore = state.modelCatalogRequests;
    const connectionRequestsBefore = state.modelConnectionRequests;
    const sessionRunRequestsBefore = state.sessionRunRequests.length;
    const confirmationRequestsBefore = state.confirmationListRequests;
    const runMutationCountBefore = state.requestLog.filter((entry) => entry.method === 'POST' && (/\/sessions\/[^/]+\/runs$/.test(entry.pathname) || /\/runs\/[^/]+\/(execute|cancel)$/.test(entry.pathname))).length;
    state.failNextModelPolicyDenied = true;
    await call(`
      let model = document.querySelector('button[aria-label="Choose model"]');
      if (!model?.textContent?.includes('Harness Team')) {
        model?.click();
        await new Promise((resolve) => setTimeout(resolve, 120));
        const team = document.querySelector('button[title="Use Harness team model"]');
        if (!team) throw new Error('Stale-model fixture could not select Harness Team');
        team.click();
        await new Promise((resolve) => setTimeout(resolve, 120));
        model = document.querySelector('button[aria-label="Choose model"]');
      }
      if (!model?.textContent?.includes('Harness Team') || !model.textContent.includes('Harness team model')) throw new Error('Stale-model fixture did not start from the selected Harness Team connection: ' + model?.textContent);
      await h.setTextarea('${staleModelTask}');
      const send = document.querySelector('button[title="Send message"]');
      if (!send) throw new Error('Stale-model fixture could not find the Send action');
      send.click();
      await h.waitText('Model connection changed', 12000);
      await h.waitText('was disabled on this Control Plane', 12000);
      await h.waitText('Choose an active model connection, then send again.', 12000);
      const action = document.querySelector('button[data-run-error-action="choose-model"]');
      const bounds = action?.getBoundingClientRect();
      if (!action || !bounds || bounds.height < 32 || bounds.width < 32) throw new Error('Choose model recovery action is smaller than 32px');
      if (document.activeElement !== action) throw new Error('Stale-model recovery did not focus Choose model after refreshing Catalog and Connections');
      if (document.querySelector('textarea')?.value !== '${staleModelTask}') throw new Error('Stale-model rejection changed the Composer draft');
      const body = document.body.innerText;
      for (const privateValue of ['HARNESS_PRIVATE_MODEL_POLICY_BODY', 'harness-team', 'model_connection_disabled']) {
        if (body.includes(privateValue)) throw new Error('Stale-model recovery leaked private policy data: ' + privateValue);
      }
      if (!model.textContent.includes('Harness Team')) throw new Error('Catalog refresh silently replaced the selected model');
      if (!document.querySelector('button[title="Choose or connect a model"]')) throw new Error('Disabled model selection did not block resubmission');
      return true;
    `);
    const staleAttempts = state.sessionRunRequests.slice(sessionRunRequestsBefore);
    const staleIdempotencyKeys = new Set(staleAttempts.map((request) => request?.runOptions?.idempotencyKey).filter(Boolean));
    if (staleAttempts.length < 1 || staleAttempts.length !== state.modelPolicyDeniedRequests || staleIdempotencyKeys.size !== 1) {
      throw new Error(`Stale-model transport retries did not preserve one rejected logical Run. attempts=${staleAttempts.length} denied=${state.modelPolicyDeniedRequests} keys=${staleIdempotencyKeys.size}`);
    }
    if (state.modelCatalogRequests !== catalogRequestsBefore + 1 || state.modelConnectionRequests !== connectionRequestsBefore + 1) {
      throw new Error(`Stale-model recovery did not refresh Catalog and Connections exactly once. catalog=${state.modelCatalogRequests - catalogRequestsBefore} connections=${state.modelConnectionRequests - connectionRequestsBefore}`);
    }
    const staleRequest = staleAttempts[0];
    if (staleRequest?.input?.task !== staleModelTask || staleRequest?.modelRequest?.connectionId !== 'harness-team') {
      throw new Error(`Stale-model request did not preserve its governed selection. request=${JSON.stringify(staleRequest).slice(0, 1200)}`);
    }
    if (staleRequest.modelRequest?.baseURL || staleRequest.modelRequest?.credential || staleRequest.modelRequest?.provider) {
      throw new Error(`Stale-model request mixed server and device model authority. request=${JSON.stringify(staleRequest.modelRequest)}`);
    }
    await captureHarnessArtifact(cdp, 'fe-run-16-stale-model-recovery', 'button[data-run-error-action="choose-model"]');
    await call(`
      const action = document.querySelector('button[data-run-error-action="choose-model"]');
      action?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      action?.click();
      await new Promise((resolve) => setTimeout(resolve, 120));
      const dialog = document.querySelector('[role="dialog"][aria-label="Choose model"]');
      const search = document.querySelector('input[aria-label="Search models"]');
      if (!dialog || document.activeElement !== search) throw new Error('Choose model recovery did not open the picker with search focus');
      const disabledTeam = Array.from(dialog.querySelectorAll('button[data-model-option][disabled]')).find((button) => button.textContent?.includes('Harness team model'));
      if (!disabledTeam) throw new Error('Refreshed picker did not mark the stale Harness Team option unavailable');
      const gateway = document.querySelector('button[title="Use Harness gateway model"]');
      if (!gateway) throw new Error('Active Harness Gateway recovery option is unavailable');
      gateway.click();
      await new Promise((resolve) => setTimeout(resolve, 150));
      const model = document.querySelector('button[aria-label="Choose model"]');
      if (!model?.textContent?.includes('Harness Gateway') || !model.textContent.includes('Harness gateway model')) throw new Error('Active recovery model was not selected: ' + model?.textContent);
      if (document.querySelector('button[data-run-error-action="choose-model"]') || document.body.innerText.includes('Model connection changed')) throw new Error('Resolved model recovery notice remained visible');
      if (document.querySelector('textarea')?.value !== '${staleModelTask}') throw new Error('Choosing a replacement model changed the Composer draft');
      return true;
    `);
    await new Promise((resolve) => setTimeout(resolve, 250));
    const runMutationCountAfter = state.requestLog.filter((entry) => entry.method === 'POST' && (/\/sessions\/[^/]+\/runs$/.test(entry.pathname) || /\/runs\/[^/]+\/(execute|cancel)$/.test(entry.pathname))).length;
    if (runMutationCountAfter !== runMutationCountBefore + state.modelPolicyDeniedRequests) throw new Error(`Model recovery caused a blind Run mutation beyond the SDK's idempotent transport retries. before=${runMutationCountBefore} after=${runMutationCountAfter} policyAttempts=${state.modelPolicyDeniedRequests}`);
    state.modelPolicyRecoveryConfirmationListRequests = state.confirmationListRequests - confirmationRequestsBefore;
    if (state.modelPolicyRecoveryConfirmationListRequests > 2) throw new Error(`Model policy recovery caused confirmation refresh fanout. requests=${state.modelPolicyRecoveryConfirmationListRequests}`);
    state.modelConnections = state.modelConnections.map((connection) => connection.id === 'harness-team' ? { ...connection, status: 'active', updatedAt: now() } : connection);
    await call(`await h.setTextarea(''); return true;`);
  });
  await runUserFlowStep(['FE-SES-18', 'FE-SES-22', 'FE-SES-23', 'FE-SES-24', 'FE-LIFE-01', 'FE-SEC-10'], 'Recover, understand, open, and safely stop server-owned active tasks after a full renderer restart', async () => {
    const snapshotRequestsBefore = state.activeTaskSnapshotRequests.length;
    const projectSessionRequestsBefore = state.projectSessionListRequests.length;
    const cancelRequestsBefore = state.cancelRequests;
    const confirmationRequestsBefore = state.confirmationListRequests;
    const executeRequestsBefore = state.requestLog.filter((entry) => entry.method === 'POST' && entry.pathname.endsWith('/execute')).length;
    const recoveredActivityAt = new Date(Date.now() - 2 * 60_000).toISOString();
    const recoveredApprovalAt = new Date(Date.now() - 65_000).toISOString();
    const recoveredStopActivityAt = new Date(Date.now() - 3 * 60_000).toISOString();
    state.activeTaskSnapshotItems = [
      { projectId: crossProjectId, sessionId: recoveredSessionIds[0], runId: recoveredRunIds[0], status: 'queued', updatedAt: recoveredActivityAt, requiresAction: false, eventSequence: 41 },
      { projectId: 'project_harness_recovered_b', sessionId: recoveredSessionIds[1], runId: recoveredRunIds[1], status: 'waiting_confirmation', updatedAt: recoveredApprovalAt, requiresAction: true, eventSequence: 57 },
      { projectId: recoveredStopProjectId, sessionId: recoveredSessionIds[2], runId: recoveredRunIds[2], status: 'running', updatedAt: recoveredStopActivityAt, requiresAction: false, eventSequence: 73 },
    ];
    await call(`location.reload(); await h.waitText('Control Plane connected', 20000); return true;`);
    const streamDeadline = Date.now() + 12_000;
    while (Date.now() < streamDeadline && recoveredRunIds.some((recoveredRunId) => !state.recoveredEventRequests.some((entry) => entry.pathname.includes(recoveredRunId)))) await new Promise((resolve) => setTimeout(resolve, 50));
    for (const [index, recoveredRunId] of recoveredRunIds.entries()) {
      const request = state.recoveredEventRequests.find((entry) => entry.pathname.includes(recoveredRunId));
      if (!request) throw new Error(`Recovered active task ${index + 1} did not start its own public Event watcher.`);
      const expectedSequence = recoveredEventSequences[index];
      if (!request.search.includes(`afterSequence=${expectedSequence}`) && !request.search.includes(`fromSequence=${expectedSequence}`)) throw new Error(`Recovered watcher did not resume after Event sequence ${expectedSequence}: ${request.search}`);
    }
    await call(`
      await window.waggleDesktop.lifecycle.requestWindowClose();
      await h.waitText('Tasks are still running', 5000);
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="active-tasks-exit-title"]');
      const text = dialog?.textContent ?? '';
      if (!text.includes('following 3 active tasks')) throw new Error('Recovered active task count did not reach the native exit boundary: ' + text);
      if (${JSON.stringify([...recoveredRunIds, ...recoveredSessionIds])}.some((identifier) => text.includes(identifier))) throw new Error('Recovered active-task exit guard leaked internal identifiers');
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-ses-18-restart-active-task-recovery', '[role="dialog"][aria-labelledby="active-tasks-exit-title"]');
    await call(`const dialog = document.querySelector('[role="dialog"][aria-labelledby="active-tasks-exit-title"]'); dialog?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 150)); return true;`);
    const projectAccessRequestsBefore = state.crossProjectGetRequests;
    await call(`
      const trigger = document.querySelector('button[title="Open task activity"]');
      if (!trigger || trigger.dataset.activeTaskCount !== '2' || trigger.dataset.activeTaskRunningCount !== '1' || trigger.dataset.activeTaskQueuedCount !== '1') throw new Error('Recovered queued/running task phases are not discoverable from the global status bar: ' + trigger?.outerHTML);
      trigger.click();
      await h.waitSelector('#task-activity-active', 5000);
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]');
      const runningCards = Array.from(dialog?.querySelectorAll('[data-task-activity-kind="running"]') ?? []);
      const queuedCards = Array.from(dialog?.querySelectorAll('[data-task-activity-kind="queued"]') ?? []);
      const running = runningCards[0];
      const queued = queuedCards[0];
      const recoveredApproval = dialog?.querySelector('[data-task-attention-kind="approval"]');
      const text = dialog?.textContent ?? '';
      if (!dialog || runningCards.length !== 1 || queuedCards.length !== 1 || !running || !queued || !recoveredApproval || !text.includes('1 running') || !text.includes('1 queued') || !queued.textContent?.includes('Cross-project Harness') || !queued.textContent?.includes('Waiting for the Control Plane to start') || !running.textContent?.includes('Continuing on the Control Plane')) throw new Error('Task activity did not preserve recovered queue/running phases and review: ' + text);
      const freshness = Array.from(dialog.querySelectorAll('[data-task-activity-freshness]')).map((node) => node.textContent?.trim());
      if (freshness.length !== 3 || !queued.textContent?.includes('Last activity 2m ago') || !running.textContent?.includes('Last activity 3m ago') || !recoveredApproval.textContent?.includes('Last activity 1m ago')) throw new Error('Task activity did not explain server-owned activity freshness: ' + JSON.stringify(freshness));
      if (dialog.querySelector('[data-task-update-state="restoring"]')) throw new Error('Healthy polling was incorrectly presented as update recovery');
      if (/stalled|timed out|lastError|transport detail/i.test(text)) throw new Error('Task activity inferred failure or exposed private transport diagnostics: ' + text);
      for (const identifier of ${JSON.stringify([...recoveredRunIds, ...recoveredSessionIds])}) if (text.includes(identifier)) throw new Error('Ordinary active task control center leaked an internal identifier: ' + identifier);
      const open = Array.from(queued.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Open task');
      const stop = Array.from(running.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Stop');
      const rect = open?.getBoundingClientRect();
      const stopRect = stop?.getBoundingClientRect();
      if (!open || !stop || !rect || !stopRect || rect.height < 32 || stopRect.height < 32 || rect.right > innerWidth || dialog.scrollWidth > dialog.clientWidth) throw new Error('Active task actions are clipped, too small, or horizontally overflowing: ' + JSON.stringify(rect && stopRect && { openHeight: rect.height, stopHeight: stopRect.height, right: rect.right, width: innerWidth, scrollWidth: dialog.scrollWidth, clientWidth: dialog.clientWidth }));
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-ses-23-active-task-freshness', '[role="dialog"][aria-labelledby="drawer-task-activity"]');
    const recoverySessionRequests = state.projectSessionListRequests.slice(projectSessionRequestsBefore);
    if (recoverySessionRequests.some((pathname) => pathname.includes(crossProjectId) || pathname.includes('project_harness_recovered_b') || pathname.includes(recoveredStopProjectId))) throw new Error(`Active Task snapshot recovery used Project Session N+1 before user navigation: ${JSON.stringify(recoverySessionRequests)}`);
    const crossProjectSessionRequestsBefore = state.projectSessionListRequests.filter((pathname) => pathname.includes(crossProjectId)).length;
    await call(`
      const queued = document.querySelector('[data-task-activity-kind="queued"]');
      const open = Array.from(queued?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Open task');
      open?.click();
      const expected = '/workbench/${crossProjectId}/session/${recoveredSessionIds[0]}?runId=${encodeURIComponent(recoveredRunIds[0])}';
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline && !location.href.includes(expected)) await new Promise((resolve) => setTimeout(resolve, 50));
      if (!location.href.includes(expected)) throw new Error('Recovered active task did not open its exact public Session/Run route: ' + location.href);
      if (document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]')) throw new Error('Task activity remained open after active task navigation');
      return true;
    `);
    if (state.crossProjectGetRequests !== projectAccessRequestsBefore + 1) throw new Error(`Opening a recovered active task did not perform exactly one authoritative Project access check. before=${projectAccessRequestsBefore} after=${state.crossProjectGetRequests}`);
    const crossProjectSessionRequestsAfter = state.projectSessionListRequests.filter((pathname) => pathname.includes(crossProjectId)).length;
    if (crossProjectSessionRequestsAfter !== crossProjectSessionRequestsBefore + 1) throw new Error(`Explicit active-task navigation did not load its target Project Sessions exactly once. before=${crossProjectSessionRequestsBefore} after=${crossProjectSessionRequestsAfter}`);
    if (state.activeTaskSnapshotRequests.length !== snapshotRequestsBefore + 1) throw new Error(`Renderer restart issued ${state.activeTaskSnapshotRequests.length - snapshotRequestsBefore} Active Task snapshot requests instead of one bounded sequence.`);
    const executeRequestsAfterRecovery = state.requestLog.filter((entry) => entry.method === 'POST' && entry.pathname.endsWith('/execute')).length;
    if (executeRequestsAfterRecovery !== executeRequestsBefore || state.cancelRequests !== cancelRequestsBefore) throw new Error('Active Task recovery executed or cancelled a server-owned Run.');

    const stopProjectChecksBefore = state.recoveredStopProjectGetRequests.length;
    const stopRunChecksBefore = state.recoveredRunGetRequests.length;
    const stopSessionChecksBefore = state.recoveredSessionGetRequests.length;
    const stopCancelsBefore = state.recoveredCancelRequests.length;
    const routeBeforeStop = await call(`return location.href;`);
    await call(`
      const trigger = document.querySelector('button[title="Open task activity"]');
      trigger?.click();
      await h.waitSelector('[data-task-activity-kind="running"]', 5000);
      const running = document.querySelector('[data-task-activity-kind="running"]');
      if (!running?.textContent?.includes('Recovery Harness')) throw new Error('Global Stop targeted the wrong Project task: ' + running?.textContent);
      const stop = Array.from(running?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Stop');
      stop?.click();
      await h.waitSelector('[data-task-stop-confirmation]', 2000);
      const confirmation = document.querySelector('[data-task-stop-confirmation]');
      const keep = Array.from(confirmation?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Keep running');
      const confirm = Array.from(confirmation?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Stop task');
      const text = confirmation?.textContent ?? '';
      if (!confirmation || document.activeElement !== keep || !text.includes('Work already completed will remain') || !confirm) throw new Error('Global Stop confirmation is not safe, focused, or explanatory: ' + text);
      const keepRect = keep.getBoundingClientRect();
      const confirmRect = confirm.getBoundingClientRect();
      if (keepRect.height < 32 || confirmRect.height < 32 || confirmation.scrollWidth > confirmation.clientWidth) throw new Error('Global Stop confirmation actions are too small or overflow: ' + JSON.stringify({ keepHeight: keepRect.height, confirmHeight: confirmRect.height, scrollWidth: confirmation.scrollWidth, clientWidth: confirmation.clientWidth }));
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-ses-24-global-task-stop-confirmation', '[data-task-stop-confirmation]');
    if (state.recoveredStopProjectGetRequests.length !== stopProjectChecksBefore || state.recoveredRunGetRequests.length !== stopRunChecksBefore || state.recoveredSessionGetRequests.length !== stopSessionChecksBefore || state.recoveredCancelRequests.length !== stopCancelsBefore) throw new Error('Opening global Stop confirmation caused a network side effect.');
    await call(`
      const confirmation = document.querySelector('[data-task-stop-confirmation]');
      confirmation?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await new Promise((resolve) => requestAnimationFrame(() => resolve()));
      const running = document.querySelector('[data-task-activity-kind="running"]');
      const stop = Array.from(running?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Stop');
      if (document.querySelector('[data-task-stop-confirmation]') || document.activeElement !== stop) throw new Error('Escape did not cancel Stop confirmation and restore trigger focus');
      return true;
    `);
    if (state.recoveredCancelRequests.length !== stopCancelsBefore) throw new Error('Escaping global Stop confirmation sent a cancel request.');

    state.failNextRecoveredCancel = true;
    await call(`
      const running = document.querySelector('[data-task-activity-kind="running"]');
      Array.from(running?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Stop')?.click();
      await h.waitSelector('[data-task-stop-confirmation]', 2000);
      const confirm = Array.from(document.querySelector('[data-task-stop-confirmation]')?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Stop task');
      confirm?.click();
      confirm?.click();
      await h.waitText('could not verify or stop this task (503)', 5000);
      if (!document.querySelector('[data-task-stop-confirmation]')) throw new Error('Transient Stop failure discarded the recovery action');
      return true;
    `);
    if (state.recoveredStopProjectGetRequests.length !== stopProjectChecksBefore + 1 || state.recoveredRunGetRequests.length !== stopRunChecksBefore + 1 || state.recoveredSessionGetRequests.length !== stopSessionChecksBefore + 1 || state.recoveredCancelRequests.length !== stopCancelsBefore + 1) throw new Error(`Transient Stop rejection did not preserve one authoritative verification and one deduplicated cancel: ${JSON.stringify({ project: state.recoveredStopProjectGetRequests.length - stopProjectChecksBefore, run: state.recoveredRunGetRequests.length - stopRunChecksBefore, session: state.recoveredSessionGetRequests.length - stopSessionChecksBefore, cancel: state.recoveredCancelRequests.length - stopCancelsBefore })}`);

    await call(`
      const retry = Array.from(document.querySelector('[data-task-stop-confirmation]')?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Retry stop');
      retry?.click();
      retry?.click();
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline && document.querySelector('[data-task-activity-kind="running"]')) await new Promise((resolve) => setTimeout(resolve, 50));
      if (document.querySelector('[data-task-activity-kind="running"]')) throw new Error('Cancelled recovered task remained in progress after its public terminal Event');
      await h.waitText('STOPPED', 5000);
      if ((document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]')?.textContent ?? '').includes('Waiting for the Control Plane to confirm')) throw new Error('Terminal Stop outcome retained a stale waiting notice');
      if (location.href !== ${JSON.stringify(routeBeforeStop)}) throw new Error('Global Stop unexpectedly navigated away from the current task: ' + location.href);
      return true;
    `);
    if (state.recoveredStopProjectGetRequests.length !== stopProjectChecksBefore + 2 || state.recoveredRunGetRequests.length !== stopRunChecksBefore + 2 || state.recoveredSessionGetRequests.length !== stopSessionChecksBefore + 2 || state.recoveredCancelRequests.length !== stopCancelsBefore + 2) throw new Error(`Global Stop retry did not issue one fresh authoritative verification and one deduplicated cancel: ${JSON.stringify({ project: state.recoveredStopProjectGetRequests.length - stopProjectChecksBefore, run: state.recoveredRunGetRequests.length - stopRunChecksBefore, session: state.recoveredSessionGetRequests.length - stopSessionChecksBefore, cancel: state.recoveredCancelRequests.length - stopCancelsBefore })}`);
    if (state.recoveredCancelRequests.at(-1)?.body?.cancelledBy !== 'desktop:user') throw new Error('Global Stop did not preserve the explicit Desktop user actor.');
    const executeRequestsAfterStop = state.requestLog.filter((entry) => entry.method === 'POST' && entry.pathname.endsWith('/execute')).length;
    if (executeRequestsAfterStop !== executeRequestsBefore || state.cancelRequests !== cancelRequestsBefore + 2) throw new Error('Global Stop executed a Run or did not issue exactly one cancel per explicit attempt.');
    state.activeTaskSnapshotFlowConfirmationListRequests = state.confirmationListRequests - confirmationRequestsBefore;
  });

  if (soakDurationMs > 0) {
    await runLongRunningWatcherSoak({ call, cdp, electronPid });
  }
}

const soakBudgets = {
  // Windows aggregate working set double-counts shared Chromium pages and is
  // intentionally wider than the cold/restore gate. A fully loaded 16-Session
  // resilience run gets 10 MB more observation room than the 8-Session gate;
  // private bytes, Renderer heap, peak growth, and retained growth stay strict.
  workingSetMb: soakRunCount > 8 ? 580 : 570,
  workingSetP95Mb: soakRunCount > 8 ? 575 : 565,
  privateMemoryMb: 250,
  rendererJsHeapMb: 64,
  workingSetGrowthMb: 48,
  privateMemoryGrowthMb: 48,
  rendererHeapGrowthMb: 8,
  finalWorkingSetGrowthMb: 24,
  finalPrivateMemoryGrowthMb: 24,
  finalRendererHeapGrowthMb: 4,
  cdpP95Ms: 750,
  requestsPerRun: Math.max(16, Math.ceil(soakDurationMs / 5_000) + (soakOutageWindows.length * 6)),
  sseRunCount: 2,
  maxConcurrentReplays: 2,
};

const percentileMetric = (values, fraction) => {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * fraction))] ?? 0;
};

async function writeLongRunningWatcherSoakReport({ baseline, samples, responsivenessMs, hiddenSampleCount, mutationRequests }) {
  const final = samples.at(-1) ?? baseline;
  const maxima = {
    workingSetMb: Math.max(baseline.workingSetMb ?? 0, ...samples.map((sample) => sample.workingSetMb ?? 0)),
    privateMemoryMb: Math.max(baseline.privateMemoryMb ?? 0, ...samples.map((sample) => sample.privateMemoryMb ?? 0)),
    rendererJsHeapMb: Math.max(baseline.rendererJsHeapMb ?? 0, ...samples.map((sample) => sample.rendererJsHeapMb ?? 0)),
  };
  const growth = {
    workingSetMb: roundMetric(maxima.workingSetMb - (baseline.workingSetMb ?? 0)),
    privateMemoryMb: roundMetric(maxima.privateMemoryMb - (baseline.privateMemoryMb ?? 0)),
    rendererJsHeapMb: roundMetric(maxima.rendererJsHeapMb - (baseline.rendererJsHeapMb ?? 0)),
  };
  const finalGrowth = {
    workingSetMb: roundMetric((final.workingSetMb ?? 0) - (baseline.workingSetMb ?? 0)),
    privateMemoryMb: roundMetric((final.privateMemoryMb ?? 0) - (baseline.privateMemoryMb ?? 0)),
    rendererJsHeapMb: roundMetric((final.rendererJsHeapMb ?? 0) - (baseline.rendererJsHeapMb ?? 0)),
  };
  const workingSetP95Mb = roundMetric(percentileMetric(samples.map((sample) => sample.workingSetMb ?? 0), 0.95));
  const requestCounts = Array.from({ length: soakRunCount }, (_, runIndex) => state.soakEventRequests.filter((request) => request.runIndex === runIndex).length);
  const streamCounts = Array.from({ length: soakRunCount }, (_, runIndex) => state.soakEventRequests.filter((request) => request.runIndex === runIndex && request.kind === 'stream').length);
  const progressCounts = [...state.soakRuns.values()].map((run) => run.events.filter((event) => event.type === 'run.progress').length);
  const expectedProgress = [...state.soakRuns.values()].map((run) => Math.floor(Math.max(0, soakDurationMs - 1) / run.intervalMs));
  const failedRunCountsByOutage = state.soakFailedRunIndexesByOutage.map((runIndexes) => runIndexes.size);
  const recoveredRunCountsByOutage = state.soakRecoveredRunIndexesByOutage.map((runIndexes) => runIndexes.size);
  const cdpP95Ms = roundMetric(percentileMetric(responsivenessMs, 0.95));
  const failures = [];
  if (maxima.workingSetMb > soakBudgets.workingSetMb) failures.push(`workingSetMb=${maxima.workingSetMb}`);
  if (workingSetP95Mb > soakBudgets.workingSetP95Mb) failures.push(`workingSetP95Mb=${workingSetP95Mb}`);
  if (maxima.privateMemoryMb > soakBudgets.privateMemoryMb) failures.push(`privateMemoryMb=${maxima.privateMemoryMb}`);
  if (maxima.rendererJsHeapMb > soakBudgets.rendererJsHeapMb) failures.push(`rendererJsHeapMb=${maxima.rendererJsHeapMb}`);
  if (growth.workingSetMb > soakBudgets.workingSetGrowthMb) failures.push(`workingSetGrowthMb=${growth.workingSetMb}`);
  if (growth.privateMemoryMb > soakBudgets.privateMemoryGrowthMb) failures.push(`privateMemoryGrowthMb=${growth.privateMemoryMb}`);
  if (growth.rendererJsHeapMb > soakBudgets.rendererHeapGrowthMb) failures.push(`rendererHeapGrowthMb=${growth.rendererJsHeapMb}`);
  if (finalGrowth.workingSetMb > soakBudgets.finalWorkingSetGrowthMb) failures.push(`finalWorkingSetGrowthMb=${finalGrowth.workingSetMb}`);
  if (finalGrowth.privateMemoryMb > soakBudgets.finalPrivateMemoryGrowthMb) failures.push(`finalPrivateMemoryGrowthMb=${finalGrowth.privateMemoryMb}`);
  if (finalGrowth.rendererJsHeapMb > soakBudgets.finalRendererHeapGrowthMb) failures.push(`finalRendererHeapGrowthMb=${finalGrowth.rendererJsHeapMb}`);
  if (cdpP95Ms > soakBudgets.cdpP95Ms) failures.push(`cdpP95Ms=${cdpP95Ms}`);
  if (requestCounts.some((count) => count > soakBudgets.requestsPerRun)) failures.push(`requestsPerRun=${Math.max(...requestCounts)}`);
  if (streamCounts.filter((count) => count > 0).length > soakBudgets.sseRunCount) failures.push(`sseRunCount=${streamCounts.filter((count) => count > 0).length}`);
  if (state.soakReplayMaxActive > soakBudgets.maxConcurrentReplays) failures.push(`maxConcurrentReplays=${state.soakReplayMaxActive}`);
  state.soakOutageFailuresByIndex.forEach((failureCount, outageIndex) => {
    const disconnectedStreams = state.soakOutageStreamDisconnectsByIndex[outageIndex] ?? 0;
    const minimumFailedRuns = soakRunCount - disconnectedStreams;
    if (failureCount < minimumFailedRuns || failedRunCountsByOutage[outageIndex] < minimumFailedRuns) {
      failures.push(`outage${outageIndex + 1}FailedRuns=${failedRunCountsByOutage[outageIndex]}/${minimumFailedRuns}`);
    }
  });
  if (state.soakOutageStreamDisconnects !== soakBudgets.sseRunCount) failures.push(`outageStreamDisconnects=${state.soakOutageStreamDisconnects}`);
  recoveredRunCountsByOutage.forEach((count, outageIndex) => {
    if (count !== soakRunCount) failures.push(`outage${outageIndex + 1}RecoveredRuns=${count}/${soakRunCount}`);
  });
  if (progressCounts.some((count, index) => count < Math.floor(expectedProgress[index] * 0.7))) failures.push('publicProgressDelivery<70%');
  if ([...state.soakRuns.values()].some((run) => !run.completed)) failures.push('terminalRunsIncomplete');
  if (mutationRequests.execute !== 0 || mutationRequests.cancel !== 0) failures.push(`mutationRequests=${JSON.stringify(mutationRequests)}`);
  const report = {
    schemaVersion: 2,
    measuredAt: new Date().toISOString(),
    platform: process.platform,
    architecture: process.arch,
    durationMs: soakDurationMs,
    runCount: soakRunCount,
    eventIntervalsMs: soakEventIntervalsMs,
    budgets: soakBudgets,
    baseline,
    samples,
    final,
    maxima,
    workingSetP95Mb,
    growth,
    finalGrowth,
    cdpResponsivenessMs: { p50: roundMetric(percentileMetric(responsivenessMs, 0.5)), p95: cdpP95Ms, max: roundMetric(Math.max(...responsivenessMs)) },
    rendererVisibility: { hiddenSampleCount, totalSamples: responsivenessMs.length },
    eventDelivery: { progressCounts, expectedProgress },
    requestFanout: { requestCounts, streamCounts, maxPerRun: Math.max(...requestCounts) },
    reconnectStorm: {
      outages: soakOutageWindows.map((window, outageIndex) => ({
        startsAtMs: window.startsAtMs,
        durationMs: window.durationMs,
        failedReplayCount: state.soakOutageFailuresByIndex[outageIndex],
        failedRunCount: failedRunCountsByOutage[outageIndex],
        disconnectedStreamCount: state.soakOutageStreamDisconnectsByIndex[outageIndex],
        recoveredRunCount: recoveredRunCountsByOutage[outageIndex],
      })),
      failedReplayCount: state.soakOutageFailures,
      disconnectedStreamCount: state.soakOutageStreamDisconnects,
      maxConcurrentReplays: state.soakReplayMaxActive,
      everyOutageRecovered: recoveredRunCountsByOutage.every((count) => count === soakRunCount),
    },
    mutationRequests,
    terminalRunCount: [...state.soakRuns.values()].filter((run) => run.completed).length,
    passed: failures.length === 0,
  };
  const reportDir = path.join(root, '.local', 'desktop-long-running-soak-artifacts');
  const serialized = JSON.stringify(report);
  for (const forbidden of [projectId, sessionId, runId, changedPath, harnessBearerToken, 'Long-running task']) {
    if (serialized.includes(forbidden)) throw new Error(`Long-running watcher soak report leaked task data: ${forbidden}`);
  }
  await mkdir(reportDir, { recursive: true });
  await writeFile(path.join(reportDir, 'latest.json'), `${JSON.stringify(report, null, 2)}\n`);
  if (failures.length > 0) throw new Error(`Long-running watcher soak budget exceeded: ${failures.join(', ')}`);
  console.log(`[harness:long-running-soak] ${JSON.stringify({ durationMs: soakDurationMs, runCount: soakRunCount, maxima, workingSetP95Mb, growth, finalGrowth, cdpP95Ms, maxRequestsPerRun: Math.max(...requestCounts), reconnectStorm: report.reconnectStorm })}`);
}

async function runLongRunningWatcherSoak({ call, cdp, electronPid }) {
  await runUserFlowStep(['FE-PERF-08', 'FE-SES-15'], 'Keep higher-cardinality Sessions responsive across sustained public updates', async () => {
    const baseSession = state.sessions.find((session) => session.projectId === projectId && !session.sessionId.startsWith('desktop_session_harness_soak_')) ?? sessionView();
    await call(`
      document.querySelector('[role="dialog"] button[aria-label="Close"]')?.click();
      location.hash = ${JSON.stringify(`#/workbench/${projectId}/session/${baseSession.sessionId}`)};
      await h.waitSelector('textarea', 12000);
      return true;
    `);
    const foregroundHref = await call('return location.href;');
    const baseline = await runWatchResourceSample(cdp, electronPid);
    const executeRequestsBeforeSoak = state.executeRequests;
    const cancelRequestsBeforeSoak = state.cancelRequests;
    initializeSoakRuns();
    state.soakEventRequests = [];
    state.sessions = [
      ...state.sessions.filter((session) => !session.sessionId.startsWith('desktop_session_harness_soak_')),
      ...Array.from({ length: soakRunCount }, (_, index) => soakSessionView(index)),
    ];
    await call(`
      await h.clickSelector('button[title="Refresh workbench"]');
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        const working = document.querySelectorAll('button[data-session-id^="desktop_session_harness_soak_"][data-session-status-label="Working"]').length;
        if (working === ${soakRunCount}) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const working = document.querySelectorAll('button[data-session-id^="desktop_session_harness_soak_"][data-session-status-label="Working"]').length;
      if (working !== ${soakRunCount}) throw new Error('Not every long-running Session entered Working: ' + working);
      if (location.href !== ${JSON.stringify(foregroundHref)}) throw new Error('Adding long-running Sessions stole the foreground route: ' + location.href);
      return true;
    `);
    const watcherDeadline = Date.now() + 20_000;
    while (Date.now() < watcherDeadline && new Set(state.soakEventRequests.map((request) => request.runIndex)).size < soakRunCount) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (new Set(state.soakEventRequests.map((request) => request.runIndex)).size !== soakRunCount) {
      throw new Error(`Not every long-running Run opened an ordered reader: ${JSON.stringify(state.soakEventRequests)}`);
    }
    await captureHarnessArtifact(cdp, 'fe-perf-08-long-running-sessions-active', 'button[data-session-id^="desktop_session_harness_soak_"][data-session-status-label="Working"]');

    const samples = [];
    const responsivenessMs = [];
    let hiddenSampleCount = 0;
    const sampleIntervalMs = Math.min(15_000, Math.max(2_000, Math.floor(soakDurationMs / 6)));
    const terminalDeadline = Date.now() + soakDurationMs + 30_000;
    let nextSampleAt = Date.now() + sampleIntervalMs;
    while (Date.now() < terminalDeadline && [...state.soakRuns.values()].some((run) => !run.completed)) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(500, Math.max(1, nextSampleAt - Date.now()))));
      if (Date.now() < nextSampleAt) continue;
      const responsivenessStartedAt = performance.now();
      const rendererState = await cdp.eval('({ visible: document.visibilityState === "visible", composerAvailable: Boolean(document.querySelector("textarea")) })');
      responsivenessMs.push(performance.now() - responsivenessStartedAt);
      if (!rendererState?.composerAvailable) throw new Error('The production renderer lost the foreground Composer during the soak sample.');
      if (!rendererState.visible) hiddenSampleCount += 1;
      samples.push(await runWatchResourceSample(cdp, electronPid));
      await call(`if (location.href !== ${JSON.stringify(foregroundHref)}) throw new Error('A background update stole the foreground route: ' + location.href); return true;`);
      nextSampleAt += sampleIntervalMs;
    }
    if ([...state.soakRuns.values()].some((run) => !run.completed)) {
      const nowMs = Date.now();
      const incomplete = [...state.soakRuns.values()].filter((run) => !run.completed).map((run) => {
        const requests = state.soakEventRequests.filter((request) => request.runIndex === run.index);
        const last = requests.at(-1);
        return {
          runIndex: run.index,
          requestCount: requests.length,
          lastKind: last?.kind,
          lastAfterSequence: last?.afterSequence,
          lastRequestAgeMs: last ? nowMs - last.at : undefined,
        };
      });
      throw new Error(`Long-running Sessions did not all reach a public terminal event: ${JSON.stringify(incomplete)}`);
    }
    const finalResponsivenessStartedAt = performance.now();
    const finalRendererState = await cdp.eval('({ visible: document.visibilityState === "visible", composerAvailable: Boolean(document.querySelector("textarea")) })');
    responsivenessMs.push(performance.now() - finalResponsivenessStartedAt);
    if (!finalRendererState?.composerAvailable) throw new Error('The production renderer lost the foreground Composer after terminal convergence.');
    if (!finalRendererState.visible) hiddenSampleCount += 1;
    samples.push(await runWatchResourceSample(cdp, electronPid));
    await call(`
      const deadline = Date.now() + 15000;
      let done = 0;
      while (Date.now() < deadline) {
        done = document.querySelectorAll('button[data-session-id^="desktop_session_harness_soak_"][data-session-status-label="Done"]').length;
        if (done === ${soakRunCount}) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (done !== ${soakRunCount}) throw new Error('Not every long-running Session converged to Done: ' + done);
      if (location.href !== ${JSON.stringify(foregroundHref)}) throw new Error('Terminal convergence stole the foreground route: ' + location.href);
      const taskActivity = document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]');
      if (taskActivity) taskActivity.scrollTop = 0;
      await new Promise((resolve) => requestAnimationFrame(() => resolve()));
      return true;
    `);
    await captureHarnessArtifact(cdp, 'fe-perf-08-long-running-sessions-complete', 'button[data-session-id^="desktop_session_harness_soak_"][data-session-status-label="Done"]');
    const mutationRequests = {
      execute: state.executeRequests - executeRequestsBeforeSoak,
      cancel: state.cancelRequests - cancelRequestsBeforeSoak,
    };
    await writeLongRunningWatcherSoakReport({ baseline, samples, responsivenessMs, hiddenSampleCount, mutationRequests });
  });
}

const runWatchPerformanceBudgets = {
  secondWatcherWorkingSetMb: 32,
  secondWatcherPrivateMemoryMb: 24,
  secondWatcherRendererHeapMb: 2,
  steadyWorkingSetGrowthMb: 12,
  steadyPrivateMemoryGrowthMb: 12,
  steadyRendererHeapGrowthMb: 4,
};

const roundMetric = (value) => Number(value.toFixed(1));

async function electronProcessMemory(rootPid) {
  if (process.platform !== 'win32') return undefined;
  const command = [
    '$items = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,WorkingSetSize,PrivatePageCount',
    '$items | ConvertTo-Json -Compress',
  ].join('; ');
  const output = await new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-Command', command], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? resolve(stdout) : reject(new Error(`Unable to read Electron process memory: ${stderr.trim()}`)));
  });
  const parsed = JSON.parse(output);
  const all = Array.isArray(parsed) ? parsed : [parsed];
  const included = new Set([rootPid]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of all) {
      if (included.has(Number(item.ParentProcessId)) && !included.has(Number(item.ProcessId))) {
        included.add(Number(item.ProcessId));
        changed = true;
      }
    }
  }
  const tree = all.filter((item) => included.has(Number(item.ProcessId)));
  return {
    processCount: tree.length,
    workingSetMb: roundMetric(tree.reduce((total, item) => total + Number(item.WorkingSetSize ?? 0), 0) / 1024 / 1024),
    privateMemoryMb: roundMetric(tree.reduce((total, item) => total + Number(item.PrivatePageCount ?? 0), 0) / 1024 / 1024),
  };
}

async function rendererHeapMb(cdp) {
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('Performance.enable');
  const response = await cdp.send('Performance.getMetrics');
  const metrics = new Map(response.metrics.map((metric) => [metric.name, metric.value]));
  return roundMetric(Number(metrics.get('JSHeapUsedSize') ?? 0) / 1024 / 1024);
}

async function runWatchResourceSample(cdp, rootPid) {
  const heap = await rendererHeapMb(cdp);
  await new Promise((resolve) => setTimeout(resolve, 250));
  const processMemory = await electronProcessMemory(rootPid);
  return {
    ...(processMemory ?? { processCount: null, workingSetMb: null, privateMemoryMb: null }),
    rendererJsHeapMb: heap,
  };
}

const metricDelta = (later, earlier, key) => (
  typeof later[key] === 'number' && typeof earlier[key] === 'number'
    ? roundMetric(later[key] - earlier[key])
    : null
);

async function writeRunWatchPerformanceReport(samples) {
  const secondWatcherDelta = {
    workingSetMb: metricDelta(samples.concurrent, samples.baseline, 'workingSetMb'),
    privateMemoryMb: metricDelta(samples.concurrent, samples.baseline, 'privateMemoryMb'),
    rendererJsHeapMb: metricDelta(samples.concurrent, samples.baseline, 'rendererJsHeapMb'),
  };
  const steadyGrowth = {
    workingSetMb: metricDelta(samples.steady, samples.concurrent, 'workingSetMb'),
    privateMemoryMb: metricDelta(samples.steady, samples.concurrent, 'privateMemoryMb'),
    rendererJsHeapMb: metricDelta(samples.steady, samples.concurrent, 'rendererJsHeapMb'),
  };
  const comparisons = [
    ['secondWatcherWorkingSetMb', secondWatcherDelta.workingSetMb],
    ['secondWatcherPrivateMemoryMb', secondWatcherDelta.privateMemoryMb],
    ['secondWatcherRendererHeapMb', secondWatcherDelta.rendererJsHeapMb],
    ['steadyWorkingSetGrowthMb', steadyGrowth.workingSetMb],
    ['steadyPrivateMemoryGrowthMb', steadyGrowth.privateMemoryMb],
    ['steadyRendererHeapGrowthMb', steadyGrowth.rendererJsHeapMb],
  ];
  const failures = comparisons.filter(([budgetName, value]) => (
    typeof value === 'number' && value > runWatchPerformanceBudgets[budgetName]
  ));
  const report = {
    schemaVersion: 1,
    measuredAt: new Date().toISOString(),
    platform: process.platform,
    architecture: process.arch,
    watcherCounts: { baseline: 1, concurrent: 2 },
    steadyWindowMs: 8_000,
    budgets: runWatchPerformanceBudgets,
    samples,
    secondWatcherDelta,
    steadyGrowth,
    passed: failures.length === 0,
  };
  const reportDir = path.join(root, '.local', 'desktop-run-watch-performance-artifacts');
  const serialized = JSON.stringify(report);
  for (const forbidden of [projectId, sessionId, runId, backgroundSessionId, backgroundRunId, crossProjectId, crossProjectSessionId, crossProjectRunId, changedPath, harnessBearerToken, 'Review @src/middleware/auth.ts']) {
    if (serialized.includes(forbidden)) throw new Error(`Run watcher performance report leaked task data: ${forbidden}`);
  }
  await mkdir(reportDir, { recursive: true });
  await writeFile(path.join(reportDir, 'latest.json'), `${JSON.stringify(report, null, 2)}\n`);
  if (failures.length > 0) {
    throw new Error(`Run watcher performance budget exceeded: ${failures.map(([name, value]) => `${name}=${value} budget=${runWatchPerformanceBudgets[name]}`).join(', ')}`);
  }
  console.log(`[harness:run-watch-performance] ${JSON.stringify({ secondWatcherDelta, steadyGrowth })}`);
}

async function main() {
  await assertDebugPortAvailable(debugPort);
  const server = await createMockControlPlane();
  const userDataDir = await mkdtemp(path.join(tmpdir(), 'waggle-desktop-harness-'));
  const configHome = await mkdtemp(path.join(tmpdir(), 'waggle-desktop-config-'));
  const dataHome = await mkdtemp(path.join(tmpdir(), 'waggle-desktop-data-'));
  await writeServerProfile(userDataDir, baseUrl);
  await writeHarnessWaggleModelConfig(configHome, dataHome);
  let electron;
  let cdp;
  let electronDiagnostics = '';

  try {
    console.log(`[harness] mock Control Plane: ${baseUrl}`);
    if (!process.env.npm_execpath) throw new Error('npm_execpath is required to run the harness build step. Run this script through npm.');
    await run(process.execPath, [process.env.npm_execpath, 'run', 'build'], {
      env: { ...process.env, VITE_WAGGLE_CONTROL_PLANE_URL: baseUrl, WAGGLE_DESKTOP_CONFIG_HOME: configHome, WAGGLE_DESKTOP_DATA_HOME: dataHome },
    });

    electron = spawn(electronPath, [
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      path.join(root, 'dist-electron/main/index.js'),
    ], {
      cwd: root,
      env: { ...process.env, VITE_WAGGLE_CONTROL_PLANE_URL: baseUrl, WAGGLE_DESKTOP_CONFIG_HOME: configHome, WAGGLE_DESKTOP_DATA_HOME: dataHome },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    electron.stdout.on('data', (chunk) => {
      electronDiagnostics += chunk.toString();
      process.stdout.write(`[electron] ${chunk}`);
    });
    electron.stderr.on('data', (chunk) => {
      electronDiagnostics += chunk.toString();
      process.stderr.write(`[electron] ${chunk}`);
    });

    const targets = await waitForJson(`http://127.0.0.1:${debugPort}/json/list`);
    const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl) ?? targets.find((target) => target.webSocketDebuggerUrl);
    if (!page) throw new Error('No debuggable Electron page target found.');

    cdp = await CdpClient.connect(page.webSocketDebuggerUrl);
    await driveHarness(cdp, configHome, dataHome, userDataDir, electron.pid);

    if (!state.decisions.some((decision) => decision.decision === 'approve')) {
      throw new Error('Approval flow did not reach mock Control Plane.');
    }
    if (state.decisionAttempts !== 2 || state.decisions.length !== 1) {
      throw new Error(`Expected one deduplicated failed attempt followed by one successful retry. attempts=${state.decisionAttempts} decisions=${state.decisions.length}`);
    }
    const successfulRunRequests = state.sessionRunRequests.filter((request) => request?.input?.task !== 'Trigger a transparent run setup failure' && request?.input?.task !== retryableTask && request?.input?.task !== staleModelTask);
    if (successfulRunRequests.length !== 1 || state.projectRunRequests.length !== 0) {
      throw new Error(`Expected one successful session-scoped run plus idempotent failure retries and no project-scoped runs. successfulSessionRuns=${successfulRunRequests.length} failedSessionRuns=${state.failedSessionRunRequests} projectRuns=${state.projectRunRequests.length}`);
    }
    if (!state.eventRequests.some((entry) => String(entry.pathname).includes('events:stream') || String(entry.pathname).includes('events/stream'))) {
      throw new Error(`Expected Desktop to consume the public RunEvent stream. eventRequests=${JSON.stringify(state.eventRequests)}`);
    }
    if (!state.eventRequests.some((entry) => entry.pathname === `/waggle/v1/runs/${runId}/events`)) {
      throw new Error(`Expected Desktop to recover the interrupted SSE stream through ordered event polling. eventRequests=${JSON.stringify(state.eventRequests)}`);
    }
    if (state.eventReplayAttempts < 2) throw new Error(`Expected a failed replay followed by a successful retry. attempts=${state.eventReplayAttempts}`);
    if (!state.toolPublicViewRequests.includes('tool_harness_denied')) throw new Error(`Expected Desktop to hydrate tool details from ToolCallPublicView instead of raw list records. requests=${JSON.stringify(state.toolPublicViewRequests)}`);
    const modelRequest = successfulRunRequests[0]?.modelRequest;
    const runRequest = successfulRunRequests[0];
    if (runRequest?.input?.fileReferences?.[0] !== changedPath) {
      throw new Error(`Expected governed input.fileReferences to contain ${changedPath}. request=${JSON.stringify(runRequest).slice(0, 1200)}`);
    }
    if (state.diffSummaryRequests < 1
      || !state.diffFileRequests.includes(`/waggle/v1/runs/${runId}/diffs/${diffId}/files/${encodeURIComponent(changedPath)}`)) {
      throw new Error(`Expected Desktop to fetch governed diff summary and file content. summary=${state.diffSummaryRequests} files=${JSON.stringify(state.diffFileRequests)}`);
    }
    const uniqueDiffFileRequests = new Set(state.diffFileRequests);
    if (uniqueDiffFileRequests.size > 2) throw new Error(`Expected lazy per-selection diff loading, not an eager 100-file fanout. unique=${uniqueDiffFileRequests.size} requests=${state.diffFileRequests.length}`);
    // Keep the replay budget independent from the separately bounded task-activity
    // route/reload flow and retry flow so either feature can expose its own fanout.
    // One event-driven refresh can settle after its initiating render while the
    // next user-flow label is already active. Keep that sequential request in
    // the aggregate budget; same-Run concurrency is guarded independently by
    // the deterministic store test and the flow-specific fanout assertions.
    const confirmationRefreshBudget = 21 + state.rendererReloads;
    const baselineConfirmationListRequests = state.confirmationListRequests
      - state.retryConfirmationListRequests
      - state.outputLimitRecoveryConfirmationListRequests
      - state.modelPolicyRecoveryConfirmationListRequests
      - state.attentionFlowConfirmationListRequests
      - state.notificationFlowConfirmationListRequests
      - state.crossProjectFlowConfirmationListRequests
      - state.activeTaskSnapshotFlowConfirmationListRequests
      - state.sessionPreferenceConfirmationListRequests
      - state.sessionDraftConfirmationListRequests
      - state.capabilityRefreshConfirmationListRequests
      - state.rightContextConfirmationListRequests;
    if (baselineConfirmationListRequests > confirmationRefreshBudget) throw new Error(`Expected replay-safe confirmation refresh coalescing. baselineRequests=${baselineConfirmationListRequests} retryRequests=${state.retryConfirmationListRequests} reloads=${state.rendererReloads} budget=${confirmationRefreshBudget} flows=${JSON.stringify(Object.fromEntries(state.confirmationListRequestFlows))}`);
    if (runRequest?.contextPatch?.fileReferences?.[0]?.path !== changedPath || runRequest.contextPatch.fileReferences[0].source !== 'waggle_desktop_project_files') {
      throw new Error(`Expected structured governed contextPatch file reference. request=${JSON.stringify(runRequest).slice(0, 1200)}`);
    }
    if (modelRequest !== undefined) {
      throw new Error(`Expected a fresh live Desktop to omit modelRequest and use the Control Plane default. modelRequest=${JSON.stringify(modelRequest)}`);
    }
    if (JSON.stringify(runRequest).includes('harness-zai-secret')) {
      throw new Error('The unselected device-model credential leaked into the server-default Run request.');
    }
    const configText = await readFile(path.join(configHome, 'waggle', 'config.json'), 'utf8');
    if (configText.includes('harness-zai-secret')) {
      throw new Error('Raw model API key leaked into Waggle config file.');
    }
    if (!configText.includes('{waggle_auth:zai}')) {
      throw new Error('Waggle config did not keep waggle_auth credential reference.');
    }
    if (state.modelCatalogRequests < 1 || state.modelConnectionRequests < 1) {
      throw new Error(`Expected Desktop to load model Catalog and Connections after live connection. catalog=${state.modelCatalogRequests} connections=${state.modelConnectionRequests}`);
    }
    const connectionCreates = state.modelConnectionMutations.filter((mutation) => mutation.method === 'POST');
    const connectionStatusChanges = state.modelConnectionMutations.filter((mutation) => mutation.method === 'PATCH');
    if (state.modelConnectionValidationFailures !== 1) {
      throw new Error(`Expected one recoverable server Connection validation failure. failures=${state.modelConnectionValidationFailures}`);
    }
    if (connectionCreates.length !== 2 || connectionStatusChanges.length !== 1) {
      throw new Error(`Expected create/edit/disable server Connection mutations. mutations=${JSON.stringify(state.modelConnectionMutations)}`);
    }
    if (connectionCreates.some((mutation) => JSON.stringify(mutation.body).includes('apiKey')) || connectionCreates[0]?.body?.credential?.type !== 'env_ref') {
      throw new Error(`Server Connection mutation leaked or did not use a credential reference. mutations=${JSON.stringify(state.modelConnectionMutations)}`);
    }
    if (!connectionCreates[1]?.body?.id || connectionStatusChanges[0]?.body?.status !== 'disabled') {
      throw new Error(`Server Connection edit/status authority was incorrect. mutations=${JSON.stringify(state.modelConnectionMutations)}`);
    }
    if (connectionCreates.some((mutation) => Object.keys(mutation.body?.models ?? {}).sort().join(',') !== 'harness-fast,harness-model')) {
      throw new Error(`Server Connection create/edit did not preserve the multi-model allowlist. mutations=${JSON.stringify(state.modelConnectionMutations)}`);
    }
    if (connectionCreates.some((mutation) => mutation.body?.scope?.type !== 'user' || mutation.body.scope.userId !== 'desktop:user')) {
      throw new Error(`Server Connection create/edit did not preserve the user scope. mutations=${JSON.stringify(state.modelConnectionMutations)}`);
    }
    if (/Electron Security Warning \(Insecure Content-Security-Policy\)|violates the following Content Security Policy directive/i.test(electronDiagnostics)) {
      throw new Error(`Electron renderer reported an insecure or violated Content Security Policy: ${electronDiagnostics.slice(-2000)}`);
    }

    console.log('[harness] desktop Agent Harness smoke test passed');
  } finally {
    cdp?.close();
    if (electron && !electron.killed) {
      electron.kill();
      await new Promise((resolve) => {
        electron.once('exit', resolve);
        setTimeout(resolve, 3000);
      });
    }
    await new Promise((resolve) => server.close(resolve));
    await rm(userDataDir, { recursive: true, force: true }).catch((error) => {
      console.warn(`[harness] unable to remove temporary userDataDir ${userDataDir}: ${error instanceof Error ? error.message : error}`);
    });
    await rm(configHome, { recursive: true, force: true }).catch((error) => {
      console.warn(`[harness] unable to remove temporary configHome ${configHome}: ${error instanceof Error ? error.message : error}`);
    });
    await rm(dataHome, { recursive: true, force: true }).catch((error) => {
      console.warn(`[harness] unable to remove temporary dataHome ${dataHome}: ${error instanceof Error ? error.message : error}`);
    });
  }
}

async function assertDebugPortAvailable(port) {
  await new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.unref();
    probe.once('error', (error) => reject(new Error(`Desktop Harness debug port ${port} is unavailable. Choose a unique WAGGLE_DESKTOP_DEBUG_PORT before starting Electron.`, { cause: error })));
    probe.listen(port, '127.0.0.1', () => probe.close(resolve));
  });
}

main().catch((error) => {
  console.error('[harness] failed:', error);
  process.exitCode = 1;
});
