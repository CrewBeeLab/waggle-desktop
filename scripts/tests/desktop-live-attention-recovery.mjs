import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWaggleClient } from '@crewbeelab/waggle-sdk';
import { captureScreenshotWithRetry } from '../../.codex/skills/frontend-ui-interaction-testing/scripts/lib/screenshot-retry.mjs';
import { delay, launch, stop, waitForCondition, writeServerProfile } from './desktop-attention-recovery.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const baseUrl = process.env.WAGGLE_DESKTOP_LIVE_BASE_URL ?? 'http://127.0.0.1:8787';
const debugPort = Number(process.env.WAGGLE_DESKTOP_LIVE_ATTENTION_DEBUG_PORT ?? 19228);
const artifactDir = path.join(root, '.local', 'desktop-live-attention-recovery-artifacts');
const terminalStatuses = new Set(['succeeded', 'failed', 'cancelled', 'expired']);
const requireSucceeded = process.argv.includes('--require-success') || process.env.WAGGLE_DESKTOP_LIVE_REQUIRE_SUCCEEDED === '1';
const codingPlanConnectionId = 'mconn_desktop_glm52_0721';
const codingPlanModelId = 'glm-5.2';
const codingPlanBaseUrl = 'https://open.bigmodel.cn/api/coding/paas/v4';

async function verifyCodingPlanConnection(sdk) {
  const connection = await sdk.models.connection(codingPlanConnectionId);
  if (connection.status !== 'active'
    || connection.providerId !== 'zai'
    || connection.defaultModelId !== codingPlanModelId
    || connection.baseURL !== codingPlanBaseUrl
    || connection.credential?.type !== 'env_ref'
    || connection.credential.envKey !== 'ZAI_API_KEY') {
    throw new Error('The strict recovery gate requires the active Coding Plan GLM-5.2 Connection with the expected environment credential reference.');
  }
}

async function within(promise, timeoutMs, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} timed out.`)), timeoutMs); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function waitForTerminal(sdk, runId, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const run = await sdk.runs.get(runId);
    if (terminalStatuses.has(run.status)) return run;
    await delay(250);
  }
  throw new Error('The deployed Control Plane Run did not reach a terminal state within the acceptance window.');
}

async function createTestProject(sdk) {
  const nonce = Date.now();
  const created = await sdk.projects.create({
    displayName: `Desktop restart recovery ${nonce}`,
    templateId: 'desktop-default',
    metadata: { labels: ['desktop', 'live-attention-recovery'] },
    filesystem: { driver: 'managed_workspace', placement: 'server_managed', accessMode: 'staged_write', shellMode: 'deny' },
    policy: { capabilities: { filesystem: 'staged_write', shell: 'deny', network: 'deny' } },
  });
  return { projectId: created.project.projectId, nonce };
}

async function createTerminalTask(sdk, projectId, nonce) {
  const sessionId = `session_desktop_recovery_${nonce}`;
  let runId;
  await sdk.projects.createSession(projectId, {
    id: sessionId,
    agentPackageId: 'waggle.default-assistant',
    actorRef: 'desktop:user',
    metadata: { title: 'Desktop restart recovery', surface: 'waggle-desktop-acceptance', mode: 'direct' },
  });
  try {
    const run = await sdk.runs.createForSession({
      sessionId,
      agentId: 'default',
      agentPackageId: 'waggle.default-assistant',
      input: { task: 'Reply with OK only. Do not use tools.', surface: 'waggle-desktop-acceptance', mode: 'direct' },
      modelRequest: { connectionId: codingPlanConnectionId, modelId: codingPlanModelId },
      runOptions: { stream: true, idempotencyKey: `desktop-live-recovery:${nonce}` },
      metadata: { projectId, featureArea: 'desktop-live-attention-recovery' },
    });
    runId = run.id ?? run.runId;
    if (!runId) throw new Error('The deployed Control Plane did not return a Run id.');
    const { runModelSurface } = await sdk.runs.runModelSurface(runId);
    if (runModelSurface.connectionId !== codingPlanConnectionId
      || runModelSurface.providerId !== 'zai'
      || runModelSurface.modelId !== codingPlanModelId
      || runModelSurface.credentialSource !== 'env'
      || !runModelSurface.resolvedFrom.includes('run_model_request')) {
      throw new Error('The accepted Run did not resolve to the explicitly requested Coding Plan GLM-5.2 model surface.');
    }
    await within(sdk.runs.execute(runId), 90_000, 'Run execution');
  } catch (error) {
    const current = runId ? await sdk.runs.get(runId).catch(() => undefined) : undefined;
    if (!current || !terminalStatuses.has(current.status)) {
      if (runId) await sdk.runs.cancel(runId).catch(() => undefined);
      throw error;
    }
  }
  const terminalRun = await waitForTerminal(sdk, runId);
  const failure = terminalRun.failure ? {
    code: terminalRun.failure.code,
    category: terminalRun.failure.category,
    retryable: terminalRun.failure.retryable,
    ...(typeof terminalRun.failure.upstreamStatus === 'number' ? { upstreamStatus: terminalRun.failure.upstreamStatus } : {}),
    ...(terminalRun.failure.providerCode ? { providerCode: terminalRun.failure.providerCode } : {}),
  } : undefined;
  return { projectId, sessionId, runId, status: terminalRun.status, failure, codingPlanRunSurfaceVerified: true };
}

async function main() {
  if (!Number.isInteger(debugPort)) throw new Error('Live attention recovery debug port must be an integer.');
  const sdk = createWaggleClient({ baseUrl, auth: { type: 'none' }, timeout: 15_000, maxRetries: 1 });
  const health = await sdk.health.get();
  if (health.status !== 'ok') throw new Error('The deployed Control Plane is not healthy.');

  const userDataDir = await mkdtemp(path.join(tmpdir(), 'waggle-desktop-live-attention-'));
  let first;
  let restored;
  let task;
  let taskProject;
  let project;
  let baselineProjectArchived = false;
  let projectArchived = false;
  let neutralProject;
  let neutralProjectArchived = false;
  try {
    project = await createTestProject(sdk);
    await verifyCodingPlanConnection(sdk);
    await writeServerProfile(userDataDir, baseUrl, 'live-attention-gate', 'Live attention gate');
    first = await launch(userDataDir, baseUrl, debugPort);
    await waitForCondition(first.cdp, `document.body?.innerText.includes('Control Plane connected')`, 'initial deployed Control Plane connection', 30_000);
    await first.cdp.eval(`location.hash = ${JSON.stringify(`#/workbench/${project.projectId}`)}`);
    await waitForCondition(first.cdp, `location.hash.includes(${JSON.stringify(`/workbench/${project.projectId}`)})`, 'isolated live recovery Project route', 30_000);
    await waitForCondition(first.cdp, `(async () => {
      try {
        const cursor = JSON.parse(localStorage.getItem('waggle.desktop.taskAttentionCursor') || '{}').cursor;
        if (!cursor) return false;
        const response = await fetch(${JSON.stringify(`${baseUrl}/waggle/v1/attention`)} + '?limit=1&afterCursor=' + encodeURIComponent(cursor));
        if (!response.ok) return false;
        const page = await response.json();
        return page.items?.length === 0 && page.hasMore === false;
      } catch { return false; }
    })()`, 'initial deployed attention high-water cursor', 45_000);
    await first.cdp.eval(`(() => { localStorage.removeItem('waggle.desktop.taskAttention'); localStorage.removeItem('waggle.desktop.taskAttentionRead'); return true; })()`);
    await stop(first);
    first = undefined;

    taskProject = await createTestProject(sdk);
    task = await createTerminalTask(sdk, taskProject.projectId, taskProject.nonce);
    restored = await launch(userDataDir, baseUrl, debugPort);
    await waitForCondition(restored.cdp, `(() => { try { const items = JSON.parse(localStorage.getItem('waggle.desktop.taskAttention') || '[]'); return items.some((item) => item.runId === ${JSON.stringify(task.runId)}); } catch { return false; } })()`, 'deployed terminal task recovery', 45_000);

    const recovered = await restored.cdp.eval(`(async () => {
      const trigger = document.querySelector('button[title="Open task activity"]');
      trigger?.click();
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline && !document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]')) await new Promise((resolve) => setTimeout(resolve, 50));
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]');
      const items = JSON.parse(localStorage.getItem('waggle.desktop.taskAttention') || '[]');
      return {
        text: dialog?.textContent || '',
        openCount: Array.from(dialog?.querySelectorAll('button') || []).filter((button) => button.textContent?.trim() === 'Open task').length,
        targetIndex: items.findIndex((item) => item.runId === ${JSON.stringify(task.runId)}),
      };
    })()`);
    if (recovered.openCount < 1 || recovered.targetIndex < 0 || !recovered.text.includes('needs your attention') || !recovered.text.includes('Task activity') || !recovered.text.includes('Background task')) {
      throw new Error(`The recovered live task was not understandable or actionable: ${JSON.stringify(recovered)}`);
    }
    for (const internalId of [task.projectId, task.sessionId, task.runId]) {
      if (recovered.text.includes(internalId)) throw new Error('Live task recovery leaked an internal identifier in ordinary mode.');
    }

    const cachedAttentionItem = await restored.cdp.eval(`(() => {
      const items = JSON.parse(localStorage.getItem('waggle.desktop.taskAttention') || '[]');
      return items.find((item) => item.runId === ${JSON.stringify(task.runId)});
    })()`);
    if (!cachedAttentionItem) throw new Error('The live task cache item was unavailable for archive invalidation acceptance.');

    await restored.cdp.send('Page.enable');
    const screenshot = await captureScreenshotWithRetry(() => restored.cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true }));
    await mkdir(artifactDir, { recursive: true });
    const screenshotPath = path.join(artifactDir, 'fe-attn-03-live-control-plane-restart-recovery.png');
    await writeFile(screenshotPath, Buffer.from(screenshot.data, 'base64'));

    const exactRouteOpened = await restored.cdp.eval(`(async () => {
      const expected = ${JSON.stringify(`/workbench/${task.projectId}/session/${task.sessionId}`)};
      const items = JSON.parse(localStorage.getItem('waggle.desktop.taskAttention') || '[]');
      const targetIndex = items.findIndex((item) => item.runId === ${JSON.stringify(task.runId)});
      const cards = Array.from(document.querySelectorAll('[role="dialog"][aria-labelledby="drawer-task-activity"] [data-task-attention-kind]'));
      const button = Array.from(cards[targetIndex]?.querySelectorAll('button') || []).find((candidate) => candidate.textContent?.trim() === 'Open task');
      if (!button) return false;
      button.click();
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline && !(location.hash.includes(expected) && location.hash.includes(${JSON.stringify(`runId=${task.runId}`)}))) await new Promise((resolve) => setTimeout(resolve, 50));
      return location.hash.includes(expected) && location.hash.includes(${JSON.stringify(`runId=${task.runId}`)});
    })()`);
    if (!exactRouteOpened) throw new Error('The recovered live task did not open its exact public route.');

    await sdk.projects.archive(project.projectId);
    baselineProjectArchived = true;
    await sdk.projects.archive(task.projectId);
    projectArchived = true;
    const archivedProject = await sdk.projects.get(task.projectId);
    if (archivedProject.project.status !== 'archived') throw new Error('The deployed Control Plane did not make the archived Project status authoritative.');
    neutralProject = await createTestProject(sdk);

    await restored.cdp.eval(`(() => {
      const item = ${JSON.stringify(cachedAttentionItem)};
      const readIds = JSON.parse(localStorage.getItem('waggle.desktop.taskAttentionRead') || '[]').filter((id) => id !== item.id);
      localStorage.setItem('waggle.desktop.taskAttention', JSON.stringify([item]));
      localStorage.setItem('waggle.desktop.taskAttentionRead', JSON.stringify(readIds));
      localStorage.setItem('waggle.desktop.lastWorkbenchSelection', JSON.stringify({ projectId: ${JSON.stringify(neutralProject.projectId)} }));
      location.hash = ${JSON.stringify(`#/workbench/${neutralProject.projectId}`)};
      location.reload();
      return true;
    })()`);
    await waitForCondition(restored.cdp, `document.body?.innerText.includes('Control Plane connected')`, 'reloaded deployed Control Plane connection', 30_000);
    await waitForCondition(restored.cdp, `location.hash.includes(${JSON.stringify(`/workbench/${neutralProject.projectId}`)})`, 'neutral Project route before archived cache validation', 15_000);
    await waitForCondition(restored.cdp, `(() => { try { return JSON.parse(localStorage.getItem('waggle.desktop.taskAttention') || '[]').some((item) => item.runId === ${JSON.stringify(task.runId)}); } catch { return false; } })()`, 'replayed archived Project cache item', 15_000);

    const archivedCacheResult = await restored.cdp.eval(`(async () => {
      document.querySelector('button[title="Open task activity"]')?.click();
      const drawerDeadline = Date.now() + 5000;
      while (Date.now() < drawerDeadline && !document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]')) await new Promise((resolve) => setTimeout(resolve, 50));
      const drawer = document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]');
      const openTask = Array.from(drawer?.querySelectorAll('button') || []).find((button) => button.textContent?.trim() === 'Open task');
      if (!openTask) return { text: drawer?.textContent || '', route: location.hash, staleItemPresent: true, openTaskPresent: false };
      openTask?.click();
      const resultDeadline = Date.now() + 10000;
      while (Date.now() < resultDeadline && !drawer?.textContent?.includes('This task is no longer available.')) await new Promise((resolve) => setTimeout(resolve, 50));
      const items = JSON.parse(localStorage.getItem('waggle.desktop.taskAttention') || '[]');
      return {
        text: drawer?.textContent || '',
        route: location.hash,
        staleItemPresent: items.some((item) => item.runId === ${JSON.stringify(task.runId)}),
        openTaskPresent: true,
      };
    })()`);
    if (!archivedCacheResult.openTaskPresent || !archivedCacheResult.text.includes('This task is no longer available.') || archivedCacheResult.staleItemPresent) {
      throw new Error(`The archived Project cache item did not fail closed: ${JSON.stringify(archivedCacheResult)}`);
    }
    if (archivedCacheResult.route.includes(`/workbench/${task.projectId}`)) {
      throw new Error('The archived Project cache item navigated using stale local authority.');
    }
    for (const internalId of [task.projectId, task.sessionId, task.runId]) {
      if (archivedCacheResult.text.includes(internalId)) throw new Error('Archived cache invalidation leaked an internal identifier in ordinary mode.');
    }

    const archivedScreenshot = await captureScreenshotWithRetry(() => restored.cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true }));
    const archivedScreenshotPath = path.join(artifactDir, 'fe-attn-04-archived-project-cache-invalidated.png');
    await writeFile(archivedScreenshotPath, Buffer.from(archivedScreenshot.data, 'base64'));
    await sdk.projects.archive(neutralProject.projectId);
    neutralProjectArchived = true;

    const modelCompletionRequirementMet = task.status === 'succeeded';
    const report = {
      schemaVersion: 2,
      measuredAt: new Date().toISOString(),
      source: 'deployed-control-plane',
      initialBaselineEstablished: true,
      desktopClosedBeforeRunCreation: true,
      terminalStatusObserved: task.status,
      ...(task.failure ? { terminalFailure: task.failure } : {}),
      modelCompletionRequired: requireSucceeded,
      modelCompletionRequirementMet,
      codingPlanConnectionPreflightPassed: true,
      codingPlanRunSurfaceVerified: task.codingPlanRunSurfaceVerified,
      resumedAfterDesktopClose: true,
      exactRouteOpened: true,
      ordinaryModeIdentifiersHidden: true,
      projectArchivedAfterVerification: projectArchived,
      baselineProjectArchivedAfterVerification: baselineProjectArchived,
      archivedProjectStatusVerified: true,
      archivedCacheRejected: true,
      archivedCacheRouteBlocked: true,
      archivedCacheItemDismissed: true,
      neutralProjectArchivedAfterVerification: neutralProjectArchived,
      recoveryGatePassed: true,
      passed: !requireSucceeded || modelCompletionRequirementMet,
    };
    await writeFile(path.join(artifactDir, 'latest.json'), `${JSON.stringify(report, null, 2)}\n`);
    if (!report.passed) {
      throw new Error(`The live model completion requirement was not met: status=${task.status}, category=${task.failure?.category ?? 'none'}, code=${task.failure?.code ?? 'none'}.`);
    }
    console.log(`[desktop-live-attention-recovery] passed; status=${task.status}; artifacts=${screenshotPath},${archivedScreenshotPath}`);
  } finally {
    if (first) await stop(first);
    if (restored) await stop(restored);
    if (!baselineProjectArchived && project?.projectId) await sdk.projects.archive(project.projectId).catch(() => undefined);
    if (!projectArchived && (task?.projectId ?? taskProject?.projectId)) await sdk.projects.archive(task?.projectId ?? taskProject.projectId).catch(() => undefined);
    if (!neutralProjectArchived && neutralProject?.projectId) await sdk.projects.archive(neutralProject.projectId).catch(() => undefined);
    await rm(userDataDir, { recursive: true, force: true });
  }
}

await main();
