import assert from 'node:assert/strict';
import type { ClientRunEvent } from '@crewbeelab/waggle-sdk/interactive';
import { allocateBackgroundRunWatchTargets, backgroundSseWatcherBudget } from '../../../src/shared/waggle/run-watch-allocation.ts';
import { backgroundCursorCheckpointSize, BackgroundRunWatchRegistry } from '../../../src/shared/waggle/run-watch-registry.ts';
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
  const allocatedTargets = allocateBackgroundRunWatchTargets([
    { runId: 'run-selected', sessionId: 'session-selected', status: 'running' },
    { runId: 'run-ordinary-c', sessionId: 'session-ordinary-c', status: 'running' },
    { runId: 'run-visited', sessionId: 'session-visited', status: 'running', backgroundSource: 'visited' },
    { runId: 'run-approval', sessionId: 'session-approval', status: 'waiting_approval' },
    { runId: 'run-ordinary-a', sessionId: 'session-ordinary-a', status: 'running' },
    { runId: 'run-ordinary-b', sessionId: 'session-ordinary-b', status: 'running' },
    { runId: 'run-ordinary-d', sessionId: 'session-ordinary-d', status: 'running' },
    { runId: 'run-snapshot', sessionId: 'session-snapshot', status: 'running', backgroundSource: 'snapshot' },
    { runId: 'run-terminal', sessionId: 'session-terminal', status: 'done' },
  ], { sessionId: 'session-selected', runId: 'run-selected' });
  assert.equal(allocatedTargets.filter((target) => !target.pollingOnly).length, backgroundSseWatcherBudget, 'background SSE use must remain below the browser connection-pool budget');
  assert.equal(allocatedTargets.find((target) => target.runId === 'run-approval')?.pollingOnly, false, 'approval waits must receive the highest live-update priority');
  assert.equal(allocatedTargets.find((target) => target.runId === 'run-visited')?.pollingOnly, false, 'visited tasks must retain live-update priority');
  assert.equal(allocatedTargets.find((target) => target.runId === 'run-snapshot')?.pollingOnly, true, 'snapshot recovery must remain low-frequency polling');
  assert.equal(allocatedTargets.some((target) => target.runId === 'run-selected'), false, 'the foreground Run owns its separate reader');
  assert.equal(allocatedTargets.some((target) => target.runId === 'run-terminal'), false, 'terminal Runs must not retain watchers');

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

  let sseFallbackPollingInterval: number | undefined;
  const sseFallbackRegistry = new BackgroundRunWatchRegistry({
    stream: async function* (sseRunId, options) {
      sseFallbackPollingInterval = options.pollingIntervalMs;
      yield event(sseRunId, 1, 'run.succeeded');
    },
    lastSequence: () => 0,
    onCursor: () => undefined,
    onTransport: () => undefined,
    onSessionUpdate: () => undefined,
  });
  sseFallbackRegistry.reconcile([{ runId: 'run-sse-fallback', sessionId: 'session-sse-fallback' }]);
  await waitFor(() => sseFallbackRegistry.watchedRunIds().length === 0);
  assert.equal(sseFallbackPollingInterval, 5_000, 'a background SSE reader must retain low-frequency polling after a disconnect storm');

  let unexpectedEndAttempts = 0;
  const unexpectedEndCursors: number[] = [];
  let unexpectedEndCursor = 0;
  let unexpectedEndStatus = '';
  const unexpectedEndRegistry = new BackgroundRunWatchRegistry({
    stream: async function* (unexpectedRunId, options) {
      unexpectedEndAttempts += 1;
      unexpectedEndCursors.push(options.afterSequence ?? 0);
      if (unexpectedEndAttempts === 1) {
        yield event(unexpectedRunId, 1, 'run.progress');
        return;
      }
      yield event(unexpectedRunId, 2, 'run.succeeded');
    },
    lastSequence: () => unexpectedEndCursor,
    onCursor: (_runId, sequence) => { unexpectedEndCursor = sequence; },
    onTransport: () => undefined,
    onSessionUpdate: (_sessionId, update) => { unexpectedEndStatus = update.status; },
    restartDelayMs: () => 0,
  });
  unexpectedEndRegistry.reconcile([{ runId: 'run-unexpected-end', sessionId: 'session-unexpected-end' }]);
  await waitFor(() => unexpectedEndStatus === 'done' && unexpectedEndRegistry.watchedRunIds().length === 0);
  assert.equal(unexpectedEndAttempts, 2, 'a non-terminal iterable exit must restart the desired watcher exactly once');
  assert.deepEqual(unexpectedEndCursors, [0, 1], 'a self-healed watcher must resume from its exact published cursor');

  let thrownStreamAttempts = 0;
  let thrownStreamErrors = 0;
  let thrownStreamStatus = '';
  const thrownStreamRegistry = new BackgroundRunWatchRegistry({
    stream: async function* (thrownRunId) {
      thrownStreamAttempts += 1;
      if (thrownStreamAttempts === 1) throw new Error('temporary reader failure');
      yield event(thrownRunId, 1, 'run.succeeded');
    },
    lastSequence: () => 0,
    onCursor: () => undefined,
    onTransport: () => undefined,
    onSessionUpdate: (_sessionId, update) => { thrownStreamStatus = update.status; },
    onWatchError: () => { thrownStreamErrors += 1; },
    restartDelayMs: () => 0,
  });
  thrownStreamRegistry.reconcile([{ runId: 'run-thrown-stream', sessionId: 'session-thrown-stream' }]);
  await waitFor(() => thrownStreamStatus === 'done' && thrownStreamRegistry.watchedRunIds().length === 0);
  assert.equal(thrownStreamAttempts, 2, 'an unexpected reader exception must not permanently orphan an active Run');
  assert.equal(thrownStreamErrors, 1, 'the recoverable watcher exception must remain observable');

  let removedRestartAttempts = 0;
  const removedRestartRegistry = new BackgroundRunWatchRegistry({
    stream: async function* () { removedRestartAttempts += 1; },
    lastSequence: () => 0,
    onCursor: () => undefined,
    onTransport: () => undefined,
    onSessionUpdate: () => undefined,
    restartDelayMs: () => 50,
  });
  removedRestartRegistry.reconcile([{ runId: 'run-removed-before-restart', sessionId: 'session-removed-before-restart' }]);
  await waitFor(() => removedRestartAttempts === 1);
  removedRestartRegistry.reconcile([]);
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(removedRestartAttempts, 1, 'removing a desired target must cancel its pending self-heal without a network request');

  const highFrequencyCursorUpdates: number[] = [];
  const highFrequencySessionUpdates: string[] = [];
  const highFrequencyRegistry = new BackgroundRunWatchRegistry({
    stream: async function* (highFrequencyRunId) {
      yield event(highFrequencyRunId, 1, 'run.started');
      for (let sequence = 2; sequence <= 100; sequence += 1) yield event(highFrequencyRunId, sequence, 'run.progress');
      yield event(highFrequencyRunId, 101, 'run.succeeded');
    },
    lastSequence: () => 0,
    onCursor: (_runId, sequence) => highFrequencyCursorUpdates.push(sequence),
    onTransport: () => undefined,
    onSessionUpdate: (_sessionId, update) => highFrequencySessionUpdates.push(update.status),
  });
  highFrequencyRegistry.reconcile([{ runId: 'run-high-frequency', sessionId: 'session-high-frequency' }]);
  await waitFor(() => highFrequencyRegistry.watchedRunIds().length === 0);
  assert.equal(highFrequencyCursorUpdates.at(-1), 101, 'terminal consumption must force the exact final cursor checkpoint');
  assert.ok(highFrequencyCursorUpdates.length <= Math.ceil(101 / backgroundCursorCheckpointSize) + 1, 'high-frequency progress must not publish one global store cursor update per Event');
  assert.deepEqual(highFrequencySessionUpdates, ['running', 'done'], 'unchanged high-frequency progress must not repeatedly rerender the Session surface');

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
