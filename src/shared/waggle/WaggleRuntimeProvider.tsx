import { type ReactNode, useEffect, useRef } from 'react';
import { useUIStore, type TaskAttentionKind } from '@/app/state/ui-store';
import type { BackgroundRunWatchRegistry, BackgroundRunWatchTarget } from '@/shared/waggle/run-watch-registry';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

const backgroundTargets = (): BackgroundRunWatchTarget[] => {
  const selection = useUIStore.getState();
  return useWaggleRuntimeStore.getState().sessions.flatMap((session) => (
    session.runId
    && session.id !== selection.selectedSessionId
    && session.runId !== selection.selectedRunId
    && (session.status === 'running' || session.status === 'waiting_approval')
      ? [{ runId: session.runId, sessionId: session.id }]
      : []
  ));
};

const terminalAttentionKind = (status: string): TaskAttentionKind | undefined => {
  const normalized = status.toLowerCase();
  if (normalized.includes('fail')) return 'failed';
  if (normalized.includes('expire') || normalized.includes('timeout')) return 'timed_out';
  if (normalized.includes('cancel')) return 'stopped';
  if (normalized.includes('done') || normalized.includes('succeed') || normalized.includes('complete')) return 'completed';
  return undefined;
};

export function WaggleRuntimeProvider({ children }: { children: ReactNode }) {
  const initialize = useWaggleRuntimeStore((state) => state.initialize);
  const client = useWaggleRuntimeStore((state) => state.client);
  const serverMode = useWaggleRuntimeStore((state) => state.server.mode);
  const serverStatus = useWaggleRuntimeStore((state) => state.server.status);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const setRunTransport = useWaggleRuntimeStore((state) => state.setRunTransport);
  const setRunEventCursor = useWaggleRuntimeStore((state) => state.setRunEventCursor);
  const updateSessionRunState = useWaggleRuntimeStore((state) => state.updateSessionRunState);
  const selectedSessionId = useUIStore((state) => state.selectedSessionId);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const recordTaskAttention = useUIStore((state) => state.recordTaskAttention);
  const markSessionAttentionRead = useUIStore((state) => state.markSessionAttentionRead);
  const refreshModelProvidersFromWaggleConfig = useUIStore((state) => state.refreshModelProvidersFromWaggleConfig);
  const refreshModelProvidersFromControlPlane = useUIStore((state) => state.refreshModelProvidersFromControlPlane);
  const markServerModelProvidersStale = useUIStore((state) => state.markServerModelProvidersStale);
  const initializationStartedRef = useRef(false);
  const backgroundRunWatchRegistryRef = useRef<BackgroundRunWatchRegistry | undefined>(undefined);

  useEffect(() => {
    if (initializationStartedRef.current) return;
    initializationStartedRef.current = true;
    void initialize();
    void refreshModelProvidersFromWaggleConfig();
  }, [initialize, refreshModelProvidersFromWaggleConfig]);

  useEffect(() => {
    if (serverMode === 'live' && serverStatus === 'connected') {
      void refreshModelProvidersFromControlPlane(client.sdk.models);
      return;
    }
    if (serverMode === 'offline' || serverStatus === 'disconnected') {
      markServerModelProvidersStale();
    }
  }, [client, markServerModelProvidersStale, refreshModelProvidersFromControlPlane, serverMode, serverStatus]);

  useEffect(() => {
    if (serverMode !== 'live' || serverStatus !== 'connected') {
      backgroundRunWatchRegistryRef.current?.stopAll();
      backgroundRunWatchRegistryRef.current = undefined;
      return undefined;
    }

    let disposed = false;
    void import('@/shared/waggle/run-watch-registry').then(({ BackgroundRunWatchRegistry }) => {
      if (disposed) return;
      const registry = new BackgroundRunWatchRegistry({
        stream: (runId, options) => client.streamRunWithStatus(runId, options),
        lastSequence: (runId) => useWaggleRuntimeStore.getState().runEventCursors[runId] ?? 0,
        onCursor: setRunEventCursor,
        onTransport: (runId, status) => {
          // A route transition can briefly leave the same Run in both the background
          // registry and RunConsole. Once it is selected, RunConsole owns its transport
          // entry so an aborting background watcher cannot erase a newer foreground state.
          if (useUIStore.getState().selectedRunId !== runId) setRunTransport(runId, status);
        },
        onSessionUpdate: (sessionId, update) => {
          const session = useWaggleRuntimeStore.getState().sessions.find((item) => item.id === sessionId);
          updateSessionRunState(sessionId, update);
          const kind = terminalAttentionKind(update.status);
          const selection = useUIStore.getState();
          const isBackgroundTransition = Boolean(session
            && session.status !== update.status
            && selection.selectedSessionId !== sessionId
            && selection.selectedRunId !== update.runId);
          if (kind && session && isBackgroundTransition) {
            recordTaskAttention({
              id: `${update.runId}:${kind}`,
              projectId: session.projectId,
              sessionId,
              runId: update.runId,
              sessionTitle: session.title,
              kind,
              updatedAt: update.updatedAt ?? new Date().toISOString(),
            });
          }
          const statusNeedsApproval = update.status.toLowerCase().includes('approval') || update.status.toLowerCase().includes('confirmation');
          const notificationKind = statusNeedsApproval ? 'approval' as const : kind;
          if (notificationKind && session && isBackgroundTransition) {
            void import('@/features/notifications/task-notifications').then(({ dispatchTaskNotification, readTaskNotificationPreferences, taskNotificationId }) => {
              const preferences = readTaskNotificationPreferences();
              void dispatchTaskNotification({
                id: taskNotificationId(update.runId, notificationKind),
                kind: notificationKind,
                sessionTitle: session.title,
              }, {
                mode: preferences.mode,
                showTaskNames: preferences.showNames,
              });
            });
          }
        },
      });
      backgroundRunWatchRegistryRef.current = registry;
      registry.reconcile(backgroundTargets());
    });
    return () => {
      disposed = true;
      backgroundRunWatchRegistryRef.current?.stopAll();
      backgroundRunWatchRegistryRef.current = undefined;
    };
  }, [client, recordTaskAttention, serverMode, serverStatus, setRunEventCursor, setRunTransport, updateSessionRunState]);

  useEffect(() => {
    if (selectedSessionId) markSessionAttentionRead(selectedSessionId);
  }, [markSessionAttentionRead, selectedSessionId]);

  useEffect(() => {
    const notifications = window.waggleDesktop?.notification;
    if (!notifications) return undefined;
    return notifications.onActivate((notificationId) => {
      void import('@/features/notifications/task-notifications').then(({ activateTaskNotification }) => activateTaskNotification(notificationId));
    });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      backgroundRunWatchRegistryRef.current?.reconcile(backgroundTargets());
    }, 0);
    return () => window.clearTimeout(timer);
  }, [selectedRunId, selectedSessionId, sessions]);

  return children;
}
