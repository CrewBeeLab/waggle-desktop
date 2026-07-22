import { lazy, memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Activity, Archive, Braces, ChevronDown, ChevronRight, Code2, Download, Ellipsis, FileText, Files, GitPullRequest, MessageSquare, Pencil, Plus, RefreshCcw, Search, Settings, ShieldQuestion, Wrench, X } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useUIStore, type SidebarTab } from '@/app/state/ui-store';
import { sessionAttentionDetail, sessionAttentionLabel, sessionNeedsAttention, sessionStatusDotClass, sessionStatusLabel, sessionTimeGroup, sessionTimeGroupLabel, type SessionAttentionKind, type SessionTimeGroup } from '@/features/workbench/session-view-model';
import { cn } from '@/shared/lib/cn';
import { focusWithPaintFallback } from '@/shared/lib/focus';
import { compareSessionsByRecentActivity } from '@/shared/waggle/runtime-projections';
import { useWaggleRuntimeStore, type RuntimeChange, type RuntimeSession } from '@/shared/waggle/runtime-store';

type ChangeFilter = 'all' | 'review' | 'files';

const ProjectOutputsPane = lazy(() => import('@/features/workbench/components/ProjectOutputsPane'));

interface SessionActionsMenuState {
  sessionId: string;
  left: number;
  top: number;
}

const changeMatchesFilter = (change: RuntimeChange, filter: ChangeFilter) => (
  filter === 'all'
    || (filter === 'review' && change.status === 'pending')
    || (filter === 'files' && change.status !== 'pending' && change.status !== 'generated')
);

const changeSortRank = (change: RuntimeChange) => change.status === 'pending' ? 0 : change.status === 'generated' ? 2 : 1;

const ChangeRow = memo(function ChangeRow({ change, selected, virtualize, onSelect }: { change: RuntimeChange; selected: boolean; virtualize: boolean; onSelect: (path: string) => void }) {
  return (
    <button
      type="button"
      aria-label={`Change ${change.path}`}
      aria-current={selected ? 'true' : undefined}
      onClick={() => onSelect(change.path)}
      className={cn('flex min-h-12 w-full items-start gap-2 rounded-md border-l-2 border-transparent px-2 py-2 text-left transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary', selected && 'border-l-wg-honey bg-wg-bg-surface text-wg-text-primary')}
      style={virtualize ? { contentVisibility: 'auto', containIntrinsicSize: '48px' } : undefined}
    >
      <GitPullRequest size={14} className="mt-0.5 flex-shrink-0 text-wg-honey" />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 flex-1 truncate font-mono text-xs">{change.path}</span>
          <span className="shrink-0 font-mono text-[9px] uppercase text-wg-text-faint">{change.status}</span>
        </span>
        <span className="mt-1 flex min-w-0 items-center gap-2 text-xs text-wg-text-muted">
          <span className="min-w-0 flex-1 truncate">{change.summary}</span>
          {(change.additions !== undefined || change.deletions !== undefined) && (
            <span className="shrink-0 font-mono text-[10px]"><span className="text-wg-success">+{change.additions ?? 0}</span> <span className="text-wg-danger">-{change.deletions ?? 0}</span></span>
          )}
        </span>
      </span>
    </button>
  );
});

const sidebarTabs: Array<{ id: SidebarTab; label: string; icon: typeof MessageSquare; developerOnly?: boolean }> = [
  { id: 'sessions', label: 'Sessions', icon: MessageSquare },
  { id: 'files', label: 'Files', icon: Files },
  { id: 'changes', label: 'Changes', icon: GitPullRequest },
  { id: 'artifacts', label: 'Outputs', icon: Download },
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
  const refreshModelProvidersFromControlPlane = useUIStore((state) => state.refreshModelProvidersFromControlPlane);
  const selectedSessionId = useUIStore((state) => state.selectedSessionId);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const selectedObject = useUIStore((state) => state.selectedObject);
  const taskAttentionItems = useUIStore((state) => state.taskAttentionItems);
  const markSessionAttentionRead = useUIStore((state) => state.markSessionAttentionRead);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setActiveInspectorTab = useUIStore((state) => state.setActiveInspectorTab);
  const setInspectorCollapsed = useUIStore((state) => state.setInspectorCollapsed);
  const setSessionAction = useUIStore((state) => state.setSessionAction);
  const server = useWaggleRuntimeStore((state) => state.server);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const projectFiles = useWaggleRuntimeStore((state) => state.projectFiles);
  const projectChanges = useWaggleRuntimeStore((state) => state.projectChanges);
  const bootstrap = useWaggleRuntimeStore((state) => state.bootstrap);
  const capabilities = useWaggleRuntimeStore((state) => state.capabilities);
  const doctor = useWaggleRuntimeStore((state) => state.doctor);
  const refreshProjectSessions = useWaggleRuntimeStore((state) => state.refreshProjectSessions);
  const refreshProjectFiles = useWaggleRuntimeStore((state) => state.refreshProjectFiles);
  const refreshProjectChanges = useWaggleRuntimeStore((state) => state.refreshProjectChanges);
  const refreshAgentPackages = useWaggleRuntimeStore((state) => state.refreshAgentPackages);
  const refreshDiagnostics = useWaggleRuntimeStore((state) => state.refreshDiagnostics);
  const clearServerError = useWaggleRuntimeStore((state) => state.clearServerError);
  const client = useWaggleRuntimeStore((state) => state.client);
  const [query, setQuery] = useState('');
  const [changeFilter, setChangeFilter] = useState<ChangeFilter>('all');
  const [outputsRefreshRevision, setOutputsRefreshRevision] = useState(0);
  const [collapsedDirectories, setCollapsedDirectories] = useState<Set<string>>(() => new Set());
  const [sessionActionsMenu, setSessionActionsMenu] = useState<SessionActionsMenuState>();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState<{ tone: 'success' | 'error'; message: string }>();
  const sidebarContentRef = useRef<HTMLDivElement>(null);
  const sessionActionsMenuRef = useRef<HTMLDivElement>(null);
  const sessionActionsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const refreshPromiseRef = useRef<Promise<void> | null>(null);
  const refreshNoticeTimerRef = useRef<number | undefined>(undefined);
  const project = projects.find((item) => item.id === projectId);

  useEffect(() => {
    void refreshProjectSessions(projectId);
  }, [projectId, refreshProjectSessions, server.mode]);

  useEffect(() => {
    void refreshProjectFiles(projectId, selectedRunId);
    void refreshProjectChanges(projectId, selectedRunId);
  }, [projectId, refreshProjectChanges, refreshProjectFiles, selectedRunId, server.mode]);

  useEffect(() => {
    if (!developerMode && activeSidebarTab === 'developer') {
      setActiveSidebarTab('sessions');
    }
  }, [activeSidebarTab, developerMode, setActiveSidebarTab]);

  useEffect(() => {
    setQuery('');
    setSessionActionsMenu(undefined);
  }, [activeSidebarTab, projectId]);

  useEffect(() => () => {
    if (refreshNoticeTimerRef.current !== undefined) window.clearTimeout(refreshNoticeTimerRef.current);
  }, []);

  useEffect(() => {
    if (!sessionActionsMenu) return undefined;
    const cancelInitialFocus = focusWithPaintFallback(
      () => sessionActionsMenuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]'),
    );
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (sessionActionsMenuRef.current?.contains(target) || sessionActionsTriggerRef.current?.contains(target)) return;
      setSessionActionsMenu(undefined);
    };
    const closeOnViewportChange = () => setSessionActionsMenu(undefined);
    window.addEventListener('pointerdown', closeOnOutsidePointer);
    window.addEventListener('resize', closeOnViewportChange);
    window.addEventListener('scroll', closeOnViewportChange, true);
    return () => {
      cancelInitialFocus();
      window.removeEventListener('pointerdown', closeOnOutsidePointer);
      window.removeEventListener('resize', closeOnViewportChange);
      window.removeEventListener('scroll', closeOnViewportChange, true);
    };
  }, [sessionActionsMenu]);

  const normalizedQuery = query.trim().toLowerCase();
  const visibleSidebarTabs = useMemo(() => sidebarTabs.filter((tab) => !tab.developerOnly || developerMode), [developerMode]);
  const activeActivity = sidebarTabs.find((tab) => tab.id === activeSidebarTab);
  const searchEnabled = activeSidebarTab === 'sessions' || activeSidebarTab === 'files' || activeSidebarTab === 'changes' || activeSidebarTab === 'artifacts';
  const changedPaths = useMemo(() => new Set(projectChanges.changes.map((change) => change.path)), [projectChanges.changes]);
  const visibleSessions = useMemo(() => sessions
    .filter((session) => !normalizedQuery || session.title.toLowerCase().includes(normalizedQuery) || session.lastMessagePreview?.toLowerCase().includes(normalizedQuery))
    .slice()
    .sort(compareSessionsByRecentActivity), [normalizedQuery, sessions]);
  const sessionAttentionKinds = useMemo(() => {
    const kinds = new Map<string, SessionAttentionKind>();
    for (const item of taskAttentionItems) {
      if (item.projectId === projectId && !kinds.has(item.sessionId)) kinds.set(item.sessionId, item.kind);
    }
    return kinds;
  }, [projectId, taskAttentionItems]);
  const sessionGroups = useMemo(() => {
    const groups = new Map<'attention' | SessionTimeGroup, RuntimeSession[]>();
    for (const session of visibleSessions) {
      const group = sessionNeedsAttention(session, sessionAttentionKinds.get(session.id)) ? 'attention' : sessionTimeGroup(session.updatedAt);
      const groupedSessions = groups.get(group);
      if (groupedSessions) groupedSessions.push(session);
      else groups.set(group, [session]);
    }
    return (['attention', 'today', 'yesterday', 'previous_7_days', 'older'] as const)
      .flatMap((group) => groups.has(group) ? [{ group, sessions: groups.get(group)! }] : []);
  }, [sessionAttentionKinds, visibleSessions]);
  const visibleFiles = projectFiles.nodes.filter((file) => {
    if (normalizedQuery) return file.path.toLowerCase().includes(normalizedQuery) || file.label.toLowerCase().includes(normalizedQuery);
    const parts = file.path.split('/');
    return !parts.slice(0, -1).some((_, index) => collapsedDirectories.has(parts.slice(0, index + 1).join('/')));
  });
  const changeCounts = useMemo(() => ({
    all: projectChanges.changes.length,
    review: projectChanges.changes.filter((change) => change.status === 'pending').length,
    files: projectChanges.changes.filter((change) => change.status !== 'pending' && change.status !== 'generated').length,
  }), [projectChanges.changes]);
  const visibleChanges = useMemo(() => projectChanges.changes
    .filter((change) => changeMatchesFilter(change, changeFilter))
    .filter((change) => !normalizedQuery || change.path.toLowerCase().includes(normalizedQuery) || change.summary.toLowerCase().includes(normalizedQuery))
    .slice()
    .sort((left, right) => changeSortRank(left) - changeSortRank(right) || left.path.localeCompare(right.path)), [changeFilter, normalizedQuery, projectChanges.changes]);

  useLayoutEffect(() => {
    if (sidebarContentRef.current) sidebarContentRef.current.scrollTop = 0;
  }, [activeSidebarTab, changeFilter, normalizedQuery]);

  const refresh = async () => {
    if (refreshPromiseRef.current) return refreshPromiseRef.current;
    const operation = (async () => {
      if (refreshNoticeTimerRef.current !== undefined) window.clearTimeout(refreshNoticeTimerRef.current);
      setRefreshing(true);
      setRefreshNotice(undefined);
      if (activeSidebarTab === 'artifacts') setOutputsRefreshRevision((current) => current + 1);
      const previousFailureRevision = useWaggleRuntimeStore.getState().runtimeFailureRevision;
      await refreshProjectSessions(projectId);
      await Promise.all([
        refreshProjectFiles(projectId, selectedRunId),
        refreshAgentPackages(projectId),
        refreshModelProvidersFromControlPlane(client.sdk.models),
        activeSidebarTab === 'doctor'
          ? refreshDiagnostics()
          : activeSidebarTab === 'artifacts'
            ? Promise.resolve()
            : refreshProjectChanges(projectId, selectedRunId),
      ]);
      const runtime = useWaggleRuntimeStore.getState();
      const ui = useUIStore.getState();
      const refreshError = runtime.runtimeFailureRevision !== previousFailureRevision
        ? runtime.server.lastError
        : ui.modelDiscoveryStatus === 'error' || ui.modelDiscoveryStatus === 'stale'
          ? ui.modelDiscoveryMessage
          : runtime.projectFiles.status === 'error' || runtime.projectFiles.status === 'denied'
            ? runtime.projectFiles.message
            : activeSidebarTab !== 'artifacts' && runtime.projectChanges.status === 'error'
              ? runtime.projectChanges.message
          : undefined;
      if (refreshError) {
        setRefreshNotice({ tone: 'error', message: refreshError });
        return;
      }
      clearServerError();
      if (activeSidebarTab === 'artifacts') return;
      setRefreshNotice({ tone: 'success', message: 'Project data and capabilities refreshed.' });
      refreshNoticeTimerRef.current = window.setTimeout(() => setRefreshNotice(undefined), 3_000);
    })().finally(() => {
      refreshPromiseRef.current = null;
      setRefreshing(false);
    });
    refreshPromiseRef.current = operation;
    return operation;
  };

  const retryProjectFiles = () => {
    void refreshProjectFiles(projectId, selectedRunId);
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
      setInspectorCollapsed(false);
    }
  };

  const openSession = (session: RuntimeSession) => {
    if (!projectId) return;
    setSessionActionsMenu(undefined);
    markSessionAttentionRead(session.id);
    navigate(`/workbench/${projectId}/session/${session.id}`);
  };

  const newSession = async () => {
    if (!projectId) return;
    setSelectedObject({ type: 'project', projectId });
    setActiveSidebarTab('sessions');
    navigate(`/workbench/${projectId}?draft=1`);
  };

  const openSessionAction = (kind: 'rename' | 'archive', session: RuntimeSession) => {
    if (!projectId) return;
    setSessionAction({ kind, projectId, sessionId: session.id, title: session.title });
  };

  const toggleSessionActions = (event: ReactMouseEvent<HTMLButtonElement>, session: RuntimeSession) => {
    event.stopPropagation();
    const trigger = event.currentTarget;
    if (sessionActionsMenu?.sessionId === session.id) {
      setSessionActionsMenu(undefined);
      return;
    }
    sessionActionsTriggerRef.current = trigger;
    const rect = trigger.getBoundingClientRect();
    const menuWidth = 176;
    const menuHeight = 80;
    const viewportMargin = 8;
    const gap = 4;
    const left = Math.min(
      window.innerWidth - menuWidth - viewportMargin,
      Math.max(viewportMargin, rect.right - menuWidth),
    );
    const below = rect.bottom + gap;
    const top = below + menuHeight <= window.innerHeight - viewportMargin
      ? below
      : Math.max(viewportMargin, rect.top - menuHeight - gap);
    setSessionActionsMenu({ sessionId: session.id, left, top });
  };

  const closeSessionActionsAndRestoreFocus = () => {
    const trigger = sessionActionsTriggerRef.current;
    setSessionActionsMenu(undefined);
    focusWithPaintFallback(() => trigger);
  };

  const chooseSessionAction = (kind: 'rename' | 'archive', session: RuntimeSession) => {
    sessionActionsTriggerRef.current?.focus();
    setSessionActionsMenu(undefined);
    openSessionAction(kind, session);
  };

  const moveSessionActionsFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeSessionActionsAndRestoreFocus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = Array.from(sessionActionsMenuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
    if (items.length === 0) return;
    event.preventDefault();
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? items.length - 1
        : event.key === 'ArrowDown'
          ? (currentIndex + 1 + items.length) % items.length
          : (currentIndex - 1 + items.length) % items.length;
    items[nextIndex]?.focus();
  };

  const selectFile = (path: string, hasChange: boolean) => {
    if (!projectId) return;
    setSelectedObject({ type: 'file', projectId, path });
    setActiveInspectorTab(hasChange ? 'changes' : 'details');
    setInspectorCollapsed(false);
  };

  const toggleDirectory = (path: string) => {
    setCollapsedDirectories((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const selectChange = (path: string) => {
    if (!projectId) return;
    setActiveSidebarTab('changes');
    setSelectedObject({ type: 'file', projectId, path });
    setActiveInspectorTab('changes');
    setInspectorCollapsed(false);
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
                aria-pressed={activeSidebarTab === tab.id}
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
          <button type="button" onClick={() => developerMode ? toggleDeveloperMode() : openSidebarTab('developer')} title="Developer Mode" aria-label="Developer Mode" aria-pressed={developerMode} className={cn('flex h-9 w-9 items-center justify-center rounded-md border border-transparent text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary', developerMode && 'border-wg-border-default bg-wg-bg-surface text-wg-honey')}>
            <Code2 size={16} />
          </button>
        </div>
      </nav>

    <aside className="flex w-[300px] flex-shrink-0 flex-col bg-wg-bg-app">
      <div className="border-b border-wg-border-subtle px-3 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-wg-text-faint">Project</div>
            <div className="truncate text-sm font-medium text-wg-text-primary" title={project?.name ?? 'Workbench'}>{project?.name ?? 'Workbench'}</div>
          </div>
          <div className="flex items-center gap-1">
            {projectId && (
              <Link to={`/workbench/${projectId}/settings`} title="Project settings" aria-label="Project settings" className="flex h-7 w-7 items-center justify-center rounded-md text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
                <Wrench size={13} />
              </Link>
            )}
            <button type="button" onClick={() => void refresh()} disabled={refreshing} aria-busy={refreshing} title="Refresh workbench" aria-label="Refresh workbench" className="flex h-7 w-7 items-center justify-center rounded-md text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary disabled:cursor-wait disabled:opacity-60">
              <RefreshCcw size={13} className={refreshing ? 'animate-spin' : undefined} />
            </button>
          </div>
        </div>
      </div>

      {refreshNotice && (
        <div role={refreshNotice.tone === 'error' ? 'alert' : 'status'} data-workbench-refresh-status={refreshNotice.tone} className={cn('flex items-center gap-2 border-b px-3 py-2 text-[11px]', refreshNotice.tone === 'error' ? 'border-wg-danger/30 bg-wg-danger/5 text-wg-danger' : 'border-wg-border-subtle bg-wg-bg-surface text-wg-text-muted')}>
          <span className="min-w-0 flex-1 break-words">{refreshNotice.message}</span>
          {refreshNotice.tone === 'error' && <button type="button" onClick={() => setDiagnosticsOpen(true)} className="shrink-0 rounded px-1.5 py-1 font-medium text-wg-text-secondary hover:bg-wg-bg-elevated hover:text-wg-text-primary">Diagnostics</button>}
        </div>
      )}

      <div className="space-y-2 border-b border-wg-border-subtle p-3">
        {activeSidebarTab === 'sessions' && (
          <button type="button" onClick={() => void newSession()} className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-wg-border-default bg-wg-bg-surface px-2.5 py-2 text-xs font-medium text-wg-text-secondary transition-colors hover:border-wg-border-strong hover:text-wg-text-primary">
            <Plus size={13} /> New Session
          </button>
        )}
        {searchEnabled ? (
          <div className="flex h-9 items-center gap-2 rounded-md border border-wg-border-default bg-wg-bg-surface px-2.5 text-xs text-wg-text-muted focus-within:border-wg-honey/50 focus-within:ring-1 focus-within:ring-wg-honey/20 transition-all">
            <Search size={14} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && query) {
                  event.preventDefault();
                  setQuery('');
                }
              }}
              aria-label={activeSidebarTab === 'sessions' ? 'Search sessions' : activeSidebarTab === 'changes' ? 'Search changes' : activeSidebarTab === 'artifacts' ? 'Search outputs' : 'Search files'}
              placeholder={activeSidebarTab === 'sessions' ? 'Search sessions' : activeSidebarTab === 'changes' ? 'Search changes' : activeSidebarTab === 'artifacts' ? 'Search outputs' : 'Search files'}
              className="h-full min-w-0 flex-1 bg-transparent text-wg-text-primary outline-none placeholder:text-wg-text-faint"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear search" title="Clear search" className="-mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded text-wg-text-faint transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary">
                <X size={12} />
              </button>
            )}
          </div>
        ) : (
          <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-2 text-xs leading-relaxed text-wg-text-muted">
            {activeActivity?.label ?? 'Activity'} is part of the Workbench rail. Detailed records stay in the Inspector when needed.
          </div>
        )}
      </div>

      <div ref={sidebarContentRef} className="flex-1 overflow-y-auto py-2 text-[13px] text-wg-text-secondary custom-scrollbar">
        {activeSidebarTab === 'sessions' && (
          <div className="outline-none" tabIndex={-1}>
            {visibleSessions.length === 0 ? (
              <div className="px-5 py-6 text-sm text-wg-text-muted">{normalizedQuery ? 'No sessions match your search.' : 'No sessions yet. Create a session and start typing.'}</div>
            ) : (
              <div className="p-2">
                {sessionGroups.map(({ group, sessions: groupedSessions }) => (
                  <section key={group} aria-labelledby={`session-group-${group}`} data-session-group={group} className="pb-2 last:pb-0">
                    <div id={`session-group-${group}`} className="sticky top-0 z-10 flex items-center justify-between bg-wg-bg-app/95 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-wg-text-faint backdrop-blur-sm">
                      <span>{group === 'attention' ? 'Needs attention' : sessionTimeGroupLabel(group)}</span>
                      <span className="font-mono font-normal tracking-normal">{groupedSessions.length}</span>
                    </div>
                    <div className="space-y-0.5">
                      {groupedSessions.map((session) => {
                        const attentionKind = sessionAttentionKinds.get(session.id);
                        const attentionLabel = sessionAttentionLabel(session, attentionKind);
                        const attentionDetail = sessionAttentionDetail(attentionKind);
                        return (
                        <div key={session.id} className={cn('group flex w-full items-start justify-between gap-1 rounded-md px-2 py-1 transition-colors hover:bg-wg-bg-surface focus-within:bg-wg-bg-surface', selectedSessionId === session.id && 'bg-wg-bg-surface')} style={{ contentVisibility: 'auto', containIntrinsicSize: '52px' }}>
                          <button type="button" aria-label={attentionLabel ? `${session.title}, ${attentionDetail}, ${sessionStatusLabel(session)}` : undefined} aria-current={selectedSessionId === session.id ? 'page' : undefined} data-session-id={session.id} data-session-status-label={sessionStatusLabel(session)} data-session-attention-kind={attentionKind ?? (attentionLabel ? 'approval' : undefined)} onClick={() => openSession(session)} className="min-w-0 flex-1 rounded px-1 py-1 text-left" title={session.title}>
                            <span className="flex min-w-0 items-center gap-2">
                              <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', sessionStatusDotClass(session))} />
                              <span className={cn('truncate text-[13px]', selectedSessionId === session.id ? 'font-medium text-wg-text-primary' : 'text-wg-text-secondary group-hover:text-wg-text-primary')}>{session.title}</span>
                              {attentionLabel && <span data-session-attention-label className={cn('shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide', attentionKind === 'failed' || attentionKind === 'timed_out' ? 'border-wg-danger/40 bg-wg-danger/10 text-wg-danger' : 'border-wg-honey/40 bg-wg-honey/10 text-wg-honey')}>{attentionLabel}</span>}
                            </span>
                            <span className="mt-1 block truncate pl-3.5 text-[11px] text-wg-text-muted">
                              {sessionStatusLabel(session)} · {session.lastMessagePreview || relativeSessionTime(session.updatedAt)}
                            </span>
                          </button>
                          <button
                            type="button"
                            data-session-actions-trigger={session.id}
                            aria-label={`Actions for ${session.title}`}
                            aria-haspopup="menu"
                            aria-expanded={sessionActionsMenu?.sessionId === session.id}
                            title="Session actions"
                            onClick={(event) => toggleSessionActions(event, session)}
                            className={cn(
                              'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded text-wg-text-faint opacity-0 transition-[color,background-color,opacity] hover:bg-wg-bg-elevated hover:text-wg-text-primary focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-wg-honey group-hover:opacity-100 group-focus-within:opacity-100',
                              selectedSessionId === session.id && 'opacity-60',
                              sessionActionsMenu?.sessionId === session.id && 'bg-wg-bg-elevated text-wg-text-primary opacity-100',
                            )}
                          >
                            <Ellipsis size={15} />
                          </button>
                        </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        )}

        {activeSidebarTab === 'files' && (
          <div>
            {projectFiles.status === 'loading' && <div className="mx-3 rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">Loading project files...</div>}
            {projectFiles.status === 'empty' && <div className="mx-3 rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">{projectFiles.message ?? 'This governed workspace has no visible files.'}</div>}
            {projectFiles.status === 'unavailable' && <div className="mx-3 rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">{projectFiles.message}</div>}
            {projectFiles.status === 'denied' && (
              <div role="status" className="mx-3 rounded border border-wg-border-default bg-wg-bg-surface p-3 text-xs text-wg-text-muted">
                <div className="font-medium text-wg-text-primary">File access denied</div>
                <div className="mt-1 break-words leading-relaxed">{projectFiles.message ?? 'File listing is not available for the current session scope.'}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={retryProjectFiles} className="rounded border border-wg-border-default px-2 py-1 font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary">Retry files</button>
                  <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-2 py-1 text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary">Diagnostics</button>
                </div>
              </div>
            )}
            {projectFiles.status === 'error' && (
              <div role="alert" className="mx-3 rounded border border-wg-danger/30 bg-wg-danger/10 p-3 text-xs text-wg-danger">
                <div className="font-medium">Could not load project files</div>
                <div className="mt-1 break-words leading-relaxed">{projectFiles.message ?? 'The governed file list request failed.'}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={retryProjectFiles} className="rounded border border-wg-danger/40 bg-wg-danger/5 px-2 py-1 font-medium transition-colors hover:bg-wg-danger/20">Retry files</button>
                  <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-2 py-1 text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary">Diagnostics</button>
                </div>
              </div>
            )}
            {projectFiles.status === 'ready' && projectFiles.message && <div className="mx-3 mb-2 rounded border border-wg-border-subtle bg-wg-bg-surface p-2 text-[11px] text-wg-text-muted">{projectFiles.message}</div>}
            {(projectFiles.status === 'ready' || projectFiles.status === 'fixture') && visibleFiles.map((file) => {
              const change = projectChanges.changes.find((item) => item.path === file.path);
              const status = file.status ?? (change ? 'M' : undefined);
              const selected = selectedObject.type === 'file' && selectedObject.path === file.path;
              const expanded = file.kind === 'directory' && !collapsedDirectories.has(file.path);
              return (
                <button key={file.id} type="button" onClick={() => file.kind === 'directory' ? toggleDirectory(file.path) : selectFile(file.path, Boolean(change))} aria-label={`${file.kind === 'directory' ? 'Folder' : 'File'} ${file.path}`} aria-expanded={file.kind === 'directory' ? expanded : undefined} aria-current={selected ? 'true' : undefined} className={cn('group flex w-full cursor-pointer items-center gap-2 border-l-2 border-transparent px-3 py-1 text-left transition-colors', status === 'M' ? 'text-wg-honey hover:bg-wg-honey/10' : 'hover:bg-wg-bg-surface hover:text-wg-text-primary', file.kind === 'directory' && 'font-medium text-wg-text-primary', selected && 'border-l-wg-honey bg-wg-bg-surface text-wg-text-primary')} style={{ paddingLeft: `${10 + file.depth * 16}px` }}>
                  {file.kind === 'directory' ? (expanded ? <ChevronDown size={14} className="text-wg-text-faint" /> : <ChevronRight size={14} className="text-wg-text-faint" />) : <FileText size={14} className={selected ? 'text-wg-honey' : 'text-wg-text-faint'} />}
                  <span className="truncate">{file.label}</span>
                  {status && <span className="ml-auto rounded-full bg-wg-honey/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-wg-honey">{status}</span>}
                </button>
              );
            })}
            {(projectFiles.status === 'ready' || projectFiles.status === 'fixture') && normalizedQuery && visibleFiles.length === 0 && (
              <div className="mx-3 rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">
                No project files match "{query.trim()}".
              </div>
            )}
          </div>
        )}

        {activeSidebarTab === 'changes' && (
          <div className="space-y-1 px-2">
            <div className="mb-2 flex items-center justify-between gap-2 px-1 text-[10px] text-wg-text-faint">
              <span>{visibleChanges.length === changeCounts.all ? `${changeCounts.all} changes` : `${visibleChanges.length} of ${changeCounts.all}`}</span>
              <div className="flex rounded border border-wg-border-subtle bg-wg-bg-surface p-0.5" role="group" aria-label="Filter changes">
                {([['all', 'All'], ['review', 'Review'], ['files', 'Files']] as const).map(([filter, label]) => (
                  <button key={filter} type="button" aria-pressed={changeFilter === filter} onClick={() => setChangeFilter(filter)} className={cn('rounded px-1.5 py-0.5 text-[9px] transition-colors', changeFilter === filter ? 'bg-wg-bg-elevated text-wg-text-primary' : 'text-wg-text-faint hover:text-wg-text-secondary')}>{label} {changeCounts[filter]}</button>
                ))}
              </div>
            </div>
            {visibleChanges.map((change) => (
              <ChangeRow key={change.id} change={change} selected={selectedObject.type === 'file' && selectedObject.path === change.path} virtualize={!normalizedQuery} onSelect={selectChange} />
            ))}
            {visibleChanges.length === 0 && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">{projectChanges.changes.length === 0 ? 'No changes reported yet. Proposed edits will appear here for review.' : 'No changes match this filter and search.'}</div>}
          </div>
        )}

        {activeSidebarTab === 'artifacts' && (
          <Suspense fallback={<div role="status" className="p-3 text-xs text-wg-text-muted">Loading outputs...</div>}>
            <ProjectOutputsPane projectId={projectId} query={query} refreshRevision={outputsRefreshRevision} />
          </Suspense>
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
                <button key={record.tab} type="button" onClick={() => { setActiveInspectorTab(record.tab); setInspectorCollapsed(false); }} className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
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
      {sessionActionsMenu && (() => {
        const session = sessions.find((item) => item.id === sessionActionsMenu.sessionId);
        if (!session) return null;
        return createPortal(
          <div
            ref={sessionActionsMenuRef}
            role="menu"
            aria-label={`Actions for ${session.title}`}
            data-session-actions-menu={session.id}
            onKeyDown={moveSessionActionsFocus}
            className="fixed z-[80] w-44 rounded-md border border-wg-border-default bg-wg-bg-panel p-1 shadow-xl shadow-black/30"
            style={{ left: sessionActionsMenu.left, top: sessionActionsMenu.top }}
          >
            <button type="button" role="menuitem" onClick={() => chooseSessionAction('rename', session)} className="flex h-8 w-full items-center gap-2 rounded px-2 text-left text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary focus-visible:bg-wg-bg-surface focus-visible:text-wg-text-primary focus-visible:outline-none">
              <Pencil size={13} className="text-wg-text-faint" />
              Rename session
            </button>
            <button type="button" role="menuitem" onClick={() => chooseSessionAction('archive', session)} className="flex h-8 w-full items-center gap-2 rounded px-2 text-left text-xs text-wg-text-secondary transition-colors hover:bg-wg-danger/10 hover:text-wg-danger focus-visible:bg-wg-danger/10 focus-visible:text-wg-danger focus-visible:outline-none">
              <Archive size={13} className="text-wg-text-faint" />
              Archive session
            </button>
          </div>,
          document.body,
        );
      })()}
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
