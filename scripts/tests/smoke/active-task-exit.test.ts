import assert from 'node:assert/strict';
import { ActiveTaskExitCoordinator } from '../../../src/electron/main/active-task-exit.ts';
import { knownActiveTaskCount } from '../../../src/features/lifecycle/active-task-lifecycle.ts';
import { hasReadTerminalTaskAttention } from '../../../src/app/state/ui-store.ts';

export const verifyActiveTaskExit = async () => {
  const coordinator = new ActiveTaskExitCoordinator();
  assert.deepEqual(coordinator.handleWindowClose(), { decision: 'allow', activeTaskCount: 0 });
  assert.equal(coordinator.setActiveTaskCount(2.9), 2);
  assert.deepEqual(coordinator.handleWindowClose(), { decision: 'request_confirmation', activeTaskCount: 2 });
  assert.deepEqual(coordinator.handleWindowClose(), { decision: 'confirmation_pending', activeTaskCount: 2 });
  assert.equal(coordinator.respond(false), 'stay');
  assert.deepEqual(coordinator.handleWindowClose(), { decision: 'request_confirmation', activeTaskCount: 2 });
  assert.equal(coordinator.respond(true), 'close');
  assert.deepEqual(coordinator.handleWindowClose(), { decision: 'allow', activeTaskCount: 2 });
  assert.equal(coordinator.respond(true), 'ignored');
  assert.equal(coordinator.setActiveTaskCount(Number.POSITIVE_INFINITY), 0);
  assert.equal(coordinator.setActiveTaskCount(1_000), 99);
  coordinator.reset();
  assert.deepEqual(coordinator.handleWindowClose(), { decision: 'allow', activeTaskCount: 0 });

  const count = knownActiveTaskCount({
    sessions: [
      { id: 'session-a', runId: 'run-a', status: 'running', pendingActions: 0 },
      { id: 'session-b', runId: 'run-b', status: 'waiting_for_confirmation', pendingActions: 1 },
      { id: 'session-c', runId: 'run-c', status: 'done', pendingActions: 0 },
      { id: 'session-a-copy', runId: 'run-a', status: 'running', pendingActions: 0 },
    ],
    backgroundSessions: [
      { id: 'session-cross-project', runId: 'run-cross-project', status: 'running', pendingActions: 0 },
      { id: 'session-cross-project-copy', runId: 'run-a', status: 'running', pendingActions: 0 },
    ],
    runTransports: {
      'run-a': { runId: 'run-a', mode: 'sse', detail: 'live', consecutiveFailures: 0, lastSequence: 2 },
      'run-starting': { runId: 'run-starting', mode: 'connecting', detail: 'starting', consecutiveFailures: 0, lastSequence: 0 },
    },
  });
  assert.equal(count, 4, 'active-task exit protection must include a remembered Run from another Project');
  assert.equal(hasReadTerminalTaskAttention(['run-b:completed'], 'run-b'), true);
  assert.equal(hasReadTerminalTaskAttention(['run-b:completed'], 'run-a'), false);
};
