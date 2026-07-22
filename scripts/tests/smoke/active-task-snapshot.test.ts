import assert from 'node:assert/strict';
import type { ActiveTaskItem, ActiveTaskSnapshotResponse } from '@crewbeelab/waggle-sdk/contracts';
import type { ClientRunEvent, RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { collectActiveTaskSnapshot, projectActiveTaskSnapshot } from '../../../src/shared/waggle/active-task-snapshot.ts';
import { selectActiveTaskSessions, selectRunningTaskSessions, taskActivityPresentation } from '../../../src/shared/waggle/active-task-presentation.ts';
import { maxRememberedBackgroundSessions } from '../../../src/shared/waggle/background-session-tracking.ts';
import type { RuntimeSession } from '../../../src/shared/waggle/runtime-models.ts';
import { formatActiveTaskActionError, validateActiveTaskActionAccess } from '../../../src/features/notifications/active-task-action-access.ts';
import { sessionUpdateFromRunState } from '../../../src/shared/waggle/run-watch-registry.ts';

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
  assert.equal(projected.sessions.find((entry) => entry.id === 'session-25')?.activeTaskStatus, 'queued', 'snapshot projection must preserve the server-owned queue phase');
  assert.equal(projected.sessions.find((entry) => entry.id === 'session-26')?.activeTaskStatus, 'starting', 'snapshot projection must preserve the server-owned startup phase');
  assert.equal(projected.sessions.find((entry) => entry.id === 'session-24')?.title, 'Background task', 'the snapshot must not invent or fetch private Session titles');
  assert.equal(projected.sessions[0]?.backgroundSource, 'snapshot');

  const watchedState = { runId: 'run-phase', status: 'unknown', lastSequence: 1, events: [], pendingConfirmations: [], completed: false, failed: false } as RunViewState;
  const watchedEvent = (type: string) => ({ kind: 'run_event', id: `event-${type}`, runId: watchedState.runId, sequence: 2, type, timestamp: '2026-07-22T01:01:00.000Z', payload: {} }) as ClientRunEvent;
  assert.equal(sessionUpdateFromRunState(watchedState, watchedEvent('run.queued')).activeTaskStatus, 'queued');
  assert.equal(sessionUpdateFromRunState(watchedState, watchedEvent('run.starting')).activeTaskStatus, 'starting');
  assert.equal(sessionUpdateFromRunState(watchedState, watchedEvent('run.started')).activeTaskStatus, 'running', 'a newer public Run event must advance a recovered queue phase');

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
      { ...session('queued', 'running', '2026-07-22T02:03:00.000Z', 'Background task'), backgroundSource: 'snapshot', activeTaskStatus: 'queued' },
      { ...session('review', 'waiting_approval', '2026-07-22T02:02:00.000Z', 'Background task'), backgroundSource: 'snapshot' },
      { ...session('running', 'running', '2026-07-22T02:01:00.000Z', 'Background task'), backgroundSource: 'snapshot' },
    ],
  );
  assert.deepEqual(selected.map((entry) => entry.runId), ['queued', 'review', 'running', 'duplicate'], 'active task presentation must be newest-first and include recovered queue and approval phases');
  assert.equal(selected.find((entry) => entry.runId === 'duplicate')?.title, 'Known task title', 'a foreground Session must win snapshot duplication without losing its safe title');
  assert.deepEqual(selectRunningTaskSessions([foreground], selected).map((entry) => entry.runId), ['running', 'duplicate'], 'the running projection must omit queued, approval, and terminal states while preserving deduplication');

  const activityNow = Date.parse('2026-07-22T03:00:00.000Z');
  assert.deepEqual(taskActivityPresentation('2026-07-22T02:59:55.000Z', undefined, activityNow), { activityLabel: 'Last activity just now', restoringUpdates: false });
  assert.equal(taskActivityPresentation('2026-07-22T02:57:30.000Z', undefined, activityNow).activityLabel, 'Last activity 2m ago');
  assert.equal(taskActivityPresentation('2026-07-20T02:00:00.000Z', undefined, activityNow).activityLabel, 'Last activity 2d ago');
  assert.equal(taskActivityPresentation('invalid', undefined, activityNow).activityLabel, 'Activity time unavailable');
  assert.deepEqual(taskActivityPresentation('2026-07-22T02:59:55.000Z', { runId: 'running', mode: 'reconnecting', detail: 'private technical detail', consecutiveFailures: 4, lastSequence: 9, lastError: 'private error' }, activityNow), { activityLabel: 'Last activity just now', restoringUpdates: true }, 'ordinary presentation must expose reconnecting truth without leaking transport detail or errors');

  const target = { projectId: 'project-1', sessionId: 'session-1', runId: 'run-1' };
  const calls: string[] = [];
  const client = {
    projects: {
      get: async (projectId: string) => {
        calls.push(`project:${projectId}`);
        return { project: { projectId, status: 'active' } } as never;
      },
      getSession: async (projectId: string, sessionId: string) => {
        calls.push(`session:${projectId}:${sessionId}`);
        return { session: { projectId, sessionId, status: 'active' } };
      },
    },
    runs: {
      get: async (runId: string) => {
        calls.push(`run:${runId}`);
        return { runId, projectId: target.projectId, sessionId: target.sessionId, status: 'running' };
      },
    },
  };
  assert.equal(await validateActiveTaskActionAccess(client, target), true);
  assert.deepEqual(calls.sort(), ['project:project-1', 'run:run-1', 'session:project-1:session-1'], 'an explicit destructive action must re-read Project, Run, and Session authority exactly once');
  assert.equal(await validateActiveTaskActionAccess({ ...client, runs: { get: async () => ({ runId: target.runId, projectId: 'other-project', sessionId: target.sessionId, status: 'running' }) } }, target), false, 'cross-Project Run references must fail closed');
  assert.equal(await validateActiveTaskActionAccess({ ...client, runs: { get: async () => ({ runId: target.runId, projectId: target.projectId, sessionId: target.sessionId, status: 'succeeded' }) } }, target), false, 'a terminal race must fail closed before cancel');
  assert.equal(await validateActiveTaskActionAccess({ ...client, runs: { get: async () => ({ runId: target.runId, projectId: target.projectId, sessionId: target.sessionId, status: 'future_server_state' }) } }, target), false, 'an unknown future Run state must fail closed before cancel');
  assert.equal(await validateActiveTaskActionAccess({ ...client, projects: { ...client.projects, getSession: async () => ({ session: { projectId: target.projectId, sessionId: 'other-session' } }) } }, target), false, 'Session ownership drift must fail closed');
  assert.equal(await validateActiveTaskActionAccess({ ...client, projects: { ...client.projects, get: async () => { throw { status: 403 }; } } }, target), false, 'revoked access must be classified as unavailable');
  assert.equal(formatActiveTaskActionError({ status: 503, message: 'private body run-1' }), 'The Control Plane could not verify or stop this task (503). It may still be running. Retry or open the task for Diagnostics.');
};
