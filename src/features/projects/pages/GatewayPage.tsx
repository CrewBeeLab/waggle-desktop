import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Activity, Archive, ChevronDown, ChevronUp, FolderKanban, Globe, KeyRound, Plus, Search, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { ProjectArchiveDialog } from '@/features/projects/components/ProjectArchiveDialog';
import { projectLocationIdentity, projectLocationLabel } from '@/shared/waggle/project-location';
import type { RuntimeProject } from '@/shared/waggle/runtime-models';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

const RECENT_PROJECT_LIMIT = 10;

export function GatewayPage() {
  const navigate = useNavigate();
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const server = useWaggleRuntimeStore((state) => state.server);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const setControlPlaneUrl = useWaggleRuntimeStore((state) => state.setControlPlaneUrl);
  const createProject = useWaggleRuntimeStore((state) => state.createProject);
  const [openingProjectId, setOpeningProjectId] = useState<string | null>(null);
  const [archiveCandidate, setArchiveCandidate] = useState<RuntimeProject | undefined>();
  const [projectQuery, setProjectQuery] = useState('');
  const [showAllProjects, setShowAllProjects] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [serverUrlDraft, setServerUrlDraft] = useState(server.url);
  const [tokenDraft, setTokenDraft] = useState('');
  const [tokenStatus, setTokenStatus] = useState<'loading' | 'stored' | 'empty' | 'web' | 'error'>('loading');
  const [connecting, setConnecting] = useState(false);
  const [connectionMessage, setConnectionMessage] = useState<string | null>(null);
  const [creatingLocalProject, setCreatingLocalProject] = useState(false);
  const [creatingManagedProject, setCreatingManagedProject] = useState(false);
  const isConnected = server.mode === 'live' && server.status === 'connected';
  const liveProjects = useMemo(() => projects
    .filter((project) => project.origin === 'sdk')
    .sort((left, right) => Date.parse(right.updatedAt ?? '') - Date.parse(left.updatedAt ?? '')), [projects]);
  const deferredProjectQuery = useDeferredValue(projectQuery);
  const filteredProjects = useMemo(() => {
    const query = deferredProjectQuery.trim().toLowerCase();
    return query ? liveProjects.filter((project) => `${project.name} ${projectLocationLabel(project.location)}`.toLowerCase().includes(query)) : liveProjects;
  }, [deferredProjectQuery, liveProjects]);
  const hasProjectQuery = Boolean(deferredProjectQuery.trim());
  const visibleProjects = useMemo(() => (
    hasProjectQuery || showAllProjects ? filteredProjects : filteredProjects.slice(0, RECENT_PROJECT_LIMIT)
  ), [filteredProjects, hasProjectQuery, showAllProjects]);
  const hiddenProjectCount = hasProjectQuery || showAllProjects ? 0 : Math.max(0, filteredProjects.length - visibleProjects.length);
  const projectCountLabel = hasProjectQuery
    ? `${filteredProjects.length} of ${liveProjects.length}`
    : hiddenProjectCount > 0
      ? `${visibleProjects.length} of ${liveProjects.length}`
      : `${filteredProjects.length}`;
  const projectIdentityCounts = useMemo(() => {
    const counts = new Map<string, number>();
    liveProjects.forEach((project) => {
      const key = `${project.name.toLowerCase()}|${projectLocationIdentity(project.location)}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return counts;
  }, [liveProjects]);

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
        const storedToken = profile ? await desktop.secureToken.has(profile.id) : false;
        if (!cancelled) {
          setTokenDraft('');
          setTokenStatus(storedToken ? 'stored' : 'empty');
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
      const replacementToken = tokenDraft.trim();
      await setControlPlaneUrl(nextUrl, replacementToken ? { authToken: replacementToken } : undefined);
      if (replacementToken) setTokenStatus('stored');
      setTokenDraft('');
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
      <div className="mx-auto min-h-full w-full max-w-5xl px-5 py-7 sm:px-8 lg:py-9">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-wg-border-subtle pb-5">
          <div>
            <h1 className="text-xl font-semibold text-wg-text-primary">Projects</h1>
            <p className="mt-1 text-sm text-wg-text-muted">Resume work or open a folder on this computer.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void openLocalFolder()} disabled={!isConnected || creatingLocalProject} className="flex items-center gap-1.5 rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-2 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-50">
              <FolderKanban size={14} /> {creatingLocalProject ? 'Opening…' : 'Open Local Folder'}
            </button>
            <button type="button" onClick={() => void createManagedProject()} disabled={!isConnected || creatingManagedProject} className="flex items-center gap-1.5 rounded border border-wg-border-default px-3 py-2 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">
              <Plus size={14} /> {creatingManagedProject ? 'Creating…' : 'New Workspace'}
            </button>
          </div>
        </header>

        {!isConnected && (
          <section className="border-b border-wg-border-subtle py-6" aria-labelledby="gateway-connection-title">
            <div className="mb-4 flex items-center justify-between gap-4">
              <div>
                <h2 id="gateway-connection-title" className="flex items-center gap-2 text-sm font-medium text-wg-text-primary"><Globe size={15} /> Connect to Waggle</h2>
                <p className="mt-1 text-xs text-wg-text-muted">Connect before opening or creating projects.</p>
              </div>
              <span className="text-xs text-wg-honey">{connecting || server.status === 'connecting' ? 'Connecting…' : 'Not connected'}</span>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="gateway-server-url" className="mb-1.5 block text-xs text-wg-text-secondary">Server URL</label>
                <input id="gateway-server-url" type="url" value={serverUrlDraft} onChange={(event) => setServerUrlDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void reconnect(); }} spellCheck={false} className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary outline-none transition-colors focus:border-wg-honey focus:ring-1 focus:ring-wg-honey/30" />
              </div>
              <div>
                <label htmlFor="gateway-bearer-token" className="mb-1.5 flex items-center gap-1.5 text-xs text-wg-text-secondary"><KeyRound size={13} /> Bearer token</label>
                <input id="gateway-bearer-token" type="password" value={tokenDraft} placeholder={tokenStatus === 'stored' ? 'Saved token configured — enter only to replace' : 'Optional'} onChange={(event) => setTokenDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void reconnect(); }} autoComplete="off" className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary outline-none transition-colors focus:border-wg-honey focus:ring-1 focus:ring-wg-honey/30" />
              </div>
            </div>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle p-2 text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary" title="Diagnostics" aria-label="Open diagnostics"><Activity size={15} /></button>
              <button type="button" onClick={() => void reconnect()} disabled={connecting || server.status === 'connecting'} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-4 py-2 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15 disabled:cursor-wait disabled:opacity-60">{connecting || server.status === 'connecting' ? 'Connecting…' : 'Save & Connect'}</button>
            </div>
          </section>
        )}

        {(connectionMessage || openError) && <div role={openError ? 'alert' : 'status'} className={openError ? 'mt-4 border-l-2 border-wg-danger pl-3 text-xs text-wg-danger' : 'mt-4 border-l-2 border-wg-success pl-3 text-xs text-wg-success'}>{openError ?? connectionMessage}</div>}

        <section className="py-6" aria-labelledby="recent-projects-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <h2 id="recent-projects-title" className="text-sm font-medium text-wg-text-primary">Recent Projects</h2>
              {isConnected && <span className="text-xs text-wg-text-faint">{projectCountLabel}</span>}
              {isConnected && !hasProjectQuery && liveProjects.length > RECENT_PROJECT_LIMIT && (
                <button
                  type="button"
                  onClick={() => setShowAllProjects((visible) => !visible)}
                  aria-controls="recent-project-list"
                  aria-expanded={showAllProjects}
                  aria-label={showAllProjects ? 'Show recent projects only' : `Show ${hiddenProjectCount} more projects`}
                  className="flex min-h-8 items-center gap-1 rounded px-2 text-xs text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary"
                >
                  {showAllProjects ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  {showAllProjects ? 'Show recent' : 'Show all'}
                </button>
              )}
            </div>
            {isConnected && liveProjects.length > 0 && (
              <div className="relative w-full sm:w-64">
                <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-wg-text-faint" />
                <input value={projectQuery} onChange={(event) => setProjectQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') setProjectQuery(''); }} placeholder="Search projects" aria-label="Search projects" className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface py-2 pl-8 pr-8 text-xs text-wg-text-primary outline-none transition-colors placeholder:text-wg-text-faint focus:border-wg-honey" />
                {projectQuery && <button type="button" onClick={() => setProjectQuery('')} aria-label="Clear project search" title="Clear search" className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-wg-text-muted hover:bg-wg-bg-elevated hover:text-wg-text-primary"><X size={13} /></button>}
              </div>
            )}
          </div>

          {!isConnected && (
            <div className="mt-5 border-y border-wg-border-subtle py-12 text-center">
              <Globe size={20} className="mx-auto text-wg-text-faint" />
              <div className="mt-3 text-sm font-medium text-wg-text-secondary">Projects appear after you connect</div>
            </div>
          )}

          {isConnected && liveProjects.length === 0 && (
            <div className="mt-5 border-y border-wg-border-subtle py-12 text-center">
              <FolderKanban size={20} className="mx-auto text-wg-text-faint" />
              <div className="mt-3 text-sm font-medium text-wg-text-secondary">No projects yet</div>
              <p className="mt-1 text-xs text-wg-text-muted">Open a local folder or create a managed workspace.</p>
            </div>
          )}

          {isConnected && liveProjects.length > 0 && filteredProjects.length === 0 && (
            <div className="mt-5 border-y border-wg-border-subtle py-10 text-center text-sm text-wg-text-muted">No projects match &quot;{deferredProjectQuery.trim()}&quot;.</div>
          )}

          {isConnected && filteredProjects.length > 0 && (
            <div id="recent-project-list" className="mt-4 divide-y divide-wg-border-subtle border-y border-wg-border-subtle">
              {visibleProjects.map((project) => (
                <div key={project.id} className="group flex min-w-0 items-stretch hover:bg-wg-bg-surface/60 focus-within:bg-wg-bg-surface/60">
                  <button type="button" onClick={() => void openProject(project.id, project.origin)} disabled={openingProjectId === project.id} aria-label={`Open project ${project.name}`} title={[project.name, projectLocationLabel(project.location)].filter(Boolean).join(' · ')} className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2.5 text-left disabled:opacity-60">
                    <FolderKanban size={16} className="shrink-0 text-wg-text-muted" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-wg-text-primary">{project.name}</span>
                      {projectLocationLabel(project.location) && (
                        <span className="mt-0.5 block truncate text-[11px] text-wg-text-muted" title={projectLocationLabel(project.location)}>
                          {projectLocationLabel(project.location)}
                          {(projectIdentityCounts.get(`${project.name.toLowerCase()}|${projectLocationIdentity(project.location)}`) ?? 0) > 1 && project.createdAt
                            ? ` · Added ${new Date(project.createdAt).toLocaleString()}`
                            : ''}
                        </span>
                      )}
                    </span>
                    {openingProjectId === project.id && <span className="shrink-0 text-[10px] font-medium text-wg-honey">Opening…</span>}
                    {project.status === 'failed' && <span className="shrink-0 text-[10px] font-medium text-wg-danger">Needs attention</span>}
                  </button>
                  <button type="button" onClick={() => setArchiveCandidate(project)} aria-label={`Archive project ${project.name}`} title="Archive project" className="m-1.5 rounded p-2 text-wg-text-muted opacity-0 transition-opacity hover:bg-wg-bg-elevated hover:text-wg-danger focus:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100"><Archive size={14} /></button>
                </div>
              ))}
            </div>
          )}

        </section>
      </div>
      <ProjectArchiveDialog project={archiveCandidate} onClose={() => setArchiveCandidate(undefined)} />
    </div>
  );
}
