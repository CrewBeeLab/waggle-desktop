import { useEffect, useState } from 'react';
import { Activity, ChevronDown, ChevronRight, Code2, Hexagon, Plus, Search, Settings, ShieldQuestion } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { ModelSelectorPopover } from '@/features/models/components/ModelProviderControls';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function TopCommandBar() {
  const navigate = useNavigate();
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setPendingActionsOpen = useUIStore((state) => state.setPendingActionsOpen);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const developerMode = useUIStore((state) => state.developerMode);
  const toggleDeveloperMode = useUIStore((state) => state.toggleDeveloperMode);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const server = useWaggleRuntimeStore((state) => state.server);
  const pendingActions = useWaggleRuntimeStore((state) => state.pendingActions);
  const refreshProjectSessions = useWaggleRuntimeStore((state) => state.refreshProjectSessions);
  const createProjectSession = useWaggleRuntimeStore((state) => state.createProjectSession);
  const closeProjectSession = useWaggleRuntimeStore((state) => state.closeProjectSession);
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const selectedProject = projects.find((project) => project.id === selectedProjectId);
  const activeSession = selectedRunId ? sessions.find((session) => session.runId === selectedRunId) : sessions[0];
  const sessionLabel = activeSession?.title ?? (selectedRunId ? `Task ${selectedRunId}` : 'Session');

  useEffect(() => {
    if (selectedProjectId) {
      void refreshProjectSessions(selectedProjectId);
    }
  }, [refreshProjectSessions, selectedProjectId, server.mode]);

  const openSession = (sessionId: string, runId?: string) => {
    if (!selectedProjectId) return;
    setSessionMenuOpen(false);
    if (runId) {
      navigate(`/workbench/${selectedProjectId}/session/${sessionId}/run/${runId}`);
      return;
    }
    setSelectedObject({ type: 'session', projectId: selectedProjectId, sessionId });
    navigate(`/workbench/${selectedProjectId}`);
  };

  const newSession = async () => {
    if (!selectedProjectId) return;
    setSessionError(null);
    setSessionMenuOpen(false);
    try {
      const sessionId = await createProjectSession(selectedProjectId, { title: 'New Waggle task' });
      setSelectedObject({ type: 'session', projectId: selectedProjectId, sessionId });
      navigate(`/workbench/${selectedProjectId}`);
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Unable to create session.');
      setSelectedObject({ type: 'project', projectId: selectedProjectId });
      navigate(`/workbench/${selectedProjectId}`);
    }
  };

  const closeSession = async (sessionId: string) => {
    if (!selectedProjectId) return;
    setSessionError(null);
    try {
      await closeProjectSession(selectedProjectId, sessionId);
      setSelectedObject({ type: 'project', projectId: selectedProjectId });
      navigate(`/workbench/${selectedProjectId}`);
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Unable to close session.');
      setSessionMenuOpen(true);
    }
  };

  return (
    <div className="drag-region flex h-11 flex-shrink-0 select-none items-center justify-between border-b border-wg-border-subtle bg-wg-bg-app px-4 backdrop-blur-md">
      <div className="flex min-w-0 items-center gap-3 text-sm">
        <Link to="/start" className="flex items-center gap-2 text-wg-text-primary transition-opacity hover:opacity-80" title="Open start window">
          <span className="flex h-5 w-5 items-center justify-center rounded-[5px] bg-gradient-to-b from-wg-bg-surface to-wg-bg-panel border border-wg-border-subtle shadow-sm">
            <Hexagon size={12} className="text-wg-honey" />
          </span>
          <span className="font-semibold tracking-tight text-[13px]">Waggle</span>
        </Link>

        {selectedProject ? (
          <>
            <ChevronRight size={14} className="text-wg-text-faint" />
            <Link to="/start" className="flex min-w-0 items-center gap-1.5 rounded-md border border-transparent px-2 py-1 transition-colors hover:bg-wg-bg-surface">
              <span className="truncate font-medium text-[13px] text-wg-text-secondary">{selectedProject.name}</span>
            </Link>
            <ChevronRight size={14} className="text-wg-text-faint" />
            <div className="relative">
              <button type="button" onClick={() => setSessionMenuOpen((open) => !open)} className="flex max-w-[220px] items-center gap-1.5 rounded border border-transparent px-1.5 py-1 text-wg-text-primary transition-colors hover:border-wg-border-subtle hover:bg-wg-bg-surface" title="Switch session">
                <span className="truncate">{sessionLabel}</span>
                <ChevronDown size={12} className="text-wg-text-faint" />
              </button>
              {sessionMenuOpen && (
                <div className="absolute left-0 top-full z-50 mt-2 w-72 rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-2 shadow-2xl shadow-black/30">
                  <button type="button" onClick={() => void newSession()} disabled={!selectedProjectId} className="mb-2 flex w-full items-center gap-2 rounded border border-dashed border-wg-border-default px-2 py-1.5 text-left text-xs text-wg-text-secondary transition-colors hover:border-wg-border-strong hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">
                    <Plus size={13} /> New task with default agent
                  </button>
                  {sessionError && <div className="mb-2 rounded border border-wg-honey/30 bg-wg-honey/10 px-2 py-1.5 text-xs text-wg-honey">{sessionError}</div>}
                  <div className="max-h-72 overflow-y-auto">
                    {sessions.length === 0 && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-2 text-xs text-wg-text-muted">No sessions yet. Start a task from the composer.</div>}
                    {sessions.map((session) => (
                      <button key={session.id} type="button" onClick={() => openSession(session.id, session.runId)} className="group/session flex w-full items-start gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors hover:bg-wg-bg-surface">
                        <span className={session.status === 'waiting_approval' ? 'mt-1 h-1.5 w-1.5 rounded-full bg-wg-honey' : 'mt-1 h-1.5 w-1.5 rounded-full bg-wg-success'} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-wg-text-primary">{session.title}</span>
                          <span className="block truncate text-wg-text-muted">{session.status} · {session.updatedAt}</span>
                        </span>
                        <span onClick={(event) => { event.stopPropagation(); void closeSession(session.id); }} className="rounded border border-transparent px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-wg-text-faint opacity-0 transition-opacity hover:border-wg-honey/40 hover:text-wg-honey group-hover/session:opacity-100">
                          Close
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {pendingActions.length > 0 && (
              <button type="button" onClick={() => setPendingActionsOpen(true)} className="ml-1 flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-wg-honey transition-colors hover:bg-wg-honey/10">
                <span className="h-1.5 w-1.5 rounded-full bg-wg-honey" />
                {pendingActions.length} pending
              </button>
            )}
          </>
        ) : (
          <span className="text-wg-text-muted">Start Window</span>
        )}
      </div>

      <div className="flex flex-1 items-center justify-center">
        <button type="button" disabled title="Command palette is coming soon" className="flex w-[380px] max-w-full cursor-not-allowed items-center justify-center gap-2 rounded-md border border-wg-border-subtle bg-wg-bg-app/50 px-3 py-1.5 text-xs text-wg-text-muted opacity-70">
          <Search size={13} className="text-wg-text-faint" />
          <span>Search or run command…</span>
          <div className="ml-auto flex gap-1">
            <span className="rounded bg-wg-border-subtle/50 px-1.5 font-mono text-[10px]">Cmd</span>
            <span className="rounded bg-wg-border-subtle/50 px-1.5 font-mono text-[10px]">K</span>
          </div>
        </button>
      </div>

      <div className="flex items-center justify-end gap-2 text-wg-text-muted">
        <ModelSelectorPopover compact />
        <button
          type="button"
          onClick={() => setDiagnosticsOpen(true)}
          className="flex items-center gap-1 rounded px-1.5 py-1 text-xs transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary"
          title="Connection & Runtime"
        >
          <span className={server.status === 'connected' ? 'h-1.5 w-1.5 rounded-full bg-wg-success' : 'h-1.5 w-1.5 rounded-full bg-wg-honey'} />
          <span className="text-[11px] text-wg-text-muted">{server.mode === 'fixture' ? 'Fixture' : server.status}</span>
        </button>
        <button
          type="button"
          onClick={toggleDeveloperMode}
          className={developerMode ? 'flex items-center gap-1 rounded border border-wg-border-default bg-wg-bg-surface px-1.5 py-1 font-mono text-[10px] uppercase tracking-wider text-wg-text-secondary' : 'flex items-center gap-1 rounded px-1.5 py-1 font-mono text-[10px] uppercase tracking-wider text-wg-text-faint transition-colors hover:bg-wg-bg-surface hover:text-wg-text-secondary'}
          title="Developer Mode shows RunPermissionBoundary, trace, evidence, provider debug, and raw events."
        >
          <Code2 size={13} /> Dev
        </button>
        <button type="button" onClick={() => setDiagnosticsOpen(true)} title="Diagnostics" className="rounded p-1 transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
          <Activity size={15} />
        </button>
        <button type="button" onClick={() => setPendingActionsOpen(true)} title="Pending actions" className="relative rounded p-1 transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
          <ShieldQuestion size={15} />
          {pendingActions.length > 0 && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-wg-honey" />}
        </button>
        <Link to="/settings" title="Settings" className="rounded p-1 transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
          <Settings size={15} />
        </Link>
      </div>
    </div>
  );
}
