import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { ProjectSidebar } from '@/features/workbench/components/ProjectSidebar';

export function WorkbenchPage() {
  const setProjectId = useUIStore((state) => state.setProjectId);

  useEffect(() => {
    setProjectId('proj_1');
    return () => setProjectId(undefined);
  }, [setProjectId]);

  return (
    <div className="flex h-full w-full">
      <ProjectSidebar />
      <div className="flex min-w-0 flex-1 flex-col bg-wg-bg-app">
        <Outlet />
      </div>
    </div>
  );
}
