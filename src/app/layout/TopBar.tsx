import { Activity, ChevronDown, ChevronRight, Code2, Hexagon, Search, Settings, ShieldQuestion } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { demoSessions } from '@/shared/fixtures/demo-workspace';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function TopBar() {
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const setPendingActionsOpen = useUIStore((state) => state.setPendingActionsOpen);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const developerMode = useUIStore((state) => state.developerMode);
  const toggleDeveloperMode = useUIStore((state) => state.toggleDeveloperMode);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const server = useWaggleRuntimeStore((state) => state.server);
  const pendingActions = useWaggleRuntimeStore((state) => state.pendingActions);
  const selectedProject = projects.find((project) => project.id === selectedProjectId);
  const activeSession = selectedRunId === 'run_8A9B1' ? demoSessions.find((session) => session.id === 'sess_2') : demoSessions[0];
  const sessionLabel = selectedRunId && selectedRunId !== 'run_8A9B1' ? `SDK Run ${selectedRunId}` : (activeSession?.title ?? 'Session');

  return (
    <div className="drag-region flex h-11 flex-shrink-0 select-none items-center justify-between border-b border-wg-border-subtle bg-wg-bg-shell px-3">
      <div className="flex min-w-0 items-center gap-2.5 text-sm">
        <Link to="/start" className="flex items-center gap-2 text-wg-text-secondary transition-colors hover:text-wg-text-primary" title="Open start window">
          <span className="flex h-5 w-5 items-center justify-center rounded border border-wg-border-default bg-wg-bg-surface">
            <Hexagon size={13} className="text-wg-text-muted" />
          </span>
          <span className="font-medium tracking-tight">Waggle</span>
        </Link>

        {selectedProject ? (
          <>
            <ChevronRight size={14} className="text-wg-text-faint" />
            <Link to="/start" className="flex min-w-0 items-center gap-1.5 rounded border border-transparent px-1.5 py-1 transition-colors hover:border-wg-border-subtle hover:bg-wg-bg-surface">
              <span className="truncate font-medium text-wg-text-secondary">{selectedProject.name}</span>
              <ChevronDown size={12} className="text-wg-text-faint" />
            </Link>
            <ChevronRight size={14} className="text-wg-text-faint" />
            <span className="truncate text-wg-text-primary">{sessionLabel}</span>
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
        <div className="flex w-[380px] max-w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-wg-border-subtle bg-wg-bg-app/50 px-3 py-1.5 text-xs text-wg-text-muted transition-colors hover:border-wg-border-default">
          <Search size={13} className="text-wg-text-faint" />
          <span>Search or run command...</span>
          <div className="ml-auto flex gap-1">
            <span className="rounded bg-wg-border-subtle/50 px-1.5 font-mono text-[10px]">Cmd</span>
            <span className="rounded bg-wg-border-subtle/50 px-1.5 font-mono text-[10px]">K</span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 text-wg-text-muted">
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
