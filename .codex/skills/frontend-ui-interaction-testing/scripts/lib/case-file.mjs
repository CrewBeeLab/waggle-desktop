import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const supportedActions = new Set([
  'wait',
  'clearNetworkLog',
  'reload',
  'waitForSelector',
  'waitForText',
  'click',
  'input',
  'press',
  'scroll',
  'assertVisible',
  'assertHidden',
  'assertText',
  'assertNotText',
  'assertAttribute',
  'assertValue',
  'assertFocus',
  'assertGeometry',
  'assertInViewport',
  'assertUnoccluded',
  'assertNoHorizontalOverflow',
  'assertUrl',
  'assertExpression',
  'waitForExpression',
  'assertStableExpression',
  'assertNetworkCount',
  'setViewport',
  'resetViewport',
  'screenshot',
]);

const requiredFields = {
  wait: ['ms'],
  clearNetworkLog: [],
  reload: [],
  waitForSelector: ['selector'],
  waitForText: ['text'],
  click: ['selector'],
  input: ['selector', 'value'],
  press: ['key'],
  scroll: ['selector'],
  assertVisible: ['selector'],
  assertHidden: ['selector'],
  assertText: ['text'],
  assertNotText: ['text'],
  assertAttribute: ['selector', 'name', 'value'],
  assertValue: ['selector', 'value'],
  assertFocus: ['selector'],
  assertGeometry: ['selector'],
  assertInViewport: ['selector'],
  assertUnoccluded: ['selector'],
  assertNoHorizontalOverflow: [],
  assertUrl: [],
  assertExpression: ['expression'],
  waitForExpression: ['expression'],
  assertStableExpression: ['expression', 'durationMs'],
  assertNetworkCount: ['urlPattern'],
  setViewport: ['width', 'height'],
  resetViewport: [],
  screenshot: ['name'],
};

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function validateCaseFile(caseFile, source = 'case file') {
  const errors = [];
  if (!isObject(caseFile)) return [`${source} must contain a JSON object.`];
  if (caseFile.version !== 1) errors.push(`${source}.version must be 1.`);
  if (typeof caseFile.suite !== 'string' || !caseFile.suite.trim()) errors.push(`${source}.suite must be a non-empty string.`);
  if (!Array.isArray(caseFile.cases) || caseFile.cases.length === 0) errors.push(`${source}.cases must contain at least one case.`);
  if (caseFile.target !== undefined && !isObject(caseFile.target)) errors.push(`${source}.target must be an object when provided.`);
  if (caseFile.defaults?.viewport !== undefined) {
    const viewport = caseFile.defaults.viewport;
    if (!isObject(viewport)) errors.push(`${source}.defaults.viewport must be an object when provided.`);
    else {
      for (const field of ['width', 'height']) {
        if (!Number.isInteger(viewport[field]) || viewport[field] <= 0) errors.push(`${source}.defaults.viewport.${field} must be a positive integer.`);
      }
      if (viewport.deviceScaleFactor !== undefined && (!Number.isFinite(viewport.deviceScaleFactor) || viewport.deviceScaleFactor <= 0)) errors.push(`${source}.defaults.viewport.deviceScaleFactor must be a positive number.`);
    }
  }

  const ids = new Set();
  for (const [caseIndex, testCase] of (caseFile.cases ?? []).entries()) {
    const casePath = `${source}.cases[${caseIndex}]`;
    if (!isObject(testCase)) {
      errors.push(`${casePath} must be an object.`);
      continue;
    }
    if (typeof testCase.id !== 'string' || !testCase.id.trim()) errors.push(`${casePath}.id must be a non-empty string.`);
    else if (ids.has(testCase.id)) errors.push(`${casePath}.id duplicates ${testCase.id}.`);
    else ids.add(testCase.id);
    if (typeof testCase.title !== 'string' || !testCase.title.trim()) errors.push(`${casePath}.title must be a non-empty string.`);
    if (!Array.isArray(testCase.steps) || testCase.steps.length === 0) {
      errors.push(`${casePath}.steps must contain at least one step.`);
      continue;
    }
    for (const [stepIndex, step] of testCase.steps.entries()) {
      const stepPath = `${casePath}.steps[${stepIndex}]`;
      if (!isObject(step)) {
        errors.push(`${stepPath} must be an object.`);
        continue;
      }
      if (!supportedActions.has(step.action)) {
        errors.push(`${stepPath}.action must be one of: ${Array.from(supportedActions).join(', ')}.`);
        continue;
      }
      for (const field of requiredFields[step.action]) {
        if (step[field] === undefined || step[field] === null || (field !== 'value' && step[field] === '')) errors.push(`${stepPath}.${field} is required for ${step.action}.`);
      }
      if (step.action === 'assertNetworkCount') {
        if (step.count === undefined && step.minCount === undefined && step.maxCount === undefined) errors.push(`${stepPath} requires count, minCount, or maxCount.`);
        for (const field of ['count', 'minCount', 'maxCount']) {
          if (step[field] !== undefined && (!Number.isInteger(step[field]) || step[field] < 0)) errors.push(`${stepPath}.${field} must be a non-negative integer.`);
        }
      }
      if (step.action === 'scroll') {
        for (const field of ['block', 'inline']) {
          if (step[field] !== undefined && !['start', 'center', 'end', 'nearest'].includes(step[field])) errors.push(`${stepPath}.${field} must be start, center, end, or nearest.`);
        }
      }
      if (step.index !== undefined && (!Number.isInteger(step.index) || step.index < 0)) errors.push(`${stepPath}.index must be a non-negative integer.`);
      if (step.timeoutMs !== undefined && (!Number.isFinite(step.timeoutMs) || step.timeoutMs <= 0)) errors.push(`${stepPath}.timeoutMs must be a positive number.`);
      if (step.durationMs !== undefined && (!Number.isFinite(step.durationMs) || step.durationMs <= 0)) errors.push(`${stepPath}.durationMs must be a positive number.`);
      if (step.intervalMs !== undefined && (!Number.isFinite(step.intervalMs) || step.intervalMs <= 0)) errors.push(`${stepPath}.intervalMs must be a positive number.`);
    }
  }
  return errors;
}

export async function readCaseFile(filePath) {
  const absolutePath = path.resolve(filePath);
  let parsed;
  try {
    parsed = JSON.parse(await readFile(absolutePath, 'utf8'));
  } catch (error) {
    throw new Error(`Unable to read UI case file ${absolutePath}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const errors = validateCaseFile(parsed, absolutePath);
  if (errors.length > 0) throw new Error(`Invalid UI case file:\n- ${errors.join('\n- ')}`);
  return { absolutePath, caseFile: parsed };
}

export function selectCases(caseFile, requestedIds = []) {
  if (requestedIds.length === 0) return caseFile.cases;
  const selected = caseFile.cases.filter((testCase) => requestedIds.includes(testCase.id));
  const missing = requestedIds.filter((id) => !selected.some((testCase) => testCase.id === id));
  if (missing.length > 0) throw new Error(`Unknown UI case ID(s): ${missing.join(', ')}`);
  return selected;
}
