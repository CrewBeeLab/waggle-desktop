import assert from 'node:assert/strict';
import {
  isWatchableSession,
  maxRememberedBackgroundSessions,
  retainBackgroundSessions,
} from '../../../src/shared/waggle/background-session-tracking.ts';
import type { RuntimeSession } from '../../../src/shared/waggle/runtime-models.ts';

const session = (index: number, projectId: string, status: RuntimeSession['status'] = 'running'): RuntimeSession => ({
  id: `session-${index}`,
  projectId,
  title: `Task ${index}`,
  status,
  agentPackageId: 'package',
  actorRef: 'desktop:user',
  pendingActions: status === 'waiting_approval' ? 1 : 0,
  updatedAt: `2026-07-22T00:${String(index).padStart(2, '0')}:00.000Z`,
  runId: `run-${index}`,
  origin: 'sdk',
});

export const verifyBackgroundSessionTracking = () => {
  assert.equal(isWatchableSession(session(1, 'project-a')), true);
  assert.equal(isWatchableSession(session(2, 'project-a', 'waiting_approval')), true);
  assert.equal(isWatchableSession(session(3, 'project-a', 'done')), false);

  const retained = retainBackgroundSessions(
    [session(1, 'project-a'), session(3, 'project-c', 'done')],
    [session(1, 'project-a'), session(2, 'project-b', 'waiting_approval')],
    'project-b',
  );
  assert.deepEqual(retained.sessions.map((item) => item.id), ['session-1'], 'foreground and terminal Sessions must not remain background watch targets');
  assert.equal(retained.limitReached, false);

  const bounded = retainBackgroundSessions(
    [],
    Array.from({ length: maxRememberedBackgroundSessions + 5 }, (_, index) => session(index, `project-${index}`)),
  );
  assert.equal(bounded.sessions.length, maxRememberedBackgroundSessions);
  assert.equal(bounded.sessions[0]?.id, `session-${maxRememberedBackgroundSessions + 4}`, 'the newest active Sessions should retain watcher capacity');
  assert.equal(bounded.limitReached, true, 'capacity loss must be explicit instead of silently dropping live observation');
};
