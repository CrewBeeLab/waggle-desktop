import { type ReactNode, useEffect, useRef } from 'react';
import { useUIStore } from '@/app/state/ui-store';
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
        onSessionUpdate: updateSessionRunState,
      });
      backgroundRunWatchRegistryRef.current = registry;
      registry.reconcile(backgroundTargets());
    });
    return () => {
      disposed = true;
      backgroundRunWatchRegistryRef.current?.stopAll();
      backgroundRunWatchRegistryRef.current = undefined;
    };
  }, [client, serverMode, serverStatus, setRunEventCursor, setRunTransport, updateSessionRunState]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      backgroundRunWatchRegistryRef.current?.reconcile(backgroundTargets());
    }, 0);
    return () => window.clearTimeout(timer);
  }, [selectedRunId, selectedSessionId, sessions]);

  return children;
}
