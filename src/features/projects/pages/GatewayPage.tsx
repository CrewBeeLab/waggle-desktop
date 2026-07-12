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
  const setControlPlaneUrl = useWaggleRuntimeStore((state) => state.setControlPlaneUrl);
  const createProject = useWaggleRuntimeStore((state) => state.createProject);
  const archiveProject = useWaggleRuntimeStore((state) => state.archiveProject);
  const [openingProjectId, setOpeningProjectId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [serverUrlDraft, setServerUrlDraft] = useState(server.url);
  const [tokenDraft, setTokenDraft] = useState('');
  const [tokenStatus, setTokenStatus] = useState<'loading' | 'stored' | 'empty' | 'web' | 'error'>('loading');
  const [connecting, setConnecting] = useState(false);
  const [connectionMessage, setConnectionMessage] = useState<string | null>(null);
  const [creatingLocalProject, setCreatingLocalProject] = useState(false);
  const [creatingManagedProject, setCreatingManagedProject] = useState(false);
  const isConnected = server.mode === 'live' && server.status === 'connected';
  const liveProjects = projects.filter((project) => project.origin === 'sdk');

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

    if (!isConnected || origin !== 'sdk') {
      setOpenError('Connect Control Plane before opening a Project Workbench. Use the Connection panel on this page.');
      return;
    }

    setOpeningProjectId(projectId);
    navigate(`/workbench/${projectId}`);
    setOpeningProjectId(null);
  };

  const reconnect = async () => {
    setOpenError(null);
    setConnectionMessage(null);
    const nextUrl = serverUrlDraft.trim();
    if (!nextUrl) {
      setOpenError('Control Plane server URL is required.');
      return;
    }

    setConnecting(true);
    try {
      await setControlPlaneUrl(nextUrl, { authToken: tokenDraft });
      setConnectionMessage('Connected. Your Control Plane URL is saved and will be reused next time.');
    } catch (error) {
      setConnectionMessage(null);
      setOpenError(error instanceof Error ? error.message : 'Unable to connect to Waggle Control Plane.');
    } finally {
      setConnecting(false);
    }
  };

  const createManagedProject = async () => {
    setOpenError(null);

    if (!isConnected) {
      setOpenError('Connect Control Plane before creating a Project. Use the Connection panel on this page.');
      return;
    }

    setCreatingManagedProject(true);
    try {
      const projectId = await createProject();
      navigate(`/workbench/${projectId}`);
    } catch (error) {
      setOpenError(error instanceof Error ? error.message : 'Unable to create a Project.');
    } finally {
      setCreatingManagedProject(false);
    }
  };

  const archiveExistingProject = async (projectId: string) => {
    setOpenError(null);
    if (!isConnected) {
      setOpenError('Connect Control Plane before archiving a Project. Use the Connection panel on this page.');
      return;
    }

    try {
      await archiveProject(projectId);
    } catch (error) {
      setOpenError(error instanceof Error ? error.message : 'Unable to archive Project.');
    }
  };

  const openLocalFolder = async () => {
    setOpenError(null);

    if (!window.waggleDesktop) {
      setOpenError('Open Local Folder is available in the Electron desktop client. Use a live Project from the list in web preview.');
      return;
    }

    if (!isConnected) {
      setOpenError('Connect Control Plane before creating a Project from a local folder. Use the Connection panel on this page.');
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
    <div data-testid="gateway-scroll-container" className="h-full min-h-0 overflow-y-auto bg-wg-bg-app custom-scrollbar">
      <div className="mx-auto flex min-h-full w-full max-w-[1180px] flex-col px-5 py-7 sm:px-8 lg:px-10 lg:py-9">
        <div className="mb-7 flex shrink-0 items-center gap-4 border-b border-wg-border-subtle pb-6">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-wg-border-subtle bg-wg-bg-panel shadow-lg">
            <Hexagon size={26} className="text-wg-honey drop-shadow-sm" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-wg-text-primary">Waggle Desktop</h1>
            <p className="mt-1 text-sm leading-relaxed text-wg-text-secondary">
              Open a Project Workbench to run powerful agents within trusted local boundaries.
            </p>
          </div>
        </div>

        <div className="grid flex-1 items-start gap-7 lg:grid-cols-[360px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)]">
          <div className="min-w-0 lg:sticky lg:top-6">
            <div className="flex flex-col rounded-xl border border-wg-border-subtle bg-wg-bg-panel/50 overflow-hidden backdrop-blur-sm">
              <div className="border-b border-wg-border-subtle bg-wg-bg-surface/50 px-4 py-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-wg-text-secondary">
                  <Globe size={14} /> Connection
                </h3>
                <span className={server.status === 'connected' ? 'flex items-center gap-1.5 text-[10px] font-medium text-wg-success uppercase tracking-wider' : 'flex items-center gap-1.5 text-[10px] font-medium text-wg-honey uppercase tracking-wider'}>
                  <span className={server.status === 'connected' ? 'h-1.5 w-1.5 rounded-full bg-wg-success' : 'h-1.5 w-1.5 rounded-full bg-wg-honey'} />
                  {connecting || server.status === 'connecting' ? 'Connecting' : isConnected ? 'Connected' : 'Not connected'}
                </span>
              </div>

              <div className="p-4 space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-wg-text-secondary">Server URL</label>
                  <input
                    type="text"
                    value={serverUrlDraft}
                    onChange={(event) => setServerUrlDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void reconnect();
                    }}
                    className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary transition-all focus:border-wg-honey focus:ring-1 focus:ring-wg-honey/30 outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-wg-text-secondary">
                    <KeyRound size={13} /> Bearer token
                  </label>
                  <input
                    type="password"
                    value={tokenDraft}
                    placeholder={tokenStatus === 'stored' ? 'Stored token loaded' : 'Optional Control Plane token'}
                    onChange={(event) => setTokenDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void reconnect();
                    }}
                    className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary transition-all focus:border-wg-honey focus:ring-1 focus:ring-wg-honey/30 outline-none"
                  />
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button type="button" onClick={() => void reconnect()} disabled={connecting || server.status === 'connecting'} className="flex-1 rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs font-medium text-wg-text-primary transition-all hover:border-wg-honey/50 hover:bg-wg-bg-elevated hover:text-wg-honey disabled:cursor-wait disabled:opacity-60">
                    {connecting || server.status === 'connecting' ? 'Connecting…' : 'Save & Connect'}
                  </button>
                  <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded-md border border-wg-border-subtle bg-wg-bg-surface p-2 text-wg-text-muted transition-colors hover:text-wg-text-primary" title="Diagnostics">
                    <Activity size={16} />
                  </button>
                </div>
                {connectionMessage && <div className="rounded-md border border-wg-success/30 bg-wg-success/10 px-3 py-2 text-xs text-wg-success">{connectionMessage}</div>}
                {openError && <div className="rounded-md border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs text-wg-honey">{openError}</div>}
                {!isConnected && !openError && (
                  <div className="rounded-md border border-wg-border-subtle bg-wg-bg-surface px-3 py-2 text-xs leading-relaxed text-wg-text-muted">
                    Connect first to open or create real Projects. The default URL is cached after a successful connection.
                  </div>
                )}
              </div>
              <div className="border-t border-wg-border-subtle bg-wg-bg-surface/30 p-4">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-wg-text-secondary">
                  Default Agent
                </div>
                <div className="rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary">
                  Control Plane default or selected agent
                </div>
                <p className="mt-2 text-xs leading-relaxed text-wg-text-muted">
                  The selected package and agent are reused for new Session runs. Without a selection, Waggle resolves the safe default.
                </p>
              </div>
            </div>
          </div>

          <div className="flex min-w-0 flex-col lg:min-h-[500px]">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-wg-text-primary">Recent Projects</h3>
              <button type="button" onClick={() => void createManagedProject()} disabled={!isConnected || creatingManagedProject} className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">
                <Plus size={14} /> New Managed Workspace
              </button>
            </div>

            <div className="flex flex-1 flex-col gap-2.5">
              <button type="button" onClick={() => void openLocalFolder()} disabled={!isConnected || creatingLocalProject} className="group flex w-full items-center gap-4 rounded-xl border border-dashed border-wg-border-strong bg-wg-bg-surface/20 p-4 text-left transition-all hover:border-wg-honey/50 hover:bg-wg-bg-surface disabled:cursor-not-allowed disabled:opacity-60">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-dashed border-wg-border-strong bg-wg-bg-surface text-wg-text-muted transition-colors group-hover:border-wg-honey/50 group-hover:text-wg-honey">
                  <FolderKanban size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-wg-text-primary">{creatingLocalProject ? 'Creating Project…' : 'Open Local Folder'}</div>
                  <div className="mt-0.5 truncate text-xs text-wg-text-muted">Use the selected machine folder as a process_local desktop workspace</div>
                </div>
              </button>

              {!isConnected && (
                <div className="flex min-h-[220px] flex-1 items-center justify-center border-t border-wg-border-subtle px-8 text-center">
                  <div className="max-w-md">
                    <Globe size={22} className="mx-auto mb-3 text-wg-text-faint" />
                    <div className="text-sm font-medium text-wg-text-secondary">Connect to load Projects</div>
                    <p className="mt-1 text-xs leading-relaxed text-wg-text-muted">
                      Save a Control Plane connection to open local folders and managed workspaces.
                    </p>
                  </div>
                </div>
              )}

              {isConnected && liveProjects.length === 0 && (
                <div className="flex min-h-[220px] flex-1 items-center justify-center border-t border-wg-border-subtle px-8 text-center">
                  <div className="max-w-md">
                    <FolderKanban size={22} className="mx-auto mb-3 text-wg-text-faint" />
                    <div className="text-sm font-medium text-wg-text-secondary">No Projects yet</div>
                    <p className="mt-1 text-xs leading-relaxed text-wg-text-muted">
                      Create a managed workspace or open a local folder to start your first Project.
                    </p>
                  </div>
                </div>
              )}

              {liveProjects.map((project) => (
                <button
                  key={project.id}
                  onClick={() => void openProject(project.id, project.origin)}
                  disabled={openingProjectId === project.id}
                  className="group flex w-full items-center gap-4 rounded-xl border border-wg-border-subtle bg-wg-bg-panel/50 p-4 text-left transition-all hover:border-wg-border-default hover:bg-wg-bg-elevated"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-wg-border-subtle bg-wg-bg-surface text-wg-text-secondary transition-colors group-hover:text-wg-text-primary">
                    <FolderKanban size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-wg-text-primary">{project.name}</div>
                    <div className="mt-0.5 flex items-center gap-2 truncate font-mono text-[11px] text-wg-text-muted">
                      Control Plane Project
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span role="button" tabIndex={0} onClick={(event) => { event.stopPropagation(); void archiveExistingProject(project.id); }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); void archiveExistingProject(project.id); } }} className="rounded border border-wg-border-subtle px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted opacity-0 transition-opacity hover:border-wg-honey/40 hover:text-wg-honey group-hover:opacity-100">
                      Archive
                    </span>
                    {openingProjectId === project.id && <span className="font-mono text-[10px] uppercase tracking-wider text-wg-honey">opening...</span>}
                    <Activity size={14} className={project.status === 'failed' ? 'text-wg-danger' : 'text-wg-success'} />
                    <ChevronRight size={16} className="text-wg-text-faint transition-transform group-hover:translate-x-1 group-hover:text-wg-text-secondary" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
