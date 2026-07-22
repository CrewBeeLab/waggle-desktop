import { lazy, Suspense, useLayoutEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { ContextualInspector } from '@/app/layout/ContextualInspector';
import { StatusBar } from '@/app/layout/StatusBar';
import { TopCommandBar } from '@/app/layout/TopCommandBar';
import { UtilityDrawers } from '@/app/layout/UtilityDrawers';
import { useUIStore } from '@/app/state/ui-store';
import { ModelSettingsPopover } from '@/features/models/components/ModelProviderControls';
import { SessionActionDialog } from '@/features/workbench/components/SessionActionDialog';
import { compactWorkbenchQuery, useMediaQuery } from '@/shared/hooks/use-media-query';

const LazyConnectModelProviderDialog = lazy(() => import('@/features/models/components/ConnectModelProviderDialog').then((module) => ({ default: module.ConnectModelProviderDialog })));
const LazyServerModelConnectionDialog = lazy(() => import('@/features/models/components/ServerModelConnectionDialog').then((module) => ({ default: module.ServerModelConnectionDialog })));

function ConnectModelProviderDialogGate() {
  const open = useUIStore((state) => state.connectProviderOpen);
  return open ? <Suspense fallback={null}><LazyConnectModelProviderDialog /></Suspense> : null;
}

function ServerModelConnectionDialogGate() {
  const target = useUIStore((state) => state.serverModelConnectionTarget);
  const setTarget = useUIStore((state) => state.setServerModelConnectionTarget);
  return target ? <Suspense fallback={null}><LazyServerModelConnectionDialog target={target} onClose={() => setTarget(null)} /></Suspense> : null;
}

export function AppShell() {
  const location = useLocation();
  const isWorkbench = location.pathname.startsWith('/workbench/');
  const compactWorkbench = useMediaQuery(compactWorkbenchQuery);
  const setInspectorCollapsed = useUIStore((state) => state.setInspectorCollapsed);
  const wasCompactWorkbenchRef = useRef(false);

  useLayoutEffect(() => {
    const compactWorkbenchActive = isWorkbench && compactWorkbench;
    if (compactWorkbenchActive && !wasCompactWorkbenchRef.current) {
      setInspectorCollapsed(true);
    }
    wasCompactWorkbenchRef.current = compactWorkbenchActive;
  }, [compactWorkbench, isWorkbench, setInspectorCollapsed]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-wg-bg-app text-wg-text-primary">
      <TopCommandBar />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden bg-wg-bg-app">
          <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
            <Outlet />
          </div>
          {isWorkbench && <ContextualInspector />}
        </main>
      </div>
      {isWorkbench && <StatusBar />}
      <UtilityDrawers />
      <ConnectModelProviderDialogGate />
      <ServerModelConnectionDialogGate />
      <ModelSettingsPopover />
      <SessionActionDialog />
    </div>
  );
}
