import { cn } from '@/lib/utils';
import { TopBar } from './TopBar';
import { ActivityRail } from './ActivityRail';
import { StatusBar } from './StatusBar';
import { ContextualInspector } from './ContextualInspector';
import { Outlet } from 'react-router-dom';

export function AppShell() {
  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-wg-bg-app text-wg-text-primary">
      <TopBar />
      <div className="flex flex-1 overflow-hidden">
        <ActivityRail />
        <main className="flex-1 overflow-hidden bg-wg-bg-app relative flex">
          <div className="flex-1 overflow-hidden relative">
            <Outlet />
          </div>
          <ContextualInspector />
        </main>
      </div>
      <StatusBar />
    </div>
  );
}

