import { useState } from 'react';
import { ChevronDown, ChevronRight, FileText, FolderTree, GitPullRequest, MessageSquare, Plus } from 'lucide-react';
import { NavLink, useParams } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { demoFiles, demoSessions } from '@/shared/fixtures/demo-workspace';
import { cn } from '@/shared/lib/cn';

type SidebarTab = 'sessions' | 'files' | 'changes';

const tabClassName = (active: boolean) =>
  cn(
    'flex h-9 flex-1 items-center justify-center gap-1.5 border-b-2 text-xs transition-colors',
    active ? 'border-wg-border-strong bg-wg-bg-surface text-wg-text-primary' : 'border-transparent text-wg-text-faint hover:bg-wg-bg-surface/50 hover:text-wg-text-secondary',
  );

export function ProjectSidebar() {
  const { projectId } = useParams();
  const sidebarCollapsed = useUIStore((state) => state.sidebarCollapsed);
  const developerMode = useUIStore((state) => state.developerMode);
  const activeTab = useUIStore((state) => state.activeSidebarTab);
  const setActiveTab = useUIStore((state) => state.setActiveSidebarTab);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const [fileStatus] = useState<'fixture' | 'loading' | 'empty' | 'denied' | 'error'>('fixture');

  if (sidebarCollapsed) return null;

  return (
    <div className="flex w-[280px] flex-shrink-0 flex-col border-r border-wg-border-subtle bg-wg-bg-panel">
      <div className="flex h-9 items-center justify-between border-b border-wg-border-subtle px-3">
        <span className="text-xs font-medium text-wg-text-secondary">Project</span>
        {developerMode && <span className="font-mono text-[10px] uppercase tracking-wider text-wg-text-faint">Dev</span>}
      </div>

      <div className="flex border-b border-wg-border-subtle">
        <button onClick={() => setActiveTab('sessions')} className={tabClassName(activeTab === 'sessions')}>
          <MessageSquare size={14} /> Sessions
        </button>
        <button onClick={() => setActiveTab('files')} className={tabClassName(activeTab === 'files')}>
          <FolderTree size={14} /> Files
        </button>
        <button onClick={() => setActiveTab('changes')} className={tabClassName(activeTab === 'changes')}>
          <GitPullRequest size={14} /> Changes
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {activeTab === 'sessions' && (
          <div className="space-y-1 p-2">
            <button className="mb-2 flex w-full items-center justify-center gap-2 rounded border border-dashed border-wg-border-default py-1.5 text-xs text-wg-text-muted hover:border-wg-border-strong hover:text-wg-text-secondary">
              <Plus size={14} /> New Session
            </button>

            {demoSessions.map((session) => (
              <NavLink
                key={session.id}
                to={session.runPath}
                className={({ isActive }) =>
                  cn('group flex cursor-pointer items-start gap-2 rounded-md border border-transparent p-2 transition-colors hover:bg-wg-bg-surface/60', isActive && 'border-wg-border-subtle bg-wg-bg-surface')
                }
              >
                <div className="relative mt-0.5 text-wg-text-muted">
                  <MessageSquare size={13} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-wg-text-primary">{session.title}</div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-wg-text-muted">
                    <span className="flex items-center gap-1">
                      <span className={cn('h-1.5 w-1.5 rounded-full', session.status === 'waiting' ? 'bg-wg-honey' : 'bg-wg-success')} />
                      {session.status === 'waiting' ? 'needs approval' : session.status}
                    </span>
                    <span className="truncate text-wg-text-faint">{session.updatedAt}</span>
                  </div>
                </div>
              </NavLink>
            ))}
          </div>
        )}

        {activeTab === 'files' && (
          <div className="select-none p-2 text-sm text-wg-text-secondary">
            {developerMode && (
              <div className="mb-3 rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1.5 text-[11px] leading-relaxed text-wg-text-muted">
                Files are loaded through the SDK public workspace view; the renderer never reads local paths directly.
              </div>
            )}

            {fileStatus === 'loading' && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">Loading project files...</div>}
            {fileStatus === 'empty' && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">No files yet. Artifacts and drafts will appear here after a task runs.</div>}
            {fileStatus === 'denied' && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">Waggle cannot show this file tree because the current boundary does not allow file listing.</div>}
            {fileStatus === 'error' && <div className="rounded border border-wg-danger/30 bg-wg-danger/10 p-3 text-xs text-wg-danger">Could not load project files. Open Doctor or retry after reconnecting.</div>}

            {fileStatus === 'fixture' && demoFiles.map((file) => {
              const status = 'status' in file ? file.status : undefined;
              return (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => {
                    if (file.kind === 'file') {
                      setSelectedObject({ type: 'file', projectId: projectId ?? 'project', path: file.path });
                    }
                  }}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-left hover:bg-wg-bg-surface',
                    status === 'M' && 'border border-wg-border-subtle bg-wg-bg-surface text-wg-text-primary',
                    file.kind === 'directory' && 'cursor-default hover:bg-transparent',
                  )}
                  style={{ paddingLeft: `${8 + file.depth * 16}px` }}
                >
                  {file.kind === 'directory' ? (file.expanded ? <ChevronDown size={14} className="text-wg-text-faint" /> : <ChevronRight size={14} className="text-wg-text-faint" />) : <FileText size={14} className="text-wg-text-faint" />}
                  <span className={cn(file.depth === 0 && 'font-medium')}>{file.label}</span>
                  {status && <span className={cn('ml-auto rounded px-1 font-mono text-[10px]', status === 'M' ? 'text-wg-honey' : 'text-wg-text-muted')}>{status}</span>}
                </button>
              );
            })}
          </div>
        )}

        {activeTab === 'changes' && (
          <div className="space-y-3 p-3 text-sm text-wg-text-secondary">
            <section>
              <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Pending approval</div>
              <button type="button" onClick={() => projectId && setSelectedObject({ type: 'file', projectId, path: 'src/middleware/auth.ts' })} className="flex w-full items-center justify-between rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1.5 text-left text-xs text-wg-text-secondary hover:border-wg-border-default hover:text-wg-text-primary">
                <span>src/middleware/auth.ts</span>
                <span className="font-mono text-[10px] text-wg-honey">M</span>
              </button>
            </section>
            <section>
              <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Generated artifacts</div>
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1.5 text-xs text-wg-text-muted">run-summary.md will appear after the task produces an artifact.</div>
            </section>
            <section className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs leading-relaxed text-wg-text-muted">
              Review Diff opens in the right inspector from patch asks or changed files. Live diffs require Control Plane file/diff public APIs.
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
