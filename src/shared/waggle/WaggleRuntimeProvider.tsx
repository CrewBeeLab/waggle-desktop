import { type ReactNode, useEffect, useRef } from 'react';
import { useUIStore } from '@/app/state/ui-store';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function WaggleRuntimeProvider({ children }: { children: ReactNode }) {
  const initialize = useWaggleRuntimeStore((state) => state.initialize);
  const refreshModelProvidersFromWaggleConfig = useUIStore((state) => state.refreshModelProvidersFromWaggleConfig);
  const initializationStartedRef = useRef(false);

  useEffect(() => {
    if (initializationStartedRef.current) return;
    initializationStartedRef.current = true;
    void initialize();
    void refreshModelProvidersFromWaggleConfig();
  }, [initialize, refreshModelProvidersFromWaggleConfig]);

  return children;
}
