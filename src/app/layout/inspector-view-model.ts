import type { RunEvidenceBundle } from '@crewbeelab/waggle-sdk/interactive';

export interface ProductActivityItem {
  key: string;
  label: string;
  detail: string;
  timestamp: string;
  tone: 'neutral' | 'working' | 'success' | 'warning' | 'danger';
}

const productActivityDescription = (type: string): Omit<ProductActivityItem, 'key' | 'timestamp'> | undefined => {
  const eventType = type.toLowerCase();

  if (eventType === 'run.created') return { label: 'Task created', detail: 'Waggle accepted this task.', tone: 'neutral' };
  if (eventType.includes('session') && eventType.includes('resolved')) return { label: 'Session ready', detail: 'The task was attached to this session.', tone: 'neutral' };
  if (eventType.includes('package') && (eventType.includes('loaded') || eventType.includes('resolved'))) return { label: 'Assistant ready', detail: 'The selected assistant configuration was loaded.', tone: 'neutral' };
  if (eventType.includes('boundary') && (eventType.includes('compiled') || eventType.includes('prepared'))) return { label: 'Permissions prepared', detail: 'The task scope and allowed actions were resolved.', tone: 'neutral' };
  if (eventType.includes('context') && (eventType.includes('packed') || eventType.includes('prepared'))) return { label: 'Context prepared', detail: 'Relevant project context was prepared for the task.', tone: 'neutral' };
  if (eventType.includes('worker') && (eventType.includes('scheduled') || eventType.includes('claimed'))) return { label: 'Worker scheduled', detail: 'Waggle assigned the task for execution.', tone: 'working' };
  if (eventType === 'run.started') return { label: 'Task started', detail: 'The assistant began working.', tone: 'working' };
  if (eventType === 'run.waiting_for_confirmation' || (eventType.includes('confirmation') && (eventType.includes('required') || eventType.includes('requested')))) return { label: 'Approval requested', detail: 'The task paused for a governed decision.', tone: 'warning' };
  if (eventType.includes('confirmation') && eventType.includes('resolved')) return { label: 'Approval resolved', detail: 'The governed decision was recorded.', tone: 'neutral' };
  if (eventType.includes('tool') && eventType.includes('started')) return { label: 'Action started', detail: 'The assistant started a governed tool action.', tone: 'working' };
  if (eventType.includes('tool') && (eventType.includes('completed') || eventType.includes('succeeded'))) return { label: 'Action completed', detail: 'A governed tool action finished.', tone: 'success' };
  if (eventType.includes('tool') && eventType.includes('denied')) return { label: 'Action blocked', detail: 'A governed tool action was not permitted.', tone: 'warning' };
  if (eventType.includes('tool') && eventType.includes('failed')) return { label: 'Action failed', detail: 'A governed tool action did not complete.', tone: 'danger' };
  if (eventType.includes('artifact') && (eventType.includes('created') || eventType.includes('ready'))) return { label: 'Output ready', detail: 'The task produced a governed output.', tone: 'success' };
  if (eventType.includes('evidence') && (eventType.includes('ready') || eventType.includes('updated') || eventType.includes('recorded'))) return { label: 'Evidence recorded', detail: 'The task audit evidence was updated.', tone: 'neutral' };
  if (eventType === 'message.completed' || eventType === 'message.part.completed') return { label: 'Response completed', detail: 'The assistant finished a response.', tone: 'success' };
  if (eventType === 'run.succeeded' || eventType === 'run.completed') return { label: 'Task completed', detail: 'The task finished successfully.', tone: 'success' };
  if (eventType === 'run.failed') return { label: 'Task failed', detail: 'The task ended with a reported failure.', tone: 'danger' };
  if (eventType === 'run.cancelled') return { label: 'Task stopped', detail: 'The task was stopped before completion.', tone: 'warning' };
  if (eventType === 'run.expired') return { label: 'Task timed out', detail: 'The task reached its execution time limit.', tone: 'warning' };
  return undefined;
};

export const projectProductActivity = (events: readonly RunEvidenceBundle['events'][number][]): ProductActivityItem[] => {
  const items: ProductActivityItem[] = [];
  for (const event of events) {
    if (event.kind !== 'run_event') continue;
    const description = productActivityDescription(event.type);
    if (!description) continue;
    items.push({
      key: `activity:${event.sequence}`,
      timestamp: event.timestamp,
      ...description,
    });
  }
  return items;
};

export const countEvidenceItems = (value: unknown, keys: readonly string[], maxNodes = 5_000): number => {
  const targetKeys = new Set(keys.map((key) => key.toLowerCase()));
  const seen = new WeakSet<object>();
  let count = 0;
  let visitedNodes = 0;

  const visit = (candidate: unknown) => {
    if (!candidate || typeof candidate !== 'object' || visitedNodes >= maxNodes || seen.has(candidate)) return;
    visitedNodes += 1;
    seen.add(candidate);
    if (Array.isArray(candidate)) {
      for (const item of candidate) visit(item);
      return;
    }
    for (const [key, child] of Object.entries(candidate as Record<string, unknown>)) {
      if (targetKeys.has(key.toLowerCase())) {
        count += Array.isArray(child) ? child.length : child && typeof child === 'object' ? 1 : 0;
      }
      visit(child);
      if (visitedNodes >= maxNodes) break;
    }
  };

  visit(value);
  return count;
};

export const settledValue = async <T,>(request: Promise<T>): Promise<{ value: T | null; error: string | null }> => {
  try {
    return { value: await request, error: null };
  } catch (error) {
    return { value: null, error: error instanceof Error ? error.message : 'Record is unavailable from the Control Plane.' };
  }
};

export const summarizeRunEvent = (event: RunEvidenceBundle['events'][number]) => {
  if (event.kind !== 'run_event') return 'Recorded an unknown activity event';

  const eventType = event.type.toLowerCase();
  if (eventType.includes('provider') && eventType.includes('surface')) return 'Resolved provider surface';
  if (eventType.includes('boundary')) return 'Prepared permissions and scope';
  if (eventType.includes('worker')) return 'Started the worker';
  if (eventType.includes('tool') && eventType.includes('started')) return 'Agent started a tool action';
  if (eventType.includes('confirmation')) return 'Waiting for your approval';
  if (eventType.includes('evidence')) return 'Updated the audit bundle';
  if (eventType.includes('complete') || eventType.includes('terminal')) return 'Task reached a terminal state';
  return event.type.replace(/[._-]+/g, ' ');
};
