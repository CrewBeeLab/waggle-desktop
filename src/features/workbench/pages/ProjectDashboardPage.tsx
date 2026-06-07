import { useEffect, useState } from 'react';
import { Activity, ArrowRight, Database, FolderKanban, Package, Plug, ShieldCheck } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function ProjectDashboardPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const server = useWaggleRuntimeStore((state) => state.server);
  const agentPackages = useWaggleRuntimeStore((state) => state.agentPackages);
  const refreshAgentPackages = useWaggleRuntimeStore((state) => state.refreshAgentPackages);
  const createWorkbenchRun = useWaggleRuntimeStore((state) => state.createWorkbenchRun);
  const project = projects.find((item) => item.id === projectId);
  const [selectedAgentPackageId, setSelectedAgentPackageId] = useState('');
  const [task, setTask] = useState('Summarize this Project and identify the next governed action.');
  const [creatingRun, setCreatingRun] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (projectId) {
      setSelectedObject({ type: 'project', projectId });
    }
  }, [projectId, setSelectedObject]);

  useEffect(() => {
    if (server.mode === 'live') {
      void refreshAgentPackages(projectId);
    }
  }, [projectId, refreshAgentPackages, server.mode]);

  useEffect(() => {
    if (!selectedAgentPackageId && agentPackages[0]) {
      setSelectedAgentPackageId(agentPackages[0].id);
    }
  }, [agentPackages, selectedAgentPackageId]);

  const startRun = async () => {
    if (!projectId || server.mode === 'fixture') return;

    setCreatingRun(true);
    setError(null);
    try {
      const runId = await createWorkbenchRun(projectId, {
        agentPackageId: selectedAgentPackageId || undefined,
        task,
      });
      navigate(`/workbench/${projectId}/session/sdk/run/${runId}`);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Unable to create a governed AgentRun.');
    } finally {
      setCreatingRun(false);
    }
  };

  if (!project) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-sm text-wg-text-muted">
        Project not found. Open the Start Window to choose a Project.
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-8">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <header className="flex items-start justify-between gap-6">
          <div>
            <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-honey">
              <FolderKanban size={14} /> Project Dashboard
            </div>
            <h1 className="text-2xl font-medium tracking-tight text-wg-text-primary">{project.name}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-wg-text-muted">
              Project is the public working unit. Workspace, RunWorkspaceView, evidence, and policy internals stay behind the Control Plane.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link to={`/workbench/${project.id}/settings`} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
              Project Settings
            </Link>
            <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
              Doctor
            </button>
          </div>
        </header>

        <section className="grid grid-cols-3 gap-4">
          <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-4">
            <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Project ID</div>
            <div className="truncate font-mono text-sm text-wg-text-primary">{project.id}</div>
          </div>
          <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-4">
            <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Status</div>
            <div className="flex items-center gap-1.5 text-sm font-medium text-wg-cyan"><Activity size={14} /> {project.status}</div>
          </div>
          <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-4">
            <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Loaded From</div>
            <div className="font-mono text-sm text-wg-text-primary">{project.origin === 'sdk' ? 'Control Plane' : 'Fixture'}</div>
          </div>
        </section>

        <section className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
          <h2 className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
            <ShieldCheck size={14} /> Governance Debug Surface
          </h2>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted"><Database size={13} /> Default Filesystem</div>
              <div className="text-xs leading-relaxed text-wg-text-secondary">Resolved by Control Plane as a waggle.filesystem binding. Inspect concrete driver/root through run evidence or project doctor.</div>
            </div>
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted"><Plug size={13} /> Capabilities</div>
              <div className="text-xs leading-relaxed text-wg-text-secondary">AgentPackage access is determined by CapabilityBinding + ToolDefinition + ProjectPolicy, not Project type.</div>
            </div>
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted"><Package size={13} /> Providers</div>
              <div className="text-xs leading-relaxed text-wg-text-secondary">ProviderBinding and BusinessEffectProposal details appear in Evidence Bundle when the server reports them.</div>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
          <h2 className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
            <Package size={14} /> Start a governed AgentRun
          </h2>
          <div className="grid gap-4 md:grid-cols-[280px_1fr]">
            <div>
              <label className="mb-1 block text-[11px] text-wg-text-muted">AgentPackage</label>
              <select
                value={selectedAgentPackageId}
                onChange={(event) => setSelectedAgentPackageId(event.target.value)}
                className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary transition-all focus:border-wg-honey focus:outline-none"
              >
                {agentPackages.map((agentPackage) => (
                  <option key={agentPackage.id} value={agentPackage.id}>{agentPackage.displayName} · {agentPackage.id}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-wg-text-muted">Task</label>
              <textarea
                value={task}
                onChange={(event) => setTask(event.target.value)}
                className="h-24 w-full resize-none rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-sm text-wg-text-primary transition-all focus:border-wg-honey focus:outline-none"
              />
            </div>
          </div>
          {error && <div className="mt-4 rounded border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs text-wg-honey">{error}</div>}
          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-wg-text-muted">
              <ShieldCheck size={14} className="text-wg-cyan" /> RunPermissionBoundary, Tool Proxy, Confirmation, Trace, and Evidence are owned by Waggle.
            </div>
            <button type="button" onClick={() => void startRun()} disabled={server.mode === 'fixture' || creatingRun || !task.trim()} className="flex items-center gap-2 rounded border border-wg-honey/40 bg-wg-honey/10 px-4 py-2 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-60">
              {creatingRun ? 'Creating…' : 'Create Run'} <ArrowRight size={14} />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
