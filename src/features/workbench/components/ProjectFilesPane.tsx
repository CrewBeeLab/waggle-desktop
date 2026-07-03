import { useEffect, useMemo, useState } from 'react';
import { Activity, Braces, ChevronDown, ChevronRight, Code2, Download, FileText, Files, GitPullRequest, MessageSquare, Plus, RefreshCcw, Search, Settings, ShieldQuestion, Wrench } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useUIStore, type SidebarTab } from '@/app/state/ui-store';
import { sessionStatusDotClass, sessionStatusLabel } from '@/features/workbench/session-view-model';
import { cn } from '@/shared/lib/cn';
import { compareSessionsByRecentActivity } from '@/shared/waggle/runtime-projections';
import { useWaggleRuntimeStore, type RuntimeSession } from '@/shared/waggle/runtime-store';

const sidebarTabs: Array<{ id: SidebarTab; label: string; icon: typeof MessageSquare; developerOnly?: boolean }> = [
  { id: 'sessions', label: 'Sessions', icon: MessageSquare },
  { id: 'files', label: 'Files', icon: Files },
  { id: 'changes', label: 'Changes', icon: GitPullRequest },
  { id: 'doctor', label: 'Doctor', icon: Activity },
  { id: 'developer', label: 'Developer', icon: Code2, developerOnly: true },
];

const developerRecords = [
  { tab: 'developer.providerSurface' as const, label: 'Provider Surface', icon: Braces, description: 'RunProviderSurface public view and resolver snapshot.' },
  { tab: 'developer.boundary' as const, label: 'Permissions & Scope', icon: ShieldQuestion, description: 'RunPermissionBoundary allow, ask, and deny view.' },
  { tab: 'developer.activityLog' as const, label: 'Activity Log', icon: Activity, description: 'Trace-style event timeline and run activity.' },
  { tab: 'developer.auditBundle' as const, label: 'Audit Bundle', icon: Download, description: 'Evidence summary and export entry point.' },
  { tab: 'developer.raw' as const, label: 'Raw', icon: Braces, description: 'Raw JSON for debugging and reproducibility.' },
];

export function ProjectFilesPane() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const sidebarCollapsed = useUIStore((state) => state.sidebarCollapsed);
  const activeSidebarTab = useUIStore((state) => state.activeSidebarTab);
  const setActiveSidebarTab = useUIStore((state) => state.setActiveSidebarTab);
  const developerMode = useUIStore((state) => state.developerMode);
  const toggleDeveloperMode = useUIStore((state) => state.toggleDeveloperMode);
  const setDeveloperMode = useUIStore((state) => state.setDeveloperMode);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const selectedSessionId = useUIStore((state) => state.selectedSessionId);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setActiveInspectorTab = useUIStore((state) => state.setActiveInspectorTab);
  const server = useWaggleRuntimeStore((state) => state.server);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const projectFiles = useWaggleRuntimeStore((state) => state.projectFiles);
  const projectChanges = useWaggleRuntimeStore((state) => state.projectChanges);
  const bootstrap = useWaggleRuntimeStore((state) => state.bootstrap);
  const capabilities = useWaggleRuntimeStore((state) => state.capabilities);
  const doctor = useWaggleRuntimeStore((state) => state.doctor);
  const updateProjectSessionTitle = useWaggleRuntimeStore((state) => state.updateProjectSessionTitle);
  const archiveProjectSession = useWaggleRuntimeStore((state) => state.archiveProjectSession);
  const refreshProjectSessions = useWaggleRuntimeStore((state) => state.refreshProjectSessions);
  const refreshProjectFiles = useWaggleRuntimeStore((state) => state.refreshProjectFiles);
  const refreshProjectChanges = useWaggleRuntimeStore((state) => state.refreshProjectChanges);
  const refreshDiagnostics = useWaggleRuntimeStore((state) => state.refreshDiagnostics);
  const [query, setQuery] = useState('');
  const [sessionError, setSessionError] = useState<string | null>(null);
  const project = projects.find((item) => item.id === projectId);

  useEffect(() => {
    void refreshProjectSessions(projectId);
    void refreshProjectFiles(projectId, selectedRunId);
    void refreshProjectChanges(projectId, selectedRunId);
  }, [projectId, refreshProjectChanges, refreshProjectFiles, refreshProjectSessions, selectedRunId, server.mode]);

  useEffect(() => {
    if (!developerMode && activeSidebarTab === 'developer') {
      setActiveSidebarTab('sessions');
    }
  }, [activeSidebarTab, developerMode, setActiveSidebarTab]);

  const normalizedQuery = query.trim().toLowerCase();
  const visibleSidebarTabs = useMemo(() => sidebarTabs.filter((tab) => !tab.developerOnly || developerMode), [developerMode]);
  const activeActivity = sidebarTabs.find((tab) => tab.id === activeSidebarTab);
  const searchEnabled = activeSidebarTab === 'sessions' || activeSidebarTab === 'files' || activeSidebarTab === 'changes';
  const changedPaths = useMemo(() => new Set(projectChanges.changes.map((change) => change.path)), [projectChanges.changes]);
  const visibleSessions = sessions
    .filter((session) => !normalizedQuery || session.title.toLowerCase().includes(normalizedQuery) || session.lastMessagePreview?.toLowerCase().includes(normalizedQuery))
    .slice()
    .sort(compareSessionsByRecentActivity);
  const visibleFiles = projectFiles.nodes.filter((file) => !normalizedQuery || file.path.toLowerCase().includes(normalizedQuery) || file.label.toLowerCase().includes(normalizedQuery));
  const visibleChanges = projectChanges.changes.filter((change) => !normalizedQuery || change.path.toLowerCase().includes(normalizedQuery) || change.summary.toLowerCase().includes(normalizedQuery));

  const refresh = () => {
    void refreshProjectSessions(projectId);
    void refreshProjectFiles(projectId, selectedRunId);
    void refreshProjectChanges(projectId, selectedRunId);
    if (activeSidebarTab === 'doctor') {
      void refreshDiagnostics();
    }
  };

  const openSidebarTab = (tab: SidebarTab) => {
    if (tab === 'developer' && !developerMode) {
      setDeveloperMode(true);
    }
    setActiveSidebarTab(tab);
    if (tab === 'doctor') {
      void refreshDiagnostics();
    }
    if (tab === 'developer') {
      setActiveInspectorTab('developer.providerSurface');
    }
  };

  const openSession = (session: RuntimeSession) => {
    if (!projectId) return;
    navigate(`/workbench/${projectId}/session/${session.id}`);
  };

  const newSession = async () => {
    if (!projectId) return;
    setSessionError(null);
    setSelectedObject({ type: 'project', projectId });
    setActiveSidebarTab('sessions');
    navigate(`/workbench/${projectId}?draft=1`);
  };

  const renameSession = async (session: RuntimeSession) => {
    if (!projectId) return;
    const nextTitle = window.prompt('Rename session', session.title)?.trim();
    if (!nextTitle || nextTitle === session.title) return;
    setSessionError(null);
    try {
      await updateProjectSessionTitle(projectId, session.id, nextTitle);
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Unable to rename session.');
    }
  };

  const archiveSession = async (session: RuntimeSession) => {
    if (!projectId) return;
    setSessionError(null);
    try {
      await archiveProjectSession(projectId, session.id);
      setSelectedObject({ type: 'project', projectId });
      navigate(`/workbench/${projectId}`);
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Unable to archive session.');
    }
  };

  const selectFile = (path: string, hasChange: boolean) => {
    if (!projectId) return;
    setSelectedObject({ type: 'file', projectId, path });
    setActiveInspectorTab(hasChange ? 'changes' : 'details');
  };

  const selectChange = (path: string) => {
    if (!projectId) return;
    setActiveSidebarTab('changes');
    setSelectedObject({ type: 'file', projectId, path });
    setActiveInspectorTab('changes');
  };

  if (sidebarCollapsed) return null;

  return (
    <div className="flex flex-shrink-0 border-r border-wg-border-subtle bg-wg-bg-app">
      <nav className="flex w-12 flex-shrink-0 flex-col items-center border-r border-wg-border-subtle bg-wg-bg-panel/35 py-2" aria-label="Workbench activities">
        <div className="flex flex-col gap-1">
          {visibleSidebarTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => openSidebarTab(tab.id)}
                title={tab.label}
                aria-label={tab.label}
                className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-md border border-transparent text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary',
                  activeSidebarTab === tab.id && 'border-wg-border-default bg-wg-bg-surface text-wg-text-primary shadow-sm',
                )}
              >
                <Icon size={16} />
              </button>
            );
          })}
        </div>
        <div className="mt-auto flex flex-col gap-1">
          <Link to="/settings" title="Settings" aria-label="Settings" className="flex h-9 w-9 items-center justify-center rounded-md border border-transparent text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
            <Settings size={16} />
          </Link>
          <button type="button" onClick={() => developerMode ? toggleDeveloperMode() : openSidebarTab('developer')} title="Developer Mode" aria-label="Developer Mode" className={cn('flex h-9 w-9 items-center justify-center rounded-md border border-transparent text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary', developerMode && 'border-wg-border-default bg-wg-bg-surface text-wg-honey')}>
            <Code2 size={16} />
          </button>
        </div>
      </nav>

    <aside className="flex w-[300px] flex-shrink-0 flex-col bg-wg-bg-app">
      <div className="border-b border-wg-border-subtle px-3 py-3">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-wg-text-faint">Project</div>
            <div className="truncate text-sm font-medium text-wg-text-primary">{project?.name ?? 'Workbench'}</div>
          </div>
          <div className="flex items-center gap-1">
            {projectId && (
              <Link to={`/workbench/${projectId}/settings`} title="Project settings" className="rounded-md p-1.5 text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
                <Wrench size={13} />
              </Link>
            )}
            <button type="button" onClick={refresh} title="Refresh workbench" className="rounded-md p-1.5 text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
              <RefreshCcw size={13} />
            </button>
          </div>
        </div>
        <div className="grid rounded-lg border border-wg-border-subtle bg-wg-bg-panel p-1 text-xs" style={{ gridTemplateColumns: `repeat(${visibleSidebarTabs.length}, minmax(0, 1fr))` }}>
          {visibleSidebarTabs.map((tab) => (
            <button key={tab.id} type="button" onClick={() => openSidebarTab(tab.id)} className={cn('truncate rounded-md px-2 py-1.5 font-medium transition-colors', activeSidebarTab === tab.id ? 'bg-wg-bg-surface text-wg-text-primary shadow-sm' : 'text-wg-text-muted hover:text-wg-text-secondary')}>
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2 border-b border-wg-border-subtle p-3">
        {activeSidebarTab === 'sessions' && (
          <button type="button" onClick={() => void newSession()} className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-wg-border-default bg-wg-bg-surface px-2.5 py-2 text-xs font-medium text-wg-text-secondary transition-colors hover:border-wg-border-strong hover:text-wg-text-primary">
            <Plus size={13} /> New Session
          </button>
        )}
        {searchEnabled ? (
          <label className="flex items-center gap-2 rounded-md border border-wg-border-default bg-wg-bg-surface px-2.5 py-1.5 text-xs text-wg-text-muted focus-within:border-wg-honey/50 focus-within:ring-1 focus-within:ring-wg-honey/20 transition-all">
            <Search size={14} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={activeSidebarTab === 'sessions' ? 'Search sessions' : activeSidebarTab === 'changes' ? 'Search changes' : 'Search files'} className="min-w-0 flex-1 bg-transparent text-wg-text-primary outline-none placeholder:text-wg-text-faint" />
          </label>
        ) : (
          <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-2 text-xs leading-relaxed text-wg-text-muted">
            {activeActivity?.label ?? 'Activity'} is part of the Workbench rail. Detailed records stay in the Inspector when needed.
          </div>
        )}
        {sessionError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 px-2 py-1.5 text-xs text-wg-honey">{sessionError}</div>}
      </div>

      <div className="flex-1 overflow-y-auto py-2 text-[13px] text-wg-text-secondary custom-scrollbar">
        {activeSidebarTab === 'sessions' && (
          <div className="flex-1 overflow-y-auto outline-none" tabIndex={-1}>
            {visibleSessions.length === 0 ? (
              <div className="px-5 py-6 text-sm text-wg-text-muted">{normalizedQuery ? 'No sessions match your search.' : 'No sessions yet. Create a session and start typing.'}</div>
            ) : (
              <div className="space-y-0.5 p-2">
                {visibleSessions.map((session) => (
                  <div key={session.id} className={cn('group flex w-full items-start justify-between gap-2 rounded-md px-3 py-2 text-left transition-colors cursor-pointer hover:bg-wg-bg-surface', selectedSessionId === session.id && 'bg-wg-bg-surface')} onClick={() => openSession(session)}>
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', sessionStatusDotClass(session))} />
                        <span className={cn('truncate text-[13px]', selectedSessionId === session.id ? 'font-medium text-wg-text-primary' : 'text-wg-text-secondary group-hover:text-wg-text-primary')}>{session.title}</span>
                      </div>
                      <div className="mt-1 truncate pl-3.5 text-[11px] text-wg-text-muted">
                        {sessionStatusLabel(session)} · {session.lastMessagePreview || relativeSessionTime(session.updatedAt)}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center opacity-0 group-hover:opacity-100 transition-opacity gap-1">
                      <button type="button" onClick={(event) => { event.stopPropagation(); void renameSession(session); }} className="rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-wg-text-faint hover:text-wg-text-primary transition-colors" title="Rename Session">
                        Rename
                      </button>
                      <button type="button" onClick={(event) => { event.stopPropagation(); void archiveSession(session); }} className="rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-wg-text-faint hover:text-wg-danger transition-colors" title="Archive Session">
                        Archive
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeSidebarTab === 'files' && (
          <div>
            {projectFiles.status === 'loading' && <div className="mx-3 rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">Loading project files...</div>}
            {projectFiles.status === 'unavailable' && <div className="mx-3 rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">{projectFiles.message}</div>}
            {projectFiles.status === 'denied' && <div className="mx-3 rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">File listing is not available for the current session scope.</div>}
            {projectFiles.status === 'error' && <div className="mx-3 rounded border border-wg-danger/30 bg-wg-danger/10 p-3 text-xs text-wg-danger">{projectFiles.message ?? 'Could not load project files.'}</div>}
            {(projectFiles.status === 'ready' || projectFiles.status === 'fixture') && visibleFiles.map((file) => {
              const change = projectChanges.changes.find((item) => item.path === file.path);
              const status = file.status ?? (change ? 'M' : undefined);
              return (
                <button key={file.id} type="button" onClick={() => file.kind === 'file' && selectFile(file.path, Boolean(change))} className={cn('group flex w-full cursor-pointer items-center gap-2 px-3 py-1 text-left transition-colors', status === 'M' ? 'text-wg-honey hover:bg-wg-honey/10' : 'hover:bg-wg-bg-surface hover:text-wg-text-primary', file.kind === 'directory' && 'cursor-default hover:bg-transparent font-medium text-wg-text-primary')} style={{ paddingLeft: `${12 + file.depth * 16}px` }}>
                  {file.kind === 'directory' ? (file.expanded ? <ChevronDown size={14} className="text-wg-text-faint" /> : <ChevronRight size={14} className="text-wg-text-faint" />) : <FileText size={14} className="text-wg-text-faint" />}
                  <span className="truncate">{file.label}</span>
                  {status && <span className="ml-auto rounded-full bg-wg-honey/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-wg-honey">{status}</span>}
                </button>
              );
            })}
          </div>
        )}

        {activeSidebarTab === 'changes' && (
          <div className="space-y-1 px-2">
            {visibleChanges.map((change) => (
              <button key={change.id} type="button" onClick={() => selectChange(change.path)} className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
                <GitPullRequest size={14} className="mt-0.5 flex-shrink-0 text-wg-honey" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-xs">{change.path}</span>
                  <span className="mt-1 block truncate text-xs text-wg-text-muted">{change.summary}</span>
                </span>
              </button>
            ))}
            {visibleChanges.length === 0 && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">No changes reported yet. Proposed edits will appear here for review.</div>}
          </div>
        )}

        {activeSidebarTab === 'doctor' && (
          <div className="space-y-2 px-2">
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 text-sm font-medium text-wg-text-primary">Control Plane</div>
              <div className="space-y-1 font-mono text-[11px] text-wg-text-muted">
                <div>{server.url}</div>
                <div>{server.status} · {server.mode}</div>
                <div>{server.eventStream.toUpperCase()} stream</div>
              </div>
              {server.lastError && <div className="mt-2 rounded border border-wg-honey/30 bg-wg-honey/10 p-2 text-xs text-wg-honey">{server.lastError}</div>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-wg-text-faint">Server</div>
                <div className="mt-1 truncate font-mono text-xs text-wg-text-secondary">{bootstrap?.server.version ?? server.version}</div>
              </div>
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-wg-text-faint">Protocol</div>
                <div className="mt-1 truncate font-mono text-xs text-wg-text-secondary">{server.protocolVersion}</div>
              </div>
            </div>
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 text-sm font-medium text-wg-text-primary">Runtime checks</div>
              <div className="space-y-1">
                {capabilities.slice(0, 8).map((capability) => (
                  <div key={`${capability.title}-${capability.status}`} className="flex items-start justify-between gap-3 text-xs">
                    <span className="min-w-0 truncate text-wg-text-secondary">{capability.title}</span>
                    <span className={cn('shrink-0 font-mono', capability.status === 'ready' ? 'text-wg-success' : capability.status === 'warning' ? 'text-wg-honey' : 'text-wg-text-muted')}>{capability.status}</span>
                  </div>
                ))}
                {capabilities.length === 0 && <div className="text-xs text-wg-text-muted">Run diagnostics to populate SDK and runtime checks.</div>}
              </div>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => void refreshDiagnostics()} className="flex-1 rounded border border-wg-border-default bg-wg-bg-surface py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary">Refresh</button>
              <button type="button" onClick={() => setDiagnosticsOpen(true)} className="flex-1 rounded border border-wg-border-default bg-wg-bg-surface py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary">Open drawer</button>
            </div>
            {doctor && <pre className="max-h-48 overflow-auto rounded border border-wg-border-subtle bg-wg-bg-app p-3 font-mono text-[10px] leading-relaxed text-wg-text-muted">{JSON.stringify(doctor, null, 2)}</pre>}
          </div>
        )}

        {activeSidebarTab === 'developer' && developerMode && (
          <div className="space-y-2 px-2">
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs leading-relaxed text-wg-text-muted">
              Developer Mode keeps governance records discoverable without making them the default user path.
            </div>
            {developerRecords.map((record) => {
              const Icon = record.icon;
              return (
                <button key={record.tab} type="button" onClick={() => setActiveInspectorTab(record.tab)} className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
                  <Icon size={14} className="mt-0.5 flex-shrink-0 text-wg-honey" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-medium text-wg-text-primary">{record.label}</span>
                    <span className="mt-1 block text-xs leading-relaxed text-wg-text-muted">{record.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
    </div>
  );
}

function relativeSessionTime(value: string) {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return 'recently';
  const seconds = Math.max(1, Math.floor((Date.now() - time) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}
