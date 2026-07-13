import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const baseUrl = process.env.WAGGLE_CONTROL_PLANE_URL ?? process.env.VITE_WAGGLE_CONTROL_PLANE_URL ?? 'http://127.0.0.1:8787';
const requestedProjectId = process.env.WAGGLE_DESKTOP_LIVE_PROJECT_ID;
const requestedAgentLabel = process.env.WAGGLE_DESKTOP_LIVE_AGENT_LABEL?.trim();
const debugPort = Number(process.env.WAGGLE_DESKTOP_LIVE_DEBUG_PORT ?? 19333);
const task = process.env.WAGGLE_DESKTOP_LIVE_TASK ?? `Desktop UI live send ${Date.now()}: reply with one short sentence.`;
const expectedShellMarker = process.env.WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_MARKER;
const requireShellOutputInAssistant = process.env.WAGGLE_DESKTOP_LIVE_REQUIRE_SHELL_OUTPUT_IN_ASSISTANT === '1';
const autoApprove = process.env.WAGGLE_DESKTOP_LIVE_AUTO_APPROVE === '1';
const requestedDecision = process.env.WAGGLE_DESKTOP_LIVE_DECISION?.trim().toLowerCase();
const requireDecision = requestedDecision === 'approve' || requestedDecision === 'deny';
const liveDecision = requestedDecision === 'approve' || requestedDecision === 'deny'
  ? requestedDecision
  : autoApprove ? 'approve' : undefined;
const forceNewSession = process.env.WAGGLE_DESKTOP_LIVE_NEW_SESSION === '1';
const createManagedProject = process.env.WAGGLE_DESKTOP_LIVE_CREATE_MANAGED_PROJECT === '1';
const reviewDiffBeforeDecision = process.env.WAGGLE_DESKTOP_LIVE_REVIEW_DIFF === '1';
const requireRealtimeUi = process.env.WAGGLE_DESKTOP_LIVE_REQUIRE_REALTIME_UI === '1';
const requestedEventPreference = process.env.WAGGLE_DESKTOP_LIVE_EVENT_PREFERENCE === 'polling' ? 'polling' : undefined;
const expectLocalFilesystemError = process.env.WAGGLE_DESKTOP_LIVE_EXPECT_LOCAL_FILESYSTEM_ERROR === '1';
const approvalTimeoutMs = Math.max(30_000, Number(process.env.WAGGLE_DESKTOP_LIVE_APPROVAL_TIMEOUT_MS ?? 300_000));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function normalizedHostPath(value) {
  return typeof value === 'string' ? value.replaceAll('\\', '/').replace(/\/$/, '').toLowerCase() : '';
}

async function resolveLiveProjectId() {
  if (requestedProjectId) return requestedProjectId;
  if (createManagedProject || (!expectedShellMarker && !requireShellOutputInAssistant)) return undefined;

  const response = await fetch(`${baseUrl}/waggle/v1/projects`);
  if (!response.ok) throw new Error(`Unable to select a Direct Project for shell acceptance: ${response.status}`);
  const projects = (await response.json()).projects ?? [];
  const rootPath = normalizedHostPath(root);
  const managedDirectProjects = projects.filter((project) => project?.status === 'active'
    && project?.metadata?.createdFromTemplate === 'desktop-default'
    && project?.workspaceSummary?.classification === 'managed_workspace');
  const localProjects = projects.filter((project) => project?.status === 'active'
    && project?.workspaceSummary?.classification === 'local_folder');
  const selected = managedDirectProjects[0]
    ?? localProjects.find((project) => normalizedHostPath(project.workspaceSummary?.displayPath) === rootPath)
    ?? localProjects[0];
  const selectedId = selected?.projectId ?? selected?.id;
  if (!selectedId) {
    throw new Error('Shell acceptance requires a Direct local-folder Project. Open this repository in Desktop or set WAGGLE_DESKTOP_LIVE_PROJECT_ID explicitly.');
  }
  console.log(`[live-ui] selected Direct ${selected.workspaceSummary?.classification ?? 'workspace'} Project ${selectedId} for shell acceptance`);
  return selectedId;
}

async function writeServerProfile(userDataDir, url) {
  const now = new Date().toISOString();
  await mkdir(userDataDir, { recursive: true });
  await writeFile(path.join(userDataDir, 'server-profiles.json'), JSON.stringify({
    activeProfileId: 'waggle-desktop-default',
    profiles: [{ id: 'waggle-desktop-default', label: 'Default Control Plane', baseUrl: url, createdAt: now, updatedAt: now }],
    tokens: {},
  }, null, 2), 'utf8');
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
    await sleep(250);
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
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      }
    });
  }

  static connect(url) {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      socket.addEventListener('open', () => resolve(new CdpClient(socket)), { once: true });
      socket.addEventListener('error', () => reject(new Error(`Unable to connect CDP websocket: ${url}`)), { once: true });
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  async eval(expression, timeoutMs = 60000) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      timeout: timeoutMs,
    });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text ?? 'Runtime.evaluate failed');
    return result.result?.value;
  }

  close() {
    this.socket.close();
  }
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
  const waitText = async (text, timeout = 30000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (textOf().includes(text)) return true;
      await sleep(250);
    }
    throw new Error('Text not found: ' + text + '\nVisible text:\n' + textOf().slice(0, 2000));
  };
  const waitAppReady = async (timeout = 30000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const text = textOf();
      if (text.includes('Waggle') || text.includes('Connected') || text.includes('Connect')) return true;
      await sleep(250);
    }
    throw new Error('App did not render visible text.');
  };
  const waitNotConnecting = async (timeout = 30000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (!textOf().includes('Connecting')) return true;
      await sleep(250);
    }
    throw new Error('Control Plane connection did not leave Connecting state.');
  };
  const isWorkbenchReady = () => {
    const text = textOf();
    const rail = document.querySelector('nav[aria-label="Workbench activities"]');
    return text.includes('PROJECT') && ['Sessions', 'Files', 'Changes', 'Doctor'].every((label) => rail?.querySelector('button[aria-label="' + label + '"]'));
  };
  const waitWorkbenchReady = async (timeout = 30000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (isWorkbenchReady()) return true;
      await sleep(250);
    }
    throw new Error('Workbench did not render. Visible text:\n' + textOf().slice(0, 2000));
  };
  const setTextarea = async (value) => {
    const textarea = document.querySelector('textarea');
    if (!textarea) throw new Error('No textarea found. Visible text:\n' + textOf().slice(0, 1200));
    textarea.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    if (!setter) throw new Error('Textarea value setter is unavailable');
    setter.call(textarea, value);
    textarea.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
    textarea.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(200);
  };
  const setFirstTextInput = async (value) => {
    const input = document.querySelector('input[type="text"], input:not([type])');
    if (!input) throw new Error('No text input found. Visible text:\n' + textOf().slice(0, 1200));
    input.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!setter) throw new Error('Input value setter is unavailable');
    setter.call(input, value);
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(200);
  };
  const clickText = async (text) => {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const element = Array.from(document.querySelectorAll('button,a')).find((item) => visible(item) && (item.innerText || item.textContent || '').includes(text));
      if (element) {
        element.click();
        await sleep(500);
        return true;
      }
      await sleep(200);
    }
    throw new Error('Clickable text not found: ' + text + '\nVisible text:\n' + textOf().slice(0, 1600));
  };
  const clickSend = async () => {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const button = document.querySelector('button[title="Start task"],button[title="Send message"]');
      if (visible(button) && !button.disabled) {
        button.click();
        await sleep(500);
        return true;
      }
      await sleep(200);
    }
    throw new Error('No enabled send button. Visible text:\n' + textOf().slice(0, 1600));
  };
  const selectAgent = async (label) => {
    const trigger = document.querySelector('button[title="Agent package"]');
    if (!visible(trigger)) throw new Error('Agent package selector is unavailable.');
    trigger.click();
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const option = Array.from(document.querySelectorAll('[role="option"]')).find((item) => visible(item) && (item.innerText || item.textContent || '').trim().startsWith(label));
      if (option && option.getAttribute('aria-disabled') !== 'true') {
        option.click();
        await sleep(300);
        if ((trigger.innerText || trigger.textContent || '').includes(label)) return true;
      }
      await sleep(200);
    }
    throw new Error('Runnable AgentPackage not found: ' + label + '\nVisible text:\n' + textOf().slice(-2000));
  };
  const openProjectIfNeeded = async () => {
    if (isWorkbenchReady()) return true;
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      const item = Array.from(document.querySelectorAll('button,a')).find((element) => visible(element) && ((element.innerText || '').includes('Honeydo Agent Project') || (element.innerText || '').includes('Package Docs')));
      if (item) {
        item.click();
        await sleep(500);
        if (isWorkbenchReady()) return true;
      }
      await sleep(250);
    }
    throw new Error('Workbench did not open. Visible text:\n' + textOf().slice(0, 2000));
  };
  return { textOf, waitText, waitAppReady, waitNotConnecting, waitWorkbenchReady, setTextarea, setFirstTextInput, clickText, clickSend, selectAgent, openProjectIfNeeded, sleep };
})()
`;

async function main() {
  const health = await fetch(`${baseUrl}/waggle/v1/health`);
  if (!health.ok) throw new Error(`Control Plane health check failed: ${health.status}`);
  const resolvedProjectId = await resolveLiveProjectId();

  const userDataDir = await mkdtemp(path.join(tmpdir(), 'waggle-desktop-live-ui-'));
  await writeServerProfile(userDataDir, baseUrl);
  let electron;
  let cdp;

  try {
    electron = spawn(electronPath, [
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      path.join(root, 'dist-electron/main/index.js'),
    ], {
      cwd: root,
      env: { ...process.env, VITE_WAGGLE_CONTROL_PLANE_URL: baseUrl },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    electron.stdout.on('data', (chunk) => process.stdout.write(`[electron] ${chunk}`));
    electron.stderr.on('data', (chunk) => process.stderr.write(`[electron] ${chunk}`));

    const targets = await waitForJson(`http://127.0.0.1:${debugPort}/json/list`);
    const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl) ?? targets.find((target) => target.webSocketDebuggerUrl);
    if (!page) throw new Error('No debuggable Electron page target found.');

    cdp = await CdpClient.connect(page.webSocketDebuggerUrl);
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    const call = (body) => cdp.eval(`(async () => { const h = ${pageHelpers}; ${body} })()`);

    await call(`await h.waitAppReady(); if (h.textOf().includes('Connecting')) await h.waitNotConnecting(); if (!h.textOf().includes('Connected')) { await h.setFirstTextInput(${JSON.stringify(baseUrl)}); await h.clickText('Save & Connect'); } await h.waitText('Connected', 30000); ${
      createManagedProject
        ? "window.location.hash = '#/start'; await h.waitText('Recent Projects', 30000); await h.clickText('New Managed Workspace');"
        : resolvedProjectId ? `window.location.hash = ${JSON.stringify(`#/workbench/${resolvedProjectId}`)};` : 'await h.openProjectIfNeeded();'
    } await h.waitWorkbenchReady(30000); return true;`);
    if (requestedEventPreference === 'polling') {
      const workbenchHash = await call(`return location.hash;`);
      await call(`
        window.location.hash = '#/settings';
        await h.waitText('Desktop settings', 30000);
        const group = document.querySelector('[role="group"][aria-label="Live update transport"]');
        const polling = Array.from(group?.querySelectorAll('button') ?? [])
          .find((button) => button.textContent?.trim() === 'Polling only');
        if (!polling) throw new Error('Polling-only preference is unavailable');
        polling.click();
        await h.sleep(100);
        if (polling.getAttribute('aria-pressed') !== 'true'
          || localStorage.getItem('waggle.desktop.eventPreference') !== 'polling') {
          throw new Error('Polling-only preference did not apply');
        }
        window.location.hash = ${JSON.stringify(String(workbenchHash))};
        await h.waitWorkbenchReady(30000);
        return true;
      `);
    }
    if (forceNewSession) {
      await call(`await h.clickText('New Session'); await h.sleep(500); await h.waitWorkbenchReady(30000); return true;`);
    }
    if (requestedAgentLabel) {
      await call(`await h.selectAgent(${JSON.stringify(requestedAgentLabel)}); return true;`);
    }
    await call(`await h.setTextarea(${JSON.stringify(task)}); await h.clickSend(); return true;`);
    if (expectLocalFilesystemError) {
      await call(`await h.waitText('cannot access the selected local folder', 30000); await h.waitText('Run a local Desktop sidecar, or mount this folder', 30000); return true;`);
      console.log('[live-ui] expected local filesystem boundary guidance passed', JSON.stringify({ projectId: resolvedProjectId }));
      return;
    }
    await call(`await h.waitText(${JSON.stringify(task.slice(0, 60))}, 15000); await h.sleep(${requireRealtimeUi ? 100 : 2500}); const text = h.textOf(); if (text.includes('500 Internal Server Error')) throw new Error('UI still shows 500: ' + text.slice(0, 1500)); if (text.includes('Run setup failed')) throw new Error('UI still shows run setup failure: ' + text.slice(0, 1500)); return text.slice(0, 2000);`);
    const routeHash = await call(`const deadline = Date.now() + 30000; while (Date.now() < deadline) { if (location.hash.includes('/session/') && location.hash.includes('runId=')) return location.hash; await h.sleep(200); } throw new Error('Run route did not expose sessionId/runId: ' + location.hash);`);
    const routeMatch = String(routeHash).match(/#\/workbench\/([^/]+)\/session\/([^?]+)\?[^#]*runId=([^&]+)/);
    const routeProjectId = routeMatch ? decodeURIComponent(routeMatch[1]) : resolvedProjectId;
    const routeSessionId = routeMatch ? decodeURIComponent(routeMatch[2]) : undefined;
    let routeRunId = routeMatch ? decodeURIComponent(routeMatch[3]) : undefined;
    let realtimeSnapshots = 0;
    if (requestedEventPreference === 'polling') {
      await call(`await h.waitText('Polling live', 30000); return true;`);
    }
    if (requireRealtimeUi) {
      if (!routeSessionId || !routeRunId) throw new Error(`Realtime UI assertion requires a Session/Run route: ${routeHash}`);
      const distinctSnapshots = new Set();
      const realtimeDeadline = Date.now() + 60_000;
      while (Date.now() < realtimeDeadline && distinctSnapshots.size < 2) {
        const snapshot = await call(`
          const labels = Array.from(document.querySelectorAll('div')).filter((node) => node.children.length === 0 && (node.textContent?.trim() === 'Thinking' || node.textContent?.trim() === 'Waggle'));
          return labels.map((label) => label.parentElement?.innerText?.trim() ?? '').filter((text) => text.length > 10).join('\\n---\\n');
        `);
        if (snapshot) {
          const messagesResponse = await fetch(`${baseUrl}/waggle/v1/sessions/${routeSessionId}/messages`);
          const messages = messagesResponse.ok ? await messagesResponse.json() : { messages: [] };
          const durableAssistant = (messages.messages ?? []).some((message) => message?.role === 'assistant' && message?.metadata?.runId === routeRunId && typeof message.content === 'string' && message.content.trim());
          if (!durableAssistant) distinctSnapshots.add(snapshot);
          else break;
        }
        await sleep(120);
      }
      realtimeSnapshots = distinctSnapshots.size;
      if (realtimeSnapshots < 2) throw new Error(`Desktop did not expose incremental assistant UI before durable completion for run ${routeRunId}; snapshots=${realtimeSnapshots}`);
    }
    if (liveDecision) {
      const decisionLabel = liveDecision === 'approve' ? 'Approve once' : 'Deny';
      const decisionDeadline = Date.now() + approvalTimeoutMs;
      let actionRequired = false;
      let terminalStatus;
      while (Date.now() < decisionDeadline) {
        actionRequired = Boolean(await call(`return h.textOf().includes('Action required');`));
        if (actionRequired) break;
        const runResponse = await fetch(`${baseUrl}/waggle/v1/runs/${routeRunId}`);
        if (runResponse.ok) {
          const runRecord = await runResponse.json();
          if (['succeeded', 'failed', 'cancelled', 'expired'].includes(runRecord.status)) {
            terminalStatus = runRecord.status;
            break;
          }
        }
        await sleep(500);
      }
      if (actionRequired) {
        await call(`${reviewDiffBeforeDecision ? "await h.clickText('Review diff'); await h.waitText('DIFF', 30000);" : ''} await h.clickText(${JSON.stringify(decisionLabel)}); return true;`, 45_000);
      } else if (requireDecision) {
        throw new Error(`Expected an approval decision for run ${routeRunId}, but it reached ${terminalStatus ?? 'the approval timeout'} without Action required`);
      } else if (!terminalStatus) {
        throw new Error(`Timed out waiting for an optional approval or terminal state for run ${routeRunId}`);
      }
    }

    await sleep(5000);
    let created = routeMatch ? { id: decodeURIComponent(routeMatch[2]), sessionId: decodeURIComponent(routeMatch[2]), metadata: { title: task.slice(0, 80) } } : undefined;
    let createdProjectId = routeProjectId;
    const createdDeadline = Date.now() + 120000;
    while (!created && Date.now() < createdDeadline) {
      const projectsResponse = await fetch(`${baseUrl}/waggle/v1/projects`);
      if (!projectsResponse.ok) throw new Error(`Unable to list projects: ${projectsResponse.status}`);
      const projects = await projectsResponse.json();
      for (const project of projects.projects ?? []) {
        const candidateProjectId = project.projectId ?? project.id;
        if (!candidateProjectId) continue;
        const sessionsResponse = await fetch(`${baseUrl}/waggle/v1/projects/${candidateProjectId}/sessions`);
        if (!sessionsResponse.ok) continue;
        const sessions = await sessionsResponse.json();
        for (const candidate of (sessions.sessions ?? []).slice().reverse()) {
          const candidateSessionId = candidate.sessionId ?? candidate.id;
          const messagesResponse = await fetch(`${baseUrl}/waggle/v1/sessions/${candidateSessionId}/messages`);
          if (!messagesResponse.ok) continue;
          const messages = await messagesResponse.json();
          const hasExactUserMessage = (messages.messages ?? []).some((message) => message?.role === 'user' && message?.content === task);
          if (!hasExactUserMessage) continue;
          created = candidate;
          createdProjectId = candidateProjectId;
          break;
        }
        if (created) break;
      }
      if (!created) await sleep(750);
    }
    if (!created) throw new Error(`Could not find UI-created session for task: ${task}`);

    const sessionId = created.sessionId ?? created.id;
    const runsResponse = await fetch(`${baseUrl}/waggle/v1/sessions/${sessionId}/runs`);
    if (!runsResponse.ok) throw new Error(`Unable to list UI-created session runs: ${runsResponse.status}`);
    const runs = await runsResponse.json();
    if (!Array.isArray(runs.runs) || runs.runs.length < 1) throw new Error(`UI-created session has no runs: ${JSON.stringify(runs).slice(0, 1000)}`);
    const run = routeRunId ? runs.runs.find((candidate) => (candidate.id ?? candidate.runId) === routeRunId) ?? runs.runs.at(-1) : runs.runs.at(-1);
    const runId = routeRunId ?? run.id ?? run.runId;
    await call(`
      window.location.hash = ${JSON.stringify(`#/workbench/${createdProjectId}/session/${sessionId}?runId=${runId}`)};
      await h.waitText(${JSON.stringify(task.slice(0, 72))}, 30000);
      return true;
    `, 45000);

    let streamEventCount = 0;
    const streamDeadline = Date.now() + 45000;
    while (Date.now() < streamDeadline) {
      const eventsResponse = await fetch(`${baseUrl}/waggle/v1/runs/${runId}/events`);
      if (eventsResponse.ok) {
        const events = await eventsResponse.json();
        streamEventCount = (events.events ?? []).filter((event) => event?.type === 'message.delta').length;
        if (streamEventCount > 0) break;
      }
      await sleep(750);
    }
    if (streamEventCount === 0) throw new Error(`No message.delta events recorded for UI-created run ${runId}; UI would only receive final text.`);

    let expectedAssistantShellStdout;
    let shellExitCode;
    if (expectedShellMarker || requireShellOutputInAssistant) {
      let shellEvents = [];
      let shellPublicViews = [];
      let shellReady = false;
      let denied;
      let waitingForConfirmation;
      const shellDeadline = Date.now() + 120000;
      while (Date.now() < shellDeadline && !shellReady && !denied && !waitingForConfirmation) {
        const eventsResponse = await fetch(`${baseUrl}/waggle/v1/runs/${runId}/events`);
        if (!eventsResponse.ok) throw new Error(`Unable to list run events for shell assertion: ${eventsResponse.status}`);
        const events = await eventsResponse.json();
        const eventList = events.events ?? [];
        const publicViewOf = (value) => value?.publicView ?? value?.payload?.publicView ?? (value?.toolCallId && value?.title ? value : undefined);
        const toolNameOf = (value) => publicViewOf(value)?.toolName ?? value?.payload?.toolName ?? value?.toolName;
        const toolCallIdOf = (value) => publicViewOf(value)?.toolCallId ?? value?.payload?.toolCallId ?? value?.correlation?.toolCallId ?? value?.toolCallId;
        shellEvents = eventList.filter((event) => event?.type?.startsWith?.('tool.call') && toolNameOf(event) === 'shell.exec');

        const toolCallIds = [...new Set(shellEvents.map(toolCallIdOf).filter(Boolean))];
        const hydratedViews = [];
        for (const toolCallId of toolCallIds) {
          const detailResponse = await fetch(`${baseUrl}/waggle/v1/runs/${runId}/tool-calls/${encodeURIComponent(toolCallId)}`);
          if (detailResponse.ok) hydratedViews.push(await detailResponse.json());
          const outputResponse = await fetch(`${baseUrl}/waggle/v1/runs/${runId}/tool-calls/${encodeURIComponent(toolCallId)}/output?view=preview`);
          if (outputResponse.ok) {
            const output = await outputResponse.json();
            if (output.publicView) hydratedViews.push(output.publicView);
            else if (output.outputPreview) hydratedViews.push({ toolCallId, toolName: 'shell.exec', outputPreview: output.outputPreview });
          }
        }
        shellPublicViews = [
          ...shellEvents.map(publicViewOf).filter(Boolean),
          ...hydratedViews.filter((view) => toolNameOf(view) === 'shell.exec'),
        ];

        expectedAssistantShellStdout = shellPublicViews
          .map((view) => view?.outputPreview?.stdoutPreview)
          .find((value) => typeof value === 'string' && value.trim());
        shellExitCode = shellPublicViews
          .map((view) => view?.outputPreview?.exitCode)
          .find((value) => Number.isInteger(value));
        shellReady = shellEvents.some((event) => event.type === 'tool.call.completed')
          && shellPublicViews.some((view) => view?.status === 'succeeded');
        denied = shellReady ? undefined : shellEvents.find((event) => event.type === 'tool.call.denied')
          || shellPublicViews.find((view) => view?.status === 'denied');
        waitingForConfirmation = shellReady || liveDecision ? undefined : shellPublicViews.find((view) => view?.status === 'needs_approval')
          || eventList.find((event) => (event?.type === 'confirmation.required' || event?.type === 'confirmation.requested') && toolCallIds.includes(event?.correlation?.toolCallId ?? event?.payload?.toolCallId));
        if (!shellReady && !denied && !waitingForConfirmation) await sleep(750);
      }
      if (denied) throw new Error(`Shell tool was denied: ${JSON.stringify(denied).slice(0, 1000)}`);
      if (waitingForConfirmation) throw new Error(`Shell tool still requires confirmation and did not return stdout: ${JSON.stringify(waitingForConfirmation).slice(0, 1000)}`);
      if (shellEvents.length === 0 || shellPublicViews.length === 0) throw new Error(`No bounded shell ToolCall public view found for UI-created run ${runId}`);
      if (!shellReady) throw new Error(`Shell ToolCall for run ${runId} did not reach a canonical succeeded public state`);
      if (expectedShellMarker && shellExitCode !== 0) throw new Error(`Shell marker run ${runId} did not expose exitCode=0; exitCode=${shellExitCode}`);
      if (requireShellOutputInAssistant && !expectedAssistantShellStdout) {
        throw new Error(`Shell ToolCall for run ${runId} has no governed stdoutPreview for assistant comparison (WCP-FE-010); raw list/output fallbacks are intentionally forbidden`);
      }
    }

    let assistantMessage;
    const messageDeadline = Date.now() + 180000;
    while (Date.now() < messageDeadline) {
      const messagesResponse = await fetch(`${baseUrl}/waggle/v1/sessions/${sessionId}/messages`);
      if (messagesResponse.ok) {
        const messages = await messagesResponse.json();
        assistantMessage = (messages.messages ?? []).find((message) => message?.role === 'assistant' && message?.metadata?.runId === runId && typeof message.content === 'string' && message.content.trim());
        if (assistantMessage) break;
      }
      await sleep(1000);
    }
    if (!assistantMessage) throw new Error(`No assistant message recorded for UI-created run ${runId}`);
    if (expectedShellMarker && !assistantMessage.content.includes(expectedShellMarker)) {
      throw new Error(`Assistant did not report expected shell marker ${expectedShellMarker} for run ${runId}`);
    }
    if (requireShellOutputInAssistant && expectedAssistantShellStdout && !assistantMessage.content.includes(expectedAssistantShellStdout.trim())) {
      throw new Error(`Assistant did not receive/report actual shell stdout for run ${runId}. stdout=${JSON.stringify(expectedAssistantShellStdout.trim())} assistant=${JSON.stringify(assistantMessage.content.slice(0, 1000))}`);
    }

    const assistantVisibleText = assistantMessage.content
      .replace(/```(?:\w+)?\s*([\s\S]*?)```/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/(?:^|\s)[*_~>#-]+(?=\s|$)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const visibleNeedle = process.env.WAGGLE_DESKTOP_LIVE_EXPECT_TEXT
      ?? process.env.WAGGLE_TOOL_TEST_MARKER
      ?? assistantVisibleText.match(/[A-Za-z0-9_:-]{8,}/)?.[0]
      ?? assistantVisibleText.slice(0, Math.min(40, assistantVisibleText.length));
    await call(`await h.waitText(${JSON.stringify(visibleNeedle)}, 30000); return true;`);

    console.log('[live-ui] desktop UI send test passed', JSON.stringify({ projectId: createdProjectId, sessionId, runId, streamEventCount, realtimeSnapshots, eventPreference: requestedEventPreference ?? 'auto', decision: liveDecision, shellExitCode, shellStdoutPreview: Boolean(expectedAssistantShellStdout), title: created.metadata.title, assistantPreview: assistantMessage.content.slice(0, 80) }));
  } finally {
    cdp?.close();
    if (electron && !electron.killed) {
      electron.kill();
      await new Promise((resolve) => {
        electron.once('exit', resolve);
        setTimeout(resolve, 3000);
      });
    }
    await rm(userDataDir, { recursive: true, force: true }).catch((error) => {
      console.warn(`[live-ui] unable to remove temporary userDataDir ${userDataDir}: ${error instanceof Error ? error.message : error}`);
    });
  }
}

main().catch((error) => {
  console.error('[live-ui] failed:', error);
  process.exitCode = 1;
});
