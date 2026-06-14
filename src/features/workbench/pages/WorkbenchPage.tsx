import { useEffect } from 'react';
import { Navigate, Outlet, useParams } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { ProjectFilesPane } from '@/features/workbench/components/ProjectFilesPane';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function WorkbenchPage() {
  const { projectId } = useParams();
  const setProjectId = useUIStore((state) => state.setProjectId);
  const server = useWaggleRuntimeStore((state) => state.server);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const refreshAgentPackages = useWaggleRuntimeStore((state) => state.refreshAgentPackages);
  const project = projects.find((item) => item.id === projectId);

  useEffect(() => {
    setProjectId(projectId);
    if (projectId) {
      void refreshAgentPackages(projectId);
    }
    return () => setProjectId(undefined);
  }, [projectId, refreshAgentPackages, setProjectId]);

  if (server.status === 'idle' || server.status === 'connecting') {
    return <div className="flex h-full items-center justify-center text-sm text-wg-text-muted">Connecting to Waggle Control Plane…</div>;
  }

  if (server.mode !== 'live' || server.status !== 'connected' || !project || project.origin !== 'sdk') {
    return <Navigate to="/start" replace />;
  }

  return (
    <div className="flex h-full w-full">
      <ProjectFilesPane />
      <div className="flex min-w-0 flex-1 flex-col bg-wg-bg-app">
        <Outlet />
      </div>
    </div>
  );
}
