import { Activity, ChevronDown, ChevronRight, Hexagon, Search, Settings, ShieldQuestion } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { demoSessions } from '@/shared/fixtures/demo-workspace';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function TopBar() {
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const setPendingActionsOpen = useUIStore((state) => state.setPendingActionsOpen);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const server = useWaggleRuntimeStore((state) => state.server);
  const pendingActions = useWaggleRuntimeStore((state) => state.pendingActions);
  const selectedProject = projects.find((project) => project.id === selectedProjectId);
  const activeSession = selectedRunId === 'run_8A9B1' ? demoSessions.find((session) => session.id === 'sess_2') : demoSessions[0];
  const serverLabel = server.url.replace('http://127.0.0.1:', 'Local: ');
  const sessionLabel = selectedRunId && selectedRunId !== 'run_8A9B1' ? `SDK Run ${selectedRunId}` : (activeSession?.title ?? 'Session');

  return (
    <div className="drag-region flex h-12 flex-shrink-0 select-none items-center justify-between border-b border-wg-border-subtle bg-wg-bg-shell px-4">
      <div className="flex min-w-0 items-center gap-3 text-sm">
        <Link to="/start" className="flex items-center gap-2 text-wg-text-primary transition-colors hover:text-wg-honey" title="Open start window">
          <span className="flex h-6 w-6 items-center justify-center rounded border border-wg-honey/20 bg-wg-bg-elevated shadow-softHoney">
            <Hexagon size={15} className="text-wg-honey" />
          </span>
          <span className="font-medium tracking-tight">Waggle</span>
        </Link>

        {selectedProject ? (
          <>
            <ChevronRight size={14} className="text-wg-text-faint" />
            <Link to="/start" className="flex min-w-0 items-center gap-1.5 rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1 transition-colors hover:border-wg-border-default">
              <span className="truncate font-medium text-wg-text-secondary">{selectedProject.name}</span>
              <ChevronDown size={12} className="text-wg-text-faint" />
            </Link>
            <ChevronRight size={14} className="text-wg-text-faint" />
            <span className="truncate text-wg-text-primary">{sessionLabel}</span>
            {pendingActions.length > 0 && (
              <span className="badge-ask ml-1 flex items-center gap-1.5 rounded border-none bg-wg-honey/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-wg-honey" />
                {pendingActions.length} pending
              </span>
            )}
          </>
        ) : (
          <span className="text-wg-text-muted">Start Window</span>
        )}
      </div>

      <div className="flex flex-1 items-center justify-center">
        <div className="flex w-[400px] max-w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-wg-border-subtle bg-wg-bg-surface px-4 py-1.5 text-xs text-wg-text-secondary transition-colors hover:border-wg-border-default">
          <Search size={14} className="text-wg-text-muted" />
          <span>Search projects, runs, or commands...</span>
          <div className="ml-auto flex gap-1">
            <span className="rounded bg-wg-border-subtle/50 px-1.5 font-mono text-[10px]">Cmd</span>
            <span className="rounded bg-wg-border-subtle/50 px-1.5 font-mono text-[10px]">K</span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 text-wg-text-muted">
        <button
          type="button"
          onClick={() => setDiagnosticsOpen(true)}
          className="flex items-center gap-1 rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1 text-xs transition-colors hover:border-wg-border-default hover:text-wg-text-primary"
          title="Connection & Runtime"
        >
          <span className={server.status === 'connected' ? 'h-2 w-2 animate-pulse rounded-full bg-wg-cyan' : 'h-2 w-2 animate-pulse rounded-full bg-wg-honey'} />
          <span className="font-mono text-[10px] text-wg-text-primary">{server.mode === 'fixture' ? 'Fixture' : serverLabel}</span>
        </button>
        <div className="mx-1 h-4 w-px bg-wg-border-subtle" />
        <button type="button" onClick={() => setDiagnosticsOpen(true)} title="Diagnostics" className="transition-colors hover:text-wg-text-primary">
          <Activity size={16} />
        </button>
        <button type="button" onClick={() => setPendingActionsOpen(true)} title="Pending actions" className="relative transition-colors hover:text-wg-text-primary">
          <ShieldQuestion size={16} />
          {pendingActions.length > 0 && <span className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-wg-honey" />}
        </button>
        <Link to="/settings" title="Settings" className="transition-colors hover:text-wg-text-primary">
          <Settings size={16} />
        </Link>
      </div>
    </div>
  );
}
