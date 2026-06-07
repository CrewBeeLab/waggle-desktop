import { useEffect, useState } from 'react';
import { Activity, ChevronRight, FolderKanban, Globe, Hexagon, KeyRound, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function GatewayPage() {
  const navigate = useNavigate();
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const server = useWaggleRuntimeStore((state) => state.server);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const agentPackages = useWaggleRuntimeStore((state) => state.agentPackages);
  const setControlPlaneUrl = useWaggleRuntimeStore((state) => state.setControlPlaneUrl);
  const createProject = useWaggleRuntimeStore((state) => state.createProject);
  const refreshAgentPackages = useWaggleRuntimeStore((state) => state.refreshAgentPackages);
  const createWorkbenchRun = useWaggleRuntimeStore((state) => state.createWorkbenchRun);
  const [openingProjectId, setOpeningProjectId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [selectedAgentPackageId, setSelectedAgentPackageId] = useState<string>('');
  const [serverUrlDraft, setServerUrlDraft] = useState(server.url);
  const [tokenDraft, setTokenDraft] = useState('');
  const [tokenStatus, setTokenStatus] = useState<'loading' | 'stored' | 'empty' | 'web' | 'error'>('loading');
  const [creatingLocalProject, setCreatingLocalProject] = useState(false);
  const [creatingSandboxProject, setCreatingSandboxProject] = useState(false);

  useEffect(() => {
    if (server.mode === 'live') {
      void refreshAgentPackages(projects[0]?.id);
    }
  }, [projects, refreshAgentPackages, server.mode]);

  useEffect(() => {
    if (!selectedAgentPackageId && agentPackages[0]) {
      setSelectedAgentPackageId(agentPackages[0].id);
    }
  }, [agentPackages, selectedAgentPackageId]);

  useEffect(() => {
    setServerUrlDraft(server.url);
  }, [server.url]);

  useEffect(() => {
    let cancelled = false;

    const loadStoredToken = async () => {
      const desktop = window.waggleDesktop;
      if (!desktop) {
        setTokenStatus('web');
        return;
      }

      setTokenStatus('loading');
      try {
        const profile = await desktop.serverProfiles.getActive();
        const token = profile ? await desktop.secureToken.get(profile.id) : undefined;
        if (!cancelled) {
          setTokenDraft(token ?? '');
          setTokenStatus(token ? 'stored' : 'empty');
        }
      } catch {
        if (!cancelled) {
          setTokenDraft('');
          setTokenStatus('error');
        }
      }
    };

    void loadStoredToken();
    return () => {
      cancelled = true;
    };
  }, [server.url]);

  const openProject = async (projectId: string, origin: string) => {
    setOpenError(null);

    if (origin !== 'sdk' || server.mode === 'fixture') {
      navigate(`/workbench/${projectId}/session/sess_2/run/run_8A9B1`);
      return;
    }

    setOpeningProjectId(projectId);
    try {
      const runId = await createWorkbenchRun(projectId, { agentPackageId: selectedAgentPackageId || undefined });
      navigate(`/workbench/${projectId}/session/sdk/run/${runId}`);
    } catch (error) {
      setOpenError(error instanceof Error ? error.message : 'Unable to create a live AgentRun for this project.');
    } finally {
      setOpeningProjectId(null);
    }
  };

  const reconnect = async () => {
    setOpenError(null);
    const nextUrl = serverUrlDraft.trim();
    if (!nextUrl) {
      setOpenError('Control Plane server URL is required.');
      return;
    }

    try {
      await setControlPlaneUrl(nextUrl, { authToken: tokenDraft });
    } catch (error) {
      setOpenError(error instanceof Error ? error.message : 'Unable to connect to Waggle Control Plane.');
    }
  };

  const createSandboxProject = async () => {
    setOpenError(null);

    if (server.mode === 'fixture') {
      setOpenError('Connect to a live Waggle Control Plane before creating a Project.');
      return;
    }

    setCreatingSandboxProject(true);
    try {
      const projectId = await createProject();
      navigate(`/workbench/${projectId}`);
    } catch (error) {
      setOpenError(error instanceof Error ? error.message : 'Unable to create a Project.');
    } finally {
      setCreatingSandboxProject(false);
    }
  };

  const openLocalFolder = async () => {
    setOpenError(null);

    if (!window.waggleDesktop) {
      setOpenError('Open Local Folder is available in the Electron desktop client. Use a live Project from the list in web preview.');
      return;
    }

    if (server.mode === 'fixture') {
      setOpenError('Connect to a live Waggle Control Plane before creating a Project from a local folder.');
      return;
    }

    setCreatingLocalProject(true);
    try {
      const rootPath = await window.waggleDesktop.dialog.openDirectory();
      if (!rootPath) return;

      const projectId = await createProject({ rootPath });
      navigate(`/workbench/${projectId}`);
    } catch (error) {
      setOpenError(error instanceof Error ? error.message : 'Unable to create a Project for this folder.');
    } finally {
      setCreatingLocalProject(false);
    }
  };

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
                  value={serverUrlDraft}
                  onChange={(event) => setServerUrlDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      void reconnect();
                    }
                  }}
                  className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-1.5 font-mono text-xs text-wg-text-primary transition-all focus:border-wg-honey focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-wg-text-muted">Saved locally in this Desktop client; all SDK calls use this HTTP/SSE endpoint.</p>
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1.5 text-[11px] text-wg-text-muted">
                  <KeyRound size={12} /> Bearer token
                </label>
                <input
                  type="password"
                  value={tokenDraft}
                  placeholder={tokenStatus === 'stored' ? 'Stored token loaded' : 'Optional Control Plane token'}
                  onChange={(event) => setTokenDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      void reconnect();
                    }
                  }}
                  className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-1.5 font-mono text-xs text-wg-text-primary transition-all focus:border-wg-honey focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-wg-text-muted">
                  {window.waggleDesktop
                    ? tokenStatus === 'stored'
                      ? 'Stored through Electron safeStorage; leave blank and save to clear it.'
                      : 'Stored through Electron safeStorage when Save & Connect is used.'
                    : 'Web preview keeps this token in memory only; it is not written to localStorage.'}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <span className={server.status === 'connected' ? 'flex items-center gap-1.5 text-xs font-medium text-wg-cyan' : 'flex items-center gap-1.5 text-xs font-medium text-wg-honey'}>
                  <span className={server.status === 'connected' ? 'h-1.5 w-1.5 animate-pulse rounded-full bg-wg-cyan' : 'h-1.5 w-1.5 animate-pulse rounded-full bg-wg-honey'} />
                  {server.status === 'connected' ? 'Connected to Control Plane' : 'Using SDK fixture fallback'}
                </span>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => void reconnect()} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs font-medium transition-colors hover:bg-wg-border-default">
                    Save & Connect
                  </button>
                  <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs font-medium transition-colors hover:bg-wg-border-default">
                    Diagnostics
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="relative mt-4 overflow-hidden rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
            <h3 className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
              AgentPackage
            </h3>
            <select
              value={selectedAgentPackageId}
              onChange={(event) => setSelectedAgentPackageId(event.target.value)}
              className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary transition-all focus:border-wg-honey focus:outline-none"
            >
              {agentPackages.map((agentPackage) => (
                <option key={agentPackage.id} value={agentPackage.id}>
                  {agentPackage.displayName} · {agentPackage.id}
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs leading-relaxed text-wg-text-muted">
              Used when opening a live Project or creating a new AgentRun from the Run Console.
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-center">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-medium text-wg-text-primary">Switch Project</h3>
            <button type="button" onClick={() => void createSandboxProject()} disabled={creatingSandboxProject} title="Create a typeless Project with the desktop-default template and sandbox virtual filesystem." className="flex items-center gap-1.5 text-xs font-medium text-wg-honey transition-colors hover:text-wg-honey-soft disabled:cursor-not-allowed disabled:opacity-60">
              <Plus size={14} /> {creatingSandboxProject ? 'Creating…' : 'New Project'}
            </button>
          </div>

            <div className="space-y-3">
              {openError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs text-wg-honey">{openError}</div>}
              {projects.map((project) => (
                <button
                  key={project.id}
                onClick={() => void openProject(project.id, project.origin)}
                disabled={openingProjectId === project.id}
                className="group flex w-full items-center gap-4 rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-4 text-left transition-colors hover:bg-wg-bg-elevated"
              >
                <div className="rounded border border-wg-border-default bg-wg-bg-surface p-2 text-wg-text-secondary transition-colors group-hover:text-wg-honey">
                  <FolderKanban size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{project.name}</div>
                  <div className="mt-0.5 truncate font-mono text-xs text-wg-text-muted">{project.origin === 'sdk' ? 'Control Plane Project' : 'Fixture Project'}</div>
                </div>
                <div className="flex items-center gap-3">
                  {openingProjectId === project.id && <span className="font-mono text-[10px] uppercase tracking-wider text-wg-honey">creating run</span>}
                  <Activity size={14} className={project.status === 'failed' ? 'text-wg-danger' : 'text-wg-success'} />
                  <ChevronRight size={16} className="text-wg-text-faint transition-colors group-hover:text-wg-text-primary" />
                </div>
              </button>
            ))}

              <button type="button" onClick={() => void openLocalFolder()} disabled={creatingLocalProject} className="group flex w-full items-center gap-4 rounded-xl border border-dashed border-wg-border-strong bg-wg-bg-surface/30 p-4 text-left transition-colors hover:bg-wg-bg-surface disabled:cursor-not-allowed disabled:opacity-60">
                <div className="rounded border border-dashed border-wg-border-strong bg-wg-bg-surface p-2 text-wg-text-muted transition-colors group-hover:text-wg-text-primary">
                  <FolderKanban size={18} />
                </div>
                <div className="flex-1">
                  <div className="text-sm font-medium text-wg-text-primary transition-colors group-hover:text-wg-text-primary">{creatingLocalProject ? 'Creating Project…' : 'Open Local Folder'}</div>
                  <div className="mt-0.5 text-xs text-wg-text-muted">Bind host_local filesystem through desktop-default template</div>
                </div>
              </button>
          </div>
        </div>
      </div>
    </div>
  );
}
