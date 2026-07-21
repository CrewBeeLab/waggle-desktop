import { lazy, Suspense, useEffect } from 'react';
import { ArrowLeft, RefreshCcw } from 'lucide-react';
import { Link, Outlet, useParams } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

const ProjectFilesPane = lazy(() => import('@/features/workbench/components/ProjectFilesPane').then((module) => ({ default: module.ProjectFilesPane })));

function WorkbenchRecovery({ title, detail, retryLabel, onRetry }: { title: string; detail: string; retryLabel: string; onRetry: () => void }) {
  return (
    <div className="flex h-full min-h-0 items-center justify-center px-6 py-12">
      <div className="w-full max-w-lg text-center">
        <h1 className="text-lg font-semibold text-wg-text-primary">{title}</h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-wg-text-muted">{detail}</p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <button type="button" onClick={onRetry} className="inline-flex items-center gap-2 rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs font-medium text-wg-text-primary transition-colors hover:bg-wg-bg-elevated focus-visible:ring-2 focus-visible:ring-wg-honey/70">
            <RefreshCcw size={13} /> {retryLabel}
          </button>
          <Link to="/start" className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary focus-visible:ring-2 focus-visible:ring-wg-honey/70">
            <ArrowLeft size={13} /> Open Start Window
          </Link>
        </div>
      </div>
    </div>
  );
}

export function WorkbenchPage() {
  const { projectId } = useParams();
  const setProjectId = useUIStore((state) => state.setProjectId);
  const sidebarCollapsed = useUIStore((state) => state.sidebarCollapsed);
  const server = useWaggleRuntimeStore((state) => state.server);
  const projectsStatus = useWaggleRuntimeStore((state) => state.projectsStatus);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const initialize = useWaggleRuntimeStore((state) => state.initialize);
  const refreshProjects = useWaggleRuntimeStore((state) => state.refreshProjects);
  const refreshAgentPackages = useWaggleRuntimeStore((state) => state.refreshAgentPackages);
  const project = projects.find((item) => item.id === projectId);

  useEffect(() => {
    setProjectId(projectId);
    if (projectId && server.mode === 'live' && server.status === 'connected' && project?.origin === 'sdk') {
      void refreshAgentPackages(projectId);
    }
    return () => setProjectId(undefined);
  }, [project?.origin, projectId, refreshAgentPackages, server.mode, server.status, setProjectId]);

  if (server.status === 'idle' || server.status === 'connecting' || projectsStatus === 'idle' || projectsStatus === 'loading') {
    return <div className="flex h-full items-center justify-center text-sm text-wg-text-muted">Loading Project Workbench…</div>;
  }

  if (server.mode !== 'live' || server.status !== 'connected' || !project || project.origin !== 'sdk') {
    if (server.mode !== 'live' || server.status !== 'connected') {
      return <WorkbenchRecovery title="Unable to connect to this Workbench" detail={server.lastError ?? 'The Control Plane connection is unavailable. Your Project and Session route have been preserved.'} retryLabel="Retry connection" onRetry={() => void initialize()} />;
    }
    return <WorkbenchRecovery title="Project is unavailable" detail="The connected Control Plane did not return this Project. It may have been archived, or the Project list may still be stale." retryLabel="Refresh projects" onRetry={() => void refreshProjects()} />;
  }

  return (
    <div className="flex h-full w-full">
      <Suspense fallback={sidebarCollapsed ? null : <div role="status" aria-label="Loading Workbench navigation" className="w-[348px] flex-shrink-0 border-r border-wg-border-subtle bg-wg-bg-app" />}>
        <ProjectFilesPane />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col bg-wg-bg-app">
        <Outlet />
      </div>
    </div>
  );
}
