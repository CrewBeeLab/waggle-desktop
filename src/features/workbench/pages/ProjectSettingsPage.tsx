import { useEffect } from 'react';
import { Database, FolderKanban, Plug, ShieldCheck, Wrench } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function ProjectSettingsPage() {
  const { projectId } = useParams();
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const project = projects.find((item) => item.id === projectId);

  useEffect(() => {
    if (projectId) {
      setSelectedObject({ type: 'project', projectId });
    }
  }, [projectId, setSelectedObject]);

  if (!project || !projectId) {
    return <div className="flex h-full items-center justify-center p-8 text-sm text-wg-text-muted">Project not found.</div>;
  }

  return (
    <div className="h-full overflow-y-auto p-8">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <header className="flex items-start justify-between gap-6">
          <div>
            <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-honey">
              <Wrench size={14} /> Project Settings
            </div>
            <h1 className="text-2xl font-medium tracking-tight text-wg-text-primary">{project.name}</h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-wg-text-muted">
              Project settings expose configuration and governance debug surfaces without introducing Project types. Runtime permissions are derived from policy, built-in capability bindings, RunProviderSurface, tool definitions, AgentPackage requirements, and actor context.
            </p>
          </div>
          <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
            Project Doctor
          </button>
        </header>

        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
            <h2 className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
              <FolderKanban size={14} /> Typeless Project
            </h2>
            <div className="space-y-3 text-sm text-wg-text-secondary">
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-wg-text-muted">Project ID</div>
                <div className="mt-1 font-mono text-xs text-wg-text-primary">{projectId}</div>
              </div>
              <p>Desktop never branches on Project kind/source. Template metadata is a creation recipe only, not a permission source.</p>
            </div>
          </div>

          <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
            <h2 className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
              <Database size={14} /> Default Filesystem
            </h2>
            <div className="space-y-3 text-sm text-wg-text-secondary">
              <p>The concrete filesystem binding is created by the Control Plane from the desktop-default template. For local folder Projects, the selected machine folder remains the source of truth as a process_local desktop workspace.</p>
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-muted">
                waggle.filesystem · process_local or managed_workspace · staged_write
              </div>
              <p className="text-xs leading-relaxed text-wg-text-muted">When the Control Plane runs in Docker, mount the physical folder and pass the container path, or use a local Desktop sidecar. Desktop will not replace the selected folder with a container-only path.</p>
            </div>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
            <h2 className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
              <ShieldCheck size={14} /> Direct Mode Ask
            </h2>
            <p className="text-sm leading-relaxed text-wg-text-secondary">
              Waggle Desktop is a Direct Mode client. Tool permission asks, patch review, boundary viewer, trace timeline, and evidence export are exposed for Waggle users; product-owned business confirmation remains outside this Desktop UI.
            </p>
          </div>

          <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
            <h2 className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
              <Plug size={14} /> Capabilities & Providers
            </h2>
            <p className="text-sm leading-relaxed text-wg-text-secondary">
              CapabilityBinding and ProviderAvailability describe configuration and candidate scope. RunProviderSurface is the active run capability snapshot; BusinessEffectProposal and ProductCommit evidence are inspected through Run Evidence when the Control Plane reports those records.
            </p>
          </div>
        </section>

        <div className="flex items-center justify-between rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-4">
          <div className="text-sm text-wg-text-muted">Need connection profile or token settings?</div>
          <Link to="/settings" className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
            Open Desktop Settings
          </Link>
        </div>
      </div>
    </div>
  );
}
