import { useEffect } from 'react';
import { Outlet, useParams } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { ProjectFilesPane } from '@/features/workbench/components/ProjectFilesPane';

export function WorkbenchPage() {
  const { projectId } = useParams();
  const setProjectId = useUIStore((state) => state.setProjectId);

  useEffect(() => {
    setProjectId(projectId);
    return () => setProjectId(undefined);
  }, [projectId, setProjectId]);

  return (
    <div className="flex h-full w-full">
      <ProjectFilesPane />
      <div className="flex min-w-0 flex-1 flex-col bg-wg-bg-app">
        <Outlet />
      </div>
    </div>
  );
}
