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
    onCursor: () => undefined,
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

  let recoveredPreference: string | undefined;
  let recoveredPollingInterval: number | undefined;
  const recoveredRegistry = new BackgroundRunWatchRegistry({
    stream: async function* (recoveredRunId, options) {
      recoveredPreference = options.eventPreference;
      recoveredPollingInterval = options.pollingIntervalMs;
      yield event(recoveredRunId, 43, 'run.succeeded');
    },
    lastSequence: () => 42,
    onCursor: () => undefined,
    onTransport: () => undefined,
    onSessionUpdate: () => undefined,
  });
  recoveredRegistry.reconcile([{ runId: 'run-recovered', sessionId: 'session-recovered', pollingOnly: true }]);
  await waitFor(() => recoveredRegistry.watchedRunIds().length === 0);
  assert.equal(recoveredPreference, 'polling', 'cold-start recovery must not reserve one persistent SSE connection per snapshot item');
  assert.equal(recoveredPollingInterval, 5_000, 'snapshot polling must remain low frequency at the 24-task device bound');

  const churnCycles = 50;
  const cursorByRun = new Map<string, number>();
  const requestedCursors: number[] = [];
  let activeStreams = 0;
  let peakActiveStreams = 0;
  let abortedStreams = 0;
  const churnRegistry = new BackgroundRunWatchRegistry({
    stream: async function* (runId, options) {
      activeStreams += 1;
      peakActiveStreams = Math.max(peakActiveStreams, activeStreams);
      requestedCursors.push(options.afterSequence ?? 0);
      const nextSequence = (options.afterSequence ?? 0) + 1;
      try {
        yield event(runId, nextSequence, 'run.progress');
        await new Promise<void>((resolve) => options.signal.addEventListener('abort', () => {
          abortedStreams += 1;
          resolve();
        }, { once: true }));
      } finally {
        activeStreams -= 1;
      }
    },
    lastSequence: (runId) => cursorByRun.get(runId) ?? 0,
    onCursor: (runId, sequence) => cursorByRun.set(runId, Math.max(cursorByRun.get(runId) ?? 0, sequence)),
    onTransport: () => undefined,
    onSessionUpdate: () => undefined,
  });

  for (let cycle = 0; cycle < churnCycles; cycle += 1) {
    churnRegistry.reconcile([{ runId: 'run-churn', sessionId: 'session-churn' }]);
    await waitFor(() => cursorByRun.get('run-churn') === cycle + 1);
    churnRegistry.reconcile([]);
    await waitFor(() => activeStreams === 0);
  }

  assert.equal(peakActiveStreams, 1, 'reconcile churn must never fan out duplicate streams for one Run');
  assert.equal(abortedStreams, churnCycles, 'every removed watcher must abort and release its stream');
  assert.equal(cursorByRun.get('run-churn'), churnCycles, 'the resume cursor must advance monotonically across watcher replacement');
  assert.deepEqual(requestedCursors, Array.from({ length: churnCycles }, (_, index) => index), 'each replacement must resume from the last observed sequence');
  assert.equal(churnRegistry.watchedRunIds().length, 0);
};
