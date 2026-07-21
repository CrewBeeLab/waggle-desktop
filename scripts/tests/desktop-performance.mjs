import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const baseUrl = String(process.env.WAGGLE_CONTROL_PLANE_URL ?? 'http://127.0.0.1:8787').replace(/\/$/, '');
const sampleCount = Math.max(1, Number(process.env.WAGGLE_DESKTOP_PERF_SAMPLES ?? 3));
const debugPortBase = Number(process.env.WAGGLE_DESKTOP_PERF_DEBUG_PORT ?? 19225);
const collectOnly = process.env.WAGGLE_DESKTOP_PERF_COLLECT_ONLY === '1';
const artifactDir = path.join(root, '.local', 'desktop-performance-artifacts');

const budgets = {
  coldCdpReadyMs: 1_000,
  coldUsableMs: 2_000,
  restoreUsableMs: 4_000,
  workingSetMb: 525,
  privateMemoryMb: 250,
  rendererJsHeapMb: 64,
};

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const round = (value, digits = 1) => Number(value.toFixed(digits));
const percentile = (values, fraction) => {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * fraction))];
};

async function writeServerProfile(userDataDir) {
  const timestamp = new Date().toISOString();
  await mkdir(userDataDir, { recursive: true });
  await writeFile(path.join(userDataDir, 'server-profiles.json'), JSON.stringify({
    activeProfileId: 'waggle-desktop-default',
    profiles: [{
      id: 'waggle-desktop-default',
      label: 'Default Control Plane',
      baseUrl,
      createdAt: timestamp,
      updatedAt: timestamp,
    }],
    tokens: {},
  }));
}

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error(`${new URL(url).pathname} returned HTTP ${response.status}.`);
  return response.json();
}

async function resolveRestoreTarget() {
  await fetchJson(`${baseUrl}/waggle/v1/health`);
  const projectBody = await fetchJson(`${baseUrl}/waggle/v1/projects`);
  const projects = Array.isArray(projectBody?.projects) ? projectBody.projects : [];
  for (const project of projects) {
    const projectId = project?.projectId ?? project?.id;
    if (!projectId) continue;
    const sessionBody = await fetchJson(`${baseUrl}/waggle/v1/projects/${encodeURIComponent(projectId)}/sessions`);
    const session = (Array.isArray(sessionBody?.sessions) ? sessionBody.sessions : [])
      .find((candidate) => candidate?.sessionId ?? candidate?.id);
    const sessionId = session?.sessionId ?? session?.id;
    if (sessionId) return { projectId, sessionId };
  }
  throw new Error('Performance restore gate requires at least one active Project with an active Session.');
}

async function waitForJson(url, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
    } catch (error) {
      lastError = error;
    }
    await delay(100);
  }
  throw new Error(`Timed out waiting for Electron debug target: ${lastError instanceof Error ? lastError.message : 'unavailable'}`);
}

class CdpClient {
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
      socket.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(new CdpClient(socket));
      }, { once: true });
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Unable to connect to Electron CDP.'));
      }, { once: true });
    });
  }

  send(method, params = {}, timeoutMs = 30_000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timed out.`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression, timeoutMs = 30_000) {
    const response = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    }, timeoutMs);
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
    return response.result?.value;
  }

  close() {
    this.socket.close();
  }
}

async function waitForCondition(cdp, expression, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await cdp.eval(expression)) return;
    await delay(50);
  }
  throw new Error(`Timed out waiting for ${label}.`);
}

async function processMemory(rootPid) {
  if (process.platform !== 'win32') throw new Error('The Desktop performance memory gate currently requires Windows.');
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
    child.once('exit', (code) => code === 0 ? resolve(stdout) : reject(new Error(`Unable to read process memory: ${stderr.trim()}`)));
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
  const bytes = tree.reduce((totals, item) => ({
    working: totals.working + Number(item.WorkingSetSize ?? 0),
    private: totals.private + Number(item.PrivatePageCount ?? 0),
  }), { working: 0, private: 0 });
  return {
    processCount: tree.length,
    workingSetMb: round(bytes.working / 1024 / 1024),
    privateMemoryMb: round(bytes.private / 1024 / 1024),
  };
}

async function rendererHeap(cdp) {
  await cdp.send('Performance.enable');
  const response = await cdp.send('Performance.getMetrics');
  const metrics = new Map(response.metrics.map((metric) => [metric.name, metric.value]));
  return round(Number(metrics.get('JSHeapUsedSize') ?? 0) / 1024 / 1024);
}

async function launch(userDataDir, debugPort) {
  const startedAt = performance.now();
  let diagnostics = '';
  const child = spawn(electronPath, [
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    path.join(root, 'dist-electron/main/index.js'),
  ], {
    cwd: root,
    env: { ...process.env, VITE_WAGGLE_CONTROL_PLANE_URL: baseUrl },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => { diagnostics += chunk.toString(); });
  child.stderr.on('data', (chunk) => { diagnostics += chunk.toString(); });
  child.once('exit', (code) => {
    if (code && diagnostics.trim()) process.stderr.write(`[desktop-performance] Electron exited ${code}: ${diagnostics.slice(-1_000)}\n`);
  });
  const targets = await waitForJson(`http://127.0.0.1:${debugPort}/json/list`);
  const cdpReadyMs = round(performance.now() - startedAt);
  const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
  if (!page) throw new Error('No Electron page target was available.');
  const cdp = await CdpClient.connect(page.webSocketDebuggerUrl);
  return { child, cdp, startedAt, cdpReadyMs };
}

async function stop(instance) {
  const exited = new Promise((resolve) => {
    if (instance.child.exitCode !== null) resolve();
    else instance.child.once('exit', resolve);
  });
  try {
    await instance.cdp.send('Browser.close', {}, 5_000);
  } catch {
    instance.child.kill();
  } finally {
    instance.cdp.close();
  }
  await Promise.race([
    exited,
    delay(5_000).then(() => instance.child.kill()),
  ]);
}

async function collectSample(index, restoreTarget) {
  const userDataDir = await mkdtemp(path.join(tmpdir(), 'waggle-desktop-performance-'));
  const debugPort = debugPortBase + index;
  await writeServerProfile(userDataDir);
  let cold;
  let restored;
  try {
    cold = await launch(userDataDir, debugPort);
    await waitForCondition(cold.cdp, `(() => {
      const status = document.querySelector('button[title="Connection & Runtime diagnostics"]')?.textContent ?? '';
      return status.includes('Control Plane connected') && Boolean(document.querySelector('button[title="Open command palette"]'));
    })()`, 'connected interactive shell');
    const coldUsableMs = round(performance.now() - cold.startedAt);
    await cold.cdp.eval(`(() => {
      localStorage.setItem('waggle.desktop.lastWorkbenchSelection', ${JSON.stringify(JSON.stringify(restoreTarget))});
      location.hash = ${JSON.stringify(`#/workbench/${restoreTarget.projectId}/session/${restoreTarget.sessionId}`)};
      return true;
    })()`);
    await waitForCondition(cold.cdp, `(() => {
      const session = document.querySelector('button[title="Switch session"] span')?.textContent?.trim();
      return location.hash.includes('/session/') && Boolean(session) && session !== 'No session' && Boolean(document.querySelector('textarea'));
    })()`, 'seed Session route');
    const coldMemory = await processMemory(cold.child.pid);
    const coldHeapMb = await rendererHeap(cold.cdp);
    const coldCdpReadyMs = cold.cdpReadyMs;
    await stop(cold);
    cold = undefined;

    restored = await launch(userDataDir, debugPort);
    await waitForCondition(restored.cdp, `(() => {
      const session = document.querySelector('button[title="Switch session"] span')?.textContent?.trim();
      const status = document.querySelector('button[title="Connection & Runtime diagnostics"]')?.textContent ?? '';
      return status.includes('Control Plane connected') && location.hash.includes('/session/') && Boolean(session) && session !== 'No session' && Boolean(document.querySelector('textarea'));
    })()`, 'restored interactive Session');
    const restoreUsableMs = round(performance.now() - restored.startedAt);
    const restoreMemory = await processMemory(restored.child.pid);
    const restoreHeapMb = await rendererHeap(restored.cdp);
    return {
      cold: { cdpReadyMs: coldCdpReadyMs, usableMs: coldUsableMs, ...coldMemory, rendererJsHeapMb: coldHeapMb },
      restore: { cdpReadyMs: restored.cdpReadyMs, usableMs: restoreUsableMs, ...restoreMemory, rendererJsHeapMb: restoreHeapMb },
    };
  } finally {
    if (cold) await stop(cold);
    if (restored) await stop(restored);
    await rm(userDataDir, { recursive: true, force: true });
  }
}

function summarize(samples) {
  const fields = {
    coldCdpReadyMs: samples.map((sample) => sample.cold.cdpReadyMs),
    coldUsableMs: samples.map((sample) => sample.cold.usableMs),
    restoreUsableMs: samples.map((sample) => sample.restore.usableMs),
    workingSetMb: samples.flatMap((sample) => [sample.cold.workingSetMb, sample.restore.workingSetMb]),
    privateMemoryMb: samples.flatMap((sample) => [sample.cold.privateMemoryMb, sample.restore.privateMemoryMb]),
    rendererJsHeapMb: samples.flatMap((sample) => [sample.cold.rendererJsHeapMb, sample.restore.rendererJsHeapMb]),
  };
  return Object.fromEntries(Object.entries(fields).map(([name, values]) => [name, {
    median: round(percentile(values, 0.5)),
    max: round(Math.max(...values)),
  }]));
}

function assertBudgets(summary) {
  const comparisons = [
    ['coldCdpReadyMs', budgets.coldCdpReadyMs],
    ['coldUsableMs', budgets.coldUsableMs],
    ['restoreUsableMs', budgets.restoreUsableMs],
    ['workingSetMb', budgets.workingSetMb],
    ['privateMemoryMb', budgets.privateMemoryMb],
    ['rendererJsHeapMb', budgets.rendererJsHeapMb],
  ];
  const failures = comparisons.filter(([name, budget]) => summary[name].max > budget);
  if (failures.length) {
    throw new Error(`Desktop performance budget exceeded: ${failures.map(([name, budget]) => `${name}=${summary[name].max} budget=${budget}`).join(', ')}`);
  }
}

async function main() {
  if (!Number.isInteger(sampleCount) || !Number.isInteger(debugPortBase)) throw new Error('Performance sample count and debug port must be integers.');
  const restoreTarget = await resolveRestoreTarget();
  const samples = [];
  for (let index = 0; index < sampleCount; index += 1) {
    const sample = await collectSample(index, restoreTarget);
    samples.push(sample);
    console.log(`[desktop-performance] sample ${index + 1}/${sampleCount}: cold=${sample.cold.usableMs}ms restore=${sample.restore.usableMs}ms workingSetMax=${Math.max(sample.cold.workingSetMb, sample.restore.workingSetMb)}MB`);
  }
  const summary = summarize(samples);
  const report = {
    schemaVersion: 1,
    measuredAt: new Date().toISOString(),
    platform: process.platform,
    architecture: process.arch,
    samples: sampleCount,
    budgets,
    summary,
    passed: collectOnly ? null : true,
  };
  if (!collectOnly) {
    try {
      assertBudgets(summary);
    } catch (error) {
      report.passed = false;
      await mkdir(artifactDir, { recursive: true });
      await writeFile(path.join(artifactDir, 'latest.json'), `${JSON.stringify(report, null, 2)}\n`);
      throw error;
    }
  }
  await mkdir(artifactDir, { recursive: true });
  await writeFile(path.join(artifactDir, 'latest.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`[desktop-performance] ${collectOnly ? 'collection complete' : 'budgets passed'}: ${JSON.stringify(summary)}`);
}

await main();
