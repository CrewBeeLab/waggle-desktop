import { type ReactNode, useEffect } from 'react';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function WaggleRuntimeProvider({ children }: { children: ReactNode }) {
  const initialize = useWaggleRuntimeStore((state) => state.initialize);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  return children;
}
