import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, FolderTree, MessageSquare, Plus, TerminalSquare } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { demoFiles, demoRunHistory, demoRunContext, demoSessions } from '@/shared/fixtures/demo-workspace';
import { cn } from '@/shared/lib/cn';

type SidebarTab = 'sessions' | 'files' | 'runs';

const tabClassName = (active: boolean) =>
  cn(
    'flex h-9 flex-1 items-center justify-center gap-1.5 border-b-2 text-xs transition-colors',
    active ? 'border-wg-honey bg-wg-bg-surface text-wg-honey' : 'border-transparent text-wg-text-faint hover:bg-wg-bg-surface/50 hover:text-wg-text-secondary',
  );

export function ProjectSidebar() {
  const sidebarCollapsed = useUIStore((state) => state.sidebarCollapsed);
  const [activeTab, setActiveTab] = useState<SidebarTab>('sessions');

  if (sidebarCollapsed) return null;

  return (
    <div className="flex w-[280px] flex-shrink-0 flex-col border-r border-wg-border-subtle bg-wg-bg-panel">
      <div className="flex h-10 items-center justify-between border-b border-wg-border-subtle px-3">
        <span className="text-xs font-medium uppercase tracking-wider text-wg-text-secondary">Workspace</span>
      </div>

      <div className="flex border-b border-wg-border-subtle">
        <button onClick={() => setActiveTab('sessions')} className={tabClassName(activeTab === 'sessions')}>
          <MessageSquare size={14} /> Sessions
        </button>
        <button onClick={() => setActiveTab('files')} className={tabClassName(activeTab === 'files')}>
          <FolderTree size={14} /> Files
        </button>
        <button onClick={() => setActiveTab('runs')} className={tabClassName(activeTab === 'runs')}>
          <TerminalSquare size={14} /> Runs
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {activeTab === 'sessions' && (
          <div className="space-y-1 p-2">
            <button className="mb-2 flex w-full items-center justify-center gap-2 rounded border border-dashed border-wg-border-strong py-1.5 text-xs text-wg-text-secondary hover:border-wg-border-default hover:text-wg-text-primary">
              <Plus size={14} /> New Session
            </button>

            {demoSessions.map((session) => (
              <NavLink
                key={session.id}
                to={session.runPath}
                className={({ isActive }) =>
                  cn('group flex cursor-pointer items-start gap-2 rounded-md p-2 transition-colors hover:bg-wg-bg-surface', isActive && 'border border-wg-border-subtle bg-wg-bg-surface')
                }
              >
                <div className={cn('relative mt-0.5', session.status === 'waiting' ? 'text-wg-honey' : 'text-wg-cyan')}>
                  <MessageSquare size={14} />
                  {session.status === 'waiting' && <div className="absolute inset-0 rounded-full bg-wg-honey/20 blur-sm" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-wg-text-primary">{session.title}</div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-wg-text-muted">
                    <span className="flex items-center gap-1">
                      <span className={cn('h-1.5 w-1.5 rounded-full', session.status === 'waiting' ? 'animate-pulse bg-wg-honey' : 'bg-wg-success')} />
                      {session.status}
                    </span>
                    <span className={cn('truncate', session.status === 'waiting' && 'rounded bg-wg-honey/10 px-1 font-mono text-[10px] text-wg-honey')}>{session.updatedAt}</span>
                  </div>
                </div>
              </NavLink>
            ))}
          </div>
        )}

        {activeTab === 'files' && (
          <div className="select-none p-2 text-sm text-wg-text-secondary">
            {demoFiles.map((file) => (
              <div
                key={file.id}
                className={cn(
                  'flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 hover:bg-wg-bg-surface',
                  'status' in file && file.status === 'M' && 'border border-wg-honey/20 bg-wg-honey/5 text-wg-honey',
                )}
                style={{ paddingLeft: `${8 + file.depth * 16}px` }}
              >
                {'expanded' in file && (file.expanded ? <ChevronDown size={14} className="text-wg-text-faint" /> : <ChevronRight size={14} className="text-wg-text-faint" />)}
                <span className={cn(file.depth === 0 && 'font-medium')}>{file.label}</span>
                {'status' in file && <span className="ml-auto font-mono text-[10px] text-wg-honey">{file.status}</span>}
              </div>
            ))}
          </div>
        )}

        {activeTab === 'runs' && (
          <div className="space-y-1 p-2">
            <div className="px-2 py-1 text-xs font-medium uppercase tracking-wider text-wg-text-faint">Current Session</div>
            <div className="group flex cursor-pointer items-center justify-between rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1.5 transition-colors hover:bg-wg-bg-elevated">
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-wg-honey" />
                <span className="text-sm font-medium text-wg-text-primary">{demoRunContext.runId}</span>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-wg-honey">Waiting</span>
            </div>

            <div className="mt-4 px-2 py-3 text-xs font-medium uppercase tracking-wider text-wg-text-faint">History</div>
            {demoRunHistory.map((run) => (
              <div key={run.id} className="group flex cursor-pointer items-center justify-between rounded px-2 py-1.5 transition-colors hover:bg-wg-bg-surface">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={12} className="text-wg-success" />
                  <span className="text-sm text-wg-text-secondary">{run.id}</span>
                </div>
                <span className="text-[10px] text-wg-text-faint">{run.updatedAt}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
