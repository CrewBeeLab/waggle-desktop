import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type TextareaHTMLAttributes } from 'react';
import { Activity, Download, Files, FileText, GitPullRequest, MessageSquare, Plus, Wrench, type LucideIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUIStore, type SidebarTab } from '@/app/state/ui-store';
import { composerMentionQuery, insertComposerFileReference } from '@/features/runs/composer-file-references';
import { cn } from '@/shared/lib/cn';
import { useWaggleRuntimeStore, type RuntimeFileNode } from '@/shared/waggle/runtime-store';

interface ComposerCommand {
  name: string;
  label: string;
  detail: string;
  icon: LucideIcon;
  run: () => void;
}

interface WorkbenchComposerInputProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'onKeyDown' | 'value'> {
  value: string;
  onValueChange: (value: string) => void;
  onSubmit: () => void;
  submitBlocked?: boolean;
  projectId?: string;
}

const slashQuery = (value: string) => {
  const match = value.match(/^\/([^\s/]*)$/);
  return match ? match[1].toLowerCase() : null;
};

export function WorkbenchComposerInput({ value, onValueChange, onSubmit, submitBlocked = false, projectId, className, disabled, ...props }: WorkbenchComposerInputProps) {
  const navigate = useNavigate();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [cursorPosition, setCursorPosition] = useState(value.length);
  const [dismissedMenuKey, setDismissedMenuKey] = useState<string>();
  const sidebarCollapsed = useUIStore((state) => state.sidebarCollapsed);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setActiveSidebarTab = useUIStore((state) => state.setActiveSidebarTab);
  const toggleSidebar = useUIStore((state) => state.toggleSidebar);
  const projectFiles = useWaggleRuntimeStore((state) => state.projectFiles);
  const refreshProjectFiles = useWaggleRuntimeStore((state) => state.refreshProjectFiles);

  const commands = useMemo<ComposerCommand[]>(() => {
    if (!projectId) return [];
    const openActivity = (tab: SidebarTab) => {
      setActiveSidebarTab(tab);
      if (sidebarCollapsed) toggleSidebar();
    };
    return [
      {
        name: 'new', label: 'New Session', detail: 'Start a fresh conversation', icon: Plus,
        run: () => {
          setSelectedObject({ type: 'project', projectId });
          navigate(`/workbench/${projectId}?draft=1`);
        },
      },
      { name: 'sessions', label: 'Show Sessions', detail: 'Browse conversation history', icon: MessageSquare, run: () => openActivity('sessions') },
      { name: 'files', label: 'Show Files', detail: 'Browse known project files', icon: Files, run: () => openActivity('files') },
      { name: 'changes', label: 'Show Changes', detail: 'Review changed files', icon: GitPullRequest, run: () => openActivity('changes') },
      { name: 'outputs', label: 'Show Outputs', detail: 'Browse outputs', icon: Download, run: () => openActivity('artifacts') },
      { name: 'doctor', label: 'Open Doctor', detail: 'Check runtime health', icon: Activity, run: () => openActivity('doctor') },
      { name: 'settings', label: 'Project Settings', detail: 'Configure this Project', icon: Wrench, run: () => navigate(`/workbench/${projectId}/settings`) },
    ];
  }, [navigate, projectId, setActiveSidebarTab, setSelectedObject, sidebarCollapsed, toggleSidebar]);

  const commandQuery = slashQuery(value);
  const commandMatches = useMemo(() => {
    if (commandQuery === null) return [];
    if (!commandQuery) return commands;
    const nameMatches = commands.filter((command) => command.name.startsWith(commandQuery));
    if (nameMatches.length > 0) return nameMatches;
    return commands.filter((command) => `${command.label} ${command.detail}`.toLowerCase().includes(commandQuery));
  }, [commands, commandQuery]);
  const mention = useMemo(() => composerMentionQuery(value, cursorPosition), [cursorPosition, value]);
  const filesForProject = projectFiles.projectId === projectId ? projectFiles.nodes : [];
  const fileMatches = useMemo(() => {
    if (!mention) return [];
    return filesForProject
      .filter((file) => file.kind === 'file' && `${file.path} ${file.label}`.toLowerCase().includes(mention.query))
      .slice(0, 50);
  }, [filesForProject, mention]);
  const currentMenuKey = commandQuery !== null
    ? `command:${value}`
    : mention
      ? `file:${value}:${cursorPosition}`
      : undefined;
  const commandMenuOpen = commandQuery !== null && commandMatches.length > 0 && currentMenuKey !== dismissedMenuKey;
  const fileMenuOpen = commandQuery === null && Boolean(mention && projectId) && currentMenuKey !== dismissedMenuKey;
  const menuOpen = commandMenuOpen || fileMenuOpen;
  const matches = commandMenuOpen ? commandMatches : fileMatches;
  const selectedIndex = Math.min(activeIndex, Math.max(0, matches.length - 1));

  useEffect(() => {
    if (dismissedMenuKey && currentMenuKey !== dismissedMenuKey) {
      setDismissedMenuKey(undefined);
    }
    setActiveIndex(0);
  }, [currentMenuKey, dismissedMenuKey]);

  useEffect(() => {
    if (!mention || !projectId || projectFiles.projectId === projectId || projectFiles.status === 'loading') return;
    void refreshProjectFiles(projectId);
  }, [mention, projectFiles.projectId, projectFiles.status, projectId, refreshProjectFiles]);

  const execute = (command: ComposerCommand | undefined) => {
    if (!command) return;
    onValueChange('');
    setCursorPosition(0);
    setActiveIndex(0);
    command.run();
  };

  const insertFile = (file: RuntimeFileNode | undefined) => {
    if (!file || !mention) return;
    const insertion = insertComposerFileReference(value, mention, file.path);
    onValueChange(insertion.value);
    setCursorPosition(insertion.cursor);
    setActiveIndex(0);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(insertion.cursor, insertion.cursor);
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    if (menuOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      if (matches.length > 0) setActiveIndex((current) => (current + direction + matches.length) % matches.length);
      return;
    }
    if (menuOpen && matches.length > 0 && (event.key === 'Enter' || event.key === 'Tab')) {
      event.preventDefault();
      if (commandMenuOpen) execute(commandMatches[selectedIndex]);
      else insertFile(fileMatches[selectedIndex]);
      return;
    }
    if (menuOpen && event.key === 'Escape') {
      event.preventDefault();
      setDismissedMenuKey(currentMenuKey);
      return;
    }
    if (event.key !== 'Enter' || event.shiftKey) return;
    event.preventDefault();
    if (submitBlocked) return;
    onSubmit();
  };

  return (
    <>
      {menuOpen && (
        <div id="composer-suggestion-menu" role="listbox" aria-label={commandMenuOpen ? 'Composer commands' : 'Project files'} className="absolute bottom-[calc(100%+8px)] left-0 z-40 w-full overflow-hidden rounded-md border border-wg-border-default bg-wg-bg-panel shadow-xl shadow-black/30">
          <div className="flex items-center justify-between border-b border-wg-border-subtle px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-wg-text-faint">
            <span>{commandMenuOpen ? 'Commands' : 'Files'}</span>
            {!commandMenuOpen && <span className="font-normal normal-case text-wg-text-muted">Governed Project view</span>}
          </div>
          <div className="max-h-72 overflow-y-auto p-1.5 custom-scrollbar">
            {commandMenuOpen && commandMatches.map((command, index) => {
              const Icon = command.icon;
              return (
                <button
                  key={command.name}
                  type="button"
                  role="option"
                  aria-selected={index === selectedIndex}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => execute(command)}
                  className={cn('flex w-full items-center gap-3 rounded px-3 py-2 text-left transition-colors', index === selectedIndex ? 'bg-wg-bg-elevated text-wg-text-primary' : 'text-wg-text-secondary hover:bg-wg-bg-surface hover:text-wg-text-primary')}
                >
                  <Icon size={14} className={cn('shrink-0', index === selectedIndex ? 'text-wg-honey' : 'text-wg-text-muted')} />
                  <span className="w-20 shrink-0 font-mono text-[12px] text-wg-text-primary">/{command.name}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-medium">{command.label}</span>
                    <span className="block truncate text-[11px] text-wg-text-faint">{command.detail}</span>
                  </span>
                </button>
              );
            })}
            {fileMenuOpen && fileMatches.map((file, index) => (
              <button
                key={file.id}
                type="button"
                role="option"
                aria-selected={index === selectedIndex}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => insertFile(file)}
                className={cn('flex w-full items-center gap-3 rounded px-3 py-2 text-left transition-colors', index === selectedIndex ? 'bg-wg-bg-elevated text-wg-text-primary' : 'text-wg-text-secondary hover:bg-wg-bg-surface hover:text-wg-text-primary')}
              >
                <FileText size={14} className={cn('shrink-0', index === selectedIndex ? 'text-wg-honey' : 'text-wg-text-muted')} />
                <span className="min-w-0 flex-1 truncate font-mono text-[12px]">{file.path}</span>
              </button>
            ))}
            {fileMenuOpen && projectFiles.status === 'loading' && (
              <div className="px-3 py-4 text-center text-xs text-wg-text-muted">Loading governed Project files...</div>
            )}
            {fileMenuOpen && projectFiles.status !== 'loading' && fileMatches.length === 0 && (
              <div className="px-3 py-4 text-center text-xs leading-relaxed text-wg-text-muted">
                {projectFiles.message ?? (mention?.query ? 'No governed files match this reference.' : 'No governed files are available for this Project.')}
              </div>
            )}
          </div>
          <div className="flex gap-3 border-t border-wg-border-subtle px-3 py-1.5 text-[10px] text-wg-text-faint">
            <span>Up/Down navigate</span><span>Enter select</span><span>Esc close</span>
          </div>
        </div>
      )}
      <textarea
        {...props}
        ref={textareaRef}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          setDismissedMenuKey(undefined);
          setActiveIndex(0);
          setCursorPosition(event.target.selectionStart);
          onValueChange(event.target.value);
        }}
        onSelect={(event) => setCursorPosition(event.currentTarget.selectionStart)}
        onKeyDown={handleKeyDown}
        aria-autocomplete="list"
        aria-controls={menuOpen ? 'composer-suggestion-menu' : undefined}
        aria-expanded={menuOpen}
        className={className}
      />
    </>
  );
}
