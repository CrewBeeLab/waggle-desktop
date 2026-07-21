import { type ReactNode, useEffect, useRef } from 'react';
import { useUIStore } from '@/app/state/ui-store';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function WaggleRuntimeProvider({ children }: { children: ReactNode }) {
  const initialize = useWaggleRuntimeStore((state) => state.initialize);
  const client = useWaggleRuntimeStore((state) => state.client);
  const serverMode = useWaggleRuntimeStore((state) => state.server.mode);
  const serverStatus = useWaggleRuntimeStore((state) => state.server.status);
  const refreshModelProvidersFromWaggleConfig = useUIStore((state) => state.refreshModelProvidersFromWaggleConfig);
  const refreshModelProvidersFromControlPlane = useUIStore((state) => state.refreshModelProvidersFromControlPlane);
  const markServerModelProvidersStale = useUIStore((state) => state.markServerModelProvidersStale);
  const initializationStartedRef = useRef(false);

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

  return children;
}
