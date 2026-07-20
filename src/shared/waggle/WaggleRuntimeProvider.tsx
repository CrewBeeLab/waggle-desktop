import { type ReactNode, useEffect, useRef } from 'react';
import { useUIStore } from '@/app/state/ui-store';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function WaggleRuntimeProvider({ children }: { children: ReactNode }) {
  const initialize = useWaggleRuntimeStore((state) => state.initialize);
  const refreshModelProvidersFromWaggleConfig = useUIStore((state) => state.refreshModelProvidersFromWaggleConfig);
  const refreshModelProvidersFromControlPlane = useUIStore((state) => state.refreshModelProvidersFromControlPlane);
  const initializationStartedRef = useRef(false);

  useEffect(() => {
    if (initializationStartedRef.current) return;
    initializationStartedRef.current = true;
    void (async () => {
      await initialize();
      await refreshModelProvidersFromWaggleConfig();
      const runtime = useWaggleRuntimeStore.getState();
      if (runtime.server.mode !== 'live' || runtime.server.status !== 'connected') return;
      try {
        const [catalog, connections] = await Promise.all([
          runtime.client.sdk.models.catalog(),
          runtime.client.sdk.models.connections(),
        ]);
        refreshModelProvidersFromControlPlane(catalog, connections);
      } catch (error) {
        console.debug('Unable to load Control Plane model catalog.', error);
      }
    })();
  }, [initialize, refreshModelProvidersFromControlPlane, refreshModelProvidersFromWaggleConfig]);

  return children;
}
