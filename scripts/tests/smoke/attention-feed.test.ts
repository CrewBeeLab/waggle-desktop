import assert from 'node:assert/strict';
import type { TaskAttentionFeedResponse, TaskAttentionItem } from '@crewbeelab/waggle-sdk/contracts';
import { createAttentionFeedSync } from '../../../src/features/notifications/attention-feed.ts';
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
  const sync = createAttentionFeedSync({ client, serverUrl: 'http://control-plane.test', storage, onItem: (entry) => seen.push(entry) });
  assert.equal(await sync(), 'baseline');
  assert.deepEqual(seen, []);
  assert.match(values.get('waggle.desktop.taskAttentionCursor') ?? '', /cursor-2/);
  assert.equal(await sync(), 'synced');
  assert.deepEqual(seen.map((entry) => entry.id), ['attn-1']);
  expired = true;
  emitDuringBaseline = true;
  assert.equal(await sync(), 'rebaselined');
  assert.match(values.get('waggle.desktop.taskAttentionCursor') ?? '', /cursor-2/);
  assert.deepEqual(seen.map((entry) => entry.id), ['attn-1', 'attn-1']);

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
