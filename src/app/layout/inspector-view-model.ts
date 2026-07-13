import type { RunEvidenceBundle } from '@crewbeelab/waggle-sdk/interactive';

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
