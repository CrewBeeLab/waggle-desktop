import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Activity, ChevronDown, ChevronRight, Code2, Hexagon, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Plus, Search, Settings } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { CommandPalette } from '@/app/layout/CommandPalette';
import { sessionAttentionDetail, sessionAttentionLabel, sessionNeedsAttention, sessionStatusDotClass, sessionStatusLabel, type SessionAttentionKind } from '@/features/workbench/session-view-model';
import { focusWithPaintFallback } from '@/shared/lib/focus';
import { compareSessionsByRecentActivity } from '@/shared/waggle/runtime-projections';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function TopCommandBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const selectedSessionId = useUIStore((state) => state.selectedSessionId);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const taskAttentionItems = useUIStore((state) => state.taskAttentionItems);
  const markSessionAttentionRead = useUIStore((state) => state.markSessionAttentionRead);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const setConnectControlPlaneOpen = useUIStore((state) => state.setConnectControlPlaneOpen);
  const developerMode = useUIStore((state) => state.developerMode);
  const toggleDeveloperMode = useUIStore((state) => state.toggleDeveloperMode);
  const sidebarCollapsed = useUIStore((state) => state.sidebarCollapsed);
  const toggleSidebar = useUIStore((state) => state.toggleSidebar);
  const inspectorCollapsed = useUIStore((state) => state.inspectorCollapsed);
  const toggleInspector = useUIStore((state) => state.toggleInspector);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const server = useWaggleRuntimeStore((state) => state.server);
  const refreshProjectSessions = useWaggleRuntimeStore((state) => state.refreshProjectSessions);
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const sessionMenuRef = useRef<HTMLDivElement>(null);
  const sessionMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const selectedProject = projects.find((project) => project.id === selectedProjectId);
  const isSessionDraft = location.pathname.startsWith('/workbench/') && new URLSearchParams(location.search).get('draft') === '1';
  const activeSession = isSessionDraft
    ? undefined
    : selectedSessionId
      ? sessions.find((session) => session.id === selectedSessionId)
      : selectedRunId
        ? sessions.find((session) => session.runId === selectedRunId)
        : sessions[0];
  const sessionLabel = isSessionDraft ? 'New Session' : activeSession?.title ?? 'No session';
  const sessionAttentionKinds = new Map<string, SessionAttentionKind>();
  for (const item of taskAttentionItems) {
    if (item.projectId === selectedProjectId && !sessionAttentionKinds.has(item.sessionId)) sessionAttentionKinds.set(item.sessionId, item.kind);
  }
  const sortedSessions = sessions.slice().sort((left, right) => {
    const leftAttention = sessionNeedsAttention(left, sessionAttentionKinds.get(left.id));
    const rightAttention = sessionNeedsAttention(right, sessionAttentionKinds.get(right.id));
    return Number(rightAttention) - Number(leftAttention) || compareSessionsByRecentActivity(left, right);
  });
  const isWorkbench = location.pathname.startsWith('/workbench/');
  const showTopConnectionStatus = !isWorkbench || server.status !== 'connected';

  useEffect(() => {
    if (selectedProjectId && selectedProject?.origin === 'sdk' && server.mode === 'live' && server.status === 'connected') {
      void refreshProjectSessions(selectedProjectId);
    }
  }, [refreshProjectSessions, selectedProject?.origin, selectedProjectId, server.mode, server.status]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSessionMenuOpen(false);
        setCommandPaletteOpen((open) => !open);
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b' && isWorkbench) {
        event.preventDefault();
        setSessionMenuOpen(false);
        setCommandPaletteOpen(false);
        toggleSidebar();
      } else if (event.key === 'Escape' && commandPaletteOpen) {
        event.preventDefault();
        setCommandPaletteOpen(false);
      } else if (event.key === 'Escape' && sessionMenuOpen) {
        event.preventDefault();
        const trigger = sessionMenuTriggerRef.current;
        setSessionMenuOpen(false);
        focusWithPaintFallback(() => trigger);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandPaletteOpen, isWorkbench, sessionMenuOpen, toggleSidebar]);

  useEffect(() => {
    if (!sessionMenuOpen) return undefined;
    const cancelInitialFocus = focusWithPaintFallback(
      () => sessionMenuRef.current?.querySelector<HTMLButtonElement>('button:not([disabled])'),
    );
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (sessionMenuRef.current?.contains(target) || sessionMenuTriggerRef.current?.contains(target)) return;
      setSessionMenuOpen(false);
    };
    window.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => {
      cancelInitialFocus();
      window.removeEventListener('pointerdown', closeOnOutsidePointer);
    };
  }, [sessionMenuOpen]);

  const openSession = (sessionId: string) => {
    if (!selectedProjectId) return;
    setSessionMenuOpen(false);
    markSessionAttentionRead(sessionId);
    navigate(`/workbench/${selectedProjectId}/session/${sessionId}`);
  };

  const newSession = async () => {
    if (!selectedProjectId) return;
    setSessionMenuOpen(false);
    setSelectedObject({ type: 'project', projectId: selectedProjectId });
    navigate(`/workbench/${selectedProjectId}?draft=1`);
  };

  const moveSessionMenuFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      const trigger = sessionMenuTriggerRef.current;
      setSessionMenuOpen(false);
      focusWithPaintFallback(() => trigger);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = Array.from(sessionMenuRef.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? []);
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

  return (
    <div className="drag-region relative z-40 flex h-11 flex-shrink-0 select-none items-center justify-between border-b border-wg-border-subtle bg-wg-bg-app px-4 backdrop-blur-md">
      <div className="flex min-w-0 items-center gap-3 text-sm">
        <Link to="/start" className="-ml-1 flex h-8 items-center gap-2 rounded-md px-1 text-wg-text-primary transition-colors hover:bg-wg-bg-surface" title="Open start window">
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
              <button ref={sessionMenuTriggerRef} type="button" onClick={() => setSessionMenuOpen((open) => !open)} aria-haspopup="menu" aria-expanded={sessionMenuOpen} className="flex max-w-[220px] items-center gap-1.5 rounded border border-transparent px-1.5 py-1 text-wg-text-primary transition-colors hover:border-wg-border-subtle hover:bg-wg-bg-surface" title="Switch session">
                <span className="truncate">{sessionLabel}</span>
                <ChevronDown size={12} className="text-wg-text-faint" />
              </button>
              {sessionMenuOpen && (
                <div ref={sessionMenuRef} role="menu" aria-label="Sessions" onKeyDown={moveSessionMenuFocus} className="absolute left-0 top-full z-50 mt-2 w-72 rounded-md border border-wg-border-subtle bg-wg-bg-panel p-2 shadow-2xl shadow-black/30">
                  <button type="button" role="menuitem" onClick={() => void newSession()} disabled={!selectedProjectId} className="mb-2 flex w-full items-center gap-2 rounded border border-dashed border-wg-border-default px-2 py-1.5 text-left text-xs text-wg-text-secondary transition-colors hover:border-wg-border-strong hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">
                    <Plus size={13} /> New Session
                  </button>
                  <div className="max-h-72 overflow-y-auto">
                    {sessions.length === 0 && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-2 text-xs text-wg-text-muted">No sessions yet. Start a task from the composer.</div>}
                    {sortedSessions.map((session) => {
                      const attentionKind = sessionAttentionKinds.get(session.id);
                      const attentionLabel = sessionAttentionLabel(session, attentionKind);
                      return (
                      <button key={session.id} type="button" role="menuitem" onClick={() => openSession(session.id)} aria-label={attentionLabel ? `${session.title}, ${sessionAttentionDetail(attentionKind)}, ${sessionStatusLabel(session)}` : undefined} aria-current={activeSession?.id === session.id ? 'page' : undefined} data-session-attention-kind={attentionKind ?? (attentionLabel ? 'approval' : undefined)} className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors hover:bg-wg-bg-surface focus-visible:bg-wg-bg-surface focus-visible:outline-none">
                        <span className={cnSessionDot(sessionStatusDotClass(session))} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-wg-text-primary">{session.title}</span>
                          <span className="mt-0.5 block truncate text-[10px] text-wg-text-muted">{sessionStatusLabel(session)} · {session.lastMessagePreview || 'recent activity'}</span>
                        </span>
                        {attentionLabel && <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${attentionKind === 'failed' || attentionKind === 'timed_out' ? 'border-wg-danger/40 bg-wg-danger/10 text-wg-danger' : 'border-wg-honey/40 bg-wg-honey/10 text-wg-honey'}`}>{attentionLabel}</span>}
                      </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <span className="text-wg-text-muted">Start Window</span>
        )}
      </div>

      <div className="flex min-w-0 flex-1 items-center justify-center">
        <button type="button" onClick={() => { setSessionMenuOpen(false); setCommandPaletteOpen(true); }} title="Open command palette" aria-label="Open command palette" aria-keyshortcuts="Control+K Meta+K" className="flex h-8 w-[380px] max-w-full items-center justify-center gap-2 rounded-md border border-wg-border-subtle bg-wg-bg-app/50 px-3 text-xs text-wg-text-muted transition-colors hover:border-wg-border-default hover:bg-wg-bg-surface hover:text-wg-text-secondary max-[1100px]:w-8 max-[1100px]:gap-0 max-[1100px]:px-0">
          <Search size={13} className="text-wg-text-faint" />
          <span className="max-[1100px]:hidden">Search or run command…</span>
          <div className="ml-auto flex gap-1 max-[1100px]:hidden">
            <span className="rounded bg-wg-border-subtle/50 px-1.5 font-mono text-[10px]">Ctrl</span>
            <span className="rounded bg-wg-border-subtle/50 px-1.5 font-mono text-[10px]">K</span>
          </div>
        </button>
      </div>

      <div className="flex items-center justify-end gap-1.5 text-wg-text-muted">
        {showTopConnectionStatus && (
          <button
            type="button"
            onClick={() => server.status === 'connected' ? setDiagnosticsOpen(true) : setConnectControlPlaneOpen(true)}
            className="flex h-7 items-center gap-1 rounded px-2 text-xs transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary"
            title={server.status === 'connected' ? 'Connection & Runtime' : 'Connect Control Plane'}
          >
            <span className={server.status === 'connected' ? 'h-1.5 w-1.5 rounded-full bg-wg-success' : 'h-1.5 w-1.5 rounded-full bg-wg-honey'} />
            <span className="text-[11px] text-wg-text-muted">{server.status === 'connected' ? 'Connected' : server.status === 'connecting' ? 'Connecting…' : 'Disconnected'}</span>
          </button>
        )}
        <button type="button" onClick={toggleDeveloperMode} title="Developer Mode" aria-label="Developer Mode" aria-pressed={developerMode} className={developerMode ? 'flex h-7 w-7 items-center justify-center rounded border border-wg-border-default bg-wg-bg-surface text-wg-honey' : 'flex h-7 w-7 items-center justify-center rounded border border-transparent text-wg-text-faint transition-colors hover:border-wg-border-subtle hover:bg-wg-bg-surface hover:text-wg-text-primary'}>
          <Code2 size={15} />
        </button>
        <button type="button" onClick={() => setDiagnosticsOpen(true)} title="Diagnostics" aria-label="Diagnostics" className="flex h-7 w-7 items-center justify-center rounded transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
          <Activity size={15} />
        </button>
        {isWorkbench && (
          <>
            <button
              type="button"
              onClick={toggleSidebar}
              title={`${sidebarCollapsed ? 'Show' : 'Hide'} left sidebar (Ctrl+B)`}
              aria-label={sidebarCollapsed ? 'Show left sidebar' : 'Hide left sidebar'}
              aria-keyshortcuts="Control+B Meta+B"
              aria-pressed={!sidebarCollapsed}
              className={!sidebarCollapsed ? 'flex h-7 w-7 items-center justify-center rounded border border-wg-border-default bg-wg-bg-surface text-wg-text-primary' : 'flex h-7 w-7 items-center justify-center rounded border border-transparent text-wg-text-faint transition-colors hover:border-wg-border-subtle hover:bg-wg-bg-surface hover:text-wg-text-primary'}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            </button>
            <button
              type="button"
              onClick={toggleInspector}
              title={inspectorCollapsed ? 'Show Inspector' : 'Hide Inspector'}
              aria-label={inspectorCollapsed ? 'Show Inspector' : 'Hide Inspector'}
              aria-pressed={!inspectorCollapsed}
              className={!inspectorCollapsed ? 'flex h-7 w-7 items-center justify-center rounded border border-wg-border-default bg-wg-bg-surface text-wg-text-primary' : 'flex h-7 w-7 items-center justify-center rounded border border-transparent text-wg-text-faint transition-colors hover:border-wg-border-subtle hover:bg-wg-bg-surface hover:text-wg-text-primary'}
            >
              {inspectorCollapsed ? <PanelRightOpen size={15} /> : <PanelRightClose size={15} />}
            </button>
          </>
        )}
        <Link to="/settings" title="Settings" aria-label="Settings" className="flex h-7 w-7 items-center justify-center rounded transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
          <Settings size={15} />
        </Link>
      </div>
      <CommandPalette open={commandPaletteOpen} onOpenChange={setCommandPaletteOpen} />
    </div>
  );
}

function cnSessionDot(className: string) {
  return `h-1.5 w-1.5 shrink-0 rounded-full ${className}`;
}
