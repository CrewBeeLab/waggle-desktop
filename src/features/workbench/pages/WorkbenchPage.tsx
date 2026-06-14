import { useEffect } from 'react';
import { Outlet, useParams } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { ProjectFilesPane } from '@/features/workbench/components/ProjectFilesPane';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function WorkbenchPage() {
  const { projectId } = useParams();
  const setProjectId = useUIStore((state) => state.setProjectId);
  const refreshAgentPackages = useWaggleRuntimeStore((state) => state.refreshAgentPackages);

  useEffect(() => {
    setProjectId(projectId);
    if (projectId) {
      void refreshAgentPackages(projectId);
    }
    return () => setProjectId(undefined);
  }, [projectId, refreshAgentPackages, setProjectId]);

  return (
    <div className="flex h-full w-full">
      <ProjectFilesPane />
      <div className="flex min-w-0 flex-1 flex-col bg-wg-bg-app">
        <Outlet />
      </div>
    </div>
  );
}
