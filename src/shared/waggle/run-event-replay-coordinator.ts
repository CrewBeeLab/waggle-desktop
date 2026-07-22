export type RunEventReplayPriority = 'foreground' | 'background';

interface PendingReplay {
  order: number;
  priority: RunEventReplayPriority;
  signal?: AbortSignal;
  resolve: (release?: () => void) => void;
  onAbort: () => void;
}

export interface RunEventReplayCoordinatorSnapshot {
  active: number;
  waiting: number;
  maxObservedActive: number;
}

export const defaultConcurrentRunEventReplayLimit = 2;

export class RunEventReplayCoordinator {
  private active = 0;
  private maxObservedActive = 0;
  private nextOrder = 0;
  private readonly pending: PendingReplay[] = [];

  constructor(private readonly limit = defaultConcurrentRunEventReplayLimit) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Run event replay concurrency must be a positive integer.');
  }

  acquire(priority: RunEventReplayPriority, signal?: AbortSignal): Promise<(() => void) | undefined> {
    if (signal?.aborted) return Promise.resolve(undefined);
    return new Promise((resolve) => {
      const request: PendingReplay = {
        order: this.nextOrder++,
        priority,
        signal,
        resolve,
        onAbort: () => {
          const index = this.pending.indexOf(request);
          if (index >= 0) this.pending.splice(index, 1);
          resolve(undefined);
        },
      };
      signal?.addEventListener('abort', request.onAbort, { once: true });
      this.pending.push(request);
      this.drain();
    });
  }

  snapshot(): RunEventReplayCoordinatorSnapshot {
    return { active: this.active, waiting: this.pending.length, maxObservedActive: this.maxObservedActive };
  }

  private drain() {
    while (this.active < this.limit && this.pending.length > 0) {
      this.pending.sort((left, right) => {
        const priority = (value: RunEventReplayPriority) => value === 'foreground' ? 0 : 1;
        return priority(left.priority) - priority(right.priority) || left.order - right.order;
      });
      const request = this.pending.shift();
      if (!request) return;
      request.signal?.removeEventListener('abort', request.onAbort);
      if (request.signal?.aborted) {
        request.resolve(undefined);
        continue;
      }
      this.active += 1;
      this.maxObservedActive = Math.max(this.maxObservedActive, this.active);
      let released = false;
      request.resolve(() => {
        if (released) return;
        released = true;
        this.active -= 1;
        this.drain();
      });
    }
  }
}
