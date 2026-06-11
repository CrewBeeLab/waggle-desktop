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
    <div className="flex w-[300px] flex-shrink-0 flex-col border-r border-wg-border-subtle bg-wg-bg-panel">
      <div className="flex h-10 items-center justify-between border-b border-wg-border-subtle px-3">
        <span className="flex items-center gap-2 text-xs font-medium text-wg-text-secondary"><FolderTree size={14} /> Project Files</span>
        <button type="button" onClick={refresh} title="Refresh Project Files" className="rounded p-1 text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
          <RefreshCcw size={13} />
        </button>
      </div>

      <div className="space-y-2 border-b border-wg-border-subtle p-2">
        <label className="flex items-center gap-2 rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1.5 text-xs text-wg-text-muted">
          <Search size={13} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search files" className="min-w-0 flex-1 bg-transparent text-wg-text-primary outline-none placeholder:text-wg-text-faint" />
        </label>
        <button
          type="button"
          onClick={() => setChangedOnly((value) => !value)}
          className={cn(
            'rounded border px-2 py-1 text-[11px] transition-colors',
            changedOnly ? 'border-wg-honey/40 bg-wg-honey/10 text-wg-honey' : 'border-wg-border-subtle text-wg-text-muted hover:bg-wg-bg-surface hover:text-wg-text-secondary',
          )}
        >
          Changed files {projectChanges.changes.length > 0 ? `(${projectChanges.changes.length})` : ''}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 text-sm text-wg-text-secondary">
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
                'flex w-full cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-left hover:bg-wg-bg-surface',
                status === 'M' && 'border border-wg-border-subtle bg-wg-bg-surface text-wg-text-primary',
                file.kind === 'directory' && 'cursor-default hover:bg-transparent',
              )}
              style={{ paddingLeft: `${8 + file.depth * 16}px` }}
            >
              {file.kind === 'directory' ? (file.expanded ? <ChevronDown size={14} className="text-wg-text-faint" /> : <ChevronRight size={14} className="text-wg-text-faint" />) : <FileText size={14} className="text-wg-text-faint" />}
              <span className={cn('truncate', file.depth === 0 && 'font-medium')}>{file.label}</span>
              {status && <span className="ml-auto rounded px-1 font-mono text-[10px] text-wg-honey">{status}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
