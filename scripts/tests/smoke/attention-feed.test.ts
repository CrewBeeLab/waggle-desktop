import assert from 'node:assert/strict';
import type { TaskAttentionFeedResponse, TaskAttentionItem } from '@crewbeelab/waggle-sdk/contracts';
import { createAttentionFeedSync, shouldDispatchAttentionNotification, type AttentionSyncSource } from '../../../src/features/notifications/attention-feed.ts';
import { formatAttentionTargetAccessError, validateAttentionTargetAccess } from '../../../src/features/notifications/attention-target-access.ts';
import { readProjectFile } from '../helpers/project.ts';

const page = (nextCursor: string, items: TaskAttentionItem[] = [], hasMore = false): TaskAttentionFeedResponse => ({
  items,
  nextCursor,
  hasMore,
  retention: { mode: 'source_event_history' },
});

const item: TaskAttentionItem = {
  id: 'attn-1', cursor: 'cursor-3', projectId: 'project-b', sessionId: 'session-b', runId: 'run-b',
  kind: 'completed', occurredAt: '2026-07-22T00:00:00.000Z', requiresAction: false,
  title: 'Task completed', status: 'succeeded',
};

export const verifyAttentionFeed = async () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
  const seen: TaskAttentionItem[] = [];
  const sources: AttentionSyncSource[] = [];
  let expired = false;
  let emitDuringBaseline = false;
  const client = {
    list: async () => page('unused'),
    async *pages(options?: { afterCursor?: string }) {
      if (!options?.afterCursor) {
        yield page('cursor-1', [], true);
        yield page('cursor-2', emitDuringBaseline ? [item] : []);
        return;
      }
      if (expired) {
        expired = false;
        throw Object.assign(new Error('expired'), { status: 410, code: 'attention_cursor_expired' });
      }
      yield page('cursor-3', [item]);
    },
  };
  const sync = createAttentionFeedSync({ client, serverUrl: 'http://control-plane.test', storage, onItem: (entry, source) => { seen.push(entry); sources.push(source); } });
  assert.equal(await sync(), 'baseline');
  assert.deepEqual(seen, []);
  assert.match(values.get('waggle.desktop.taskAttentionCursor') ?? '', /cursor-2/);
  assert.equal(await sync(), 'synced');
  assert.deepEqual(seen.map((entry) => entry.id), ['attn-1']);
  assert.deepEqual(sources, ['incremental']);
  expired = true;
  emitDuringBaseline = true;
  assert.equal(await sync(), 'rebaselined');
  assert.match(values.get('waggle.desktop.taskAttentionCursor') ?? '', /cursor-2/);
  assert.deepEqual(seen.map((entry) => entry.id), ['attn-1', 'attn-1']);
  assert.deepEqual(sources, ['incremental', 'retention_rebuild']);
  assert.equal(shouldDispatchAttentionNotification('incremental'), true);
  assert.equal(shouldDispatchAttentionNotification('retention_rebuild'), false, 'retention rebuilds must not emit one native notification per historical item');

  const retainedValues = new Map<string, string>([[
    'waggle.desktop.taskAttentionCursor',
    JSON.stringify({ serverUrl: 'http://retention.test', cursor: 'expired-cursor' }),
  ]]);
  const retainedSeen: TaskAttentionItem[] = [];
  const retainedItems = Array.from({ length: 80 }, (_, index): TaskAttentionItem => ({
    ...item,
    id: `retained-${index}`,
    cursor: `retained-cursor-${index}`,
    runId: `retained-run-${index}`,
    sessionId: `retained-session-${index}`,
    ...(index === 0 ? { kind: 'approval_required', status: 'pending', requiresAction: true } : {}),
  }));
  const retainedSync = createAttentionFeedSync({
    serverUrl: 'http://retention.test',
    storage: {
      getItem: (key) => retainedValues.get(key) ?? null,
      setItem: (key, value) => { retainedValues.set(key, value); },
      removeItem: (key) => { retainedValues.delete(key); },
    },
    client: {
      list: async () => page('unused'),
      async *pages(options?: { afterCursor?: string }) {
        if (options?.afterCursor) throw Object.assign(new Error('expired'), { status: 410, code: 'attention_cursor_expired' });
        yield page('retained-page-1', retainedItems.slice(0, 40), true);
        yield page('retained-page-2', retainedItems.slice(40));
      },
    },
    onItem: (entry, source) => {
      assert.equal(source, 'retention_rebuild');
      retainedSeen.push(entry);
    },
  });
  assert.equal(await retainedSync(), 'rebaselined');
  assert.equal(retainedSeen.length, 50, 'a large retention history must rebuild only the bounded local queue');
  assert.deepEqual(retainedSeen.map((entry) => entry.id), [
    ...retainedItems.slice(-49).map((entry) => entry.id),
    retainedItems[0].id,
  ], 'an older item that still requires action must survive newer terminal history and project last so it appears first in Task activity');
  assert.match(retainedValues.get('waggle.desktop.taskAttentionCursor') ?? '', /retained-page-2/);

  const allActionValues = new Map<string, string>([[
    'waggle.desktop.taskAttentionCursor',
    JSON.stringify({ serverUrl: 'http://all-actions.test', cursor: 'expired-cursor' }),
  ]]);
  const allActionItems = retainedItems.slice(0, 55).map((entry) => ({
    ...entry,
    kind: 'approval_required' as const,
    status: 'pending' as const,
    requiresAction: true,
  }));
  const allActionSeen: TaskAttentionItem[] = [];
  const allActionSync = createAttentionFeedSync({
    serverUrl: 'http://all-actions.test',
    storage: {
      getItem: (key) => allActionValues.get(key) ?? null,
      setItem: (key, value) => { allActionValues.set(key, value); },
      removeItem: (key) => { allActionValues.delete(key); },
    },
    client: {
      list: async () => page('unused'),
      async *pages(options?: { afterCursor?: string }) {
        if (options?.afterCursor) throw Object.assign(new Error('expired'), { status: 410, code: 'attention_cursor_expired' });
        yield page('all-actions-page', allActionItems);
      },
    },
    onItem: (entry) => allActionSeen.push(entry),
  });
  assert.equal(await allActionSync(), 'rebaselined');
  assert.deepEqual(allActionSeen.map((entry) => entry.id), allActionItems.slice(-50).map((entry) => entry.id), 'an all-action rebuild must remain capped instead of treating zero recent capacity as unlimited');

  assert.equal(await validateAttentionTargetAccess({ projects: { get: async () => ({ project: { status: 'active' } }) } }, 'project-active'), true);
  assert.equal(await validateAttentionTargetAccess({ projects: { get: async () => ({ project: { status: 'archived' } }) } }, 'project-archived'), false);
  assert.equal(await validateAttentionTargetAccess({ projects: { get: async () => { throw Object.assign(new Error('gone'), { status: 404 }); } } }, 'project-missing'), false);
  const authenticationError = Object.assign(new Error('authentication failed'), { status: 401 });
  await assert.rejects(() => validateAttentionTargetAccess({ projects: { get: async () => { throw authenticationError; } } }, 'project-auth'), authenticationError);
  assert.equal(formatAttentionTargetAccessError(authenticationError), 'Unable to verify this task with the Control Plane (401). Check the connection and try again.');

  const liveRecoveryGate = await readProjectFile('scripts/tests/desktop-live-attention-recovery.mjs');
  assert.match(liveRecoveryGate, /codingPlanConnectionId = 'mconn_desktop_glm52_0721'/);
  assert.match(liveRecoveryGate, /codingPlanBaseUrl = 'https:\/\/open\.bigmodel\.cn\/api\/coding\/paas\/v4'/);
  assert.match(liveRecoveryGate, /modelRequest: \{ connectionId: codingPlanConnectionId, modelId: codingPlanModelId \}/);
  assert.match(liveRecoveryGate, /sdk\.runs\.runModelSurface\(runId\)/);
  assert.match(liveRecoveryGate, /runModelSurface\.credentialSource !== 'env'/);
  assert.match(liveRecoveryGate, /codingPlanRunSurfaceVerified: true/);
};
