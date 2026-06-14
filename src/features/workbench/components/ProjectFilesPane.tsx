import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FileText, GitPullRequest, Plus, RefreshCcw, Search } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { useUIStore, type SidebarTab } from '@/app/state/ui-store';
import { cn } from '@/shared/lib/cn';
import { useWaggleRuntimeStore, type RuntimeSession } from '@/shared/waggle/runtime-store';

const sidebarTabs: Array<{ id: SidebarTab; label: string }> = [
  { id: 'sessions', label: 'Sessions' },
  { id: 'files', label: 'Files' },
  { id: 'changes', label: 'Changes' },
];

const sessionStatusLabel = (session: RuntimeSession) => {
  if (session.pendingActions > 0 || session.status === 'waiting_approval') return `${session.pendingActions || 1} action required`;
  if (session.status === 'running') return 'Working';
  if (session.status === 'failed') return 'Failed';
  if (session.status === 'done') return 'Done';
  if (session.status === 'cancelled') return 'Stopped';
  return 'Ready';
};

const sessionDotClass = (session: RuntimeSession) => {
  if (session.pendingActions > 0 || session.status === 'waiting_approval') return 'bg-wg-honey';
  if (session.status === 'failed') return 'bg-wg-danger';
  if (session.status === 'running') return 'bg-wg-success animate-pulse';
  return 'bg-wg-text-faint';
};

export function ProjectFilesPane() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const sidebarCollapsed = useUIStore((state) => state.sidebarCollapsed);
  const activeSidebarTab = useUIStore((state) => state.activeSidebarTab);
  const setActiveSidebarTab = useUIStore((state) => state.setActiveSidebarTab);
  const selectedSessionId = useUIStore((state) => state.selectedSessionId);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setActiveInspectorTab = useUIStore((state) => state.setActiveInspectorTab);
  const server = useWaggleRuntimeStore((state) => state.server);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const projectFiles = useWaggleRuntimeStore((state) => state.projectFiles);
  const projectChanges = useWaggleRuntimeStore((state) => state.projectChanges);
  const createProjectSession = useWaggleRuntimeStore((state) => state.createProjectSession);
  const updateProjectSessionTitle = useWaggleRuntimeStore((state) => state.updateProjectSessionTitle);
  const closeProjectSession = useWaggleRuntimeStore((state) => state.closeProjectSession);
  const refreshProjectSessions = useWaggleRuntimeStore((state) => state.refreshProjectSessions);
  const refreshProjectFiles = useWaggleRuntimeStore((state) => state.refreshProjectFiles);
  const refreshProjectChanges = useWaggleRuntimeStore((state) => state.refreshProjectChanges);
  const [query, setQuery] = useState('');
  const [sessionError, setSessionError] = useState<string | null>(null);
  const project = projects.find((item) => item.id === projectId);

  useEffect(() => {
    void refreshProjectSessions(projectId);
    void refreshProjectFiles(projectId, selectedRunId);
    void refreshProjectChanges(projectId, selectedRunId);
  }, [projectId, refreshProjectChanges, refreshProjectFiles, refreshProjectSessions, selectedRunId, server.mode]);

  const normalizedQuery = query.trim().toLowerCase();
  const changedPaths = useMemo(() => new Set(projectChanges.changes.map((change) => change.path)), [projectChanges.changes]);
  const visibleSessions = sessions.filter((session) => !normalizedQuery || session.title.toLowerCase().includes(normalizedQuery) || session.lastMessagePreview?.toLowerCase().includes(normalizedQuery));
  const visibleFiles = projectFiles.nodes.filter((file) => !normalizedQuery || file.path.toLowerCase().includes(normalizedQuery) || file.label.toLowerCase().includes(normalizedQuery));
  const visibleChanges = projectChanges.changes.filter((change) => !normalizedQuery || change.path.toLowerCase().includes(normalizedQuery) || change.summary.toLowerCase().includes(normalizedQuery));

  const refresh = () => {
    void refreshProjectSessions(projectId);
    void refreshProjectFiles(projectId, selectedRunId);
    void refreshProjectChanges(projectId, selectedRunId);
  };

  const openSession = (session: RuntimeSession) => {
    if (!projectId) return;
    if (session.runId) {
      navigate(`/workbench/${projectId}/session/${session.id}/run/${session.runId}`);
      return;
    }
    setSelectedObject({ type: 'session', projectId, sessionId: session.id });
    navigate(`/workbench/${projectId}/session/${session.id}`);
  };

  const newSession = async () => {
    if (!projectId) return;
    setSessionError(null);
    try {
      const sessionId = await createProjectSession(projectId, { title: 'Untitled Session' });
      setSelectedObject({ type: 'session', projectId, sessionId });
      setActiveSidebarTab('sessions');
      navigate(`/workbench/${projectId}/session/${sessionId}`);
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Unable to create session.');
    }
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
      await closeProjectSession(projectId, session.id);
      setSelectedObject({ type: 'project', projectId });
      navigate(`/workbench/${projectId}`);
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Unable to archive session.');
    }
  };

  const selectFile = (path: string, hasChange: boolean) => {
    if (!projectId) return;
    setSelectedObject({ type: 'file', projectId, path });
    setActiveInspectorTab(hasChange ? 'diff' : 'file');
  };

  const selectChange = (path: string) => {
    if (!projectId) return;
    setActiveSidebarTab('changes');
    setSelectedObject({ type: 'file', projectId, path });
    setActiveInspectorTab('diff');
  };

  if (sidebarCollapsed) return null;

  return (
    <aside className="flex w-[300px] flex-shrink-0 flex-col border-r border-wg-border-subtle bg-wg-bg-app">
      <div className="border-b border-wg-border-subtle px-3 py-3">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-wg-text-faint">Project</div>
            <div className="truncate text-sm font-medium text-wg-text-primary">{project?.name ?? 'Workbench'}</div>
          </div>
          <button type="button" onClick={refresh} title="Refresh workbench" className="rounded-md p-1.5 text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
            <RefreshCcw size={13} />
          </button>
        </div>
        <div className="grid grid-cols-3 rounded-lg border border-wg-border-subtle bg-wg-bg-panel p-1 text-xs">
          {sidebarTabs.map((tab) => (
            <button key={tab.id} type="button" onClick={() => setActiveSidebarTab(tab.id)} className={cn('rounded-md px-2 py-1.5 font-medium transition-colors', activeSidebarTab === tab.id ? 'bg-wg-bg-surface text-wg-text-primary shadow-sm' : 'text-wg-text-muted hover:text-wg-text-secondary')}>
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
        <label className="flex items-center gap-2 rounded-md border border-wg-border-default bg-wg-bg-surface px-2.5 py-1.5 text-xs text-wg-text-muted focus-within:border-wg-honey/50 focus-within:ring-1 focus-within:ring-wg-honey/20 transition-all">
          <Search size={14} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={activeSidebarTab === 'sessions' ? 'Search sessions' : activeSidebarTab === 'changes' ? 'Search changes' : 'Search files'} className="min-w-0 flex-1 bg-transparent text-wg-text-primary outline-none placeholder:text-wg-text-faint" />
        </label>
        {sessionError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 px-2 py-1.5 text-xs text-wg-honey">{sessionError}</div>}
      </div>

      <div className="flex-1 overflow-y-auto py-2 text-[13px] text-wg-text-secondary custom-scrollbar">
        {activeSidebarTab === 'sessions' && (
          <div className="space-y-1 px-2">
            {visibleSessions.map((session) => (
              <button key={session.id} type="button" onClick={() => openSession(session)} className={cn('group flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-wg-bg-surface', selectedSessionId === session.id && 'bg-wg-bg-surface text-wg-text-primary')}>
                <span className={cn('mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full', sessionDotClass(session))} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{session.title}</span>
                  <span className="mt-0.5 block truncate text-xs text-wg-text-muted">{sessionStatusLabel(session)} · {session.updatedAt}</span>
                  {session.lastMessagePreview && <span className="mt-0.5 block truncate text-xs text-wg-text-faint">{session.lastMessagePreview}</span>}
                </span>
                <span className="flex flex-shrink-0 gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                  <span onClick={(event) => { event.stopPropagation(); void renameSession(session); }} className="rounded border border-transparent px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-wg-text-faint hover:border-wg-border-default hover:text-wg-text-secondary">Rename</span>
                  <span onClick={(event) => { event.stopPropagation(); void archiveSession(session); }} className="rounded border border-transparent px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-wg-text-faint hover:border-wg-honey/40 hover:text-wg-honey">Archive</span>
                </span>
              </button>
            ))}
            {visibleSessions.length === 0 && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">No sessions yet. Create a session and start typing.</div>}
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
      </div>
    </aside>
  );
}
