import { reduceRunViewState, type ClientRunEvent, type RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import type { ActiveTaskStatus } from '@crewbeelab/waggle-sdk/contracts';
import type { RuntimeRunEventTransportStatus, RuntimeSession } from '@/shared/waggle/runtime-models';

export interface BackgroundRunWatchTarget {
  runId: string;
  sessionId: string;
  pollingOnly?: boolean;
}

export interface BackgroundRunWatchOptions {
  afterSequence?: number;
  signal: AbortSignal;
  onTransportStatus: (status: RuntimeRunEventTransportStatus) => void;
  eventPreference?: 'auto' | 'polling';
  pollingIntervalMs?: number;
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
}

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

  constructor(private readonly options: {
    stream: BackgroundRunStream;
    lastSequence: (runId: string) => number;
    onCursor: (runId: string, sequence: number) => void;
    onTransport: (runId: string, status?: RuntimeRunEventTransportStatus) => void;
    onSessionUpdate: (sessionId: string, update: BackgroundRunSessionUpdate) => void;
    onWatchError?: (runId: string, error: unknown) => void;
  }) {}

  reconcile(targets: readonly BackgroundRunWatchTarget[]) {
    const targetByRunId = new Map(targets.map((target) => [target.runId, target]));
    for (const [runId, watcher] of this.watchers) {
      const target = targetByRunId.get(runId);
      if (!target || target.sessionId !== watcher.target.sessionId || target.pollingOnly !== watcher.target.pollingOnly) this.stop(runId);
    }
    for (const target of targetByRunId.values()) {
      if (!this.watchers.has(target.runId)) this.start(target);
    }
  }

  stopAll() {
    for (const runId of [...this.watchers.keys()]) this.stop(runId);
  }

  watchedRunIds() {
    return [...this.watchers.keys()];
  }

  private start(target: BackgroundRunWatchTarget) {
    const controller = new AbortController();
    const watcher = { controller, target };
    this.watchers.set(target.runId, watcher);
    void this.consume(watcher);
  }

  private stop(runId: string) {
    const watcher = this.watchers.get(runId);
    if (!watcher) return;
    this.watchers.delete(runId);
    watcher.controller.abort();
    this.options.onTransport(runId, undefined);
  }

  private async consume(watcher: ActiveWatcher) {
    const { runId, sessionId } = watcher.target;
    let state = emptyRunState(runId, this.options.lastSequence(runId));
    try {
      for await (const event of this.options.stream(runId, {
        afterSequence: state.lastSequence,
        signal: watcher.controller.signal,
        ...(watcher.target.pollingOnly ? { eventPreference: 'polling', pollingIntervalMs: 5_000 } : {}),
        onTransportStatus: (status) => {
          if (!watcher.controller.signal.aborted) this.options.onTransport(runId, status);
        },
      })) {
        if (watcher.controller.signal.aborted) break;
        state = reduceWithoutHistory(state, event);
        this.options.onCursor(runId, state.lastSequence);
        this.options.onSessionUpdate(sessionId, sessionUpdateFromRunState(state, event));
        if (state.completed || state.failed) break;
      }
    } catch (error) {
      if (!watcher.controller.signal.aborted) this.options.onWatchError?.(runId, error);
    } finally {
      if (this.watchers.get(runId) === watcher) {
        this.watchers.delete(runId);
        this.options.onTransport(runId, undefined);
      }
    }
  }
}
