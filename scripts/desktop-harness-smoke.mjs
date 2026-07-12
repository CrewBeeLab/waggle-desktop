import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import electronPath from 'electron';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const configuredMockPort = process.env.WAGGLE_DESKTOP_HARNESS_PORT ? Number(process.env.WAGGLE_DESKTOP_HARNESS_PORT) : 0;
const debugPort = Number(process.env.WAGGLE_DESKTOP_DEBUG_PORT ?? 19223);
let baseUrl = 'http://127.0.0.1:0';

const now = () => new Date().toISOString();
const projectId = 'project_harness_1';
const sessionId = 'desktop_session_harness_1';
const runId = 'run_harness_1';
const confirmationId = 'confirmation_harness_patch';
const changedPath = 'src/middleware/auth.ts';

const state = {
  projects: [{ projectId, displayName: 'Harness Project', status: 'active' }],
  sessions: [],
  runs: new Map(),
  decisions: [],
  sessionRunRequests: [],
  projectRunRequests: [],
  currentSessionId: sessionId,
  eventRequests: [],
};

function json(response, status, body) {
  response.writeHead(status, {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    'access-control-allow-headers': 'authorization,content-type,accept,user-agent',
    'content-type': 'application/json; charset=utf-8',
  });
  response.end(JSON.stringify(body));
}

function text(response, status, body, contentType = 'text/plain; charset=utf-8') {
  response.writeHead(status, {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    'access-control-allow-headers': 'authorization,content-type,accept,user-agent',
    'content-type': contentType,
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
  status: 'active',
  packageRef: { id: 'pkg_harness_default', version: '1.0.0' },
  metadata: { title, lastMessagePreview: 'OpenCode-style harness task is waiting for approval.' },
  updatedAt: now(),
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
  runPermissionBoundaryId: 'boundary_harness_1',
  createdAt: now(),
  ...(state.decisions.at(-1) ? { decision: state.decisions.at(-1) } : {}),
});

const runEvents = () => [
  {
    id: 'event_harness_context',
    runId,
    sessionId: state.currentSessionId,
    sequence: 1,
    type: 'run.context_packed',
    timestamp: now(),
    visibility: 'dev_console',
    payload: { summary: 'Collected project context for Agent Harness smoke test.' },
  },
  {
    id: 'event_harness_message_delta_1',
    runId,
    sessionId: state.currentSessionId,
    sequence: 2,
    type: 'message.delta',
    timestamp: now(),
    visibility: 'product',
    payload: {
      role: 'assistant',
      message: { role: 'assistant', content: [{ type: 'text', text: 'I will inspect the project' }] },
      assistantMessageEvent: { type: 'text_delta', delta: 'I will inspect the project', partial: { content: [{ type: 'text', text: 'I will inspect the project' }] } },
    },
  },
  {
    id: 'event_harness_message_delta_2',
    runId,
    sessionId: state.currentSessionId,
    sequence: 3,
    type: 'message.delta',
    timestamp: now(),
    visibility: 'product',
    payload: {
      role: 'assistant',
      message: { role: 'assistant', content: [{ type: 'text', text: 'I will inspect the project and use the governed workspace tools' }] },
      assistantMessageEvent: { type: 'text_delta', delta: ' and use the governed workspace tools', partial: { content: [{ type: 'text', text: 'I will inspect the project and use the governed workspace tools' }] } },
    },
  },
  {
    id: 'event_harness_message_delta_3',
    runId,
    sessionId: state.currentSessionId,
    sequence: 4,
    type: 'message.delta',
    timestamp: now(),
    visibility: 'product',
    payload: {
      role: 'assistant',
      message: { role: 'assistant', content: [{ type: 'text', text: 'I will inspect the project and use the governed workspace tools before proposing changes.' }] },
      assistantMessageEvent: { type: 'text_delta', delta: ' before proposing changes.', partial: { content: [{ type: 'text', text: 'I will inspect the project and use the governed workspace tools before proposing changes.' }] } },
    },
  },
  {
    id: 'event_harness_tool_read',
    runId,
    sessionId: state.currentSessionId,
    sequence: 5,
    type: 'tool.started',
    timestamp: now(),
    visibility: 'dev_console',
    payload: { toolName: 'workspace.read', path: changedPath, text: `Read ${changedPath}` },
  },
  {
    id: 'event_harness_confirmation',
    runId,
    sessionId: state.currentSessionId,
    sequence: 6,
    type: 'run.waiting_for_confirmation',
    timestamp: now(),
    visibility: 'product',
    payload: { text: 'Patch approval is required before the run continues.', businessEffectProposal: confirmation() },
  },
];

const runView = () => ({
  id: runId,
  runId,
  projectId,
  sessionId: state.currentSessionId,
  status: state.decisions.length > 0 ? 'running' : 'waiting_for_confirmation',
  input: { task: 'Explain this project and identify the key entry points.' },
  createdAt: now(),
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
    model: 'zai/glm-5.1',
    small_model: 'zai/glm-5.1',
    provider: {
      zai: {
        name: 'Z.ai',
        kind: 'openai-compatible',
        options: { baseURL: 'https://open.bigmodel.cn/api/coding/paas/v4', apiKey: '{waggle_auth:zai}' },
        models: { 'glm-5.1': { name: 'GLM 5.1' } },
      },
    },
  }, null, 2), 'utf8');
  await writeFile(path.join(authDir, 'auth.json'), JSON.stringify({
    version: 1,
    providers: { zai: { apiKey: 'harness-zai-secret', updatedAt: now() } },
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

    if (request.method === 'OPTIONS') {
      json(response, 204, {});
      return;
    }

    try {
      if (request.method === 'GET' && pathname === '/waggle/v1/health') return json(response, 200, { ok: true });
      if (request.method === 'GET' && pathname === '/waggle/v1/client/bootstrap') {
        return json(response, 200, {
          server: { version: 'harness-1.0.0', protocolVersion: 'v1.3' },
          capabilities: { eventStream: 'sse', confirmation: true, permissionExplain: true },
        });
      }
      if (request.method === 'GET' && pathname === '/waggle/v1/client/compatibility') {
        return json(response, 200, { status: 'compatible', warnings: [], compatibility: { runProviderSurface: true }, storage: {}, runtime: {} });
      }
      if (request.method === 'GET' && pathname === '/waggle/v1/doctor') {
        return json(response, 200, { template: 'desktop-default', filesystem: 'process_local', placement: 'desktop_local', capabilityBinding: true, runProviderSurface: true, businessEffectProposal: true });
      }
      if (request.method === 'GET' && pathname === '/waggle/v1/projects') return json(response, 200, { projects: state.projects });
      if (request.method === 'POST' && pathname === '/waggle/v1/projects') return json(response, 200, { project: state.projects[0] });
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}`) return json(response, 200, { project: state.projects[0] });
      if (request.method === 'POST' && pathname === `/waggle/v1/projects/${projectId}/archive`) return json(response, 200, { archived: true });
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/filesystem`) return json(response, 200, { projectId, filesystem: { driver: 'process_local', placement: 'desktop_local', rootRef: root, displayPath: root, accessMode: 'staged_write', shellMode: 'ask' } });
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/artifacts`) {
        return json(response, 200, { projectId, artifacts: [{ artifactId: 'artifact_harness_auth', path: changedPath, runId, toolCallId: 'tool_harness_patch' }] });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/agent-packages`) {
        return json(response, 200, { packages: [{ packageId: 'pkg_harness_default', displayName: 'Harness Default AgentPackage', version: '1.0.0', status: 'available', defaultAgentId: 'default', agents: [{ agentId: 'default', runnable: { default: true, fromRunRequest: true } }], mission: 'Exercise OpenCode-style Agent Harness flow.' }] });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/projects/${projectId}/sessions`) return json(response, 200, { sessions: state.sessions });
      if (request.method === 'POST' && pathname === `/waggle/v1/projects/${projectId}/sessions`) {
        const body = await readJson(request);
        const created = sessionView(body.id ?? sessionId, body.metadata?.title ?? 'Harness task session');
        state.currentSessionId = created.sessionId;
        state.sessions = [created];
        return json(response, 200, { session: created });
      }
      if (request.method === 'GET' && pathname.match(new RegExp(`^/waggle/v1/projects/${projectId}/sessions/[^/]+$`))) return json(response, 200, { session: state.sessions[0] ?? sessionView() });
      if (request.method === 'POST' && pathname.match(new RegExp(`^/waggle/v1/projects/${projectId}/sessions/[^/]+/archive$`))) return json(response, 200, { archived: true });
      if (request.method === 'POST' && pathname.match(new RegExp(`^/waggle/v1/projects/${projectId}/sessions/[^/]+/close$`))) return json(response, 200, { archived: true, deprecated: 'Use /archive.' });
      if (request.method === 'PATCH' && pathname.match(/^\/waggle\/v1\/sessions\/[^/]+$/)) return json(response, 200, { session: state.sessions[0] ?? sessionView() });
      if (request.method === 'GET' && pathname.match(/^\/waggle\/v1\/sessions\/[^/]+\/runs$/)) return json(response, 200, { runs: state.runs.has(runId) ? [runView()] : [] });
      if (request.method === 'POST' && pathname.match(/^\/waggle\/v1\/sessions\/[^/]+\/runs$/)) {
        state.sessionRunRequests.push(await readJson(request));
        state.runs.set(runId, runView());
        return json(response, 200, { id: runId, runId, sessionId: state.currentSessionId, status: 'created' });
      }
      if (request.method === 'POST' && pathname === '/waggle/v1/runs') {
        state.projectRunRequests.push(await readJson(request));
        state.runs.set(runId, runView());
        return json(response, 200, { runId, status: 'created' });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}`) return json(response, 200, runView());
      if (request.method === 'POST' && pathname === `/waggle/v1/runs/${runId}/execute`) return json(response, 200, { runId, accepted: true });
      if (request.method === 'POST' && pathname === `/waggle/v1/runs/${runId}/cancel`) return json(response, 200, { runId, status: 'cancelled' });
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/events`) {
        state.eventRequests.push({ method: request.method, pathname, search: url.search, at: now() });
        return json(response, 200, { events: runEvents() });
      }
      if (request.method === 'GET' && (pathname === `/waggle/v1/runs/${runId}/events:stream` || pathname === `/waggle/v1/runs/${runId}/events/stream`)) {
        state.eventRequests.push({ method: request.method, pathname, search: url.search, at: now() });
        response.writeHead(200, {
          'access-control-allow-origin': '*',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
          'content-type': 'text/event-stream; charset=utf-8',
        });
        for (const event of runEvents()) {
          response.write(`id: ${event.sequence}\n`);
          response.write(`event: ${event.type}\n`);
          response.write(`data: ${JSON.stringify(event)}\n\n`);
        }
        response.end();
        return;
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/confirmations`) return json(response, 200, { confirmations: [confirmation()] });
      if (request.method === 'POST' && pathname === `/waggle/v1/runs/${runId}/confirmations/${confirmationId}/decide`) {
        const body = await readJson(request);
        state.decisions.push({ ...body, confirmationId, decidedAt: now() });
        return json(response, 200, { confirmationId, decision: body.decision, accepted: true });
      }
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/tool-calls`) return json(response, 200, { toolCalls: [{ id: 'tool_harness_patch', toolName: 'workspace.patch', path: changedPath }] });
      if (request.method === 'GET' && pathname === `/waggle/v1/runs/${runId}/evidence`) return json(response, 200, { events: runEvents(), confirmations: [confirmation()] });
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

  async eval(expression, timeoutMs = 10000) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      timeout: timeoutMs,
    });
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
    throw new Error('Text not found: ' + text + '\nVisible text:\n' + textOf().slice(0, 2000));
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
    textarea.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
    textarea.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(120);
  };
  return { waitText, clickText, clickSelector, setTextarea, textOf };
})()
`;

async function runUserFlowStep(ids, name, action) {
  console.log(`[harness:user-flow] ${ids.join(', ')} - ${name}`);
  await action();
}

async function driveHarness(cdp) {
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');

  const call = (body) => cdp.eval(`(async () => { const h = ${pageHelpers}; ${body} })()`);

  await runUserFlowStep(['FE-CON-02', 'FE-CON-04'], 'Open Desktop and project', async () => {
    await call(`await h.waitText('Connected', 20000); await h.waitText('Harness Project', 20000); return true;`);
    await call(`if (!h.textOf().includes('Waggle Agent Workbench')) await h.clickText('Harness Project'); await h.waitText('Waggle Agent Workbench', 20000); await h.waitText('Sessions'); await h.waitText('Files'); await h.waitText('Changes'); return true;`);
  });
  await runUserFlowStep(['FE-RUN-01', 'FE-RUN-05', 'FE-RUN-06'], 'Start task from Workbench composer', async () => {
    await call(`await h.setTextarea('Explain this project and identify the key entry points. Then propose a minimal safe patch.'); await h.clickSelector('button[title="Start task"]'); return true;`);
    await call(`await h.waitText('Explain this project and identify the key entry points', 12000); if (!location.href.includes('runId=')) throw new Error('Run route did not include runId: ' + location.href); return true;`);
  });
  await runUserFlowStep(['FE-CHAT-01', 'FE-CHAT-05', 'FE-APP-01'], 'Watch stream and approval request', async () => {
    await call(`await h.waitText('I will inspect the project and use the governed workspace tools', 20000); await h.waitText('Action required', 20000); await h.waitText('${changedPath}', 20000); return true;`);
    await call(`const text = h.textOf(); const phrase = 'I will inspect the project and use the governed workspace tools'; const count = text.split(phrase).length - 1; if (count !== 1) throw new Error('Assistant streaming text repeated full partial content: ' + count + ' -- ' + text.slice(0, 2000)); return true;`);
    await call(`for (let i = 0; i < 12; i += 1) { const text = h.textOf(); if (text.includes('Composing')) throw new Error('Synthetic Composing bubble appeared in conversation: ' + text.slice(0, 2000)); const thinkingIndex = text.indexOf('Thinking'); const answerIndex = text.indexOf('I will inspect the project'); if (thinkingIndex >= 0 && answerIndex >= 0 && thinkingIndex > answerIndex) throw new Error('Thinking appeared after assistant answer: ' + text.slice(0, 2000)); await new Promise((resolve) => setTimeout(resolve, 100)); } return true;`);
  });
  await runUserFlowStep(['FE-APP-02', 'FE-FILE-04', 'FE-CHG-02'], 'Review requested change', async () => {
    await call(`await h.clickText('Review diff'); await h.waitText('Changes', 12000); await h.waitText('${changedPath}', 12000); return true;`);
  });
  await runUserFlowStep(['FE-APP-03'], 'Approve once', async () => {
    await call(`await h.clickText('Approve'); return true;`);
  });
  await runUserFlowStep(['FE-CHG-01', 'FE-FILE-01', 'FE-CHG-04'], 'Open Changes and select affected path', async () => {
    await call(`await h.clickText('Changes'); await h.waitText('${changedPath}', 12000); await h.clickText('${changedPath}'); await h.waitText('Copy path', 12000); return true;`);
  });
  await runUserFlowStep(['FE-DEV-02', 'FE-DEV-03', 'FE-DEV-04', 'FE-DEV-05'], 'Enable Developer Mode and inspect governance records', async () => {
    await call(`await h.clickSelector('button[title="Developer Mode"]'); await h.waitText('Permissions & Scope', 12000); await h.clickText('Permissions & Scope'); await h.waitText('RunPermissionBoundary', 12000); return true;`);
  });
  await runUserFlowStep(['FE-SET-02'], 'Open Connection and Runtime diagnostics', async () => {
    await call(`await h.clickSelector('button[title="Diagnostics"]'); await h.waitText('Connection & Runtime', 12000); await h.waitText('Harness provider surface', 12000).catch(() => true); return true;`);
  });
  await runUserFlowStep(['FE-SET-05', 'FE-SEC-03'], 'Open Settings and verify credential behavior', async () => {
    await call(`await h.clickSelector('a[title="Settings"]'); await h.waitText('Reference Client Configuration', 12000); await h.waitText('MODELS & PROVIDERS', 12000); await h.waitText('run-scoped credentials', 12000); return true;`);
  });
}

async function main() {
  const server = await createMockControlPlane();
  const userDataDir = await mkdtemp(path.join(tmpdir(), 'waggle-desktop-harness-'));
  const configHome = await mkdtemp(path.join(tmpdir(), 'waggle-desktop-config-'));
  const dataHome = await mkdtemp(path.join(tmpdir(), 'waggle-desktop-data-'));
  await writeServerProfile(userDataDir, baseUrl);
  await writeHarnessWaggleModelConfig(configHome, dataHome);
  let electron;
  let cdp;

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
    electron.stdout.on('data', (chunk) => process.stdout.write(`[electron] ${chunk}`));
    electron.stderr.on('data', (chunk) => process.stderr.write(`[electron] ${chunk}`));

    const targets = await waitForJson(`http://127.0.0.1:${debugPort}/json/list`);
    const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl) ?? targets.find((target) => target.webSocketDebuggerUrl);
    if (!page) throw new Error('No debuggable Electron page target found.');

    cdp = await CdpClient.connect(page.webSocketDebuggerUrl);
    await driveHarness(cdp);

    if (!state.decisions.some((decision) => decision.decision === 'approve')) {
      throw new Error('Approval flow did not reach mock Control Plane.');
    }
    if (state.sessionRunRequests.length !== 1 || state.projectRunRequests.length !== 0) {
      throw new Error(`Expected one session-scoped run and no project-scoped runs. sessionRuns=${state.sessionRunRequests.length} projectRuns=${state.projectRunRequests.length}`);
    }
    if (!state.eventRequests.some((entry) => String(entry.pathname).includes('events:stream') || String(entry.pathname).includes('events/stream'))) {
      throw new Error(`Expected Desktop to consume the public RunEvent stream. eventRequests=${JSON.stringify(state.eventRequests)}`);
    }
    const modelRequest = state.sessionRunRequests[0]?.modelRequest;
    if (modelRequest?.providerId !== 'zai' || modelRequest?.modelId !== 'glm-5.1') {
      throw new Error(`Expected configured zai/glm-5.1 modelRequest. request=${JSON.stringify(state.sessionRunRequests[0]).slice(0, 1000)}`);
    }
    if (modelRequest?.credential?.type !== 'inline_api_key' || modelRequest.credential.persist !== false || modelRequest.credential.apiKey !== 'harness-zai-secret') {
      throw new Error(`Expected run-scoped inline model credential with persist=false. modelRequest=${JSON.stringify(modelRequest)}`);
    }
    const configText = await readFile(path.join(configHome, 'waggle', 'config.json'), 'utf8');
    if (configText.includes('harness-zai-secret')) {
      throw new Error('Raw model API key leaked into Waggle config file.');
    }
    if (!configText.includes('{waggle_auth:zai}')) {
      throw new Error('Waggle config did not keep waggle_auth credential reference.');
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

main().catch((error) => {
  console.error('[harness] failed:', error);
  process.exitCode = 1;
});
