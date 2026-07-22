import { reduceRunViewState, type ClientRunEvent, type RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import type { ActiveTaskStatus } from '@crewbeelab/waggle-sdk/contracts';
import type { RuntimeRunEventTransportStatus, RuntimeSession } from '@/shared/waggle/runtime-models';
import type { BackgroundRunWatchTarget } from '@/shared/waggle/run-watch-allocation';
import type { RunEventReplayPriority } from '@/shared/waggle/run-event-replay-coordinator';

export interface BackgroundRunWatchOptions {
  afterSequence?: number;
  signal: AbortSignal;
  onTransportStatus: (status: RuntimeRunEventTransportStatus) => void;
  eventPreference?: 'auto' | 'polling';
  pollingIntervalMs?: number;
  replayPriority?: RunEventReplayPriority;
}

export type BackgroundRunStream = (
  runId: string,
  options: BackgroundRunWatchOptions,
) => AsyncIterable<ClientRunEvent>;

export interface BackgroundRunSessionUpdate {
  runId: string;
  status: RuntimeSession['status'];
  activeTaskStatus?: ActiveTaskStatus;
  pendingActions: number;
  updatedAt?: string;
}

interface ActiveWatcher {
  controller: AbortController;
  target: BackgroundRunWatchTarget;
  lastSequence: number;
  lastPublishedCursor: number;
  cursorPublished: boolean;
  lastSessionUpdate?: BackgroundRunSessionUpdate;
  lastSessionPublishedAt: number;
}

interface PendingWatcherRestart {
  target: BackgroundRunWatchTarget;
  timer: ReturnType<typeof globalThis.setTimeout>;
}

export const backgroundCursorCheckpointSize = 32;
export const backgroundSessionHeartbeatMs = 15_000;

const emptyRunState = (runId: string, lastSequence = 0): RunViewState => ({
  runId,
  status: 'unknown',
  lastSequence,
  events: [],
  pendingConfirmations: [],
  completed: false,
  failed: false,
});

const reduceWithoutHistory = (state: RunViewState, event: ClientRunEvent): RunViewState => {
  const next = reduceRunViewState({ ...state, events: [] }, event);
  return { ...next, events: [] };
};

export const sessionUpdateFromRunState = (
  state: RunViewState,
  event?: ClientRunEvent,
): BackgroundRunSessionUpdate => {
  const normalized = String(state.status).toLowerCase();
  const eventType = event?.kind === 'run_event' ? event.type : '';
  const pendingActions = state.pendingConfirmations.length;
  const status: RuntimeSession['status'] = pendingActions > 0
    ? 'waiting_approval'
    : state.failed || normalized.includes('fail') || eventType === 'run.failed'
      ? 'failed'
      : normalized.includes('expire') || eventType === 'run.expired'
        ? 'expired'
        : normalized.includes('cancel') || eventType === 'run.cancelled'
          ? 'cancelled'
          : state.completed || normalized.includes('succeed') || normalized.includes('complete') || eventType === 'run.succeeded' || eventType === 'run.completed'
            ? 'done'
            : 'running';
  return {
    runId: state.runId,
    status,
    ...(pendingActions > 0
      ? { activeTaskStatus: 'waiting_confirmation' as const }
      : status === 'running' && eventType
        ? { activeTaskStatus: eventType === 'run.queued' ? 'queued' as const : eventType === 'run.starting' ? 'starting' as const : 'running' as const }
        : {}),
    pendingActions,
    ...(event?.kind === 'run_event' && event.timestamp ? { updatedAt: event.timestamp } : {}),
  };
};

export class BackgroundRunWatchRegistry {
  private readonly watchers = new Map<string, ActiveWatcher>();
  private readonly desiredTargets = new Map<string, BackgroundRunWatchTarget>();
  private readonly restartFailures = new Map<string, number>();
  private readonly pendingRestarts = new Map<string, PendingWatcherRestart>();

  constructor(private readonly options: {
    stream: BackgroundRunStream;
    lastSequence: (runId: string) => number;
    onCursor: (runId: string, sequence: number) => void;
    onTransport: (runId: string, status?: RuntimeRunEventTransportStatus) => void;
    onSessionUpdate: (sessionId: string, update: BackgroundRunSessionUpdate) => void;
    onWatchError?: (runId: string, error: unknown) => void;
    restartDelayMs?: (failures: number) => number;
  }) {}

  reconcile(targets: readonly BackgroundRunWatchTarget[]) {
    const targetByRunId = new Map(targets.map((target) => [target.runId, target]));
    this.desiredTargets.clear();
    for (const [runId, target] of targetByRunId) this.desiredTargets.set(runId, target);
    for (const [runId, pending] of this.pendingRestarts) {
      const target = targetByRunId.get(runId);
      if (!target || !this.targetsMatch(target, pending.target)) this.clearPendingRestart(runId);
    }
    for (const [runId, watcher] of this.watchers) {
      const target = targetByRunId.get(runId);
      if (!target || !this.targetsMatch(target, watcher.target)) this.stop(runId);
    }
    for (const target of targetByRunId.values()) {
      if (!this.watchers.has(target.runId) && !this.pendingRestarts.has(target.runId)) this.start(target);
    }
  }

  stopAll() {
    this.desiredTargets.clear();
    for (const runId of [...this.pendingRestarts.keys()]) this.clearPendingRestart(runId);
    for (const runId of [...this.watchers.keys()]) this.stop(runId);
  }

  watchedRunIds() {
    return [...this.watchers.keys()];
  }

  private start(target: BackgroundRunWatchTarget) {
    const controller = new AbortController();
    const lastSequence = this.options.lastSequence(target.runId);
    const watcher: ActiveWatcher = {
      controller,
      target,
      lastSequence,
      lastPublishedCursor: lastSequence,
      cursorPublished: false,
      lastSessionPublishedAt: 0,
    };
    this.watchers.set(target.runId, watcher);
    void this.consume(watcher);
  }

  private stop(runId: string) {
    const watcher = this.watchers.get(runId);
    if (!watcher) return;
    this.watchers.delete(runId);
    this.publishCursor(watcher, true);
    watcher.controller.abort();
    this.restartFailures.delete(runId);
    this.options.onTransport(runId, undefined);
  }

  private targetsMatch(left: BackgroundRunWatchTarget, right: BackgroundRunWatchTarget) {
    return left.sessionId === right.sessionId && left.pollingOnly === right.pollingOnly;
  }

  private clearPendingRestart(runId: string) {
    const pending = this.pendingRestarts.get(runId);
    if (pending) globalThis.clearTimeout(pending.timer);
    this.pendingRestarts.delete(runId);
    this.restartFailures.delete(runId);
  }

  private scheduleRestart(target: BackgroundRunWatchTarget) {
    if (this.pendingRestarts.has(target.runId) || this.watchers.has(target.runId)) return;
    const desired = this.desiredTargets.get(target.runId);
    if (!desired || !this.targetsMatch(desired, target)) return;
    const failures = (this.restartFailures.get(target.runId) ?? 0) + 1;
    this.restartFailures.set(target.runId, failures);
    const delayMs = this.options.restartDelayMs?.(failures) ?? Math.min(15_000, 1_000 * (2 ** Math.max(0, failures - 1)));
    const timer = globalThis.setTimeout(() => {
      this.pendingRestarts.delete(target.runId);
      const latest = this.desiredTargets.get(target.runId);
      if (latest && this.targetsMatch(latest, target) && !this.watchers.has(target.runId)) this.start(latest);
    }, Math.max(0, delayMs));
    this.pendingRestarts.set(target.runId, { target, timer });
  }

  private publishCursor(watcher: ActiveWatcher, force = false) {
    if (watcher.lastSequence <= watcher.lastPublishedCursor) return;
    if (!force && watcher.cursorPublished && watcher.lastSequence - watcher.lastPublishedCursor < backgroundCursorCheckpointSize) return;
    watcher.cursorPublished = true;
    watcher.lastPublishedCursor = watcher.lastSequence;
    this.options.onCursor(watcher.target.runId, watcher.lastSequence);
  }

  private publishSessionUpdate(watcher: ActiveWatcher, update: BackgroundRunSessionUpdate, terminal: boolean) {
    const previous = watcher.lastSessionUpdate;
    const changed = !previous
      || previous.status !== update.status
      || previous.pendingActions !== update.pendingActions
      || previous.activeTaskStatus !== update.activeTaskStatus;
    if (!changed && !terminal && Date.now() - watcher.lastSessionPublishedAt < backgroundSessionHeartbeatMs) return;
    watcher.lastSessionUpdate = update;
    watcher.lastSessionPublishedAt = Date.now();
    this.options.onSessionUpdate(watcher.target.sessionId, update);
  }

  private async consume(watcher: ActiveWatcher) {
    const { runId } = watcher.target;
    let state = emptyRunState(runId, watcher.lastSequence);
    let reachedTerminal = false;
    try {
      for await (const event of this.options.stream(runId, {
        afterSequence: state.lastSequence,
        signal: watcher.controller.signal,
        replayPriority: 'background',
        pollingIntervalMs: 5_000,
        ...(watcher.target.pollingOnly ? { eventPreference: 'polling' } : {}),
        onTransportStatus: (status) => {
          if (!watcher.controller.signal.aborted) this.options.onTransport(runId, status);
        },
      })) {
        if (watcher.controller.signal.aborted) break;
        state = reduceWithoutHistory(state, event);
        this.restartFailures.delete(runId);
        watcher.lastSequence = state.lastSequence;
        this.publishCursor(watcher, state.completed || state.failed);
        this.publishSessionUpdate(watcher, sessionUpdateFromRunState(state, event), state.completed || state.failed);
        reachedTerminal = state.completed || state.failed;
        if (reachedTerminal) break;
      }
    } catch (error) {
      if (!watcher.controller.signal.aborted) this.options.onWatchError?.(runId, error);
    } finally {
      this.publishCursor(watcher, true);
      if (this.watchers.get(runId) === watcher) {
        this.watchers.delete(runId);
        this.options.onTransport(runId, undefined);
        if (reachedTerminal) this.restartFailures.delete(runId);
        else if (!watcher.controller.signal.aborted) this.scheduleRestart(watcher.target);
      }
    }
  }
}
