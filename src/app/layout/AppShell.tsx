import { Outlet, useLocation } from 'react-router-dom';
import { ContextualInspector } from '@/app/layout/ContextualInspector';
import { StatusBar } from '@/app/layout/StatusBar';
import { TopCommandBar } from '@/app/layout/TopCommandBar';
import { UtilityDrawers } from '@/app/layout/UtilityDrawers';
import { ConnectModelProviderDialog, ModelSettingsPopover } from '@/features/models/components/ModelProviderControls';

export function AppShell() {
  const location = useLocation();
  const isWorkbench = location.pathname.startsWith('/workbench/');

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
      <ConnectModelProviderDialog />
      <ModelSettingsPopover />
    </div>
  );
}
