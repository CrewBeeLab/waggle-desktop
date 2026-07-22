import type { RuntimeSession } from '@/shared/waggle/runtime-models';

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
  return selectActiveTaskSessions(sessions, backgroundSessions).filter((session) => session.status === 'running');
}
