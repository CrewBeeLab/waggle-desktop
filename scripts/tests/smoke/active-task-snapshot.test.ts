import assert from 'node:assert/strict';
import type { ActiveTaskItem, ActiveTaskSnapshotResponse } from '@crewbeelab/waggle-sdk/contracts';
import { collectActiveTaskSnapshot, projectActiveTaskSnapshot } from '../../../src/shared/waggle/active-task-snapshot.ts';
import { selectActiveTaskSessions, selectRunningTaskSessions, taskActivityPresentation } from '../../../src/shared/waggle/active-task-presentation.ts';
import { maxRememberedBackgroundSessions } from '../../../src/shared/waggle/background-session-tracking.ts';
import type { RuntimeSession } from '../../../src/shared/waggle/runtime-models.ts';

const item = (index: number): ActiveTaskItem => ({
  projectId: `project-${index % 3}`,
  sessionId: `session-${index}`,
  runId: `run-${index}`,
  status: index % 4 === 0 ? 'waiting_confirmation' : index % 4 === 1 ? 'queued' : index % 4 === 2 ? 'starting' : 'running',
  updatedAt: `2026-07-22T00:${String(index).padStart(2, '0')}:00.000Z`,
  requiresAction: index % 4 === 0,
  eventSequence: index + 10,
});

async function* pages(overrides?: { duplicate?: boolean; changedSnapshot?: boolean }): AsyncIterable<ActiveTaskSnapshotResponse> {
  const items = Array.from({ length: 27 }, (_, index) => item(index));
  yield { items: items.slice(0, 10), snapshotAt: '2026-07-22T01:00:00.000Z', nextCursor: 'opaque-1', hasMore: true };
  yield { items: overrides?.duplicate ? [items[9]!, ...items.slice(10, 19)] : items.slice(10, 20), snapshotAt: overrides?.changedSnapshot ? '2026-07-22T01:00:01.000Z' : '2026-07-22T01:00:00.000Z', nextCursor: 'opaque-2', hasMore: true };
  yield { items: items.slice(20), snapshotAt: '2026-07-22T01:00:00.000Z', hasMore: false };
}

export const verifyActiveTaskSnapshot = async () => {
  const collected = await collectActiveTaskSnapshot(pages());
  assert.equal(collected.pageCount, 3);
  assert.equal(collected.items.length, 27, 'all stable pages must be enumerated before applying the local watcher bound');
  assert.equal(new Set(collected.items.map((entry) => entry.runId)).size, 27);

  const projected = projectActiveTaskSnapshot(collected.items);
  assert.equal(projected.discoveredCount, 27);
  assert.equal(projected.sessions.length, maxRememberedBackgroundSessions);
  assert.equal(projected.limitReached, true, 'capacity loss must remain explicit after complete pagination');
  assert.equal(projected.sessions[0]?.id, 'session-26');
  assert.equal(projected.cursors['run-26'], 36, 'watchers must resume after the server-owned Event sequence');
  assert.equal(projected.sessions.find((entry) => entry.id === 'session-24')?.status, 'waiting_approval');
  assert.equal(projected.sessions.find((entry) => entry.id === 'session-24')?.title, 'Background task', 'the snapshot must not invent or fetch private Session titles');
  assert.equal(projected.sessions[0]?.backgroundSource, 'snapshot');

  await assert.rejects(() => collectActiveTaskSnapshot(pages({ duplicate: true })), /duplicate Run/);
  await assert.rejects(() => collectActiveTaskSnapshot(pages({ changedSnapshot: true })), /changed during pagination/);

  const session = (runId: string, status: RuntimeSession['status'], updatedAt: string, title: string): RuntimeSession => ({
    id: `session-${runId}`,
    projectId: 'project-activity',
    title,
    status,
    agentPackageId: 'package',
    actorRef: 'desktop:user',
    pendingActions: status === 'waiting_approval' ? 1 : 0,
    updatedAt,
    runId,
    origin: 'sdk',
  });
  const foreground = session('duplicate', 'running', '2026-07-22T02:00:00.000Z', 'Known task title');
  const selected = selectActiveTaskSessions(
    [foreground, session('idle', 'done', '2026-07-22T03:00:00.000Z', 'Completed')],
    [
      { ...foreground, title: 'Background task', backgroundSource: 'snapshot' },
      { ...session('review', 'waiting_approval', '2026-07-22T02:02:00.000Z', 'Background task'), backgroundSource: 'snapshot' },
      { ...session('running', 'running', '2026-07-22T02:01:00.000Z', 'Background task'), backgroundSource: 'snapshot' },
    ],
  );
  assert.deepEqual(selected.map((entry) => entry.runId), ['review', 'running', 'duplicate'], 'active task presentation must be newest-first and include recovered approvals');
  assert.equal(selected.find((entry) => entry.runId === 'duplicate')?.title, 'Known task title', 'a foreground Session must win snapshot duplication without losing its safe title');
  assert.deepEqual(selectRunningTaskSessions([foreground], selected).map((entry) => entry.runId), ['running', 'duplicate'], 'the running projection must omit approval and terminal states while preserving deduplication');

  const activityNow = Date.parse('2026-07-22T03:00:00.000Z');
  assert.deepEqual(taskActivityPresentation('2026-07-22T02:59:55.000Z', undefined, activityNow), { activityLabel: 'Last activity just now', restoringUpdates: false });
  assert.equal(taskActivityPresentation('2026-07-22T02:57:30.000Z', undefined, activityNow).activityLabel, 'Last activity 2m ago');
  assert.equal(taskActivityPresentation('2026-07-20T02:00:00.000Z', undefined, activityNow).activityLabel, 'Last activity 2d ago');
  assert.equal(taskActivityPresentation('invalid', undefined, activityNow).activityLabel, 'Activity time unavailable');
  assert.deepEqual(taskActivityPresentation('2026-07-22T02:59:55.000Z', { runId: 'running', mode: 'reconnecting', detail: 'private technical detail', consecutiveFailures: 4, lastSequence: 9, lastError: 'private error' }, activityNow), { activityLabel: 'Last activity just now', restoringUpdates: true }, 'ordinary presentation must expose reconnecting truth without leaking transport detail or errors');
};
