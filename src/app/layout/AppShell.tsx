import { Outlet } from 'react-router-dom';
import { ActivityRail } from '@/app/layout/ActivityRail';
import { ContextualInspector } from '@/app/layout/ContextualInspector';
import { StatusBar } from '@/app/layout/StatusBar';
import { TopBar } from '@/app/layout/TopBar';

export function AppShell() {
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-wg-bg-app text-wg-text-primary">
      <TopBar />
      <div className="flex flex-1 overflow-hidden">
        <ActivityRail />
        <main className="relative flex flex-1 overflow-hidden bg-wg-bg-app">
          <div className="relative flex-1 overflow-hidden">
            <Outlet />
          </div>
          <ContextualInspector />
        </main>
      </div>
      <StatusBar />
    </div>
  );
}
