import assert from 'node:assert/strict';
import type { ModelCatalog, ModelConnection } from '@crewbeelab/waggle-sdk/contracts';
import type { ClientRunEvent } from '@crewbeelab/waggle-sdk/interactive';
import { demoProviderAvailability, demoRunModelSurface, demoRunProviderSurface } from '../../../src/shared/fixtures/demo-workspace.ts';
import { evaluateConfirmationReview } from '../../../src/features/runs/confirmation-review.ts';
import { createComposerRunOptions, createRunModelRequest, resolveComposerModel } from '../../../src/features/runs/composer-run-request.ts';
import { isModelProviderInScope, mergeModelProviderSources, type ModelProviderViewModel } from '../../../src/features/models/model-provider-catalog.ts';
import { validateModelConnectionBaseURL } from '../../../src/features/models/components/ServerModelConnectionDialog.tsx';
import { createRuntimeClient, fetchSseWithDeadline, readSseChunkWithDeadline, runEventPollingDelayMs, runEventReconnectDelayMs, runEventReplayDeadlineMs, shouldLogRunEventReplayFailure, sseConnectDeadlineMs, sseSilenceDeadlineMs, waitForAbortableDelay } from '../../../src/shared/waggle/runtime-connection.ts';
import { defaultConcurrentRunEventReplayLimit, RunEventReplayCoordinator } from '../../../src/shared/waggle/run-event-replay-coordinator.ts';
import { collectDiffReferences, collectPathCandidates, extractLatestRunStatus, extractLatestRunUpdatedAt, extractPackageList, mapConfirmation, mapConfirmationToChange, mapProject, mapRunDiffFile, mapSession, mergeSessionRunState, resolveAgentPackageIdForSession, terminalSessionStatusFromRunStatus, titleFromFirstUserMessage } from '../../../src/shared/waggle/runtime-projections.ts';
import { readProjectFile } from '../helpers/project.ts';

export const verifyRuntimeControlPlaneSmoke = async () => {
  const replayCoordinator = new RunEventReplayCoordinator();
  const firstBackground = await replayCoordinator.acquire('background');
  const secondBackground = await replayCoordinator.acquire('background');
  assert.ok(firstBackground && secondBackground);
  const thirdBackground = replayCoordinator.acquire('background');
  const foreground = replayCoordinator.acquire('foreground');
  assert.deepEqual(replayCoordinator.snapshot(), {
    active: defaultConcurrentRunEventReplayLimit,
    waiting: 2,
    maxObservedActive: defaultConcurrentRunEventReplayLimit,
  });
  firstBackground();
  const foregroundRelease = await foreground;
  assert.ok(foregroundRelease, 'a queued foreground replay must run before older background recovery work');
  const queuedAbort = new AbortController();
  const abortedReplay = replayCoordinator.acquire('background', queuedAbort.signal);
  queuedAbort.abort();
  assert.equal(await abortedReplay, undefined, 'aborting a queued replay must release it without issuing network work');
  foregroundRelease();
  const thirdBackgroundRelease = await thirdBackground;
  assert.ok(thirdBackgroundRelease);
  secondBackground();
  thirdBackgroundRelease();
  assert.equal(replayCoordinator.snapshot().active, 0, 'all replay permits must be released exactly once');
  assert.deepEqual(
    Array.from({ length: 6 }, (_, index) => runEventReconnectDelayMs(index + 1, 0.5)),
    [750, 1500, 3000, 6000, 12000, 15000],
    'reconnect failures must use capped exponential backoff',
  );
  assert.equal(runEventReconnectDelayMs(1, 0), 600, 'jitter must spread the first retry below the base delay');
  assert.equal(runEventReconnectDelayMs(1, 1), 900, 'jitter must spread the first retry above the base delay');
  assert.deepEqual(
    Array.from({ length: 8 }, (_, index) => shouldLogRunEventReplayFailure(index + 1)),
    [true, false, false, false, false, true, false, false],
    'a sustained outage must keep transport state truthful without flooding the Electron console on every retry',
  );
  assert.equal(runEventPollingDelayMs(32, 5_000), 5_000, 'a bounded polling update must not trigger an immediate empty follow-up request');
  assert.equal(runEventPollingDelayMs(500, 5_000), 50, 'a full replay page must drain the next page promptly');
  const alreadyAborted = new AbortController();
  alreadyAborted.abort();
  assert.equal(await waitForAbortableDelay(60_000, alreadyAborted.signal), false, 'an aborted retry delay must resolve immediately');
  assert.equal(terminalSessionStatusFromRunStatus('succeeded'), 'done');
  assert.equal(terminalSessionStatusFromRunStatus('failed'), 'failed');
  assert.equal(terminalSessionStatusFromRunStatus('worker_scheduled'), undefined, 'non-terminal authority checks must not stop a live event stream');
  assert.equal(sseSilenceDeadlineMs, 5_000, 'a foreground SSE must periodically yield data or reconcile through replay');
  assert.equal(sseConnectDeadlineMs, 5_000, 'an SSE request waiting for response headers must not occupy a browser connection forever');
  assert.equal(runEventReplayDeadlineMs, 5_000, 'an ordered replay waiting for response headers must release its global permit');
  let silentStreamCancelled = 0;
  const silentReader = new ReadableStream<Uint8Array>({
    cancel: () => { silentStreamCancelled += 1; },
  }).getReader();
  await assert.rejects(readSseChunkWithDeadline(silentReader, 20), /reconciling through ordered replay/);
  assert.equal(silentStreamCancelled, 1, 'a silent SSE reader must be cancelled before polling takes ownership');
  const liveReader = new ReadableStream<Uint8Array>({
    start: (controller) => {
      controller.enqueue(new TextEncoder().encode('data: live\n\n'));
      controller.close();
    },
  }).getReader();
  assert.equal((await readSseChunkWithDeadline(liveReader, 100)).done, false, 'live SSE data must not wait for the reconciliation deadline');

  const originalFetchForDeadline = globalThis.fetch;
  try {
    globalThis.fetch = async (_input, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    });
    await assert.rejects(fetchSseWithDeadline('http://127.0.0.1:8787/events:stream', {}, undefined, 20), /no response for 20ms/);
  } finally {
    globalThis.fetch = originalFetchForDeadline;
  }

  const originalFetch = globalThis.fetch;
  const originalDebug = console.debug;
  let replayRequests = 0;
  const transportModes: string[] = [];
  try {
    console.debug = () => undefined;
    globalThis.fetch = async () => {
      replayRequests += 1;
      return new Response('{"error":"temporary_unavailable"}', { status: 503, headers: { 'content-type': 'application/json' } });
    };
    const controller = new AbortController();
    const client = createRuntimeClient('http://127.0.0.1:8787', '', 'polling');
    const iterator = client.streamRunWithStatus('run-reconnect-smoke', {
      signal: controller.signal,
      onTransportStatus: (status) => transportModes.push(status.mode),
    })[Symbol.asyncIterator]();
    const pending = iterator.next();
    const deadline = Date.now() + 500;
    while (!transportModes.includes('reconnecting') && Date.now() < deadline) {
      await new Promise((resolve) => globalThis.setTimeout(resolve, 5));
    }
    assert.ok(transportModes.includes('reconnecting'), 'a 503 replay failure must expose reconnecting state');
    const requestsAtAbort = replayRequests;
    const abortStartedAt = Date.now();
    controller.abort();
    assert.equal((await pending).done, true);
    assert.ok(Date.now() - abortStartedAt < 200, 'abort must interrupt the pending reconnect delay promptly');
    await new Promise((resolve) => globalThis.setTimeout(resolve, 30));
    assert.equal(replayRequests, requestsAtAbort, 'no replay request may fire after the stream is aborted');
  } finally {
    globalThis.fetch = originalFetch;
    console.debug = originalDebug;
  }

  const initialFailureModes: string[] = [];
  const requestedUrls: string[] = [];
  try {
    console.debug = () => undefined;
    globalThis.fetch = async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (requestedUrls.length === 1) return new Response('{"error":"temporary_unavailable"}', { status: 503 });
      return new Response(JSON.stringify({ events: [{
        id: 'event-recovered', runId: 'run-initial-recovery', sequence: 1, type: 'run.succeeded',
        timestamp: '2026-07-22T00:00:00.000Z', visibility: 'product', payload: {},
      }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const client = createRuntimeClient('http://127.0.0.1:8787', '', 'auto');
    const recoveredEvents: ClientRunEvent[] = [];
    for await (const recoveredEvent of client.streamRunWithStatus('run-initial-recovery', {
      onTransportStatus: (status) => initialFailureModes.push(status.mode),
    })) recoveredEvents.push(recoveredEvent);
    assert.equal(recoveredEvents.length, 1);
    assert.deepEqual(initialFailureModes, ['connecting', 'polling', 'polling']);
    assert.equal(requestedUrls.length, 2, 'an initial replay failure must recover through one ordered replay without opening an SSE request');
    assert.ok(requestedUrls.every((url) => !url.includes('/stream') && !url.includes('events:stream')));
  } finally {
    globalThis.fetch = originalFetch;
    console.debug = originalDebug;
  }

  assert.equal(validateModelConnectionBaseURL('https://api.example.test/v1'), undefined);
  assert.equal(validateModelConnectionBaseURL('http://127.0.0.1:11434/v1'), undefined);
  assert.match(validateModelConnectionBaseURL('http://remote.example.test/v1') ?? '', /HTTPS/);
  assert.match(validateModelConnectionBaseURL('https://api.example.test/v1?token=unsafe') ?? '', /query parameters/);
  assert.match(validateModelConnectionBaseURL('http://169.254.169.254/latest/meta-data') ?? '', /HTTPS|Metadata/);
  assert.equal(demoProviderAvailability[0]?.scope.type, 'project');
  assert.ok(demoProviderAvailability[0]?.allowedCapabilities?.includes('workspace.patch'));
  assert.equal(demoRunProviderSurface.runId, 'run_8A9B1');
  assert.equal(demoRunProviderSurface.tools.find((tool) => tool.toolName === 'workspace.patch')?.defaultDecision, 'ask');
  assert.equal(demoRunProviderSurface.tools.find((tool) => tool.toolName === 'workspace.patch')?.confirmationOwner, 'waggle');
  assert.ok(demoRunProviderSurface.explain.some((item) => item.code === 'provider_availability_is_candidate_only'));
  assert.equal(demoRunModelSurface.runId, 'run_8A9B1');
  assert.equal(demoRunModelSurface.credentialSource, 'none');
  assert.ok(demoRunModelSurface.explain.some((item) => item.message.includes('no raw model credential')));

  const modelCatalog = {
    version: 'sha256:catalog-smoke',
    generatedAt: '2026-07-21T00:00:00.000Z',
    source: { id: 'pi-model-registry', version: '1.0.0' },
    providers: [{
      id: 'acme',
      displayName: 'Acme catalog',
      kind: 'openai-responses',
      credentialEnvKeys: ['ACME_API_KEY'],
      models: { 'acme-code': { name: 'Acme Code', supportsReasoning: true, supportsToolCalling: true } },
    }],
  } satisfies ModelCatalog;
  const modelConnections = [
    {
      id: 'acme-team', displayName: 'Acme Team', providerId: 'acme', providerKind: 'openai-responses',
      scope: { type: 'system' }, models: { 'acme-code': { name: 'Acme Code' } }, defaultModelId: 'acme-code',
      credential: { type: 'env_ref', envKey: 'ACME_TEAM_KEY' }, status: 'active', source: 'catalog',
      catalogVersion: modelCatalog.version, createdAt: '2026-07-21T00:00:00.000Z', updatedAt: '2026-07-21T00:00:00.000Z',
    },
    {
      id: 'acme-gateway', displayName: 'Acme Gateway', providerId: 'acme', providerKind: 'openai-chat-completions',
      scope: { type: 'system' }, baseURL: 'https://gateway.example.test/v1', models: { 'acme-code': { name: 'Acme Code Gateway' } },
      credential: { type: 'secret_ref', secretRef: 'secret/acme' }, status: 'disabled', source: 'custom',
      createdAt: '2026-07-21T00:00:00.000Z', updatedAt: '2026-07-21T00:00:00.000Z',
    },
  ] satisfies ModelConnection[];
  const deviceProvider: ModelProviderViewModel = {
    id: 'device-acme', providerId: 'acme', name: 'Acme on this device', kind: 'openai', runtimeKind: 'openai-responses',
    source: 'device', status: 'connected', credentialSource: 'env', credentialEnvKey: 'ACME_DEVICE_KEY',
    models: [{ providerId: 'acme', modelId: 'acme-code', displayName: 'Acme Code' }],
  };
  const mergedModels = mergeModelProviderSources([deviceProvider], modelCatalog, modelConnections);
  assert.deepEqual(mergedModels.map((provider) => provider.id), [
    'control-plane-default', 'device-acme', 'connection:acme-team', 'connection:acme-gateway', 'catalog:acme',
  ]);
  assert.equal(mergedModels.filter((provider) => provider.providerId === 'acme').length, 4, 'same-provider device, connections, and catalog rows must remain distinct');
  assert.equal(mergedModels.find((provider) => provider.id === 'catalog:acme')?.models[0]?.disabled, true);
  assert.equal(mergedModels.find((provider) => provider.id === 'connection:acme-gateway')?.status, 'disabled');
  const userScopedProvider: ModelProviderViewModel = {
    ...deviceProvider,
    id: 'connection:user-acme',
    source: 'server-connection',
    scope: { type: 'user', userId: 'desktop:user' },
  };
  assert.equal(isModelProviderInScope(userScopedProvider, 'project-a', 'desktop:user'), true);
  assert.equal(isModelProviderInScope(userScopedProvider, 'project-a', 'another-user'), false, 'another user must not select a user-scoped Connection');
  assert.equal(resolveComposerModel([userScopedProvider], { providerId: userScopedProvider.id, modelId: 'acme-code', source: 'global' }, 'project-a', 'another-user').modelNeedsConnection, true);
  assert.equal(resolveComposerModel(mergedModels, { providerId: 'catalog:acme', modelId: 'acme-code', source: 'global' }).modelNeedsConnection, true);
  assert.equal(resolveComposerModel(mergedModels, { providerId: 'connection:missing', modelId: 'acme-code', source: 'global' }).modelNeedsConnection, true);

  const defaultRunOptions = createComposerRunOptions({
    selectedAgent: {}, selectedModel: { providerId: 'control-plane-default', modelId: 'server-default', source: 'global' },
    currentProvider: mergedModels[0], reasoningEffort: 'auto', task: 'Use the server default',
  });
  assert.equal(defaultRunOptions.model, undefined, 'Control Plane default must omit modelRequest');
  const connectionProvider = mergedModels.find((provider) => provider.id === 'connection:acme-team');
  const connectionRunOptions = createComposerRunOptions({
    selectedAgent: {}, selectedModel: { providerId: 'connection:acme-team', modelId: 'acme-code', source: 'session' },
    currentProvider: connectionProvider, reasoningEffort: 'high', task: 'Use the governed connection',
  });
  const connectionRequest = createRunModelRequest({ model: connectionRunOptions.model, reasoningEffort: connectionRunOptions.reasoningEffort });
  assert.deepEqual(connectionRequest, { connectionId: 'acme-team', modelId: 'acme-code', settings: { reasoningEffort: 'high' } });
  assert.equal(connectionRequest?.providerId, undefined, 'Connection authority must not mix provider fields');
  assert.equal(connectionRequest?.credential, undefined, 'Connection authority must not mix device credentials');
  const deviceRequest = createRunModelRequest({
    model: createComposerRunOptions({
      selectedAgent: {}, selectedModel: { providerId: 'device-acme', modelId: 'acme-code', source: 'global' },
      currentProvider: deviceProvider, reasoningEffort: 'low', task: 'Use a device env ref',
    }).model,
    reasoningEffort: 'low',
    credential: { type: 'env_ref', envKey: 'ACME_DEVICE_KEY' },
  });
  assert.equal(deviceRequest?.providerKind, 'openai-responses');
  assert.deepEqual(deviceRequest?.credential, { type: 'env_ref', envKey: 'ACME_DEVICE_KEY' });

  const runtimeStore = await readProjectFile('src/shared/waggle/runtime-store.ts');
  const uiStore = await readProjectFile('src/app/state/ui-store.ts');
  const desktopApi = await readProjectFile('src/electron/shared/desktop-api.ts');
  const mainProcess = await readProjectFile('src/electron/main/index.ts');
  const preload = await readProjectFile('src/electron/preload/index.ts');
  const waggleModelConfigStore = await readProjectFile('src/electron/main/waggle-model-config-store.ts');
  const runtimeConnection = await readProjectFile('src/shared/waggle/runtime-connection.ts');
  const runtimeFixtures = await readProjectFile('src/shared/waggle/runtime-fixtures.ts');
  const runtimeModels = await readProjectFile('src/shared/waggle/runtime-models.ts');
  const runtimeProjections = await readProjectFile('src/shared/waggle/runtime-projections.ts');
  const composerRunRequest = await readProjectFile('src/features/runs/composer-run-request.ts');
  const runtimeArchitectureSource = [runtimeStore, runtimeConnection, runtimeFixtures, runtimeModels, runtimeProjections, composerRunRequest].join('\n');
  const demoWorkspace = await readProjectFile('src/shared/fixtures/demo-workspace.ts');

  assert.match(runtimeArchitectureSource, /templateId:\s*'desktop-default'/);
  assert.match(runtimeArchitectureSource, /filesystem:\s*normalizedRootPath/);
  assert.match(runtimeStore, /driver:\s*'process_local'/);
  assert.match(runtimeStore, /placement:\s*'desktop_local'/);
  assert.match(runtimeStore, /driver:\s*'managed_workspace'/);
  assert.match(runtimeStore, /placement:\s*'server_managed'/);
  assert.doesNotMatch(runtimeStore, /driver:\s*['"](?:host_local|sandbox_virtual)/);
  assert.match(runtimeStore, /localFilesystemBoundaryMessage/);
  assert.match(runtimeStore, /will not substitute a Docker container path/);
  assert.match(runtimeStore, /mount this folder into the Control Plane container/);
  assert.match(runtimeStore, /isLocalFilesystemVisibilityError/);
  assert.match(runtimeStore, /localFilesystemAccessError\(error, normalizedRootPath\)/);
  assert.match(runtimeArchitectureSource, /policy:\s*{/);
  assert.doesNotMatch(runtimeStore, /sdk\.runs\.create\(/);
  assert.match(runtimeArchitectureSource, /refreshProjectSessions/);
  assert.match(runtimeStore, /sessions: state\.sessionsProjectId === projectId \? state\.sessions : \[\]/);
  assert.match(runtimeStore, /agentPackages: state\.agentPackages/);
  assert.match(runtimeStore, /runtimeFailureRevision: state\.runtimeFailureRevision \+ 1/);
  assert.match(runtimeStore, /latest\.runId === runId/);
  assert.match(runtimeStore, /latestTime > serverTime/);
  assert.match(runtimeStore, /!sessionIdsWithRunSummary\.has\(session\.id\)/);
  assert.match(runtimeStore, /latestTime === serverTime && session\.status === 'ready'/);
  assert.doesNotMatch(runtimeStore, /sdk\.sessions\.runs/);
  assert.match(runtimeArchitectureSource, /projectsStatus/);
  assert.match(runtimeArchitectureSource, /projectsStatus: 'loading'/);
  assert.match(runtimeStore, /runtimeInitializationInFlight/);
  assert.match(runtimeStore, /if \(runtimeInitializationInFlight\) return runtimeInitializationInFlight/);
  assert.match(runtimeArchitectureSource, /projects\.projects\.length > 0 \? 'ready' : 'empty'/);
  assert.match(runtimeArchitectureSource, /createProjectSession/);
  assert.match(runtimeArchitectureSource, /updateProjectSessionTitle/);
  assert.match(runtimeArchitectureSource, /sessions\.update/);
  assert.match(runtimeArchitectureSource, /projects\.getSession\(projectId, sessionId\)/);
  assert.match(runtimeArchitectureSource, /existingMetadata/);
  assert.doesNotMatch(runtimeArchitectureSource, /projects\.getSession\(projectId, sessionId\)\.catch/);
  assert.match(runtimeArchitectureSource, /createForSession/);
  assert.match(runtimeStore, /RuntimeCreateSessionRunRequest/);
  assert.match(uiStore, /hasExplicitModelPreference\s*=\s*Boolean\(storedModelPreference\.selectedModel\)/);
  assert.match(uiStore, /selectedModel:\s*hasExplicitModelPreference[\s\S]*control-plane-default[\s\S]*server-default/,
    'a fresh live Desktop must retain the server-owned default instead of silently adopting a device model');
  assert.match(runtimeStore, /agentId: options\.agentId/);
  assert.match(runtimeStore, /archiveSession/);
  assert.doesNotMatch(runtimeStore, /closeSession/);
  assert.match(runtimeArchitectureSource, /refreshProjectFiles/);
  assert.match(runtimeArchitectureSource, /refreshProjectChanges/);
  assert.match(runtimeStore, /sdk\.runs\.diff\(runId, reference\.diffId\)/);
  assert.match(runtimeArchitectureSource, /loadProjectChangeDiff/);
  assert.match(runtimeStore, /sdk\.runs\.diffFile\(runId, diffId, path\)/);
  assert.doesNotMatch(runtimeStore, /Promise\.all\(paths\.map/);
  assert.match(runtimeStore, /diffStatus: 'loading'/);
  assert.match(runtimeStore, /upsertRuntimeChange/);
  assert.match(runtimeArchitectureSource, /decidePendingAction/);
  assert.match(runtimeConnection, /streamRunWithStatus/);
  assert.match(runtimeConnection, /report\('sse'/);
  assert.match(runtimeConnection, /report\('polling'/);
  assert.match(runtimeConnection, /report\('reconnecting'/);
  assert.match(runtimeConnection, /effectiveEventPreference === 'auto'/);
  assert.match(runtimeConnection, /options\?\.pollingIntervalMs \?\? 750/);
  assert.match(runtimeConnection, /Polling-only live updates are active\./);
  assert.equal(runtimeConnection.match(/includeDeveloperEvents: 'false'/g)?.length, 2,
    'Conversation SSE and replay must exclude developer evidence; the governed evidence surface loads it on demand');
  assert.doesNotMatch(runtimeConnection, /includeDeveloperEvents: 'true'/);
  assert.match(runtimeConnection, /eventPreferenceStorageKey = 'waggle\.desktop\.eventPreference'/);
  assert.match(runtimeStore, /setEventPreference/);
  assert.match(runtimeStore, /createRuntimeClient\(state\.server\.url, activeAuthToken, eventPreference\)/);
  assert.ok(runtimeConnection.indexOf('Restoring ordered Run history before live updates.') < runtimeConnection.indexOf('Connecting to the live SSE event stream.'));
  assert.match(runtimeConnection, /sequence !== undefined && sequence <= lastSequence/);
  assert.match(runtimeConnection, /replayed >= 500/);
  assert.doesNotMatch(runtimeConnection, /yield \{ kind: 'unknown', raw: error \}/);
  assert.match(runtimeStore, /confirmationDecisionsInFlight\[confirmationId\]/);
  assert.match(runtimeStore, /delete confirmationDecisionsInFlight\[confirmationId\]/);
  assert.match(runtimeStore, /finally/);
  assert.match(runtimeArchitectureSource, /modelRequest/);
  assert.match(runtimeArchitectureSource, /canStartRuns/);
  assert.match(runtimeArchitectureSource, /isRunnableAgentPackage/);
  assert.match(runtimeStore, /resolveAgentPackageIdForSession\(get\(\)\.agentPackages, options\?\.agentPackageId\)/);
  assert.match(runtimeArchitectureSource, /RunModelRequest/);
  assert.match(runtimeStore, /type:\s*'env_ref'/);
  assert.match(runtimeStore, /type:\s*'inline_api_key'/);
  assert.match(runtimeStore, /persist:\s*false/);
  assert.match(runtimeArchitectureSource, /waggle_desktop_config/);
  assert.match(runtimeStore, /waggleConfig\.getAuthKey/);
  assert.match(desktopApi, /waggleConfig/);
  assert.match(preload, /waggleConfig:saveModelProvider/);
  assert.match(mainProcess, /WaggleModelConfigStore/);
  assert.match(waggleModelConfigStore, /\.config'.*'waggle'.*'config\.json'/s);
  assert.match(waggleModelConfigStore, /\.local'.*'share'.*'waggle'.*'auth\.json'/s);
  assert.match(waggleModelConfigStore, /Refusing to write raw API key into Waggle config/);
  assert.match(waggleModelConfigStore, /\{waggle_auth:\$\{providerId\}\}/);
  assert.match(waggleModelConfigStore, /\{env:\$\{envKey\}\}/);
  assert.match(waggleModelConfigStore, /\^\[A-Za-z_\]\[A-Za-z0-9_\]\*\$/);
  assert.match(waggleModelConfigStore, /delete auth\.providers\[providerId\]/);
  assert.match(runtimeArchitectureSource, /toRunModelReasoningEffort/);
  assert.match(runtimeArchitectureSource, /controlPlaneUrlStorageKey/);
  assert.match(runtimeArchitectureSource, /defaultApiBaseUrl/);
  assert.match(runtimeArchitectureSource, /hasDesktopRuntime\(\) \? demoServer\.url : env\.VITE_WAGGLE_CONTROL_PLANE_URL \|\| demoServer\.url/);
  assert.match(runtimeArchitectureSource, /if \(hasDesktopRuntime\(\)\) return defaultApiBaseUrl/);
  assert.match(runtimeArchitectureSource, /Waggle Control Plane default port is 8787/);
  assert.doesNotMatch(runtimeArchitectureSource, /8080/);
  assert.match(demoWorkspace, /http:\/\/127\.0\.0\.1:8787/);
  assert.doesNotMatch(demoWorkspace, /8080/);
  assert.match(runtimeArchitectureSource, /persistControlPlaneConnection/);
  assert.match(runtimeArchitectureSource, /throw new Error\(nextServer\.lastError/);
  assert.match(runtimeArchitectureSource, /skipDesktopConnectionReadOnce/);
  assert.match(runtimeArchitectureSource, /persistControlPlaneConnection\(normalizedUrl, options\?\.authToken, activeDesktopProfileId\)/);
  assert.match(runtimeArchitectureSource, /activeAuthToken = previousAuthToken/);
  assert.match(runtimeArchitectureSource, /projects:\s*\[\]/);
  assert.match(runtimeStore, /pendingActions:\s*\[\]/);
  assert.match(runtimeModels, /ConnectionMode = 'live' \| 'fixture' \| 'offline'/);
  assert.match(runtimeStore, /mode: 'offline'/);
  assert.match(runtimeStore, /status: 'disconnected'/);
  assert.match(runtimeStore, /requireLiveConnection\(get\(\)\.server, 'Sending'\)/);
  assert.match(runtimeStore, /requireLiveConnection\(get\(\)\.server, 'Project creation'\)/);
  assert.doesNotMatch(runtimeStore, /catch \(error\)[\s\S]{0,500}mode: 'fixture'/);
  assert.doesNotMatch(runtimeArchitectureSource, /return \{ runId: 'run_8A9B1', sessionId: 'sess_2' \}/);
  assert.match(runtimeArchitectureSource, /Waggle Desktop Direct Mode model selection/);
  assert.match(runtimeArchitectureSource, /A runnable AgentPackage-backed session is required before sending/);
  assert.match(runtimeArchitectureSource, /This session is archived or unavailable/);
  assert.match(runtimeStore, /projects\.getSession\(projectId, explicitSessionId\)/);
  assert.match(runtimeArchitectureSource, /reasoningEffort/);
  assert.match(runtimeArchitectureSource, /projects\.listSessions/);
  assert.match(runtimeArchitectureSource, /sessionsProjectId/);
  assert.match(runtimeStore, /projectSessionsRequestVersion/);
  assert.match(runtimeStore, /projectSessionRefreshes/);
  assert.match(runtimeStore, /const existingRefresh = projectSessionRefreshes\.get\(projectId\)/);
  assert.match(runtimeStore, /if \(existingRefresh\) return existingRefresh/);
  assert.match(runtimeStore, /if \(requestVersion !== projectSessionsRequestVersion\) return/);
  assert.match(runtimeStore, /get\(\)\.sessionsProjectId !== projectId/);
  assert.match(runtimeStore, /responseBody\?\.message/);
  assert.match(runtimeStore, /host_path_not_accessible_from_container/);
  assert.match(runtimeArchitectureSource, /projects\.artifacts/);
  assert.match(runtimeArchitectureSource, /projects\.files\(projectId/);
  assert.match(runtimeArchitectureSource, /actorRef/);
  assert.match(runtimeArchitectureSource, /This governed workspace has no visible files/);
  assert.match(runtimeStore, /extractComposerFileReferences\(taskInput\)/);
  assert.match(runtimeArchitectureSource, /session\.latestRunSummary/);
  assert.doesNotMatch(runtimeStore, /extractLatestRunStatus\(runs\)/);
  assert.match(runtimeStore, /updateSessionRunState/);
  assert.match(runtimeStore, /mergeSessionRunState\(session, update\)/);
  assert.doesNotMatch(runtimeStore, /updateSessionRunState:[\s\S]*?updatedAt: new Date\(\)\.toISOString\(\)[\s\S]*?initialize:/);
  assert.match(runtimeStore, /knownFilePaths\.has\(path\)/);
  assert.match(runtimeStore, /contextPatch/);
  assert.match(runtimeStore, /waggle_desktop_project_files/);
  assert.match(runtimeArchitectureSource, /decideConfirmation/);
  assert.doesNotMatch(runtimeArchitectureSource, /extractFirstPackageId/);
  assert.doesNotMatch(runtimeArchitectureSource, /defaultAgentPackageId/);
  assert.doesNotMatch(runtimeArchitectureSource, /policyOverrides/);
  assert.doesNotMatch(runtimeArchitectureSource, /kind:\s*['"](?:coding_project|managed_project)/);
  assert.doesNotMatch(runtimeArchitectureSource, /source:\s*\{\s*type:/);

  const packages = extractPackageList({
    packages: [
      { packageId: 'docs.smoke', displayName: 'Docs Smoke' },
      { packageId: 'sample.assistant', displayName: 'Sample Assistant', defaultAgentId: 'default', agents: [{ agentId: 'default', runnable: { default: true, fromRunRequest: true } }] },
    ],
  });
  assert.equal(packages[0]?.canStartRuns, false);
  assert.equal(packages[1]?.canStartRuns, true);
  assert.equal(resolveAgentPackageIdForSession(packages), 'sample.assistant');

  const projectBase = {
    projectId: 'project_workspace_summary',
    displayName: 'Same name',
    status: 'active',
    createdAt: '2026-07-13T00:00:00.000Z',
    updatedAt: '2026-07-13T00:00:00.000Z',
  } as Parameters<typeof mapProject>[0];
  assert.deepEqual(mapProject({
    ...projectBase,
    metadata: { labels: ['managed-workspace'] },
    workspaceSummary: { classification: 'local_folder', displayPath: 'E:\\work\\alpha' },
  }).location, {
    kind: 'local_folder',
    displayPath: 'E:\\work\\alpha',
    identityPath: 'E:\\work\\alpha',
  });
  assert.deepEqual(mapProject({
    ...projectBase,
    metadata: { labels: ['local-filesystem'] },
    workspaceSummary: { classification: 'product_workspace' },
  }).location, { kind: 'product', label: 'Product workspace' });
  assert.deepEqual(mapProject({
    ...projectBase,
    workspaceSummary: { classification: 'unavailable' },
  }).location, { kind: 'workspace', label: 'Workspace unavailable' });

  const inferredTitleSession = mapSession({
    id: 'session_title_smoke',
    sessionId: 'session_title_smoke',
    projectId: 'project_title_smoke',
    environmentId: 'environment_title_smoke',
    actorUserId: 'desktop:user',
    packageRef: { id: 'sample.assistant', version: '1.0.0' },
    status: 'active',
    createdAt: '2026-07-13T00:00:00.000Z',
    updatedAt: '2026-07-13T00:00:00.000Z',
    metadata: {
      messages: [
        { role: 'assistant', content: 'Earlier system response' },
        { role: 'user', content: 'Please inspect the authentication middleware and propose a safe patch.' },
      ],
    },
  });
  assert.equal(inferredTitleSession.title, 'inspect the authentication middleware...');

  const explicitTitleSession = mapSession({
    id: 'session_explicit_title',
    sessionId: 'session_explicit_title',
    projectId: 'project_title_smoke',
    environmentId: 'environment_title_smoke',
    actorUserId: 'desktop:user',
    packageRef: { id: 'sample.assistant', version: '1.0.0' },
    status: 'active',
    createdAt: '2026-07-13T00:00:00.000Z',
    updatedAt: '2026-07-13T00:00:00.000Z',
    metadata: {
      title: 'Authentication review',
      messages: [{ role: 'user', content: 'This message must not replace an explicit title.' }],
    },
  });
  assert.equal(explicitTitleSession.title, 'Authentication review');
  assert.equal(extractLatestRunStatus({ runs: [{ runId: 'run_1', status: 'created' }, { runId: 'run_2', status: 'waiting_for_confirmation' }] }), 'waiting_approval');
  const historicalRunUpdatedAt = '2026-07-12T19:10:29.729Z';
  const unorderedRuns = {
    runs: [
      { runId: 'run_latest', status: 'succeeded', createdAt: '2026-07-12T18:56:29.045Z', updatedAt: historicalRunUpdatedAt },
      { runId: 'run_earlier', status: 'failed', createdAt: '2026-07-12T18:04:27.182Z', updatedAt: '2026-07-12T18:05:33.427Z' },
    ],
  };
  assert.equal(extractLatestRunStatus(unorderedRuns), 'done');
  assert.equal(extractLatestRunUpdatedAt(unorderedRuns), historicalRunUpdatedAt);
  assert.equal(mapSession({
    id: 'session_run_status',
    sessionId: 'session_run_status',
    projectId: 'project_title_smoke',
    environmentId: 'environment_title_smoke',
    actorUserId: 'desktop:user',
    packageRef: { id: 'sample.assistant', version: '1.0.0' },
    status: 'active',
    createdAt: '2026-07-13T00:00:00.000Z',
    updatedAt: '2026-07-13T00:00:00.000Z',
    latestRunSummary: { runId: 'run_2', status: 'succeeded', updatedAt: historicalRunUpdatedAt, pendingConfirmationCount: 0 },
  }).status, 'done');
  assert.equal(mapSession({
    id: 'session_run_activity',
    sessionId: 'session_run_activity',
    projectId: 'project_title_smoke',
    environmentId: 'environment_title_smoke',
    actorUserId: 'desktop:user',
    packageRef: { id: 'sample.assistant', version: '1.0.0' },
    status: 'active',
    createdAt: '2026-07-13T00:00:00.000Z',
    updatedAt: '2026-07-13T02:00:00.000Z',
    latestRunSummary: { runId: 'run_latest', status: 'succeeded', updatedAt: historicalRunUpdatedAt, pendingConfirmationCount: 0 },
  }).updatedAt, historicalRunUpdatedAt);
  assert.deepEqual(mapSession({
    id: 'session_waiting',
    sessionId: 'session_waiting',
    projectId: 'project_title_smoke',
    environmentId: 'environment_title_smoke',
    actorUserId: 'desktop:user',
    packageRef: { id: 'sample.assistant', version: '1.0.0' },
    status: 'active',
    createdAt: '2026-07-13T00:00:00.000Z',
    updatedAt: '2026-07-13T00:00:00.000Z',
    latestRunSummary: { runId: 'run_waiting', status: 'waiting_for_approval', updatedAt: '2026-07-13T03:00:00.000Z', pendingConfirmationCount: 2 },
  }), {
    id: 'session_waiting', projectId: 'project_title_smoke', title: 'Untitled Session', status: 'waiting_approval',
    agentPackageId: 'sample.assistant', actorRef: 'desktop:user', pendingActions: 2, lastMessagePreview: undefined,
    updatedAt: '2026-07-13T03:00:00.000Z', runId: 'run_waiting', origin: 'sdk',
  });
  const canonicalTerminalSession = mapSession({
    id: 'session_terminal', sessionId: 'session_terminal', projectId: 'project_title_smoke', environmentId: 'environment_title_smoke',
    actorUserId: 'desktop:user', packageRef: { id: 'sample.assistant', version: '1.0.0' }, status: 'active',
    createdAt: '2026-07-13T00:00:00.000Z', updatedAt: '2026-07-13T00:00:00.000Z',
    latestRunSummary: { runId: 'run_terminal', status: 'succeeded', updatedAt: '2026-07-13T04:00:00.000Z', pendingConfirmationCount: 0 },
  });
  assert.deepEqual(mergeSessionRunState(canonicalTerminalSession, {
    runId: 'run_terminal', status: 'running', pendingActions: 1, updatedAt: '2026-07-13T03:59:00.000Z',
  }), canonicalTerminalSession);
  assert.deepEqual(mergeSessionRunState(canonicalTerminalSession, {
    runId: 'run_terminal', status: 'failed', pendingActions: 0, updatedAt: '2026-07-13T04:00:00.000Z',
  }), canonicalTerminalSession);
  const canonicalExpiredSession = mapSession({
    id: 'session_expired', sessionId: 'session_expired', projectId: 'project_title_smoke', environmentId: 'environment_title_smoke',
    actorUserId: 'desktop:user', packageRef: { id: 'sample.assistant', version: '1.0.0' }, status: 'active',
    createdAt: '2026-07-13T00:00:00.000Z', updatedAt: '2026-07-13T00:00:00.000Z',
    latestRunSummary: { runId: 'run_expired', status: 'expired', updatedAt: '2026-07-13T04:10:00.000Z', pendingConfirmationCount: 0 },
  });
  assert.equal(canonicalExpiredSession.status, 'expired');
  assert.deepEqual(mergeSessionRunState(canonicalExpiredSession, {
    runId: 'run_expired', status: 'running', updatedAt: '2026-07-13T04:09:59.000Z',
  }), canonicalExpiredSession);
  assert.equal(
    titleFromFirstUserMessage('Use the shell.exec tool exactly once with command: echo WAGGLE_MARKER. After the result, report stdout.'),
    'shell.exec tool exactly once with...',
  );

  const diffReferences = collectDiffReferences({
    type: 'confirmation.required',
    diffRef: { diffId: 'diff_smoke', path: 'src/app.ts' },
    payload: {
      diffId: 'diff_smoke',
      changedFiles: [{ path: 'src/app.ts', additions: 2, deletions: 1 }],
      diffSummary: '1 file changed',
    },
  });
  assert.deepEqual(diffReferences, [{ diffId: 'diff_smoke', paths: ['src/app.ts'], summary: '1 file changed' }]);
  const largeEvidenceDiffReferences = collectDiffReferences({
    events: Array.from({ length: 2_100 }, (_, index) => ({ type: 'message.delta', payload: { index } })),
    diffSnapshots: [{
      diffId: 'diff_after_large_event_log',
      diffSummary: '1 file changed',
      changedFiles: [{ path: 'src/history.ts', additions: 1, deletions: 0 }],
    }],
  });
  assert.deepEqual(largeEvidenceDiffReferences, [{
    diffId: 'diff_after_large_event_log',
    paths: ['src/history.ts'],
    summary: '1 file changed',
  }]);
  const mappedConfirmation = mapConfirmation({
    id: 'confirmation_diff_smoke',
    runId: 'run_smoke',
    requiredReview: 'diff',
    diffRef: { diffId: 'diff_smoke' },
  });
  assert.equal(mappedConfirmation.diffId, 'diff_smoke');
  const confirmationChange = mapConfirmationToChange({
    id: 'confirmation_diff_smoke',
    runId: 'run_smoke',
    path: 'src/app.ts',
    diffRef: { diffId: 'diff_smoke', path: 'src/app.ts' },
  });
  assert.equal(confirmationChange.diff, undefined);
  assert.equal(confirmationChange.diffStatus, 'idle');
  assert.doesNotMatch(confirmationChange.diffUnavailableReason ?? '', /Review required for/);
  const mappedDiff = mapRunDiffFile('run_smoke', 'diff_smoke', {
    diffId: 'diff_smoke',
    file: { path: 'src/app.ts', status: 'modified', additions: 2, deletions: 1, patch: '@@ -1 +1 @@\n-old\n+new' },
  }, 'src/app.ts', '1 file changed');
  assert.equal(mappedDiff.diff, '@@ -1 +1 @@\n-old\n+new');
  assert.equal(mappedDiff.additions, 2);
  assert.equal(mappedDiff.deletions, 1);
  assert.equal(mappedDiff.source, 'diff');
  const reviewRequest = {
    id: 'confirmation_diff_smoke',
    runId: 'run_smoke',
    target: 'src/app.ts',
    diffId: 'diff_smoke',
    requiredReview: 'diff' as const,
  };
  assert.equal(evaluateConfirmationReview(reviewRequest, [confirmationChange]).ready, false);
  assert.equal(evaluateConfirmationReview(reviewRequest, [{ ...confirmationChange, diffStatus: 'error' }]).status, 'failed');
  assert.equal(evaluateConfirmationReview(reviewRequest, [mappedDiff]).ready, true);
  assert.equal(evaluateConfirmationReview(reviewRequest, [mappedDiff, { ...confirmationChange, path: 'src/other.ts' }]).ready, true);
  assert.equal(evaluateConfirmationReview({ ...reviewRequest, requiredReview: 'command', diffId: undefined }, []).ready, true);
  assert.equal(evaluateConfirmationReview({ ...reviewRequest, requiredReview: 'file', diffId: undefined }, [mappedDiff], new Set(['src/app.ts'])).ready, true);
  assert.deepEqual(Array.from(collectPathCandidates({
    records: [
      { target: 'sample.read' },
      { target: 'workspace.tree' },
      { target: 'waggle.memory.recall' },
      { path: 'README.md' },
      { path: 'src/custom.component' },
      { artifactPath: 'hello.py' },
    ],
  })), ['README.md', 'src/custom.component', 'hello.py']);
};
