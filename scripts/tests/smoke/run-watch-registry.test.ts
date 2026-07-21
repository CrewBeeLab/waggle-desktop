import assert from 'node:assert/strict';
import type { ClientRunEvent } from '@crewbeelab/waggle-sdk/interactive';
import { BackgroundRunWatchRegistry } from '../../../src/shared/waggle/run-watch-registry.ts';
import type { RuntimeRunEventTransportStatus } from '../../../src/shared/waggle/runtime-models.ts';

const event = (runId: string, sequence: number, type: string): ClientRunEvent => ({
  kind: 'run_event',
  id: `${runId}:${sequence}`,
  runId,
  sequence,
  type,
  timestamp: `2026-07-22T00:00:0${sequence}.000Z`,
  payload: {},
  raw: {},
});

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((next) => { resolve = next; });
  return { promise, resolve };
};

const waitFor = async (condition: () => boolean) => {
  const deadline = Date.now() + 2_000;
  while (!condition()) {
    if (Date.now() >= deadline) throw new Error('Timed out waiting for concurrent Run watcher state.');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

export const verifyRunWatchRegistry = async () => {
  const runARelease = deferred();
  const runBRelease = deferred();
  const transports = new Map<string, RuntimeRunEventTransportStatus>();
  const sessionUpdates = new Map<string, { runId: string; status: string }>();

  const registry = new BackgroundRunWatchRegistry({
    stream: async function* (runId, options) {
      options.onTransportStatus({ runId, mode: 'sse', detail: 'SSE live', consecutiveFailures: 0, lastSequence: 0 });
      yield event(runId, 1, 'run.started');
      await (runId === 'run-a' ? runARelease.promise : runBRelease.promise);
      if (options.signal.aborted) return;
      yield event(runId, 2, runId === 'run-a' ? 'run.cancelled' : 'run.succeeded');
    },
    lastSequence: () => 0,
    onTransport: (runId, status) => {
      if (status) transports.set(runId, status);
      else transports.delete(runId);
    },
    onSessionUpdate: (sessionId, update) => sessionUpdates.set(sessionId, update),
  });

  registry.reconcile([
    { runId: 'run-a', sessionId: 'session-a' },
    { runId: 'run-b', sessionId: 'session-b' },
  ]);
  await waitFor(() => sessionUpdates.get('session-a')?.status === 'running' && sessionUpdates.get('session-b')?.status === 'running');
  assert.deepEqual(new Set(registry.watchedRunIds()), new Set(['run-a', 'run-b']));
  assert.deepEqual(new Set(transports.keys()), new Set(['run-a', 'run-b']), 'transport state must be keyed by Run instead of last-writer-wins');

  runBRelease.resolve();
  await waitFor(() => sessionUpdates.get('session-b')?.status === 'done');
  assert.equal(sessionUpdates.get('session-a')?.status, 'running', 'Run B completion must not terminate Run A');

  runARelease.resolve();
  await waitFor(() => sessionUpdates.get('session-a')?.status === 'cancelled');
  assert.equal(sessionUpdates.get('session-b')?.status, 'done', 'Run A cancellation must not overwrite Run B terminal state');
  await waitFor(() => registry.watchedRunIds().length === 0);
  assert.equal(transports.size, 0);
  registry.stopAll();
};
