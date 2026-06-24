import { type ReactNode, useEffect } from 'react';
import { useUIStore } from '@/app/state/ui-store';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function WaggleRuntimeProvider({ children }: { children: ReactNode }) {
  const initialize = useWaggleRuntimeStore((state) => state.initialize);
  const refreshModelProvidersFromWaggleConfig = useUIStore((state) => state.refreshModelProvidersFromWaggleConfig);

  useEffect(() => {
    void initialize();
    void refreshModelProvidersFromWaggleConfig();
  }, [initialize, refreshModelProvidersFromWaggleConfig]);

  return children;
}
