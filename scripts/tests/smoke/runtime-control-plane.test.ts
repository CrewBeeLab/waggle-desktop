import assert from 'node:assert/strict';
import { demoProviderAvailability, demoRunModelSurface, demoRunProviderSurface } from '../../../src/shared/fixtures/demo-workspace.ts';
import { evaluateConfirmationReview } from '../../../src/features/runs/confirmation-review.ts';
import { collectDiffReferences, collectPathCandidates, extractLatestRunStatus, extractLatestRunUpdatedAt, extractPackageList, mapConfirmation, mapConfirmationToChange, mapProject, mapRunDiffFile, mapSession, mergeSessionRunState, resolveAgentPackageIdForSession, titleFromFirstUserMessage } from '../../../src/shared/waggle/runtime-projections.ts';
import { readProjectFile } from '../helpers/project.ts';

export const verifyRuntimeControlPlaneSmoke = async () => {
  assert.equal(demoProviderAvailability[0]?.scope.type, 'project');
  assert.ok(demoProviderAvailability[0]?.allowedCapabilities?.includes('workspace.patch'));
  assert.equal(demoRunProviderSurface.runId, 'run_8A9B1');
  assert.equal(demoRunProviderSurface.tools.find((tool) => tool.toolName === 'workspace.patch')?.defaultDecision, 'ask');
  assert.equal(demoRunProviderSurface.tools.find((tool) => tool.toolName === 'workspace.patch')?.confirmationOwner, 'waggle');
  assert.ok(demoRunProviderSurface.explain.some((item) => item.code === 'provider_availability_is_candidate_only'));
  assert.equal(demoRunModelSurface.runId, 'run_8A9B1');
  assert.equal(demoRunModelSurface.credentialSource, 'none');
  assert.ok(demoRunModelSurface.explain.some((item) => item.message.includes('no raw model credential')));

  const runtimeStore = await readProjectFile('src/shared/waggle/runtime-store.ts');
  const desktopApi = await readProjectFile('src/electron/shared/desktop-api.ts');
  const mainProcess = await readProjectFile('src/electron/main/index.ts');
  const preload = await readProjectFile('src/electron/preload/index.ts');
  const waggleModelConfigStore = await readProjectFile('src/electron/main/waggle-model-config-store.ts');
  const runtimeConnection = await readProjectFile('src/shared/waggle/runtime-connection.ts');
  const runtimeFixtures = await readProjectFile('src/shared/waggle/runtime-fixtures.ts');
  const runtimeModels = await readProjectFile('src/shared/waggle/runtime-models.ts');
  const runtimeProjections = await readProjectFile('src/shared/waggle/runtime-projections.ts');
  const runtimeArchitectureSource = [runtimeStore, runtimeConnection, runtimeFixtures, runtimeModels, runtimeProjections].join('\n');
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
  assert.match(runtimeConnection, /eventPreference === 'auto'/);
  assert.match(runtimeConnection, /Polling-only live updates are active\./);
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
  assert.match(runtimeStore, /waggle_desktop_config/);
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
