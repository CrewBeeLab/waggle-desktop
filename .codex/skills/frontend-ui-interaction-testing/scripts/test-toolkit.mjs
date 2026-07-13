#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createProjectUiCaseFile } from './init-ui-test-project.mjs';
import { selectCases, supportedActions, validateCaseFile } from './lib/case-file.mjs';
import { matchingNetworkRequests, safeNetworkRequest } from './lib/network-log.mjs';
import { captureScreenshotWithRetry, isTransientScreenshotError } from './lib/screenshot-retry.mjs';

const runnerSource = await readFile(new URL('./run-ui-cases.mjs', import.meta.url), 'utf8');
assert.match(runnerSource, /Page\.captureScreenshot/);
assert.match(runnerSource, /const fromSurface = true/);
assert.doesNotMatch(runnerSource, /const fromSurface = Boolean\(fullPage\)/);
assert.match(runnerSource, /new Promise\(\(resolve\) => setTimeout\(resolve, 500\)\)/);
assert.match(runnerSource, /captureScreenshotWithRetry/);
assert.equal((runnerSource.match(/captureScreenshotWithRetry\(capture/g) ?? []).length, 1);

assert.equal(isTransientScreenshotError(new Error('Page.captureScreenshot timed out after 30000ms')), true);
assert.equal(isTransientScreenshotError(new Error('Invalid screenshot format')), false);

let captureAttempts = 0;
let retryHooks = 0;
const retriedCapture = await captureScreenshotWithRetry(async () => {
  captureAttempts += 1;
  if (captureAttempts === 1) throw new Error('Page.captureScreenshot timed out');
  return { data: 'png' };
}, {
  attempts: 2,
  retryDelayMs: 0,
  onRetry: () => { retryHooks += 1; },
});
assert.deepEqual(retriedCapture, { data: 'png' });
assert.equal(captureAttempts, 2);
assert.equal(retryHooks, 1);

let permanentAttempts = 0;
await assert.rejects(
  captureScreenshotWithRetry(async () => {
    permanentAttempts += 1;
    throw new Error('Invalid screenshot format');
  }, { attempts: 2, retryDelayMs: 0 }),
  /Invalid screenshot format/,
);
assert.equal(permanentAttempts, 1);

const valid = {
  version: 1,
  suite: 'self test',
  defaults: { viewport: { width: 1440, height: 900 } },
  cases: [
    {
      id: 'UI-SELF-01',
      title: 'Empty input value remains assertable',
      steps: [
        { action: 'assertValue', selector: 'input', value: '' },
        { action: 'waitForExpression', expression: 'document.readyState === "complete"', timeoutMs: 1_000, intervalMs: 25 },
        { action: 'assertStableExpression', expression: 'document.readyState === "complete"', durationMs: 250, intervalMs: 25 },
        { action: 'assertNoHorizontalOverflow' },
        { action: 'clearNetworkLog' },
        { action: 'reload' },
        { action: 'assertNetworkCount', urlPattern: '^/api/items$', method: 'GET', count: 1 },
      ],
    },
  ],
};

assert.deepEqual(validateCaseFile(valid), []);
assert.match(runnerSource, /restoreViewport\(client, baselineViewport\)/);
assert.match(runnerSource, /async function waitForViewportPaint/);
assert.equal(selectCases(valid, ['UI-SELF-01']).length, 1);
assert.throws(() => selectCases(valid, ['missing']), /Unknown UI case ID/);
assert.ok(supportedActions.has('screenshot'));
assert.ok(supportedActions.has('assertNetworkCount'));
assert.ok(supportedActions.has('waitForExpression'));
assert.ok(supportedActions.has('assertStableExpression'));
assert.ok(supportedActions.has('scroll'));
assert.ok(supportedActions.has('assertUnoccluded'));

const missingScrollTarget = structuredClone(valid);
missingScrollTarget.cases[0].steps.push({ action: 'scroll' });
assert.ok(validateCaseFile(missingScrollTarget).some((error) => error.includes('selector is required for scroll')));

const invalidScrollAlignment = structuredClone(valid);
invalidScrollAlignment.cases[0].steps.push({ action: 'scroll', selector: 'main', block: 'sideways' });
assert.ok(validateCaseFile(invalidScrollAlignment).some((error) => error.includes('.block must be start, center, end, or nearest')));

const invalidDefaultViewport = structuredClone(valid);
invalidDefaultViewport.defaults.viewport.width = 0;
assert.ok(validateCaseFile(invalidDefaultViewport).some((error) => error.includes('.defaults.viewport.width must be a positive integer')));

const invalidClickIndex = structuredClone(valid);
invalidClickIndex.cases[0].steps.push({ action: 'click', selector: 'button', index: -1 });
assert.ok(validateCaseFile(invalidClickIndex).some((error) => error.includes('.index must be a non-negative integer')));

const invalidStableDuration = structuredClone(valid);
invalidStableDuration.cases[0].steps.push({ action: 'assertStableExpression', expression: 'true', durationMs: 0 });
assert.ok(validateCaseFile(invalidStableDuration).some((error) => error.includes('.durationMs must be a positive number')));

const missingNetworkCount = structuredClone(valid);
delete missingNetworkCount.cases[0].steps.at(-1).count;
assert.ok(validateCaseFile(missingNetworkCount).some((error) => error.includes('requires count, minCount, or maxCount')));

const duplicate = structuredClone(valid);
duplicate.cases.push(structuredClone(valid.cases[0]));
assert.ok(validateCaseFile(duplicate).some((error) => error.includes('duplicates UI-SELF-01')));

const unsupported = structuredClone(valid);
unsupported.cases[0].steps[0].action = 'projectOnlyMagic';
assert.ok(validateCaseFile(unsupported).some((error) => error.includes('must be one of')));

const safeRequest = safeNetworkRequest({
  type: 'Fetch',
  request: {
    url: 'https://example.test/api/items?token=raw-secret&cursor=private-value',
    method: 'POST',
    headers: { authorization: 'Bearer raw-secret' },
    postData: '{"password":"raw-secret"}',
  },
});
assert.deepEqual(safeRequest, {
  url: 'https://example.test/api/items?cursor=%3Credacted%3E&token=%3Credacted%3E',
  pathname: '/api/items',
  method: 'POST',
  resourceType: 'Fetch',
});
assert.doesNotMatch(JSON.stringify(safeRequest), /raw-secret|private-value|authorization|password/i);
assert.equal(matchingNetworkRequests([safeRequest], { urlPattern: '^/api/items$', method: 'POST' }).length, 1);

const scaffoldRoot = await mkdtemp(path.join(os.tmpdir(), 'frontend-ui-toolkit-'));
try {
  const scaffold = await createProjectUiCaseFile({
    projectRoot: scaffoldRoot,
    suite: 'Portable project acceptance',
    titleIncludes: 'Portable App',
  });
  const scaffoldCaseFile = JSON.parse(await readFile(scaffold.outputPath, 'utf8'));
  assert.deepEqual(validateCaseFile(scaffoldCaseFile), []);
  assert.equal(scaffoldCaseFile.suite, 'Portable project acceptance');
  assert.equal(scaffoldCaseFile.target.page.titleIncludes, 'Portable App');
  assert.match(scaffoldCaseFile.$schema, /frontend-ui-interaction-testing\/references\/ui-case\.schema\.json$/);
  assert.match(scaffold.commands.validate, /validate-ui-cases\.mjs/);
  await assert.rejects(() => createProjectUiCaseFile({ projectRoot: scaffoldRoot }), /Refusing to replace existing UI case file/);
} finally {
  await rm(scaffoldRoot, { recursive: true, force: true });
}

console.log('frontend UI interaction toolkit self-test passed');
