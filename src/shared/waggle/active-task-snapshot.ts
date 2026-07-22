import type { ActiveTaskItem, ActiveTaskSnapshotResponse } from '@crewbeelab/waggle-sdk/contracts';
import { maxRememberedBackgroundSessions } from '@/shared/waggle/background-session-tracking';
import type { RuntimeSession } from '@/shared/waggle/runtime-models';

export interface CollectedActiveTaskSnapshot {
  items: ActiveTaskItem[];
  pageCount: number;
  snapshotAt?: string;
}

export async function collectActiveTaskSnapshot(
  pages: AsyncIterable<ActiveTaskSnapshotResponse>,
): Promise<CollectedActiveTaskSnapshot> {
  const items: ActiveTaskItem[] = [];
  const seenRunIds = new Set<string>();
  let pageCount = 0;
  let snapshotAt: string | undefined;
  for await (const page of pages) {
    pageCount += 1;
    if (snapshotAt && page.snapshotAt !== snapshotAt) throw new Error('Active task snapshot changed during pagination.');
    snapshotAt = page.snapshotAt;
    for (const item of page.items) {
      if (seenRunIds.has(item.runId)) throw new Error('Active task snapshot returned a duplicate Run.');
      if (!Number.isSafeInteger(item.eventSequence) || item.eventSequence < 0) throw new Error('Active task snapshot returned an invalid Event sequence.');
      seenRunIds.add(item.runId);
      items.push(item);
    }
  }
  return { items, pageCount, snapshotAt };
}

const runtimeStatus = (item: ActiveTaskItem): RuntimeSession['status'] => (
  item.status === 'waiting_confirmation' || item.requiresAction ? 'waiting_approval' : 'running'
);

export function projectActiveTaskSnapshot(items: readonly ActiveTaskItem[]) {
  const ordered = [...items].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  const retained = ordered.slice(0, maxRememberedBackgroundSessions);
  const sessions: RuntimeSession[] = retained.map((item) => ({
    id: item.sessionId,
    projectId: item.projectId,
    title: 'Background task',
    status: runtimeStatus(item),
    agentPackageId: 'unknown',
    actorRef: 'control-plane',
    pendingActions: item.requiresAction ? 1 : 0,
    updatedAt: item.updatedAt,
    runId: item.runId,
    origin: 'sdk',
    backgroundSource: 'snapshot',
    activeTaskStatus: item.status,
  }));
  return {
    sessions,
    cursors: Object.fromEntries(retained.map((item) => [item.runId, item.eventSequence])),
    discoveredCount: ordered.length,
    limitReached: ordered.length > maxRememberedBackgroundSessions,
  };
}
