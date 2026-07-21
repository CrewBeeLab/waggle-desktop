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
    if (terminalStatuses.has(run.status)) return run.status;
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
  await sdk.projects.createSession(projectId, {
    id: sessionId,
    agentPackageId: 'waggle.default-assistant',
    actorRef: 'desktop:user',
    metadata: { title: 'Desktop restart recovery', surface: 'waggle-desktop-acceptance', mode: 'direct' },
  });
  const run = await sdk.runs.createForSession({
    sessionId,
    agentId: 'default',
    agentPackageId: 'waggle.default-assistant',
    input: { task: 'Reply with OK only. Do not use tools.', surface: 'waggle-desktop-acceptance', mode: 'direct' },
    runOptions: { stream: true, idempotencyKey: `desktop-live-recovery:${nonce}` },
    metadata: { projectId, featureArea: 'desktop-live-attention-recovery' },
  });
  const runId = run.id ?? run.runId;
  if (!runId) throw new Error('The deployed Control Plane did not return a Run id.');
  try {
    await within(sdk.runs.execute(runId), 90_000, 'Run execution');
  } catch (error) {
    const current = await sdk.runs.get(runId).catch(() => undefined);
    if (!current || !terminalStatuses.has(current.status)) throw error;
  }
  const status = await waitForTerminal(sdk, runId);
  return { projectId, sessionId, runId, status };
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
  let project;
  let projectArchived = false;
  try {
    project = await createTestProject(sdk);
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

    task = await createTerminalTask(sdk, project.projectId, project.nonce);
    restored = await launch(userDataDir, baseUrl, debugPort);
    await waitForCondition(restored.cdp, `(() => { try { const items = JSON.parse(localStorage.getItem('waggle.desktop.taskAttention') || '[]'); return items.some((item) => item.runId === ${JSON.stringify(task.runId)}); } catch { return false; } })()`, 'deployed terminal task recovery', 45_000);

    const recovered = await restored.cdp.eval(`(async () => {
      const trigger = document.querySelector('button[title="Open task activity"]');
      trigger?.click();
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline && !document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]')) await new Promise((resolve) => setTimeout(resolve, 50));
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]');
      return { text: dialog?.textContent || '', openCount: Array.from(dialog?.querySelectorAll('button') || []).filter((button) => button.textContent?.trim() === 'Open task').length };
    })()`);
    if (recovered.openCount !== 1 || !recovered.text.includes('1 item needs your attention') || !recovered.text.includes('Task activity') || !recovered.text.includes('Background task')) {
      throw new Error(`The recovered live task was not understandable or actionable: ${JSON.stringify(recovered)}`);
    }
    for (const internalId of [task.projectId, task.sessionId, task.runId]) {
      if (recovered.text.includes(internalId)) throw new Error('Live task recovery leaked an internal identifier in ordinary mode.');
    }

    await restored.cdp.send('Page.enable');
    const screenshot = await captureScreenshotWithRetry(() => restored.cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true }));
    await mkdir(artifactDir, { recursive: true });
    const screenshotPath = path.join(artifactDir, 'fe-attn-03-live-control-plane-restart-recovery.png');
    await writeFile(screenshotPath, Buffer.from(screenshot.data, 'base64'));

    const exactRouteOpened = await restored.cdp.eval(`(async () => {
      const expected = ${JSON.stringify(`/workbench/${task.projectId}/session/${task.sessionId}`)};
      const buttons = Array.from(document.querySelectorAll('[role="dialog"][aria-labelledby="drawer-task-activity"] button')).filter((button) => button.textContent?.trim() === 'Open task');
      for (const button of buttons) {
        button.click();
        await new Promise((resolve) => setTimeout(resolve, 150));
        if (location.hash.includes(expected) && location.hash.includes(${JSON.stringify(`runId=${task.runId}`)})) return true;
        document.querySelector('button[title="Open task activity"]')?.click();
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return false;
    })()`);
    if (!exactRouteOpened) throw new Error('The recovered live task did not open its exact public route.');

    await sdk.projects.archive(task.projectId);
    projectArchived = true;

    const report = {
      schemaVersion: 1,
      measuredAt: new Date().toISOString(),
      source: 'deployed-control-plane',
      initialBaselineEstablished: true,
      desktopClosedBeforeRunCreation: true,
      terminalStatusObserved: task.status,
      resumedAfterDesktopClose: true,
      exactRouteOpened: true,
      ordinaryModeIdentifiersHidden: true,
      projectArchivedAfterVerification: projectArchived,
      passed: true,
    };
    await writeFile(path.join(artifactDir, 'latest.json'), `${JSON.stringify(report, null, 2)}\n`);
    console.log(`[desktop-live-attention-recovery] passed; status=${task.status}; artifact=${screenshotPath}`);
  } finally {
    if (first) await stop(first);
    if (restored) await stop(restored);
    if (!projectArchived && project?.projectId) await sdk.projects.archive(project.projectId).catch(() => undefined);
    await rm(userDataDir, { recursive: true, force: true });
  }
}

await main();
