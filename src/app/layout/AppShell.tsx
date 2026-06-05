import { Outlet, useLocation } from 'react-router-dom';
import { ActivityRail } from '@/app/layout/ActivityRail';
import { ContextualInspector } from '@/app/layout/ContextualInspector';
import { StatusBar } from '@/app/layout/StatusBar';
import { TopBar } from '@/app/layout/TopBar';

export function AppShell() {
  const location = useLocation();
  const showInspector = location.pathname.startsWith('/workbench/');

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-wg-bg-app text-wg-text-primary">
      <TopBar />
      <div className="flex flex-1 overflow-hidden">
        <ActivityRail />
        <main className="relative flex flex-1 overflow-hidden bg-wg-bg-app">
          <div className="relative flex-1 overflow-hidden">
            <Outlet />
          </div>
          {showInspector && <ContextualInspector />}
        </main>
      </div>
      <StatusBar />
    </div>
  );
}
