#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { readCaseFile, selectCases } from './lib/case-file.mjs';
import { matchingNetworkRequests, safeNetworkRequest } from './lib/network-log.mjs';
import { captureScreenshotWithRetry } from './lib/screenshot-retry.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const json = (value) => JSON.stringify(value);
const safeName = (value) => String(value).replace(/[^a-z0-9._-]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'artifact';

function parseArgs(argv) {
  const options = { caseIds: [], screenshots: true };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = () => {
      const next = argv[index + 1];
      if (!next || next.startsWith('--')) throw new Error(`${argument} requires a value.`);
      index += 1;
      return next;
    };
    if (argument === '--cases') options.cases = value();
    else if (argument === '--case') options.caseIds.push(...value().split(',').map((item) => item.trim()).filter(Boolean));
    else if (argument === '--cdp') options.cdp = value();
    else if (argument === '--artifacts') options.artifacts = value();
    else if (argument === '--list') options.list = true;
    else if (argument === '--validate-only') options.validateOnly = true;
    else if (argument === '--no-screenshots') options.screenshots = false;
    else if (argument === '--help' || argument === '-h') options.help = true;
    else throw new Error(`Unknown argument: ${argument}`);
  }
  return options;
}

function printHelp() {
  console.log(`Usage: node run-ui-cases.mjs --cases <cases.json> [options]

Options:
  --case <id[,id]>       Run selected case IDs only (repeatable)
  --cdp <url>            Override target discovery or websocket URL
  --artifacts <dir>      Override screenshot/report directory
  --list                 List cases without connecting to a browser
  --validate-only        Validate cases without connecting to a browser
  --no-screenshots       Disable explicit and failure screenshots
  --help                 Show this help

The target must already be running with Chromium remote debugging enabled.`);
}

class CdpClient {
  constructor(socket, timeoutMs = 20_000) {
    this.socket = socket;
    this.timeoutMs = timeoutMs;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id !== undefined) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        clearTimeout(pending.timer);
        if (message.error) pending.reject(new Error(message.error.message));
        else pending.resolve(message.result);
        return;
      }
      for (const listener of this.listeners.get(message.method) ?? []) listener(message.params ?? {});
    });
    socket.addEventListener('close', () => {
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('CDP websocket closed while a request was pending.'));
      }
      this.pending.clear();
    });
  }

  static connect(url, timeoutMs) {
    if (typeof WebSocket !== 'function') throw new Error('Node.js 22 or newer is required because the runner uses the built-in WebSocket client.');
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      const timer = setTimeout(() => reject(new Error(`Timed out connecting to CDP websocket ${url}.`)), timeoutMs);
      socket.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(new CdpClient(socket, timeoutMs));
      }, { once: true });
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error(`Unable to connect to CDP websocket ${url}.`));
      }, { once: true });
    });
  }

  send(method, params = {}, timeoutMs = this.timeoutMs) {
    const id = this.nextId++;
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timed out after ${timeoutMs}ms.`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
    });
  }

  async evaluate(expression, timeoutMs = this.timeoutMs) {
    const result = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeoutMs + 2_000);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? 'Runtime.evaluate failed.');
    return result.result?.value;
  }

  on(method, listener) {
    const listeners = this.listeners.get(method) ?? new Set();
    listeners.add(listener);
    this.listeners.set(method, listeners);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.listeners.delete(method);
    };
  }

  once(method, timeoutMs = this.timeoutMs) {
    return new Promise((resolve, reject) => {
      let unsubscribe;
      const timer = setTimeout(() => {
        unsubscribe?.();
        reject(new Error(`CDP event ${method} timed out after ${timeoutMs}ms.`));
      }, timeoutMs);
      unsubscribe = this.on(method, (params) => {
        clearTimeout(timer);
        unsubscribe();
        resolve(params);
      });
    });
  }

  close() {
    this.socket.close();
  }
}

async function fetchJson(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function resolveCdpTarget(target, overrideUrl, timeoutMs) {
  const endpoint = overrideUrl ?? process.env.UI_TEST_CDP_URL ?? target?.discoveryUrl;
  if (!endpoint) throw new Error('No CDP endpoint configured. Set target.discoveryUrl, --cdp, or UI_TEST_CDP_URL.');
  if (endpoint.startsWith('ws://') || endpoint.startsWith('wss://')) return { webSocketDebuggerUrl: endpoint, title: '', url: '' };

  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const payload = await fetchJson(endpoint, Math.min(timeoutMs, 5_000));
      const targets = Array.isArray(payload) ? payload : [payload];
      const titleIncludes = target?.page?.titleIncludes;
      const urlIncludes = target?.page?.urlIncludes;
      const page = targets.find((candidate) => candidate.webSocketDebuggerUrl
        && candidate.type !== 'browser'
        && (!titleIncludes || candidate.title?.includes(titleIncludes))
        && (!urlIncludes || candidate.url?.includes(urlIncludes)));
      if (page) return page;
      lastError = new Error(`No page matched title=${titleIncludes ?? '*'} url=${urlIncludes ?? '*'}.`);
    } catch (error) {
      lastError = error;
    }
    await sleep(250);
  }
  throw new Error(`Unable to resolve a CDP page from ${endpoint}: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
}

const visibleFunction = `const visible = (element) => { if (!element) return false; const rect = element.getBoundingClientRect(); const style = getComputedStyle(element); return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0; };`;

async function waitForSelector(client, selector, state, timeoutMs) {
  return client.evaluate(`(async () => { ${visibleFunction} const deadline = Date.now() + ${timeoutMs}; while (Date.now() < deadline) { const elements = Array.from(document.querySelectorAll(${json(selector)})); const visibleElements = elements.filter(visible); const matched = ${json(state)} === 'attached' ? elements.length > 0 : ${json(state)} === 'detached' ? elements.length === 0 : ${json(state)} === 'hidden' ? visibleElements.length === 0 : visibleElements.length > 0; if (matched) return true; await new Promise((resolve) => setTimeout(resolve, 50)); } throw new Error('Timed out waiting for selector ${selector.replaceAll("'", "\\'")} to be ${state}.'); })()`, timeoutMs + 500);
}

async function waitForText(client, step, timeoutMs) {
  return client.evaluate(`(async () => { ${visibleFunction} const deadline = Date.now() + ${timeoutMs}; while (Date.now() < deadline) { const root = ${step.selector ? `Array.from(document.querySelectorAll(${json(step.selector)})).find(visible)` : 'document.body'}; const content = root?.innerText ?? root?.textContent ?? ''; const found = ${step.exact ? `content.trim() === ${json(step.text)}` : `content.includes(${json(step.text)})`}; if (${step.absent ? '!found' : 'found'}) return true; await new Promise((resolve) => setTimeout(resolve, 50)); } throw new Error(${json(`Timed out waiting for text: ${step.text}`)}); })()`, timeoutMs + 500);
}

async function readViewport(client) {
  return client.evaluate(`({ width: window.innerWidth, height: window.innerHeight, deviceScaleFactor: window.devicePixelRatio || 1 })`);
}

async function waitForViewportPaint(client) {
  await client.evaluate(`Promise.race([
    new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    new Promise((resolve) => setTimeout(resolve, 500)),
  ])`, 1_000);
}

async function restoreViewport(client, baseline) {
  await client.send('Emulation.clearDeviceMetricsOverride');
  await waitForViewportPaint(client);
  let current = await readViewport(client);
  if (current.width !== baseline.width || current.height !== baseline.height) {
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: baseline.width,
      height: baseline.height,
      deviceScaleFactor: baseline.deviceScaleFactor,
      mobile: false,
    });
    await waitForViewportPaint(client);
    current = await readViewport(client);
  }
  if (current.width !== baseline.width || current.height !== baseline.height) {
    throw new Error(`Unable to restore viewport to ${baseline.width}x${baseline.height}; received ${current.width}x${current.height}.`);
  }
}

async function screenshot(client, outputDir, name, fullPage = false, requiredSelector, timeoutMs = 5_000) {
  // A DOM assertion can pass before Chromium has painted a large layout change.
  // Wait for a stable compositor opportunity so screenshots are visual evidence,
  // rather than a partially black frame captured between React and paint.
  await client.send('Page.bringToFront');
  await client.evaluate(`(async () => {
    if (document.fonts?.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 1_000)),
      ]);
    }
    await Promise.race([
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      new Promise((resolve) => setTimeout(resolve, 500)),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 50));
  })()`, 5_000);
  // Capture Chromium's rendered surface instead of the OS-visible window.
  // Electron windows may be covered or backgrounded while an Agent runs; the
  // OS-visible path can then produce a mostly black or partially occluded PNG.
  const fromSurface = true;
  if (requiredSelector) await waitForSelector(client, requiredSelector, 'visible', timeoutMs);
  const capture = () => client.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface,
    captureBeyondViewport: Boolean(fullPage),
  }, 30_000);
  const onRetry = async () => {
    await client.send('Page.bringToFront');
    if (requiredSelector) await waitForSelector(client, requiredSelector, 'visible', Math.min(timeoutMs, 2_000));
    await client.evaluate(`Promise.race([
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      new Promise((resolve) => setTimeout(resolve, 500)),
    ])`, 1_000);
  };
  const result = await captureScreenshotWithRetry(capture, { attempts: 2, retryDelayMs: 250, onRetry });
  const outputPath = path.join(outputDir, `${safeName(name)}.png`);
  await writeFile(outputPath, Buffer.from(result.data, 'base64'));
  return outputPath;
}

const keyDefinitions = {
  Enter: { code: 'Enter', keyCode: 13 },
  Escape: { code: 'Escape', keyCode: 27 },
  Tab: { code: 'Tab', keyCode: 9 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  Home: { code: 'Home', keyCode: 36 },
  End: { code: 'End', keyCode: 35 },
  Backspace: { code: 'Backspace', keyCode: 8 },
  Delete: { code: 'Delete', keyCode: 46 },
  ' ': { code: 'Space', keyCode: 32 },
};

async function pressKey(client, step) {
  if (step.selector) {
    await waitForSelector(client, step.selector, 'visible', step.timeoutMs);
    await client.evaluate(`(() => { ${visibleFunction} const matches = Array.from(document.querySelectorAll(${json(step.selector)})).filter(visible); if (matches.length !== 1) throw new Error('Expected one visible keyboard target, found ' + matches.length); matches[0].focus({ preventScroll: true }); return true; })()`);
  }
  const named = keyDefinitions[step.key];
  const isCharacter = step.key.length === 1;
  const definition = named ?? { code: step.code ?? (isCharacter ? `Key${step.key.toUpperCase()}` : step.key), keyCode: step.keyCode ?? (isCharacter ? step.key.toUpperCase().charCodeAt(0) : 0) };
  const modifierBits = { alt: 1, control: 2, meta: 4, shift: 8 };
  const modifiers = (step.modifiers ?? []).reduce((mask, modifier) => mask | (modifierBits[modifier] ?? 0), 0);
  const params = { key: step.key, code: definition.code, windowsVirtualKeyCode: definition.keyCode, nativeVirtualKeyCode: definition.keyCode, modifiers };
  await client.send('Input.dispatchKeyEvent', { type: 'keyDown', ...params, text: isCharacter && modifiers === 0 ? step.key : undefined });
  await client.send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
}

async function executeStep(client, step, context) {
  const timeoutMs = step.timeoutMs ?? context.timeoutMs;
  switch (step.action) {
    case 'wait':
      await sleep(step.ms);
      return;
    case 'clearNetworkLog':
      context.networkRequests.length = 0;
      return;
    case 'reload': {
      const loaded = client.once('Page.loadEventFired', timeoutMs);
      await client.send('Page.reload', { ignoreCache: step.ignoreCache !== false });
      await loaded;
      return;
    }
    case 'waitForSelector':
      await waitForSelector(client, step.selector, step.state ?? 'visible', timeoutMs);
      return;
    case 'waitForText':
      await waitForText(client, step, timeoutMs);
      return;
    case 'click':
      await waitForSelector(client, step.selector, 'visible', timeoutMs);
      {
        const point = await client.evaluate(`(() => { ${visibleFunction} const matches = Array.from(document.querySelectorAll(${json(step.selector)})).filter(visible); const requestedIndex = ${step.index === undefined ? 'undefined' : json(step.index)}; if (requestedIndex === undefined && matches.length !== 1) throw new Error('Expected one visible click target, found ' + matches.length); if (requestedIndex !== undefined && requestedIndex >= matches.length) throw new Error('Visible click target index ' + requestedIndex + ' is out of range for ' + matches.length + ' matches'); const element = matches[requestedIndex ?? 0]; element.scrollIntoView({ block: 'center', inline: 'center' }); const rect = element.getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }; })()`);
        await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
        await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', buttons: 1, clickCount: 1 });
        await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', buttons: 0, clickCount: 1 });
      }
      return;
    case 'input':
      await waitForSelector(client, step.selector, 'visible', timeoutMs);
      await client.evaluate(`(() => { ${visibleFunction} const matches = Array.from(document.querySelectorAll(${json(step.selector)})).filter(visible); if (matches.length !== 1) throw new Error('Expected one visible input target, found ' + matches.length); const element = matches[0]; let prototype = Object.getPrototypeOf(element); let descriptor; while (prototype && !descriptor) { descriptor = Object.getOwnPropertyDescriptor(prototype, 'value'); prototype = Object.getPrototypeOf(prototype); } if (!descriptor?.set) throw new Error('Selected element has no writable value property.'); element.focus({ preventScroll: true }); descriptor.set.call(element, ${json(step.value)}); element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true })); return element.value; })()`);
      return;
    case 'press':
      await pressKey(client, { ...step, timeoutMs });
      return;
    case 'scroll':
      await waitForSelector(client, step.selector, 'attached', timeoutMs);
      await client.evaluate(`(async () => {
        const matches = Array.from(document.querySelectorAll(${json(step.selector)}));
        if (matches.length !== 1) throw new Error('Expected one scroll target, found ' + matches.length);
        matches[0].scrollIntoView({
          behavior: 'auto',
          block: ${json(step.block ?? 'center')},
          inline: ${json(step.inline ?? 'nearest')}
        });
        await Promise.race([
          new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
          new Promise((resolve) => setTimeout(resolve, 500)),
        ]);
        const rect = matches[0].getBoundingClientRect();
        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
      })()`, timeoutMs);
      return;
    case 'assertVisible':
      await waitForSelector(client, step.selector, 'visible', timeoutMs);
      return;
    case 'assertHidden':
      await waitForSelector(client, step.selector, 'hidden', timeoutMs);
      return;
    case 'assertText':
      await waitForText(client, step, timeoutMs);
      return;
    case 'assertNotText':
      await waitForText(client, { ...step, absent: true }, timeoutMs);
      return;
    case 'assertAttribute': {
      const value = await client.evaluate(`(() => { ${visibleFunction} const matches = Array.from(document.querySelectorAll(${json(step.selector)})).filter(visible); if (matches.length !== 1) throw new Error('Expected one visible attribute target, found ' + matches.length); return matches[0].getAttribute(${json(step.name)}); })()`);
      if (value !== String(step.value)) throw new Error(`Expected ${step.selector} [${step.name}] to equal ${json(String(step.value))}, received ${json(value)}.`);
      return;
    }
    case 'assertValue': {
      const value = await client.evaluate(`(() => { ${visibleFunction} const matches = Array.from(document.querySelectorAll(${json(step.selector)})).filter(visible); if (matches.length !== 1) throw new Error('Expected one visible value target, found ' + matches.length); return matches[0].value; })()`);
      if (value !== step.value) throw new Error(`Expected ${step.selector} value ${json(step.value)}, received ${json(value)}.`);
      return;
    }
    case 'assertFocus': {
      await client.evaluate(`(async () => { ${visibleFunction} const deadline = Date.now() + ${timeoutMs}; let matches = []; while (Date.now() < deadline) { matches = Array.from(document.querySelectorAll(${json(step.selector)})).filter(visible); if (matches.length > 1) throw new Error('Expected one visible focus target, found ' + matches.length); if (matches.length === 1 && document.activeElement === matches[0]) return true; await new Promise((resolve) => setTimeout(resolve, 50)); } const active = document.activeElement; const describe = (element) => element ? { tag: element.tagName, ariaLabel: element.getAttribute('aria-label'), title: element.getAttribute('title'), text: element.textContent?.trim().replace(/\\s+/g, ' ').slice(0, 80), className: typeof element.className === 'string' ? element.className.slice(0, 120) : '' } : null; throw new Error(${json(`Expected focus on ${step.selector}.`)} + ' active=' + JSON.stringify(describe(active)) + ' target=' + JSON.stringify(describe(matches[0]))); })()`, timeoutMs + 500);
      return;
    }
    case 'assertGeometry': {
      await waitForSelector(client, step.selector, 'visible', timeoutMs);
      const geometry = await client.evaluate(`(() => { ${visibleFunction} const matches = Array.from(document.querySelectorAll(${json(step.selector)})).filter(visible); if (matches.length !== 1) throw new Error('Expected one visible geometry target, found ' + matches.length); const rect = matches[0].getBoundingClientRect(); return { width: rect.width, height: rect.height, x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom }; })()`);
      if (!geometry) throw new Error(`Geometry target not found: ${step.selector}.`);
      const checks = [['minWidth', 'width', (actual, expected) => actual >= expected], ['maxWidth', 'width', (actual, expected) => actual <= expected], ['minHeight', 'height', (actual, expected) => actual >= expected], ['maxHeight', 'height', (actual, expected) => actual <= expected]];
      for (const [option, field, compare] of checks) {
        if (step[option] !== undefined && !compare(geometry[field], step[option])) throw new Error(`${step.selector} ${field} ${geometry[field].toFixed(1)} failed ${option}=${step[option]}.`);
      }
      return;
    }
    case 'assertInViewport': {
      await waitForSelector(client, step.selector, 'visible', timeoutMs);
      const result = await client.evaluate(`(() => { ${visibleFunction} const matches = Array.from(document.querySelectorAll(${json(step.selector)})).filter(visible); if (matches.length !== 1) throw new Error('Expected one visible viewport target, found ' + matches.length); const rect = matches[0].getBoundingClientRect(); return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: innerWidth, height: innerHeight }; })()`);
      if (!result || result.left < 0 || result.top < 0 || result.right > result.width || result.bottom > result.height) throw new Error(`Expected ${step.selector} inside viewport, received ${json(result)}.`);
      return;
    }
    case 'assertUnoccluded': {
      await waitForSelector(client, step.selector, 'visible', timeoutMs);
      const result = await client.evaluate(`(() => { ${visibleFunction} const matches = Array.from(document.querySelectorAll(${json(step.selector)})).filter(visible); if (matches.length !== 1) throw new Error('Expected one visible occlusion target, found ' + matches.length); const target = matches[0]; const rect = target.getBoundingClientRect(); const x = Math.min(innerWidth - 1, Math.max(0, rect.left + rect.width / 2)); const y = Math.min(innerHeight - 1, Math.max(0, rect.top + rect.height / 2)); const hit = document.elementFromPoint(x, y); const describe = (element) => element ? { tag: element.tagName, id: element.id, role: element.getAttribute('role'), ariaLabel: element.getAttribute('aria-label'), text: element.textContent?.trim().replace(/\\s+/g, ' ').slice(0, 80) } : null; return { clear: Boolean(hit && (hit === target || target.contains(hit))), point: { x, y }, target: describe(target), hit: describe(hit) }; })()`);
      if (!result?.clear) throw new Error(`Expected ${step.selector} to be topmost at its center, received ${json(result)}.`);
      return;
    }
    case 'assertNoHorizontalOverflow': {
      const overflow = await client.evaluate(`(() => { ${visibleFunction} const element = ${step.selector ? `Array.from(document.querySelectorAll(${json(step.selector)})).find(visible)` : 'document.documentElement'}; if (!element) return null; return element.scrollWidth - element.clientWidth; })()`);
      const tolerance = step.tolerance ?? 0;
      if (overflow === null || overflow > tolerance) throw new Error(`Horizontal overflow ${overflow}px exceeded tolerance ${tolerance}px${step.selector ? ` for ${step.selector}` : ''}.`);
      return;
    }
    case 'assertUrl': {
      const href = await client.evaluate('location.href');
      if (step.includes && !href.includes(step.includes)) throw new Error(`Expected URL to include ${step.includes}, received ${href}.`);
      if (step.notIncludes && href.includes(step.notIncludes)) throw new Error(`Expected URL not to include ${step.notIncludes}, received ${href}.`);
      return;
    }
    case 'assertExpression': {
      const value = await client.evaluate(step.expression, timeoutMs);
      if ('equals' in step ? JSON.stringify(value) !== JSON.stringify(step.equals) : !value) throw new Error(step.message ?? `Expression assertion failed: ${step.expression}. Received ${json(value)}.`);
      return;
    }
    case 'waitForExpression': {
      const expected = 'equals' in step ? json(step.equals) : undefined;
      const result = await client.evaluate(`(async () => {
        const deadline = performance.now() + ${timeoutMs};
        let samples = 0;
        let lastValue;
        while (performance.now() <= deadline) {
          lastValue = (${step.expression});
          samples += 1;
          const matched = ${expected === undefined ? 'Boolean(lastValue)' : `JSON.stringify(lastValue) === JSON.stringify(${expected})`};
          if (matched) return { matched: true, samples, lastValue };
          await new Promise((resolve) => setTimeout(resolve, ${step.intervalMs ?? 50}));
        }
        return { matched: false, samples, lastValue };
      })()`, timeoutMs + 2_000);
      if (!result?.matched) throw new Error(step.message ?? `Expression did not match after ${result?.samples ?? 0} sample(s): ${step.expression}. Received ${json(result?.lastValue)}.`);
      return result;
    }
    case 'assertStableExpression': {
      const expected = 'equals' in step ? json(step.equals) : undefined;
      const result = await client.evaluate(`(async () => {
        const deadline = performance.now() + ${step.durationMs};
        let samples = 0;
        let lastValue;
        while (performance.now() <= deadline) {
          lastValue = (${step.expression});
          samples += 1;
          const matched = ${expected === undefined ? 'Boolean(lastValue)' : `JSON.stringify(lastValue) === JSON.stringify(${expected})`};
          if (!matched) return { matched: false, samples, lastValue };
          await new Promise((resolve) => setTimeout(resolve, ${step.intervalMs ?? 50}));
        }
        return { matched: true, samples, lastValue };
      })()`, Math.max(timeoutMs, step.durationMs + 2_000));
      if (!result?.matched) throw new Error(step.message ?? `Stable expression failed after ${result?.samples ?? 0} sample(s): ${step.expression}. Received ${json(result?.lastValue)}.`);
      return result;
    }
    case 'assertNetworkCount': {
      let pattern;
      try {
        pattern = new RegExp(step.urlPattern);
      } catch (error) {
        throw new Error(`Invalid network URL pattern ${json(step.urlPattern)}: ${error instanceof Error ? error.message : String(error)}`);
      }
      const matches = matchingNetworkRequests(context.networkRequests, step);
      const count = matches.length;
      if (step.count !== undefined && count !== step.count) throw new Error(`Expected ${step.count} network request(s) matching ${step.urlPattern}, received ${count}: ${json(matches)}.`);
      if (step.minCount !== undefined && count < step.minCount) throw new Error(`Expected at least ${step.minCount} network request(s) matching ${step.urlPattern}, received ${count}: ${json(matches)}.`);
      if (step.maxCount !== undefined && count > step.maxCount) throw new Error(`Expected at most ${step.maxCount} network request(s) matching ${step.urlPattern}, received ${count}: ${json(matches)}.`);
      return { count, requests: matches.slice(0, 20) };
    }
    case 'setViewport':
      await client.send('Emulation.setDeviceMetricsOverride', { width: step.width, height: step.height, deviceScaleFactor: step.deviceScaleFactor ?? 1, mobile: Boolean(step.mobile) });
      context.viewportOverridden = true;
      return;
    case 'resetViewport':
      await restoreViewport(client, context.baselineViewport);
      context.viewportOverridden = false;
      return;
    case 'screenshot':
      if (context.screenshots) context.artifacts.push(await screenshot(client, context.outputDir, `${context.caseId}-${step.name}`, step.fullPage, step.selector, timeoutMs));
      return;
    default:
      throw new Error(`Unsupported action: ${step.action}.`);
  }
}

const options = parseArgs(process.argv.slice(2));
if (options.help) {
  printHelp();
  process.exit(0);
}
if (!options.cases) {
  printHelp();
  process.exit(2);
}

const { absolutePath, caseFile } = await readCaseFile(options.cases);
const cases = selectCases(caseFile, options.caseIds);
if (options.list) {
  for (const testCase of cases) console.log(`${testCase.id}\t${testCase.title}`);
  process.exit(0);
}
if (options.validateOnly) {
  console.log(`[ui-test] valid: ${absolutePath} (${caseFile.cases.length} cases)`);
  process.exit(0);
}

const defaultTimeoutMs = caseFile.defaults?.timeoutMs ?? 10_000;
const runName = `${new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')}-${safeName(caseFile.suite)}`;
const outputDir = path.resolve(options.artifacts ?? path.join(process.cwd(), '.local', 'ui-test-artifacts', runName));
await mkdir(outputDir, { recursive: true });
const page = await resolveCdpTarget(caseFile.target, options.cdp, defaultTimeoutMs);
const client = await CdpClient.connect(page.webSocketDebuggerUrl, defaultTimeoutMs);
await client.send('Page.enable');
await client.send('Runtime.enable');
await client.send('Network.enable');
const nativeViewport = await readViewport(client);
const baselineViewport = caseFile.defaults?.viewport
  ? {
      width: caseFile.defaults.viewport.width,
      height: caseFile.defaults.viewport.height,
      deviceScaleFactor: caseFile.defaults.viewport.deviceScaleFactor ?? 1,
    }
  : nativeViewport;
await restoreViewport(client, baselineViewport);
const networkRequests = [];
client.on('Network.requestWillBeSent', (params) => networkRequests.push(safeNetworkRequest(params)));

const report = {
  schemaVersion: 'frontend-ui-test-report.v1',
  suite: caseFile.suite,
  caseFile: absolutePath,
  startedAt: new Date().toISOString(),
  target: { title: page.title, url: page.url },
  cases: [],
};
let failed = false;
try {
  for (const testCase of cases) {
    const startedAt = Date.now();
    const result = { id: testCase.id, title: testCase.title, status: 'running', steps: [], artifacts: [] };
    report.cases.push(result);
    const context = { caseId: testCase.id, timeoutMs: testCase.timeoutMs ?? defaultTimeoutMs, screenshots: options.screenshots, outputDir, artifacts: result.artifacts, viewportOverridden: false, baselineViewport, networkRequests };
    console.log(`[ui-test] ${testCase.id}: ${testCase.title}`);
    try {
      for (const [index, step] of testCase.steps.entries()) {
        const stepStartedAt = Date.now();
        const label = step.label ?? `${index + 1}. ${step.action}`;
        process.stdout.write(`  - ${label} ... `);
        try {
          const details = await executeStep(client, step, context);
          result.steps.push({ action: step.action, label, status: 'passed', durationMs: Date.now() - stepStartedAt, ...(details === undefined ? {} : { details }) });
          console.log('passed');
        } catch (error) {
          result.steps.push({ action: step.action, label, status: 'failed', durationMs: Date.now() - stepStartedAt, error: error instanceof Error ? error.message : String(error) });
          console.log('failed');
          throw error;
        }
      }
      result.status = 'passed';
    } catch (error) {
      failed = true;
      result.status = 'failed';
      result.error = error instanceof Error ? error.message : String(error);
      if (options.screenshots && caseFile.defaults?.screenshotOnFailure !== false) {
        try {
          result.artifacts.push(await screenshot(client, outputDir, `${testCase.id}-failure`, false));
        } catch (screenshotError) {
          result.screenshotError = screenshotError instanceof Error ? screenshotError.message : String(screenshotError);
        }
      }
      console.error(`[ui-test] ${testCase.id} failed: ${result.error}`);
    } finally {
      await restoreViewport(client, baselineViewport).catch(() => undefined);
      result.durationMs = Date.now() - startedAt;
    }
    if (failed && caseFile.defaults?.continueOnFailure !== true) break;
  }
} finally {
  await client.send('Emulation.clearDeviceMetricsOverride').catch(() => undefined);
  report.finishedAt = new Date().toISOString();
  report.status = failed ? 'failed' : 'passed';
  await writeFile(path.join(outputDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  client.close();
}

console.log(`[ui-test] ${report.status}: ${report.cases.filter((item) => item.status === 'passed').length}/${report.cases.length} cases; artifacts: ${outputDir}`);
if (failed) process.exit(1);
