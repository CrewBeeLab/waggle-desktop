import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FileText, FolderTree, RefreshCcw, Search } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { cn } from '@/shared/lib/cn';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function ProjectFilesPane() {
  const { projectId } = useParams();
  const sidebarCollapsed = useUIStore((state) => state.sidebarCollapsed);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setActiveInspectorTab = useUIStore((state) => state.setActiveInspectorTab);
  const server = useWaggleRuntimeStore((state) => state.server);
  const projectFiles = useWaggleRuntimeStore((state) => state.projectFiles);
  const projectChanges = useWaggleRuntimeStore((state) => state.projectChanges);
  const refreshProjectFiles = useWaggleRuntimeStore((state) => state.refreshProjectFiles);
  const refreshProjectChanges = useWaggleRuntimeStore((state) => state.refreshProjectChanges);
  const [query, setQuery] = useState('');
  const [changedOnly, setChangedOnly] = useState(false);

  useEffect(() => {
    void refreshProjectFiles(projectId, selectedRunId);
    void refreshProjectChanges(projectId, selectedRunId);
  }, [projectId, refreshProjectChanges, refreshProjectFiles, selectedRunId, server.mode]);

  const changedPaths = useMemo(() => new Set(projectChanges.changes.map((change) => change.path)), [projectChanges.changes]);
  const normalizedQuery = query.trim().toLowerCase();
  const visibleNodes = projectFiles.nodes.filter((file) => {
    if (changedOnly && file.kind === 'file' && !changedPaths.has(file.path) && file.status !== 'M') return false;
    if (changedOnly && file.kind === 'directory') return true;
    if (!normalizedQuery) return true;
    return file.path.toLowerCase().includes(normalizedQuery) || file.label.toLowerCase().includes(normalizedQuery);
  });

  const refresh = () => {
    void refreshProjectFiles(projectId, selectedRunId);
    void refreshProjectChanges(projectId, selectedRunId);
  };

  if (sidebarCollapsed) return null;

  return (
    <div className="flex w-[280px] flex-shrink-0 flex-col border-r border-wg-border-subtle bg-wg-bg-app">
      <div className="flex h-11 items-center justify-between border-b border-wg-border-subtle px-4">
        <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-wg-text-secondary"><FolderTree size={13} /> Explorer</span>
        <button type="button" onClick={refresh} title="Refresh Project Files" className="rounded-md p-1.5 text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
          <RefreshCcw size={13} />
        </button>
      </div>

      <div className="space-y-2 border-b border-wg-border-subtle p-3">
        <label className="flex items-center gap-2 rounded-md border border-wg-border-default bg-wg-bg-surface px-2.5 py-1.5 text-xs text-wg-text-muted focus-within:border-wg-honey/50 focus-within:ring-1 focus-within:ring-wg-honey/20 transition-all">
          <Search size={14} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search files" className="min-w-0 flex-1 bg-transparent text-wg-text-primary outline-none placeholder:text-wg-text-faint" />
        </label>
        <button
          type="button"
          onClick={() => setChangedOnly((value) => !value)}
          className={cn(
            'w-full rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-all text-left',
            changedOnly ? 'border-wg-honey/40 bg-wg-honey/10 text-wg-honey' : 'border-wg-border-subtle bg-transparent text-wg-text-muted hover:border-wg-border-default hover:bg-wg-bg-surface hover:text-wg-text-secondary',
          )}
        >
          {changedOnly ? 'Showing changed files only' : 'Show changed files'} {projectChanges.changes.length > 0 ? `(${projectChanges.changes.length})` : ''}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-2 text-[13px] text-wg-text-secondary custom-scrollbar">
        {projectFiles.status === 'loading' && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">Loading project files...</div>}
        {projectFiles.status === 'empty' && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">No files yet. Artifacts and drafts will appear after a task runs.</div>}
        {projectFiles.status === 'unavailable' && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">{projectFiles.message}</div>}
        {projectFiles.status === 'denied' && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">Waggle cannot show this file tree because the current boundary does not allow file listing.</div>}
        {projectFiles.status === 'error' && <div className="rounded border border-wg-danger/30 bg-wg-danger/10 p-3 text-xs text-wg-danger">{projectFiles.message ?? 'Could not load project files. Open Doctor or retry after reconnecting.'}</div>}

        {(projectFiles.status === 'ready' || projectFiles.status === 'fixture') && visibleNodes.map((file) => {
          const change = projectChanges.changes.find((item) => item.path === file.path);
          const status = file.status ?? (change ? 'M' : undefined);
          return (
            <button
              key={file.id}
              type="button"
              onClick={() => {
                if (file.kind === 'file') {
                  setSelectedObject({ type: 'file', projectId: projectId ?? 'project', path: file.path });
                  setActiveInspectorTab(change ? 'diff' : 'file');
                }
              }}
              className={cn(
                'group flex w-full cursor-pointer items-center gap-2 px-3 py-1 text-left transition-colors',
                status === 'M' ? 'bg-wg-honey/5 text-wg-honey hover:bg-wg-honey/10' : 'hover:bg-wg-bg-surface hover:text-wg-text-primary',
                file.kind === 'directory' && 'cursor-default hover:bg-transparent font-medium text-wg-text-primary',
              )}
              style={{ paddingLeft: `${12 + file.depth * 16}px` }}
            >
              {file.kind === 'directory' ? (file.expanded ? <ChevronDown size={14} className="text-wg-text-faint transition-colors group-hover:text-wg-text-secondary" /> : <ChevronRight size={14} className="text-wg-text-faint transition-colors group-hover:text-wg-text-secondary" />) : <FileText size={14} className="text-wg-text-faint transition-colors group-hover:text-wg-text-secondary" />}
              <span className="truncate">{file.label}</span>
              {status && <span className="ml-auto rounded-full bg-wg-honey/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-wg-honey">{status}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
