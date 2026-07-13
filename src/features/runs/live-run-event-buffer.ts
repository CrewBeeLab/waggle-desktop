import { reduceRunViewState, type ClientRunEvent, type RunViewState } from '@crewbeelab/waggle-sdk/interactive';

type PublicRunEvent = Extract<ClientRunEvent, { kind: 'run_event' }>;

export class LiveRunEventBuffer {
  private readonly eventsById = new Map<string, PublicRunEvent>();
  private cachedSnapshot: RunViewState['events'] = [];
  private dirty = false;

  append(event: ClientRunEvent) {
    if (event.kind !== 'run_event') return false;
    const key = `${event.runId}:${event.id}`;
    // RunEvent identity is immutable. Keep the first published sequence so a
    // malformed replay cannot duplicate one fact by renumbering its cursor.
    if (this.eventsById.has(key)) return false;
    this.eventsById.set(key, event);
    this.dirty = true;
    return true;
  }

  clear() {
    this.eventsById.clear();
    this.cachedSnapshot = [];
    this.dirty = false;
  }

  snapshot(): RunViewState['events'] {
    if (!this.dirty) return this.cachedSnapshot;
    this.cachedSnapshot = Array.from(this.eventsById.values()).sort((left, right) => (
      left.sequence - right.sequence || left.id.localeCompare(right.id)
    ));
    this.dirty = false;
    return this.cachedSnapshot;
  }

  get size() {
    return this.eventsById.size;
  }
}

export const reduceRunViewStateWithoutHistory = (state: RunViewState, event: ClientRunEvent): RunViewState => {
  const next = reduceRunViewState({ ...state, events: [] }, event);
  return { ...next, events: [] };
};
