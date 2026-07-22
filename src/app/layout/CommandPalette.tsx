import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Activity, Code2, Download, Files, GitPullRequest, Hexagon, MessageSquare, PanelLeft, PanelRight, Plus, Search, Settings, Wrench, type LucideIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUIStore, type SidebarTab } from '@/app/state/ui-store';
import { cn } from '@/shared/lib/cn';
import { useModalFocus } from '@/shared/hooks/use-modal-focus';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

type CommandGroup = 'Project' | 'View' | 'Application';

interface PaletteCommand {
  id: string;
  label: string;
  detail?: string;
  group: CommandGroup;
  icon: LucideIcon;
  keywords: string;
  run: () => void;
}

const activityCommands: Array<{ tab: SidebarTab; label: string; icon: LucideIcon; keywords: string }> = [
  { tab: 'sessions', label: 'Show Sessions', icon: MessageSquare, keywords: 'conversation history threads' },
  { tab: 'files', label: 'Show Files', icon: Files, keywords: 'project explorer tree' },
  { tab: 'changes', label: 'Show Changes', icon: GitPullRequest, keywords: 'diff modified review' },
  { tab: 'artifacts', label: 'Show Outputs', icon: Download, keywords: 'artifacts results' },
  { tab: 'doctor', label: 'Open Doctor', icon: Activity, keywords: 'health runtime diagnostics' },
];

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const restoreFocusOnCloseRef = useRef(true);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const sidebarCollapsed = useUIStore((state) => state.sidebarCollapsed);
  const activeSidebarTab = useUIStore((state) => state.activeSidebarTab);
  const inspectorCollapsed = useUIStore((state) => state.inspectorCollapsed);
  const developerMode = useUIStore((state) => state.developerMode);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setActiveSidebarTab = useUIStore((state) => state.setActiveSidebarTab);
  const setInspectorCollapsed = useUIStore((state) => state.setInspectorCollapsed);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const setConnectControlPlaneOpen = useUIStore((state) => state.setConnectControlPlaneOpen);
  const toggleSidebar = useUIStore((state) => state.toggleSidebar);
  const toggleInspector = useUIStore((state) => state.toggleInspector);
  const toggleDeveloperMode = useUIStore((state) => state.toggleDeveloperMode);
  const server = useWaggleRuntimeStore((state) => state.server);

  const close = useCallback(() => onOpenChange(false), [onOpenChange]);
  const { containerRef: dialogRef, onKeyDown: onDialogKeyDown } = useModalFocus<HTMLDivElement>({
    open,
    onClose: close,
    initialFocusRef: inputRef,
    restoreFocusOnCloseRef,
  });
  const commands = useMemo<PaletteCommand[]>(() => {
    const openActivity = (tab: SidebarTab) => {
      setActiveSidebarTab(tab);
      if (tab !== 'sessions') setInspectorCollapsed(true);
      if (sidebarCollapsed) toggleSidebar();
    };
    const projectCommands: PaletteCommand[] = selectedProjectId ? [
      {
        id: 'project.new-session', label: 'New Session', detail: 'Current Project', group: 'Project', icon: Plus, keywords: 'new task conversation',
        run: () => {
          setSelectedObject({ type: 'project', projectId: selectedProjectId });
          navigate(`/workbench/${selectedProjectId}?draft=1`);
        },
      },
      ...activityCommands.map((command) => ({
        id: `project.${command.tab}`,
        label: command.label,
        detail: 'Activity Rail',
        group: 'Project' as const,
        icon: command.icon,
        keywords: command.keywords,
        run: () => openActivity(command.tab),
      })),
      {
        id: 'project.settings', label: 'Project Settings', detail: 'Current Project', group: 'Project', icon: Wrench, keywords: 'workspace configuration',
        run: () => navigate(`/workbench/${selectedProjectId}/settings`),
      },
    ] : [];

    return [
      ...projectCommands,
      {
        id: 'view.sidebar', label: sidebarCollapsed ? 'Show Sidebar' : 'Hide Sidebar', group: 'View', icon: PanelLeft, keywords: 'toggle project activity rail', run: toggleSidebar,
      },
      ...(selectedProjectId ? [{
        id: 'view.inspector', label: inspectorCollapsed ? 'Show Inspector' : 'Hide Inspector', group: 'View' as const, icon: PanelRight, keywords: 'toggle details approval diff', run: () => { if (activeSidebarTab !== 'sessions') setActiveSidebarTab('sessions'); toggleInspector(); },
      }] : []),
      {
        id: 'view.developer', label: developerMode ? 'Disable Developer Mode' : 'Enable Developer Mode', group: 'View', icon: Code2, keywords: 'trace evidence raw governance', run: toggleDeveloperMode,
      },
      {
        id: 'application.start', label: 'Open Start Window', group: 'Application', icon: Hexagon, keywords: 'home projects connection', run: () => navigate('/start'),
      },
      {
        id: 'application.connection', label: server.status === 'connected' ? 'Connection & Runtime' : 'Connect Control Plane', group: 'Application', icon: Activity, keywords: 'server diagnostics health',
        run: () => server.status === 'connected' ? setDiagnosticsOpen(true) : setConnectControlPlaneOpen(true),
      },
      {
        id: 'application.settings', label: 'Open Settings', group: 'Application', icon: Settings, keywords: 'models providers configuration', run: () => navigate('/settings'),
      },
    ];
  }, [activeSidebarTab, developerMode, inspectorCollapsed, navigate, selectedProjectId, server.status, setActiveSidebarTab, setConnectControlPlaneOpen, setDiagnosticsOpen, setInspectorCollapsed, setSelectedObject, sidebarCollapsed, toggleDeveloperMode, toggleInspector, toggleSidebar]);

  const filteredCommands = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return commands;
    return commands.filter((command) => `${command.label} ${command.detail ?? ''} ${command.group} ${command.keywords}`.toLowerCase().includes(normalized));
  }, [commands, query]);

  useEffect(() => {
    if (!open) return;
    restoreFocusOnCloseRef.current = true;
    setQuery('');
    setActiveIndex(0);
  }, [open]);

  useEffect(() => {
    setActiveIndex((current) => Math.min(current, Math.max(0, filteredCommands.length - 1)));
  }, [filteredCommands.length]);

  if (!open) return null;

  const execute = (command: PaletteCommand | undefined) => {
    if (!command) return;
    restoreFocusOnCloseRef.current = false;
    close();
    command.run();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((current) => filteredCommands.length ? (current + 1) % filteredCommands.length : 0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current) => filteredCommands.length ? (current - 1 + filteredCommands.length) % filteredCommands.length : 0);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      execute(filteredCommands[activeIndex]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-start justify-center bg-black/55 px-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Command Palette" tabIndex={-1} onKeyDown={onDialogKeyDown} className="w-full max-w-xl overflow-hidden rounded-lg border border-wg-border-default bg-wg-bg-panel shadow-2xl shadow-black/40">
        <label className="flex items-center gap-3 border-b border-wg-border-subtle px-4 py-3">
          <Search size={17} className="shrink-0 text-wg-text-muted" />
          <input ref={inputRef} value={query} onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }} onKeyDown={onKeyDown} aria-label="Search commands" placeholder="Type a command…" className="min-w-0 flex-1 bg-transparent text-sm text-wg-text-primary outline-none placeholder:text-wg-text-faint" />
          <kbd className="rounded border border-wg-border-subtle bg-wg-bg-surface px-1.5 py-0.5 font-mono text-[10px] text-wg-text-muted">Esc</kbd>
        </label>
        <div role="listbox" aria-label="Commands" className="max-h-[420px] overflow-y-auto p-2 custom-scrollbar">
          {filteredCommands.length === 0 && <div className="px-3 py-8 text-center text-sm text-wg-text-muted">No matching commands</div>}
          {filteredCommands.map((command, index) => {
            const Icon = command.icon;
            const showGroup = index === 0 || filteredCommands[index - 1]?.group !== command.group;
            return (
              <div key={command.id}>
                {showGroup && <div className="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-wg-text-faint first:pt-1">{command.group}</div>}
                <button type="button" role="option" aria-selected={index === activeIndex} onMouseEnter={() => setActiveIndex(index)} onClick={() => execute(command)} className={cn('flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors', index === activeIndex ? 'bg-wg-bg-elevated text-wg-text-primary' : 'text-wg-text-secondary hover:bg-wg-bg-surface hover:text-wg-text-primary')}>
                  <Icon size={15} className={cn('shrink-0', index === activeIndex ? 'text-wg-honey' : 'text-wg-text-muted')} />
                  <span className="min-w-0 flex-1 truncate">{command.label}</span>
                  {command.detail && <span className="shrink-0 text-[11px] text-wg-text-faint">{command.detail}</span>}
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-4 border-t border-wg-border-subtle px-4 py-2 text-[10px] text-wg-text-faint">
          <span><kbd className="font-mono">↑↓</kbd> Navigate</span>
          <span><kbd className="font-mono">Enter</kbd> Run</span>
          <span><kbd className="font-mono">Esc</kbd> Close</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
