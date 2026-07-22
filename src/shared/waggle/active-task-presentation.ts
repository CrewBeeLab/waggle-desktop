import type { ActiveTaskStatus } from '@crewbeelab/waggle-sdk/contracts';
import type { RuntimeRunEventTransportStatus, RuntimeSession } from '@/shared/waggle/runtime-models';

const activeStatuses = new Set<RuntimeSession['status']>(['running', 'waiting_approval']);

export function selectActiveTaskSessions(
  sessions: readonly RuntimeSession[],
  backgroundSessions: readonly RuntimeSession[],
) {
  const byRunId = new Map<string, RuntimeSession>();
  for (const session of [...sessions, ...backgroundSessions]) {
    if (!session.runId || !activeStatuses.has(session.status) || byRunId.has(session.runId)) continue;
    byRunId.set(session.runId, session);
  }
  return [...byRunId.values()].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export function selectRunningTaskSessions(
  sessions: readonly RuntimeSession[],
  backgroundSessions: readonly RuntimeSession[],
) {
  return selectActiveTaskSessions(sessions, backgroundSessions).filter((session) => activeTaskPhase(session) === 'running');
}

export function activeTaskPhase(session: Pick<RuntimeSession, 'status' | 'pendingActions' | 'activeTaskStatus'>): ActiveTaskStatus {
  if (session.activeTaskStatus) return session.activeTaskStatus;
  if (session.pendingActions > 0 || session.status === 'waiting_approval') return 'waiting_confirmation';
  return 'running';
}

export function taskActivityPresentation(
  updatedAt: string,
  transport: RuntimeRunEventTransportStatus | undefined,
  now = Date.now(),
) {
  const updated = Date.parse(updatedAt);
  let activityLabel = 'Activity time unavailable';
  if (Number.isFinite(updated)) {
    const seconds = Math.max(0, Math.floor((now - updated) / 1_000));
    activityLabel = seconds < 15
      ? 'Last activity just now'
      : seconds < 60
        ? `Last activity ${seconds}s ago`
        : seconds < 3_600
          ? `Last activity ${Math.floor(seconds / 60)}m ago`
          : seconds < 86_400
            ? `Last activity ${Math.floor(seconds / 3_600)}h ago`
            : `Last activity ${Math.floor(seconds / 86_400)}d ago`;
  }
  return {
    activityLabel,
    restoringUpdates: transport?.mode === 'reconnecting',
  };
}
