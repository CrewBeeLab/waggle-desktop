#!/usr/bin/env node
import assert from 'node:assert/strict';
import { selectCases, supportedActions, validateCaseFile } from './lib/case-file.mjs';
import { matchingNetworkRequests, safeNetworkRequest } from './lib/network-log.mjs';

const valid = {
  version: 1,
  suite: 'self test',
  cases: [
    {
      id: 'UI-SELF-01',
      title: 'Empty input value remains assertable',
      steps: [
        { action: 'assertValue', selector: 'input', value: '' },
        { action: 'assertNoHorizontalOverflow' },
        { action: 'clearNetworkLog' },
        { action: 'reload' },
        { action: 'assertNetworkCount', urlPattern: '^/api/items$', method: 'GET', count: 1 },
      ],
    },
  ],
};

assert.deepEqual(validateCaseFile(valid), []);
assert.equal(selectCases(valid, ['UI-SELF-01']).length, 1);
assert.throws(() => selectCases(valid, ['missing']), /Unknown UI case ID/);
assert.ok(supportedActions.has('screenshot'));
assert.ok(supportedActions.has('assertNetworkCount'));
assert.ok(supportedActions.has('scroll'));

const missingScrollTarget = structuredClone(valid);
missingScrollTarget.cases[0].steps.push({ action: 'scroll' });
assert.ok(validateCaseFile(missingScrollTarget).some((error) => error.includes('selector is required for scroll')));

const invalidScrollAlignment = structuredClone(valid);
invalidScrollAlignment.cases[0].steps.push({ action: 'scroll', selector: 'main', block: 'sideways' });
assert.ok(validateCaseFile(invalidScrollAlignment).some((error) => error.includes('.block must be start, center, end, or nearest')));

const invalidClickIndex = structuredClone(valid);
invalidClickIndex.cases[0].steps.push({ action: 'click', selector: 'button', index: -1 });
assert.ok(validateCaseFile(invalidClickIndex).some((error) => error.includes('.index must be a non-negative integer')));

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

console.log('frontend UI interaction toolkit self-test passed');
