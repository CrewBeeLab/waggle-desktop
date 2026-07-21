import type { RuntimeSession } from '@/shared/waggle/runtime-models';

export const maxRememberedBackgroundSessions = 24;

export const isWatchableSession = (session: RuntimeSession) => Boolean(
  session.runId
  && (session.status === 'running' || session.status === 'waiting_approval'),
);

export const retainBackgroundSessions = (
  remembered: readonly RuntimeSession[],
  departing: readonly RuntimeSession[],
  foregroundProjectId?: string,
) => {
  const bySessionId = new Map<string, RuntimeSession>();
  for (const session of [...remembered, ...departing]) {
    if (!isWatchableSession(session) || session.projectId === foregroundProjectId) continue;
    const existing = bySessionId.get(session.id);
    if (!existing || session.updatedAt >= existing.updatedAt) bySessionId.set(session.id, session);
  }
  const sessions = [...bySessionId.values()]
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  return {
    sessions: sessions.slice(0, maxRememberedBackgroundSessions),
    limitReached: sessions.length > maxRememberedBackgroundSessions,
  };
};
