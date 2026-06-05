import { Activity, ChevronRight, FolderKanban, Globe, Hexagon, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { demoProjects, demoServer } from '@/shared/fixtures/demo-workspace';

export function GatewayPage() {
  const navigate = useNavigate();
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);

  return (
    <div className="relative flex h-full items-center justify-center p-8">
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-[500px] w-[500px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-wg-honey/5 blur-[100px]" />

      <div className="z-10 grid w-full max-w-5xl grid-cols-2 gap-16">
        <div className="flex flex-col justify-center">
          <div className="mb-6 flex items-center gap-4">
            <div className="relative flex h-12 w-12 items-center justify-center rounded-xl border border-wg-border-default bg-wg-bg-elevated shadow-softHoney">
              <div className="absolute inset-0 animate-pulse rounded-xl bg-wg-honey/10" />
              <Hexagon size={24} className="text-wg-honey" />
            </div>
            <div>
              <h1 className="text-2xl font-medium tracking-tight">Start Window</h1>
              <p className="text-sm text-wg-text-secondary">Open a Project Workbench and run agents within trusted boundaries.</p>
            </div>
          </div>

          <div className="relative mt-4 overflow-hidden rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
            <div className="pointer-events-none absolute right-0 top-0 h-32 w-32 rounded-full bg-wg-cyan/5 blur-[50px]" />
            <h3 className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
              <Globe size={14} /> Connection Profile
            </h3>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[11px] text-wg-text-muted">Server URL</label>
                <input
                  type="text"
                  value={demoServer.url}
                  readOnly
                  className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-1.5 font-mono text-xs text-wg-text-primary transition-all focus:border-wg-honey focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="flex items-center gap-1.5 text-xs font-medium text-wg-cyan">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-wg-cyan" />
                  Connected to Local Server
                </span>
                <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs font-medium transition-colors hover:bg-wg-border-default">
                  Diagnostics
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-center">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-medium text-wg-text-primary">Switch Project</h3>
            <button className="flex items-center gap-1.5 text-xs font-medium text-wg-honey transition-colors hover:text-wg-honey-soft">
              <Plus size={14} /> New Project
            </button>
          </div>

          <div className="space-y-3">
            {demoProjects.map((project) => (
              <button
                key={project.id}
                onClick={() => navigate(`/workbench/${project.id}/session/sess_2/run/run_8A9B1`)}
                className="group flex w-full items-center gap-4 rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-4 text-left transition-colors hover:bg-wg-bg-elevated"
              >
                <div className="rounded border border-wg-border-default bg-wg-bg-surface p-2 text-wg-text-secondary transition-colors group-hover:text-wg-honey">
                  <FolderKanban size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{project.name}</div>
                  <div className="mt-0.5 truncate font-mono text-xs text-wg-text-muted">{project.type}</div>
                </div>
                <div className="flex items-center gap-3">
                  <Activity size={14} className={project.status === 'succeeded' ? 'text-wg-success' : 'text-wg-danger'} />
                  <ChevronRight size={16} className="text-wg-text-faint transition-colors group-hover:text-wg-text-primary" />
                </div>
              </button>
            ))}

            <button className="group flex w-full items-center gap-4 rounded-xl border border-dashed border-wg-border-strong bg-wg-bg-surface/30 p-4 text-left transition-colors hover:bg-wg-bg-surface">
              <div className="rounded border border-dashed border-wg-border-strong bg-wg-bg-surface p-2 text-wg-text-muted transition-colors group-hover:text-wg-text-primary">
                <FolderKanban size={18} />
              </div>
              <div className="flex-1">
                <div className="text-sm font-medium text-wg-text-primary transition-colors group-hover:text-wg-text-primary">Open Local Folder</div>
                <div className="mt-0.5 text-xs text-wg-text-muted">As a coding_project</div>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
