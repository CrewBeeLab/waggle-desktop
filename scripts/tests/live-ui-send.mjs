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
const requestedReasoningEffort = process.env.WAGGLE_DESKTOP_LIVE_REASONING_EFFORT?.trim().toLowerCase();
const debugPort = Number(process.env.WAGGLE_DESKTOP_LIVE_DEBUG_PORT ?? 19333);
const task = process.env.WAGGLE_DESKTOP_LIVE_TASK ?? `Desktop UI live send ${Date.now()}: reply with one short sentence.`;
const expectedShellMarker = process.env.WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_MARKER;
const requireShellOutputInAssistant = process.env.WAGGLE_DESKTOP_LIVE_REQUIRE_SHELL_OUTPUT_IN_ASSISTANT === '1';
const requestedShellStatus = process.env.WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_STATUS?.trim().toLowerCase();
const expectedShellStatus = requestedShellStatus === 'failed' || requestedShellStatus === 'succeeded'
  ? requestedShellStatus
  : undefined;
const expectedShellStderrMarker = process.env.WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_STDERR;
const expectedShellExitCodeRaw = process.env.WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_EXIT_CODE?.trim().toLowerCase();
const expectNoShellExitCode = expectedShellExitCodeRaw === 'none';
const expectedShellExitCode = expectedShellExitCodeRaw && !expectNoShellExitCode
  ? Number(expectedShellExitCodeRaw)
  : undefined;
if (requestedShellStatus && !expectedShellStatus) throw new Error(`Unsupported WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_STATUS: ${requestedShellStatus}`);
if (expectedShellExitCodeRaw && !expectNoShellExitCode && !Number.isInteger(expectedShellExitCode)) {
  throw new Error(`Invalid WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_EXIT_CODE: ${expectedShellExitCodeRaw}`);
}
const shellAcceptanceRequested = Boolean(expectedShellMarker
  || requireShellOutputInAssistant
  || expectedShellStatus
  || expectedShellStderrMarker
  || expectedShellExitCodeRaw);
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
const requireToolProgressUi = process.env.WAGGLE_DESKTOP_LIVE_REQUIRE_TOOL_PROGRESS_UI === '1';
const recoverAgentPackageVersion = process.env.WAGGLE_DESKTOP_LIVE_RECOVER_AGENT_PACKAGE_VERSION === '1';
const minimumToolCallsRaw = process.env.WAGGLE_DESKTOP_LIVE_MIN_TOOL_CALLS?.trim();
const minimumToolCalls = minimumToolCallsRaw === undefined || minimumToolCallsRaw === '' ? 0 : Number(minimumToolCallsRaw);
if (!Number.isInteger(minimumToolCalls) || minimumToolCalls < 0) {
  throw new Error(`Invalid WAGGLE_DESKTOP_LIVE_MIN_TOOL_CALLS: ${minimumToolCallsRaw}`);
}
const verifySessionRename = process.env.WAGGLE_DESKTOP_LIVE_VERIFY_SESSION_RENAME === '1';
const verifySessionArchive = process.env.WAGGLE_DESKTOP_LIVE_VERIFY_SESSION_ARCHIVE === '1';
const requestedEventPreference = process.env.WAGGLE_DESKTOP_LIVE_EVENT_PREFERENCE === 'polling' ? 'polling' : undefined;
const expectLocalFilesystemError = process.env.WAGGLE_DESKTOP_LIVE_EXPECT_LOCAL_FILESYSTEM_ERROR === '1';
const approvalTimeoutMs = Math.max(30_000, Number(process.env.WAGGLE_DESKTOP_LIVE_APPROVAL_TIMEOUT_MS ?? 300_000));
const requestedCompletionTimeoutMs = Number(process.env.WAGGLE_DESKTOP_LIVE_COMPLETION_TIMEOUT_MS ?? 600_000);
if (!Number.isFinite(requestedCompletionTimeoutMs) || requestedCompletionTimeoutMs <= 0) {
  throw new Error(`Invalid WAGGLE_DESKTOP_LIVE_COMPLETION_TIMEOUT_MS: ${process.env.WAGGLE_DESKTOP_LIVE_COMPLETION_TIMEOUT_MS}`);
}
const completionTimeoutMs = Math.min(3_600_000, Math.max(60_000, requestedCompletionTimeoutMs));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const redactedNetworkTarget = (rawUrl) => {
  try {
    const url = new URL(rawUrl);
    const queryKeys = [...new Set(url.searchParams.keys())].sort();
    return `${url.pathname}${queryKeys.length > 0 ? `?${queryKeys.join('&')}` : ''}`;
  } catch {
    return '<invalid-url>';
  }
};

function normalizedHostPath(value) {
  return typeof value === 'string' ? value.replaceAll('\\', '/').replace(/\/$/, '').toLowerCase() : '';
}

async function resolveLiveProjectId() {
  if (requestedProjectId) return requestedProjectId;
  if (createManagedProject || !shellAcceptanceRequested) return undefined;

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

async function assertDebugPortAvailable() {
  try {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`, { signal: AbortSignal.timeout(750) });
    if (response.ok) throw new Error(`Live UI debug port ${debugPort} is already serving another Chromium target. Choose WAGGLE_DESKTOP_LIVE_DEBUG_PORT explicitly.`);
  } catch (error) {
    if (error instanceof Error && error.message.includes('already serving another Chromium target')) throw error;
  }
}

class CdpClient {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.networkRequests = [];
    this.socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject, timer } = this.pending.get(message.id);
        this.pending.delete(message.id);
        clearTimeout(timer);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      } else if (message.method === 'Network.requestWillBeSent') {
        this.networkRequests.push({
          target: redactedNetworkTarget(message.params?.request?.url),
          resourceType: typeof message.params?.type === 'string' ? message.params.type : 'Other',
        });
        if (this.networkRequests.length > 10_000) this.networkRequests.splice(0, this.networkRequests.length - 10_000);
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

  async eval(expression, timeoutMs = 60000) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      timeout: timeoutMs,
    }, Math.max(timeoutMs + 5000, 15000));
    if (result.exceptionDetails) {
      const description = result.exceptionDetails.exception?.description;
      const location = Number.isInteger(result.exceptionDetails.lineNumber)
        ? ` at ${result.exceptionDetails.lineNumber + 1}:${(result.exceptionDetails.columnNumber ?? 0) + 1}`
        : '';
      throw new Error(`${description ?? result.exceptionDetails.text ?? 'Runtime.evaluate failed'}${location}`);
    }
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
  const normalizeText = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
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
  const waitTextNormalized = async (text, timeout = 30000) => {
    const expected = normalizeText(text);
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (normalizeText(textOf()).includes(expected)) return true;
      await sleep(250);
    }
    throw new Error('Normalized text not found: ' + expected + '\nVisible text:\n' + textOf().slice(0, 2000));
  };
  const waitSelector = async (selector, timeout = 30000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const element = document.querySelector(selector);
      if (visible(element)) return element;
      await sleep(250);
    }
    throw new Error('Selector not found: ' + selector + '\nVisible text:\n' + textOf().slice(0, 2000));
  };
  const waitRunSubmission = async (expectedTask, previousHash, timeout = 60000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const text = textOf();
      if (location.hash !== previousHash && location.hash.includes('/session/') && location.hash.includes('runId=')) return true;
      if (text.includes(expectedTask)) return true;
      if (text.includes('Run setup failed') || text.includes('Task failed') || text.includes('500 Internal Server Error')) {
        throw new Error('Run submission failed before navigation. Visible text:\n' + text.slice(0, 2000));
      }
      await sleep(250);
    }
    throw new Error('Run submission did not navigate or expose the user message within ' + timeout + 'ms. Visible text:\n' + textOf().slice(0, 2000));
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
  const waitComposerReady = async (timeout = 30000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const textarea = document.querySelector('textarea');
      if (visible(textarea) && !textarea.disabled) return textarea;
      const text = textOf();
      if (text.includes('Run setup failed') || text.includes('Task failed') || text.includes('500 Internal Server Error')) {
        throw new Error('Composer recovery failed. Visible text:\n' + text.slice(0, 2000));
      }
      await sleep(250);
    }
    throw new Error('Composer did not become ready within ' + timeout + 'ms. Visible text:\n' + textOf().slice(0, 2000));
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
  const clickSend = async (expectedTask, previousHash) => {
    const waitForFeedback = async (clickedAt, method) => {
      const feedbackDeadline = Date.now() + 3000;
      while (Date.now() < feedbackDeadline) {
        const pendingMessage = document.querySelector('[data-message-delivery-status="sending"]');
        const starting = document.querySelector('[data-run-submission-status="starting"]');
        const header = document.querySelector('[data-run-header-status-label]');
        const routeAdvanced = location.hash !== previousHash && location.hash.includes('runId=');
        const activeHeader = header && !['Done', 'Ready', 'Failed', 'Cancelled', 'Timed out'].includes(header.dataset.runHeaderStatusLabel ?? '');
        if (pendingMessage || starting || (routeAdvanced && activeHeader)) {
          return {
            clickedAt,
            feedbackAt: Date.now(),
            method,
            feedback: { pendingMessage: Boolean(pendingMessage), starting: Boolean(starting), header: header?.dataset.runHeaderStatusLabel ?? null, routeAdvanced },
          };
        }
        await sleep(20);
      }
      throw new Error('Desktop did not acknowledge task submission before model output. Visible text:\\n' + textOf().slice(0, 1600));
    };
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const button = document.querySelector('button[title="Start task"],button[title="Send message"]');
      if (visible(button) && !button.disabled) {
        button.click();
        const clickedAt = Date.now();
        return waitForFeedback(clickedAt, 'button');
      }
      if (expectedTask && previousHash && location.hash !== previousHash && textOf().includes(expectedTask)) {
        const observedAt = Date.now();
        return { clickedAt: observedAt, feedbackAt: observedAt, method: 'route-advanced', feedback: { pendingMessage: false, starting: false, header: null, routeAdvanced: true } };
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
  const selectReasoningEffort = async (label) => {
    const trigger = document.querySelector('button[title="Reasoning effort"]');
    if (!visible(trigger)) throw new Error('Reasoning effort selector is unavailable.');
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
    throw new Error('Reasoning effort option not found: ' + label + '\nVisible text:\n' + textOf().slice(-2000));
  };
  const openProjectIfNeeded = async () => {
    if (isWorkbenchReady()) return true;
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      if (isWorkbenchReady()) return true;
      const item = Array.from(document.querySelectorAll('button[aria-label^="Open project "]')).find(visible);
      if (item) {
        item.click();
        await sleep(500);
        if (isWorkbenchReady()) return true;
      }
      if (textOf().includes('No projects yet')) {
        throw new Error('Workbench cannot open because this Control Plane has no active Project. Create a managed workspace or set WAGGLE_DESKTOP_LIVE_PROJECT_ID.');
      }
      await sleep(250);
    }
    throw new Error('Workbench did not open from the first visible semantic Project action. Visible text:\n' + textOf().slice(0, 2000));
  };
  return { textOf, waitText, waitTextNormalized, waitSelector, waitRunSubmission, waitAppReady, waitNotConnecting, waitWorkbenchReady, waitComposerReady, setTextarea, setFirstTextInput, clickText, clickSend, selectAgent, selectReasoningEffort, openProjectIfNeeded, sleep };
})()
`;

async function main() {
  if (verifySessionArchive && !forceNewSession) {
    throw new Error('Session archive verification requires WAGGLE_DESKTOP_LIVE_NEW_SESSION=1 so an existing user Session cannot be archived.');
  }
  const health = await fetch(`${baseUrl}/waggle/v1/health`);
  if (!health.ok) throw new Error(`Control Plane health check failed: ${health.status}`);
  const resolvedProjectId = await resolveLiveProjectId();
  await assertDebugPortAvailable();

  const userDataDir = await mkdtemp(path.join(tmpdir(), 'waggle-desktop-live-ui-'));
  await writeServerProfile(userDataDir, baseUrl);
  let electron;
  let cdp;
  let acceptanceProjectId;
  let acceptanceSessionId;
  let acceptanceRunId;
  let acceptanceSessionArchived = false;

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
    await cdp.send('Network.enable');
    const call = (body) => cdp.eval(`(async () => { const h = ${pageHelpers}; ${body} })()`);

    await call(`await h.waitAppReady(); if (h.textOf().includes('Connecting')) await h.waitNotConnecting(); if (!document.querySelector('button[title="Connection & Runtime"], button[title="Connection & Runtime diagnostics"]')) { await h.setFirstTextInput(${JSON.stringify(baseUrl)}); await h.clickText('Save & Connect'); } await h.waitSelector('button[title="Connection & Runtime"], button[title="Connection & Runtime diagnostics"]', 30000); ${
      createManagedProject
        ? "window.location.hash = '#/start'; await h.waitText('Recent Projects', 30000); await h.clickText('New Workspace');"
        : resolvedProjectId ? `window.location.hash = ${JSON.stringify(`#/workbench/${resolvedProjectId}`)};` : 'await h.openProjectIfNeeded();'
    } await h.waitWorkbenchReady(30000); return true;`);
    let eventTransportNetworkMarker = cdp.networkRequests.length;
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
        await h.sleep(500);
        return true;
      `);
      eventTransportNetworkMarker = cdp.networkRequests.length;
      await call(`window.location.hash = ${JSON.stringify(String(workbenchHash))}; await h.waitWorkbenchReady(30000); return true;`);
    }
    if (forceNewSession) {
      await call(`await h.clickText('New Session'); await h.waitWorkbenchReady(30000); await h.waitComposerReady(30000); return true;`);
    }
    await call(`await h.waitComposerReady(30000); return true;`);
    if (requestedAgentLabel) {
      await call(`await h.selectAgent(${JSON.stringify(requestedAgentLabel)}); return true;`);
    }
    if (requestedReasoningEffort) {
      const reasoningLabel = requestedReasoningEffort.slice(0, 1).toUpperCase() + requestedReasoningEffort.slice(1);
      if (!['Auto', 'Low', 'Medium', 'High'].includes(reasoningLabel)) {
        throw new Error(`Unsupported WAGGLE_DESKTOP_LIVE_REASONING_EFFORT: ${requestedReasoningEffort}`);
      }
      await call(`await h.selectReasoningEffort(${JSON.stringify(reasoningLabel)}); return true;`);
    }
    const uiSendStartedAt = Date.now();
    const routeBeforeSubmit = await call(`return location.hash;`);
    const sendReceipt = await call(`await h.setTextarea(${JSON.stringify(task)}); return h.clickSend(${JSON.stringify(task)}, ${JSON.stringify(routeBeforeSubmit)});`);
    const submissionFeedback = sendReceipt?.feedback;
    const submissionFeedbackAt = typeof sendReceipt?.feedbackAt === 'number' ? sendReceipt.feedbackAt : Date.now();
    if (expectLocalFilesystemError) {
      await call(`await h.waitText('cannot access the selected local folder', 30000); await h.waitText('Run a local Desktop sidecar, or mount this folder', 30000); return true;`);
      console.log('[live-ui] expected local filesystem boundary guidance passed', JSON.stringify({ projectId: resolvedProjectId, submissionFeedback }));
      return;
    }
    await call(`await h.waitRunSubmission(${JSON.stringify(task.slice(0, 60))}, ${JSON.stringify(routeBeforeSubmit)}, 60000); await h.sleep(${requireRealtimeUi ? 100 : 2500}); const text = h.textOf(); if (text.includes('500 Internal Server Error')) throw new Error('UI still shows 500: ' + text.slice(0, 1500)); if (text.includes('Run setup failed')) throw new Error('UI still shows run setup failure: ' + text.slice(0, 1500)); return text.slice(0, 2000);`);
    const routeHash = await call(`
      const deadline = Date.now() + 60000;
      let recoveryAttempted = false;
      while (Date.now() < deadline) {
        if (location.hash !== ${JSON.stringify(routeBeforeSubmit)} && location.hash.includes('/session/') && location.hash.includes('runId=')) return location.hash;
        const alerts = Array.from(document.querySelectorAll('[role="alert"]'))
          .filter((element) => element.getClientRects().length > 0)
          .map((element) => element.textContent?.trim())
          .filter(Boolean);
        const recovery = document.querySelector('button[data-run-error-action="new-session"]');
        if (${recoverAgentPackageVersion} && !recoveryAttempted && recovery && alerts.some((alert) => alert.includes('agent_package_version_mismatch'))) {
          recoveryAttempted = true;
          recovery.click();
          await h.sleep(200);
          continue;
        }
        if (alerts.length > 0 && !recoveryAttempted) throw new Error('Run creation failed before route advance. Alerts:\\n' + alerts.join('\\n---\\n'));
        await h.sleep(200);
      }
      throw new Error('Run route did not advance to a new sessionId/runId: ' + location.hash + '\\nVisible text tail:\\n' + h.textOf().slice(-2000));
    `);
    const routeMatch = String(routeHash).match(/#\/workbench\/([^/]+)\/session\/([^?]+)\?[^#]*runId=([^&]+)/);
    const routeProjectId = routeMatch ? decodeURIComponent(routeMatch[1]) : resolvedProjectId;
    const routeSessionId = routeMatch ? decodeURIComponent(routeMatch[2]) : undefined;
    let routeRunId = routeMatch ? decodeURIComponent(routeMatch[3]) : undefined;
    let realtimeSnapshots = 0;
    let observedRunningToolCallId;
    let pollingTransportVerified = false;
    if (requestedEventPreference === 'polling') {
      if (!routeRunId) throw new Error(`Polling transport assertion requires a Run route: ${routeHash}`);
      const replayTarget = `/waggle/v1/runs/${encodeURIComponent(routeRunId)}/events`;
      const colonStreamTarget = `${replayTarget}:stream`;
      const slashStreamTarget = `${replayTarget}/stream`;
      const networkDeadline = Date.now() + 30_000;
      let runRequests = [];
      while (Date.now() < networkDeadline) {
        runRequests = cdp.networkRequests.slice(eventTransportNetworkMarker).filter((request) => (
          request.target.split('?')[0] === replayTarget
          || request.target.split('?')[0] === colonStreamTarget
          || request.target.split('?')[0] === slashStreamTarget
        ));
        if (runRequests.some((request) => request.target.split('?')[0] === replayTarget)) break;
        await sleep(100);
      }
      const replayCount = runRequests.filter((request) => request.target.split('?')[0] === replayTarget).length;
      const streamCount = runRequests.filter((request) => {
        const path = request.target.split('?')[0];
        return path === colonStreamTarget || path === slashStreamTarget;
      }).length;
      if (replayCount < 1) throw new Error('Polling-only transport did not issue ordered RunEvent replay requests.');
      if (streamCount > 0) throw new Error(`Polling-only transport opened ${streamCount} SSE request(s).`);
      pollingTransportVerified = true;
    }
    if (requireRealtimeUi) {
      if (!routeSessionId || !routeRunId) throw new Error(`Realtime UI assertion requires a Session/Run route: ${routeHash}`);
      const distinctSnapshots = new Set();
      const realtimeDeadline = Date.now() + 60_000;
      let observedTerminalRunStatus;
      let nextRunStatusCheckAt = 0;
      while (Date.now() < realtimeDeadline && distinctSnapshots.size < 2) {
        const snapshot = await call(`
          const messages = Array.from(document.querySelectorAll('[data-message-role="assistant"]'));
          return messages.map((message) => [message.getAttribute('data-message-kind'), message.innerText?.trim() ?? ''].join(':')).filter((text) => text.length > 10).join('\\n---\\n');
        `);
        if (snapshot) {
          const messagesResponse = await fetch(`${baseUrl}/waggle/v1/sessions/${routeSessionId}/messages`);
          const messages = messagesResponse.ok ? await messagesResponse.json() : { messages: [] };
          const durableAssistant = (messages.messages ?? []).some((message) => message?.role === 'assistant' && message?.metadata?.runId === routeRunId && typeof message.content === 'string' && message.content.trim());
          if (!durableAssistant) distinctSnapshots.add(snapshot);
          else break;
        }
        if (Date.now() >= nextRunStatusCheckAt) {
          const runResponse = await fetch(`${baseUrl}/waggle/v1/runs/${routeRunId}`);
          if (runResponse.ok) {
            const runRecord = await runResponse.json();
            if (['failed', 'cancelled', 'expired'].includes(runRecord.status)) {
              observedTerminalRunStatus = runRecord.status;
              break;
            }
          }
          nextRunStatusCheckAt = Date.now() + 500;
        }
        await sleep(120);
      }
      realtimeSnapshots = distinctSnapshots.size;
      if (!observedTerminalRunStatus) {
        const terminalResponse = await fetch(`${baseUrl}/waggle/v1/runs/${routeRunId}`);
        if (terminalResponse.ok) {
          const terminalRecord = await terminalResponse.json();
          if (['failed', 'cancelled', 'expired'].includes(terminalRecord.status)) {
            observedTerminalRunStatus = terminalRecord.status;
          }
        }
      }
      if (observedTerminalRunStatus) {
        const visibleFailure = await call(`
          const deadline = Date.now() + 15000;
          let text = h.textOf();
          while (Date.now() < deadline) {
            text = h.textOf();
            if (text.includes('Run failed') || text.includes('Task failed') || text.includes('Model runtime adapter failed') || text.includes('Permission denied')) break;
            await h.sleep(250);
          }
          return text.slice(0, 2000);
        `);
        throw new Error(`Run reached ${observedTerminalRunStatus} before realtime completion. Visible UI:\n${visibleFailure}`);
      }
      if (realtimeSnapshots < 2) throw new Error(`Desktop did not expose incremental assistant UI before durable completion for run ${routeRunId}; snapshots=${realtimeSnapshots}`);
    }
    if (requireToolProgressUi) {
      if (!routeRunId) throw new Error(`Tool progress UI assertion requires a Run route: ${routeHash}`);
      const toolProgressDeadline = Date.now() + 150_000;
      while (Date.now() < toolProgressDeadline && !observedRunningToolCallId) {
        observedRunningToolCallId = await call(`
          const running = document.querySelector('[data-tool-call-id][data-tool-status="running"]');
          return running?.getAttribute('data-tool-call-id') ?? '';
        `);
        if (!observedRunningToolCallId) {
          try {
            const runResponse = await fetch(`${baseUrl}/waggle/v1/runs/${routeRunId}`);
            if (runResponse.ok) {
              const runRecord = await runResponse.json();
              if (['succeeded', 'failed', 'cancelled', 'expired'].includes(runRecord.status)) break;
            }
          } catch {
            // A transient Control Plane reconnect must not erase UI evidence already in the renderer.
          }
          await sleep(100);
        }
      }
      if (!observedRunningToolCallId) {
        throw new Error(`Desktop never displayed a running tool segment before run ${routeRunId} reached terminal state`);
      }
    }
    if (liveDecision) {
      const decisionDeadline = Date.now() + completionTimeoutMs;
      const decidedConfirmationIds = new Set();
      let terminalStatus;
      while (Date.now() < decisionDeadline) {
        const pendingConfirmationId = await call(`
          const card = Array.from(document.querySelectorAll('[data-approval-status="pending"][data-confirmation-id]'))
            .find((candidate) => candidate.getClientRects().length > 0);
          return card?.getAttribute('data-confirmation-id') ?? '';
        `);
        if (pendingConfirmationId && !decidedConfirmationIds.has(pendingConfirmationId)) {
          const decidedId = await call(`
            const card = Array.from(document.querySelectorAll('[data-approval-status="pending"][data-confirmation-id]'))
              .find((candidate) => candidate.getAttribute('data-confirmation-id') === ${JSON.stringify(pendingConfirmationId)} && candidate.getClientRects().length > 0);
            if (!card) throw new Error('Pending approval card disappeared before review');
            ${reviewDiffBeforeDecision ? "card.querySelector('[data-approval-review]')?.click();" : ''}
            const deadline = Date.now() + ${approvalTimeoutMs};
            let decision;
            while (Date.now() < deadline) {
              decision = card.querySelector('[data-approval-decision=${liveDecision}]');
              if (decision && !decision.disabled) break;
              await h.sleep(250);
            }
            if (!decision || decision.disabled) throw new Error('Approval decision did not become ready after governed review');
            decision.click();
            return card.getAttribute('data-confirmation-id');
          `, approvalTimeoutMs + 5000);
          decidedConfirmationIds.add(decidedId);
          await sleep(500);
          continue;
        }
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
      if (requireDecision && decidedConfirmationIds.size === 0) {
        throw new Error(`Expected an approval decision for run ${routeRunId}, but it reached ${terminalStatus ?? 'the approval timeout'} without Action required`);
      } else if (!terminalStatus) {
        throw new Error(`Timed out after ${completionTimeoutMs}ms while supervising approvals for run ${routeRunId}; decisions=${decidedConfirmationIds.size}`);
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
    acceptanceProjectId = createdProjectId;
    acceptanceSessionId = sessionId;
    const runsResponse = await fetch(`${baseUrl}/waggle/v1/sessions/${sessionId}/runs`);
    if (!runsResponse.ok) throw new Error(`Unable to list UI-created session runs: ${runsResponse.status}`);
    const runs = await runsResponse.json();
    if (!Array.isArray(runs.runs) || runs.runs.length < 1) throw new Error(`UI-created session has no runs: ${JSON.stringify(runs).slice(0, 1000)}`);
    const run = routeRunId ? runs.runs.find((candidate) => (candidate.id ?? candidate.runId) === routeRunId) ?? runs.runs.at(-1) : runs.runs.at(-1);
    const runId = routeRunId ?? run.id ?? run.runId;
    acceptanceRunId = runId;
    await call(`
      window.location.hash = ${JSON.stringify(`#/workbench/${createdProjectId}/session/${sessionId}?runId=${runId}`)};
      await h.waitText(${JSON.stringify(task.slice(0, 72))}, 30000);
      return true;
    `, 45000);

    let streamEventCount = 0;
    let publicEvents = [];
    const streamDeadline = Date.now() + 45000;
    while (Date.now() < streamDeadline) {
      const eventsResponse = await fetch(`${baseUrl}/waggle/v1/runs/${runId}/events`);
      if (eventsResponse.ok) {
        const events = await eventsResponse.json();
        publicEvents = events.events ?? [];
        streamEventCount = publicEvents.filter((event) => event?.type === 'message.delta').length;
        if (streamEventCount > 0) break;
      }
      await sleep(750);
    }
    if (streamEventCount === 0) throw new Error(`No message.delta events recorded for UI-created run ${runId}; UI would only receive final text.`);

    let expectedAssistantShellStdout;
    let shellExitCode;
    let shellStderrPreview;
    let shellToolCallId;
    let shellTerminalEventType;
    let shellTerminalStatus;
    if (shellAcceptanceRequested) {
      const expectedTerminalStatus = expectedShellStatus ?? 'succeeded';
      const expectedTerminalEventType = expectedTerminalStatus === 'failed' ? 'tool.call.failed' : 'tool.call.completed';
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
        shellStderrPreview = shellPublicViews
          .map((view) => view?.outputPreview?.stderrPreview ?? view?.outputPreview?.content)
          .find((value) => typeof value === 'string' && value.trim());
        shellExitCode = shellPublicViews
          .map((view) => view?.outputPreview?.exitCode)
          .find((value) => Number.isInteger(value));
        const terminalEvents = shellEvents.filter((event) => ['tool.call.completed', 'tool.call.failed', 'tool.call.denied'].includes(event.type));
        const terminalPublicViews = shellPublicViews.filter((view) => ['succeeded', 'failed', 'denied'].includes(view?.status));
        shellToolCallId = shellToolCallId ?? toolCallIds.at(-1);
        shellTerminalEventType = terminalEvents.at(-1)?.type;
        shellTerminalStatus = terminalPublicViews.at(-1)?.status;
        shellReady = terminalEvents.some((event) => event.type === expectedTerminalEventType)
          && terminalPublicViews.some((view) => view?.status === expectedTerminalStatus);
        denied = shellReady ? undefined : shellEvents.find((event) => event.type === 'tool.call.denied')
          || shellPublicViews.find((view) => view?.status === 'denied');
        waitingForConfirmation = shellReady || liveDecision ? undefined : shellPublicViews.find((view) => view?.status === 'needs_approval')
          || eventList.find((event) => (event?.type === 'confirmation.required' || event?.type === 'confirmation.requested') && toolCallIds.includes(event?.correlation?.toolCallId ?? event?.payload?.toolCallId));
        if (!shellReady && !denied && !waitingForConfirmation) await sleep(750);
      }
      if (denied) throw new Error(`Shell tool was denied: ${JSON.stringify(denied).slice(0, 1000)}`);
      if (waitingForConfirmation) throw new Error(`Shell tool still requires confirmation and did not return stdout: ${JSON.stringify(waitingForConfirmation).slice(0, 1000)}`);
      if (shellEvents.length === 0 || shellPublicViews.length === 0) throw new Error(`No bounded shell ToolCall public view found for UI-created run ${runId}`);
      if (!shellReady) throw new Error(`Shell ToolCall for run ${runId} did not reach canonical ${expectedTerminalStatus}/${expectedTerminalEventType}; observed=${shellTerminalStatus}/${shellTerminalEventType}`);
      const unexpectedTerminalEventType = expectedTerminalEventType === 'tool.call.failed' ? 'tool.call.completed' : 'tool.call.failed';
      if (shellEvents.some((event) => event.type === unexpectedTerminalEventType)) {
        throw new Error(`Shell ToolCall for run ${runId} emitted conflicting terminal event ${unexpectedTerminalEventType}`);
      }
      const terminalStatuses = shellPublicViews.map((view) => view?.status).filter((status) => ['succeeded', 'failed', 'denied'].includes(status));
      if (terminalStatuses.some((status) => status !== expectedTerminalStatus)) {
        throw new Error(`Shell ToolCall public views disagree for run ${runId}: ${JSON.stringify(terminalStatuses)}`);
      }
      if ((expectedShellMarker || expectedTerminalStatus === 'succeeded') && expectedShellExitCode === undefined && !expectNoShellExitCode && shellExitCode !== 0) {
        throw new Error(`Succeeded shell run ${runId} did not expose exitCode=0; exitCode=${shellExitCode}`);
      }
      if (expectNoShellExitCode && shellExitCode !== undefined) throw new Error(`Shell run ${runId} unexpectedly exposed exitCode=${shellExitCode}`);
      if (expectedShellExitCode !== undefined && shellExitCode !== expectedShellExitCode) {
        throw new Error(`Shell run ${runId} expected exitCode=${expectedShellExitCode}; observed=${shellExitCode}`);
      }
      if (expectedShellStderrMarker && !shellStderrPreview?.includes(expectedShellStderrMarker)) {
        throw new Error(`Shell run ${runId} did not expose expected stderr marker ${expectedShellStderrMarker}; stderr=${JSON.stringify(shellStderrPreview)}`);
      }
      if (requireShellOutputInAssistant && !expectedAssistantShellStdout) {
        throw new Error(`Shell ToolCall for run ${runId} has no governed stdoutPreview for assistant comparison (WCP-FE-010); raw list/output fallbacks are intentionally forbidden`);
      }
      if (!shellToolCallId) throw new Error(`Shell ToolCall for run ${runId} has no public toolCallId`);
      await call(`
        const selector = ${JSON.stringify(`[data-tool-call-id="${shellToolCallId}"][data-tool-status="${expectedTerminalStatus}"]`)};
        const deadline = Date.now() + 30000;
        let tool;
        while (Date.now() < deadline) {
          tool = document.querySelector(selector);
          if (tool) break;
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
        if (!tool) throw new Error('Timeline did not render canonical shell status: ' + selector);
        const expectedStderr = ${JSON.stringify(expectedShellStderrMarker ?? '')};
        if (expectedStderr && !tool.parentElement?.textContent?.includes(expectedStderr)) {
          tool.click();
          const detailDeadline = Date.now() + 5000;
          while (Date.now() < detailDeadline && !tool.parentElement?.textContent?.includes(expectedStderr)) {
            await new Promise((resolve) => setTimeout(resolve, 100));
          }
          if (!tool.parentElement?.textContent?.includes(expectedStderr)) throw new Error('Timeline tool details omitted expected stderr marker: ' + expectedStderr);
        }
        return true;
      `, 45000);
    }

    let assistantMessage;
    const messageDeadline = Date.now() + completionTimeoutMs;
    while (Date.now() < messageDeadline) {
      const messagesResponse = await fetch(`${baseUrl}/waggle/v1/sessions/${sessionId}/messages`);
      if (messagesResponse.ok) {
        const messages = await messagesResponse.json();
        assistantMessage = (messages.messages ?? []).find((message) => message?.role === 'assistant' && message?.metadata?.runId === runId && typeof message.content === 'string' && message.content.trim());
        if (assistantMessage) break;
      }
      await sleep(1000);
    }
    if (!assistantMessage) {
      const [runResponse, eventsResponse] = await Promise.all([
        fetch(`${baseUrl}/waggle/v1/runs/${runId}`),
        fetch(`${baseUrl}/waggle/v1/runs/${runId}/events`),
      ]);
      const latestRun = runResponse.ok ? await runResponse.json() : undefined;
      const latestEvents = eventsResponse.ok ? (await eventsResponse.json()).events ?? [] : [];
      const latestEvent = latestEvents.at(-1);
      throw new Error(`Run ${runId} produced no durable assistant message within ${completionTimeoutMs}ms; status=${latestRun?.status ?? `http_${runResponse.status}`}; eventCount=${latestEvents.length}; lastSequence=${latestEvent?.sequence ?? 'none'}; lastEventType=${latestEvent?.type ?? 'none'}`);
    }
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
    await call(`await h.waitTextNormalized(${JSON.stringify(visibleNeedle)}, 30000); return true;`);

    let sessionRenameVerified = false;
    if (verifySessionRename) {
      const renameMarker = `UI rename acceptance ${Date.now()}`;
      const originalTitle = await call(`
        const selected = document.querySelector('button[aria-current="page"][data-session-id=${JSON.stringify(sessionId)}]');
        const title = selected?.querySelector('span.truncate')?.textContent?.trim();
        if (!selected || !title) throw new Error('Selected Session title is unavailable before rename verification.');
        return title;
      `);

      const renameThroughUi = async (nextTitle, { verifyEmptyGuard = false } = {}) => {
        await call(`
          const selected = document.querySelector('button[aria-current="page"][data-session-id=${JSON.stringify(sessionId)}]');
          const trigger = selected?.parentElement?.querySelector('button[data-session-actions-trigger]');
          if (!trigger) throw new Error('Selected Session action trigger is unavailable.');
          trigger.click();
          const menuDeadline = Date.now() + 5000;
          let rename;
          while (Date.now() < menuDeadline) {
            const menu = document.querySelector('[role="menu"][data-session-actions-menu]');
            rename = Array.from(menu?.querySelectorAll('[role="menuitem"]') ?? []).find((item) => item.textContent?.trim() === 'Rename session');
            if (rename) break;
            await h.sleep(50);
          }
          if (!rename) throw new Error('Rename session menu item is unavailable.');
          rename.click();
          const deadline = Date.now() + 5000;
          let input;
          let save;
          while (Date.now() < deadline) {
            const dialog = document.querySelector('[role="dialog"][aria-labelledby="session-action-dialog-title"]');
            input = dialog?.querySelector('#session-title-input');
            save = Array.from(dialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Save title');
            if (input && save) break;
            await h.sleep(50);
          }
          if (!input || !save) throw new Error('Rename Session dialog did not become interactive.');
          const setValue = (value) => {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
            if (!setter) throw new Error('Session title input setter is unavailable.');
            setter.call(input, value);
            input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
          };
          if (${verifyEmptyGuard}) {
            setValue('   ');
            await h.sleep(80);
            if (!save.disabled) throw new Error('Rename Session allowed an empty title to be submitted.');
          }
          setValue(${JSON.stringify(nextTitle)});
          await h.sleep(80);
          if (save.disabled) throw new Error('Rename Session did not enable Save title for a valid changed title.');
          save.click();
          return true;
        `);
        await call(`
          const expected = ${JSON.stringify(nextTitle)};
          const deadline = Date.now() + 15000;
          while (Date.now() < deadline) {
            const selected = document.querySelector('button[aria-current="page"][data-session-id=${JSON.stringify(sessionId)}]');
            const rowTitle = selected?.querySelector('span.truncate')?.textContent?.trim();
            const switcherTitle = document.querySelector('button[title="Switch session"] span')?.textContent?.trim();
            if (rowTitle === expected && switcherTitle === expected && !document.querySelector('[role="dialog"][aria-labelledby="session-action-dialog-title"]')) return true;
            await h.sleep(100);
          }
          throw new Error('Renamed Session did not update both navigation surfaces: ' + h.textOf().slice(0, 1600));
        `);
      };

      const reloadAndAssertTitle = async (expectedTitle) => {
        await cdp.send('Page.reload', { ignoreCache: true });
        await call(`
          await h.waitAppReady(30000);
          await h.waitWorkbenchReady(30000);
          const expected = ${JSON.stringify(expectedTitle)};
          const deadline = Date.now() + 30000;
          while (Date.now() < deadline) {
            const selected = document.querySelector('button[aria-current="page"][data-session-id=${JSON.stringify(sessionId)}]');
            const rowTitle = selected?.querySelector('span.truncate')?.textContent?.trim();
            const switcherTitle = document.querySelector('button[title="Switch session"] span')?.textContent?.trim();
            if (rowTitle === expected && switcherTitle === expected) return true;
            await h.sleep(150);
          }
          throw new Error('Session title did not persist after renderer reload: expected=' + expected + '\\n' + h.textOf().slice(0, 1600));
        `, 45_000);
      };

      await renameThroughUi(renameMarker, { verifyEmptyGuard: true });
      await reloadAndAssertTitle(renameMarker);
      await renameThroughUi(originalTitle);
      await reloadAndAssertTitle(originalTitle);
      sessionRenameVerified = true;
    }

    const finalEventsResponse = await fetch(`${baseUrl}/waggle/v1/runs/${runId}/events`);
    if (finalEventsResponse.ok) {
      const finalEvents = await finalEventsResponse.json();
      publicEvents = finalEvents.events ?? publicEvents;
      streamEventCount = publicEvents.filter((event) => event?.type === 'message.delta').length;
    }

    let verifiedToolCallCount = 0;
    if (minimumToolCalls > 0) {
      const lifecycleTypes = new Set(['tool.call.started', 'tool.call.completed', 'tool.call.failed', 'tool.call.denied']);
      const terminalTypes = new Set(['tool.call.completed', 'tool.call.failed', 'tool.call.denied']);
      const lifecycle = new Map();
      for (const event of publicEvents.filter((candidate) => lifecycleTypes.has(candidate?.type))) {
        const toolCallId = event?.payload?.publicView?.toolCallId ?? event?.payload?.toolCallId ?? event?.correlation?.toolCallId;
        if (typeof toolCallId !== 'string' || toolCallId.length === 0) throw new Error('Tool lifecycle event is missing its public ToolCall correlation.');
        const entry = lifecycle.get(toolCallId) ?? { started: [], terminal: [] };
        if (event.type === 'tool.call.started') entry.started.push(event);
        else if (terminalTypes.has(event.type)) entry.terminal.push(event);
        lifecycle.set(toolCallId, entry);
      }
      verifiedToolCallCount = lifecycle.size;
      if (verifiedToolCallCount < minimumToolCalls) {
        throw new Error(`Run produced ${verifiedToolCallCount} unique ToolCalls; expected at least ${minimumToolCalls}.`);
      }
      for (const entry of lifecycle.values()) {
        if (entry.started.length !== 1 || entry.terminal.length !== 1) {
          throw new Error(`Tool lifecycle is not unique: started=${entry.started.length}; terminal=${entry.terminal.length}.`);
        }
        if (!(entry.started[0].sequence < entry.terminal[0].sequence)) throw new Error('Tool terminal event did not follow its started event.');
      }
      const renderedToolCallCount = await call(`
        const ids = new Set(Array.from(document.querySelectorAll('[data-tool-call-id]'))
          .map((element) => element.getAttribute('data-tool-call-id'))
          .filter(Boolean));
        return ids.size;
      `);
      if (renderedToolCallCount < minimumToolCalls) {
        throw new Error(`Desktop rendered ${renderedToolCallCount} unique tool cards; expected at least ${minimumToolCalls}.`);
      }
    }

    const eventAt = (event) => event?.timestamp ? Date.parse(event.timestamp) : undefined;
    const runCreatedEvent = publicEvents.find((event) => event?.type === 'run.created');
    const thinkingEvent = publicEvents.find((event) => (event?.type === 'message.delta' || event?.type === 'message.part.delta') && event?.payload?.kind === 'thinking');
    const answerEvent = publicEvents.find((event) => (event?.type === 'message.delta' || event?.type === 'message.part.delta') && event?.payload?.kind !== 'thinking');
    const toolStartedEvent = publicEvents.find((event) => event?.type === 'tool.call.started');
    const toolCompletedEvent = publicEvents.find((event) => event?.type === 'tool.call.completed' || event?.type === 'tool.call.failed' || event?.type === 'tool.call.denied');
    const confirmationRequiredEvent = publicEvents.find((event) => event?.type === 'confirmation.required' || event?.type === 'confirmation.requested');
    const confirmationResolvedEvent = publicEvents.find((event) => event?.type === 'confirmation.resolved' || event?.type === 'confirmation.recorded');
    const terminalEvent = publicEvents.find((event) => ['run.succeeded', 'run.failed', 'run.cancelled', 'run.expired'].includes(event?.type));
    const createdAt = eventAt(runCreatedEvent);
    const timing = {
      submitToVisibleFeedbackMs: submissionFeedbackAt - uiSendStartedAt,
      clickToVisibleFeedbackMs: typeof sendReceipt?.clickedAt === 'number' ? submissionFeedbackAt - sendReceipt.clickedAt : undefined,
      submitToRunCreatedMs: createdAt === undefined ? undefined : createdAt - uiSendStartedAt,
      runCreatedToFirstThinkingMs: createdAt === undefined || eventAt(thinkingEvent) === undefined ? undefined : eventAt(thinkingEvent) - createdAt,
      runCreatedToToolStartedMs: createdAt === undefined || eventAt(toolStartedEvent) === undefined ? undefined : eventAt(toolStartedEvent) - createdAt,
      toolLifecycleMs: eventAt(toolStartedEvent) === undefined || eventAt(toolCompletedEvent) === undefined ? undefined : eventAt(toolCompletedEvent) - eventAt(toolStartedEvent),
      reportedToolDurationMs: Number.isFinite(toolCompletedEvent?.payload?.publicView?.durationMs) ? toolCompletedEvent.payload.publicView.durationMs : undefined,
      toolStartedToConfirmationRequiredMs: eventAt(toolStartedEvent) === undefined || eventAt(confirmationRequiredEvent) === undefined ? undefined : eventAt(confirmationRequiredEvent) - eventAt(toolStartedEvent),
      confirmationRequiredToResolvedMs: eventAt(confirmationRequiredEvent) === undefined || eventAt(confirmationResolvedEvent) === undefined ? undefined : eventAt(confirmationResolvedEvent) - eventAt(confirmationRequiredEvent),
      confirmationResolvedToToolCompletedMs: eventAt(confirmationResolvedEvent) === undefined || eventAt(toolCompletedEvent) === undefined ? undefined : eventAt(toolCompletedEvent) - eventAt(confirmationResolvedEvent),
      toolCompletedToFirstAnswerMs: eventAt(toolCompletedEvent) === undefined || eventAt(answerEvent) === undefined ? undefined : eventAt(answerEvent) - eventAt(toolCompletedEvent),
      runCreatedToFirstAnswerMs: createdAt === undefined || eventAt(answerEvent) === undefined ? undefined : eventAt(answerEvent) - createdAt,
      firstAnswerToTerminalMs: eventAt(answerEvent) === undefined || eventAt(terminalEvent) === undefined ? undefined : eventAt(terminalEvent) - eventAt(answerEvent),
      totalRunMs: createdAt === undefined || eventAt(terminalEvent) === undefined ? undefined : eventAt(terminalEvent) - createdAt,
    };

    let sessionArchiveVerified = false;
    if (verifySessionArchive) {
      await call(`
        const selected = document.querySelector('button[aria-current="page"][data-session-id=${JSON.stringify(sessionId)}]');
        const trigger = selected?.parentElement?.querySelector('button[data-session-actions-trigger]');
        if (!trigger) throw new Error('Selected Session action trigger is unavailable.');
        trigger.click();
        const menuDeadline = Date.now() + 5000;
        let archive;
        while (Date.now() < menuDeadline) {
          const menu = document.querySelector('[role="menu"][data-session-actions-menu]');
          archive = Array.from(menu?.querySelectorAll('[role="menuitem"]') ?? []).find((item) => item.textContent?.trim() === 'Archive session');
          if (archive) break;
          await h.sleep(50);
        }
        if (!archive) throw new Error('Archive session menu item is unavailable.');
        archive.click();
        const deadline = Date.now() + 5000;
        let dialog;
        let cancel;
        let confirm;
        while (Date.now() < deadline) {
          dialog = document.querySelector('[role="dialog"][aria-labelledby="session-action-dialog-title"]');
          cancel = Array.from(dialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Cancel');
          confirm = Array.from(dialog?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === 'Archive session');
          if (dialog && cancel && confirm && document.activeElement === cancel) break;
          await h.sleep(50);
        }
        if (!dialog || !cancel || !confirm || document.activeElement !== cancel) {
          throw new Error('Archive Session did not open with safe focus on Cancel.');
        }
        confirm.click();
        return true;
      `);
      await call(`
        const deadline = Date.now() + 20000;
        while (Date.now() < deadline) {
          const archivedRow = document.querySelector('button[data-session-id=${JSON.stringify(sessionId)}]');
          const archivedRoute = location.hash.includes(${JSON.stringify(`/session/${sessionId}`)});
          const dialog = document.querySelector('[role="dialog"][aria-labelledby="session-action-dialog-title"]');
          if (!archivedRow && !archivedRoute && !dialog) return true;
          await h.sleep(100);
        }
        throw new Error('Archived Session remained in the active navigation or route: ' + location.hash + '\\n' + h.textOf().slice(0, 1600));
      `);

      const activeSessionsResponse = await fetch(`${baseUrl}/waggle/v1/projects/${createdProjectId}/sessions`);
      if (!activeSessionsResponse.ok) throw new Error(`Unable to verify active Sessions after archive: ${activeSessionsResponse.status}`);
      const activeSessions = (await activeSessionsResponse.json()).sessions ?? [];
      if (activeSessions.some((candidate) => (candidate.sessionId ?? candidate.id) === sessionId)) {
        throw new Error(`Archived Session ${sessionId} remained in the default active Session list.`);
      }

      const historicalSessionsResponse = await fetch(`${baseUrl}/waggle/v1/projects/${createdProjectId}/sessions?includeArchived=true`);
      if (!historicalSessionsResponse.ok) throw new Error(`Unable to verify archived Session history: ${historicalSessionsResponse.status}`);
      const historicalSessions = (await historicalSessionsResponse.json()).sessions ?? [];
      const archivedSession = historicalSessions.find((candidate) => (candidate.sessionId ?? candidate.id) === sessionId);
      if (archivedSession?.status !== 'archived') {
        throw new Error(`Session ${sessionId} was not returned as archived: ${JSON.stringify(archivedSession)}`);
      }

      await cdp.send('Page.reload', { ignoreCache: true });
      await call(`
        await h.waitAppReady(30000);
        await h.waitWorkbenchReady(30000);
        if (document.querySelector('button[data-session-id=${JSON.stringify(sessionId)}]')) throw new Error('Archived Session returned after renderer reload.');
        if (location.hash.includes(${JSON.stringify(`/session/${sessionId}`)})) throw new Error('Renderer restored the archived Session route after reload: ' + location.hash);
        return true;
      `, 45_000);
      sessionArchiveVerified = true;
      acceptanceSessionArchived = true;
    }

    console.log('[live-ui] desktop UI send test passed', JSON.stringify({ projectId: createdProjectId, sessionId, runId, streamEventCount, verifiedToolCallCount, realtimeSnapshots, observedRunningToolCallId, sessionRenameVerified, sessionArchiveVerified, submissionFeedback, submissionMethod: sendReceipt?.method, timing, eventPreference: requestedEventPreference ?? 'auto', pollingTransportVerified, decision: liveDecision, shellToolCallId, shellTerminalStatus, shellTerminalEventType, shellExitCode, shellStdoutPreview: Boolean(expectedAssistantShellStdout), shellStderrPreview: Boolean(shellStderrPreview), title: created.metadata.title, assistantPreview: assistantMessage.content.slice(0, 80) }));
  } finally {
    if (forceNewSession && acceptanceProjectId && acceptanceSessionId && !acceptanceSessionArchived) {
      if (acceptanceRunId) {
        try {
          const runResponse = await fetch(`${baseUrl}/waggle/v1/runs/${acceptanceRunId}`);
          const latestRun = runResponse.ok ? await runResponse.json() : undefined;
          const terminalStatuses = new Set(['succeeded', 'failed', 'cancelled', 'expired']);
          if (!latestRun?.status || !terminalStatuses.has(latestRun.status)) {
            const cancelResponse = await fetch(`${baseUrl}/waggle/v1/runs/${acceptanceRunId}/cancel`, { method: 'POST' });
            if (!cancelResponse.ok) console.warn(`[live-ui] cleanup could not cancel test Run: ${cancelResponse.status}`);
          }
        } catch (error) {
          console.warn(`[live-ui] cleanup could not inspect/cancel test Run: ${error instanceof Error ? error.message : error}`);
        }
      }
      try {
        const archiveResponse = await fetch(`${baseUrl}/waggle/v1/projects/${acceptanceProjectId}/sessions/${acceptanceSessionId}/archive`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ archivedBy: 'desktop:live-acceptance' }),
        });
        if (!archiveResponse.ok) console.warn(`[live-ui] cleanup could not archive test Session: ${archiveResponse.status}`);
        else console.log('[live-ui] cleaned up failed test Session');
      } catch (error) {
        console.warn(`[live-ui] cleanup could not archive test Session: ${error instanceof Error ? error.message : error}`);
      }
    }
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
