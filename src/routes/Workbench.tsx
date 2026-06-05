import { Outlet } from 'react-router-dom';
import { ProjectSidebar } from '@/shell/ProjectSidebar';
import { useEffect } from 'react';
import { useUIStore } from '@/store/ui-store';

export function Workbench() {
  const setProjectId = useUIStore(s => s.setProjectId);

  useEffect(() => {
    // Hardcoded for demo/M0 transition
    setProjectId('proj_1');
    return () => setProjectId(undefined);
  }, [setProjectId]);

  return (
    <div className="flex h-full w-full">
      <ProjectSidebar />
      <div className="flex-1 flex flex-col min-w-0 bg-wg-bg-app">
        <Outlet />
      </div>
    </div>
  );
}
