import type { RuntimeRunEventTransportStatus, RuntimeSession } from '@/shared/waggle/runtime-models';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';
import type { WaggleDesktopAPI } from '@/electron/shared/desktop-api';

type ActiveTaskSession = Pick<RuntimeSession, 'id' | 'runId' | 'status' | 'pendingActions'>;

const activeSession = (session: ActiveTaskSession) => {
  if (session.pendingActions > 0) return true;
  const status = session.status.toLowerCase();
  return status === 'running'
    || status.includes('approval')
    || status.includes('confirmation')
    || status === 'queued'
    || status === 'starting'
    || status === 'in_progress';
};

export const knownActiveTaskCount = (state: {
  sessions: ActiveTaskSession[];
  backgroundSessions?: ActiveTaskSession[];
  runTransports: Record<string, RuntimeRunEventTransportStatus>;
}) => {
  const sessions = [...state.sessions, ...(state.backgroundSessions ?? [])];
  const runIds = new Set(sessions.filter(activeSession).map((session) => session.runId ?? `session:${session.id}`));
  for (const runId of Object.keys(state.runTransports)) runIds.add(runId);
  return Math.min(99, runIds.size);
};

export const connectActiveTaskLifecycle = (lifecycle: WaggleDesktopAPI['lifecycle']) => {
  let lastReportedCount = -1;
  const report = () => {
    const count = knownActiveTaskCount(useWaggleRuntimeStore.getState());
    if (count === lastReportedCount) return;
    lastReportedCount = count;
    void lifecycle.setActiveTaskCount(count);
  };
  report();
  const unsubscribeStore = useWaggleRuntimeStore.subscribe(report);
  const unsubscribeExit = lifecycle.onExitRequested((request) => {
    void import('@/features/lifecycle/ActiveTasksExitDialog').then(({ showActiveTasksExitDialog }) => {
      showActiveTasksExitDialog(request, lifecycle);
    });
  });
  return () => {
    unsubscribeStore();
    unsubscribeExit();
    void lifecycle.setActiveTaskCount(0);
  };
};
