import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import { captureScreenshotWithRetry } from '../../.codex/skills/frontend-ui-interaction-testing/scripts/lib/screenshot-retry.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const debugPort = Number(process.env.WAGGLE_DESKTOP_ATTENTION_DEBUG_PORT ?? 19227);
const projectId = 'project_attention_current';
const recoveredProjectId = 'project_attention_recovered';
const recoveredSessionId = 'session_attention_recovered';
const recoveredRunId = 'run_attention_recovered';
const artifactDir = path.join(root, '.local', 'desktop-attention-recovery-artifacts');
export const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const state = { released: false, attentionRequests: [], expiredCursorResponses: 0, cancelRequests: 0 };

function json(response, status, body) {
  response.writeHead(status, {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization,content-type',
    'content-type': 'application/json',
  });
  response.end(JSON.stringify(body));
}

function project() {
  return {
    projectId,
    displayName: 'Attention recovery workspace',
    status: 'active',
    metadata: {},
    createdAt: '2026-07-22T00:00:00.000Z',
    updatedAt: '2026-07-22T00:00:00.000Z',
  };
}

function attentionPage(afterCursor) {
  if (!afterCursor && state.released) {
    return {
      items: [{
        id: 'attn_recovered_terminal', cursor: 'attention-recovered',
        projectId: recoveredProjectId, sessionId: recoveredSessionId, runId: recoveredRunId,
        kind: 'completed', occurredAt: '2026-07-22T00:01:00.000Z', requiresAction: false,
        title: 'Task completed', status: 'succeeded',
      }],
      nextCursor: 'attention-recovered', hasMore: false,
      retention: { mode: 'source_event_history', earliestCursor: 'attention-baseline', latestCursor: 'attention-recovered' },
    };
  }
  const cursor = afterCursor || 'attention-baseline';
  return {
    items: [], nextCursor: cursor, hasMore: false,
    retention: { mode: 'source_event_history', earliestCursor: 'attention-baseline', latestCursor: cursor },
  };
}

async function startControlPlane() {
  const server = createServer((request, response) => {
    if (request.method === 'OPTIONS') return json(response, 204, {});
    const url = new URL(request.url, 'http://127.0.0.1');
    const pathname = url.pathname;
    if (request.method === 'GET' && pathname === '/waggle/v1/health') return json(response, 200, { status: 'ok' });
    if (request.method === 'GET' && pathname === '/waggle/v1/client/bootstrap') return json(response, 200, {
      server: { version: 'attention-gate-1.0.0', protocolVersion: 'v1.3' },
      capabilities: { eventStream: 'sse', confirmation: true, taskAttentionFeed: true },
    });
    if (request.method === 'GET' && pathname === '/waggle/v1/client/compatibility') return json(response, 200, {
      status: 'compatible', warnings: [], compatibility: {}, storage: {}, runtime: {},
    });
    if (request.method === 'GET' && pathname === '/waggle/v1/doctor') return json(response, 200, { status: 'ok' });
    if (request.method === 'GET' && pathname === '/waggle/v1/attention') {
      const afterCursor = url.searchParams.get('afterCursor') || undefined;
      state.attentionRequests.push({ afterCursor: Boolean(afterCursor), released: state.released });
      if (afterCursor === 'attention-baseline' && state.released && state.expiredCursorResponses === 0) {
        state.expiredCursorResponses += 1;
        return json(response, 410, { error: 'attention_cursor_expired', code: 'attention_cursor_expired' });
      }
      return json(response, 200, attentionPage(afterCursor));
    }
    if (request.method === 'GET' && pathname === '/waggle/v1/model-catalog') return json(response, 200, {
      version: 'attention-gate', generatedAt: '2026-07-22T00:00:00.000Z', source: { id: 'gate', version: '1' }, providers: [],
    });
    if (request.method === 'GET' && pathname === '/waggle/v1/model-connections') return json(response, 200, { modelConnections: [] });
    if (request.method === 'GET' && pathname === '/waggle/v1/projects') return json(response, 200, { projects: [project()] });
    if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}`) return json(response, 200, { project: project() });
    if (request.method === 'GET' && pathname === `/waggle/v1/projects/${recoveredProjectId}`) return json(response, 200, {
      project: {
        projectId: recoveredProjectId,
        displayName: 'Recovered attention workspace',
        status: 'active',
        metadata: {},
        createdAt: '2026-07-22T00:00:00.000Z',
        updatedAt: '2026-07-22T00:01:00.000Z',
      },
    });
    if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/sessions`) return json(response, 200, { sessions: [] });
    if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/agent-packages`) return json(response, 200, { packages: [] });
    if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/files`) return json(response, 200, { projectId, path: '.', entries: [], truncated: false });
    if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/artifacts`) return json(response, 200, { projectId, artifacts: [] });
    if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/filesystem`) return json(response, 404, { error: 'filesystem_unavailable' });
    if (request.method === 'POST' && pathname.endsWith('/cancel')) {
      state.cancelRequests += 1;
      return json(response, 200, { status: 'cancelled' });
    }
    return json(response, 404, { error: 'attention_gate_route_not_found' });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

export async function writeServerProfile(userDataDir, baseUrl, profileId = 'attention-gate', label = 'Attention gate') {
  const timestamp = new Date().toISOString();
  await mkdir(userDataDir, { recursive: true });
  await writeFile(path.join(userDataDir, 'server-profiles.json'), JSON.stringify({
    activeProfileId: profileId,
    profiles: [{ id: profileId, label, baseUrl, createdAt: timestamp, updatedAt: timestamp }],
    tokens: {},
  }));
}

async function waitForJson(url, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
    } catch { /* target is still starting */ }
    await delay(100);
  }
  throw new Error(`Timed out waiting for ${url}.`);
}

export class CdpClient {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (!message.id || !this.pending.has(message.id)) return;
      const pending = this.pending.get(message.id);
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    });
  }

  static async connect(url) {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      const timer = setTimeout(() => reject(new Error('Timed out connecting to Electron CDP.')), 10_000);
      socket.addEventListener('open', () => { clearTimeout(timer); resolve(new CdpClient(socket)); }, { once: true });
      socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Unable to connect to Electron CDP.')); }, { once: true });
    });
  }

  send(method, params = {}, timeoutMs = 30_000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`CDP ${method} timed out.`)); }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const response = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
    return response.result?.value;
  }

  close() { this.socket.close(); }
}

export async function waitForCondition(cdp, expression, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await cdp.eval(expression)) return;
    await delay(50);
  }
  throw new Error(`Timed out waiting for ${label}.`);
}

export async function launch(userDataDir, baseUrl, port = debugPort) {
  const child = spawn(electronPath, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    path.join(root, 'dist-electron/main/index.js'),
  ], { cwd: root, env: { ...process.env, VITE_WAGGLE_CONTROL_PLANE_URL: baseUrl }, stdio: ['ignore', 'pipe', 'pipe'] });
  let diagnostics = '';
  child.stdout.on('data', (chunk) => { diagnostics += chunk.toString(); });
  child.stderr.on('data', (chunk) => { diagnostics += chunk.toString(); });
  const targets = await waitForJson(`http://127.0.0.1:${port}/json/list`);
  const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
  if (!page) throw new Error('No Electron page target was available.');
  const cdp = await CdpClient.connect(page.webSocketDebuggerUrl);
  return { child, cdp, diagnostics: () => diagnostics };
}

export async function stop(instance) {
  const exited = new Promise((resolve) => instance.child.exitCode !== null ? resolve() : instance.child.once('exit', resolve));
  try { await instance.cdp.send('Browser.close', {}, 5_000); } catch { instance.child.kill(); }
  instance.cdp.close();
  const closed = await Promise.race([exited.then(() => true), delay(5_000).then(() => false)]);
  if (!closed) {
    instance.child.kill();
    await Promise.race([exited, delay(5_000)]);
  }
}

async function main() {
  if (!Number.isInteger(debugPort)) throw new Error('Attention recovery debug port must be an integer.');
  const userDataDir = await mkdtemp(path.join(tmpdir(), 'waggle-desktop-attention-'));
  const { server, baseUrl } = await startControlPlane();
  let first;
  let restored;
  try {
    await writeServerProfile(userDataDir, baseUrl);
    first = await launch(userDataDir, baseUrl);
    await waitForCondition(first.cdp, `Boolean(document.body?.innerText.includes('Control Plane connected') && location.hash.includes('/workbench/${projectId}'))`, 'initial connected Workbench');
    await waitForCondition(first.cdp, `(() => { try { const value = JSON.parse(localStorage.getItem('waggle.desktop.taskAttentionCursor') || '{}'); return value.cursor === 'attention-baseline'; } catch { return false; } })()`, 'initial attention high-water cursor');
    const requestsBeforeClose = state.attentionRequests.length;
    await stop(first);
    first = undefined;

    state.released = true;
    restored = await launch(userDataDir, baseUrl);
    await waitForCondition(restored.cdp, `document.querySelector('button[title="Open task activity"]')?.dataset.taskAttentionCount === '1'`, 'recovered task attention');
    const recovered = await restored.cdp.eval(`(async () => {
      const trigger = document.querySelector('button[title="Open task activity"]');
      trigger?.click();
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline && !document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]')) await new Promise((resolve) => setTimeout(resolve, 50));
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]');
      const text = dialog?.textContent || '';
      const open = Array.from(dialog?.querySelectorAll('button') || []).find((button) => button.textContent?.trim() === 'Open task');
      return { text, hasDialog: Boolean(dialog), hasOpen: Boolean(open), cursor: JSON.parse(localStorage.getItem('waggle.desktop.taskAttentionCursor') || '{}').cursor };
    })()`);
    if (!recovered.hasDialog || !recovered.hasOpen || !recovered.text.includes('1 item needs your attention') || !recovered.text.includes('Background task') || !recovered.text.includes('Completed')) {
      throw new Error(`Recovered attention was not understandable or actionable: ${JSON.stringify(recovered)}`);
    }
    for (const secret of [recoveredProjectId, recoveredSessionId, recoveredRunId, 'attn_recovered_terminal']) {
      if (recovered.text.includes(secret)) throw new Error('Recovered attention leaked an internal identifier in ordinary mode.');
    }
    if (recovered.cursor !== 'attention-recovered') throw new Error('Recovered cursor did not advance after Desktop restart.');

    await restored.cdp.send('Page.enable');
    const screenshot = await captureScreenshotWithRetry(() => restored.cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true }));
    await mkdir(artifactDir, { recursive: true });
    const screenshotPath = path.join(artifactDir, 'fe-attn-02-desktop-restart-recovery.png');
    await writeFile(screenshotPath, Buffer.from(screenshot.data, 'base64'));

    await restored.cdp.eval(`(() => {
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="drawer-task-activity"]');
      const open = Array.from(dialog?.querySelectorAll('button') || []).find((button) => button.textContent?.trim() === 'Open task');
      open?.click();
      return true;
    })()`);
    await waitForCondition(restored.cdp, `location.hash.includes('/workbench/${recoveredProjectId}/session/${recoveredSessionId}') && location.hash.includes('runId=${recoveredRunId}')`, 'exact recovered task route');
    if (state.cancelRequests !== 0) throw new Error('Attention recovery unexpectedly cancelled a Run.');
    if (state.attentionRequests.length <= requestsBeforeClose) throw new Error('Desktop restart did not resume the server attention feed.');
    if (state.expiredCursorResponses !== 1) throw new Error('Desktop restart did not exercise exactly one expired attention cursor response.');

    const report = {
      schemaVersion: 2,
      measuredAt: new Date().toISOString(),
      initialBaselineEstablished: true,
      resumedAfterDesktopClose: true,
      cursorAdvanced: true,
      expiredCursorResponses: state.expiredCursorResponses,
      retainedPagesRebuilt: true,
      exactRouteOpened: true,
      ordinaryModeIdentifiersHidden: true,
      cancelRequests: state.cancelRequests,
      passed: true,
    };
    await writeFile(path.join(artifactDir, 'latest.json'), `${JSON.stringify(report, null, 2)}\n`);
    console.log(`[desktop-attention-recovery] passed; artifact=${screenshotPath}`);
  } finally {
    if (first) await stop(first);
    if (restored) await stop(restored);
    await new Promise((resolve) => server.close(resolve));
    await rm(userDataDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
