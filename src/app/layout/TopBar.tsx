import { Activity, ChevronRight, Search, Settings, ShieldQuestion } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';

export function TopBar() {
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);

  return (
    <div className="drag-region flex h-12 flex-shrink-0 select-none items-center justify-between border-b border-wg-border-subtle bg-wg-bg-shell px-4">
      <div className="flex items-center gap-2 text-sm">
        {selectedProjectId ? (
          <>
            <span className="font-medium text-wg-text-secondary">Code Refactor Service</span>
            <ChevronRight size={14} className="text-wg-text-faint" />
            <span className="text-wg-text-primary">Refactor Authentication</span>
            <span className="badge-ask ml-3 flex items-center gap-1.5 rounded border-none bg-wg-honey/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-wg-honey" />
              Waiting for confirmation
            </span>
          </>
        ) : (
          <span className="font-medium tracking-tight text-wg-text-primary">Waggle Desktop</span>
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
        <div className="flex items-center gap-1 rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1 text-xs">
          <span className="h-2 w-2 animate-pulse rounded-full bg-wg-cyan" />
          <span className="font-mono text-[10px] text-wg-text-primary">Local: 8080</span>
        </div>
        <div className="mx-1 h-4 w-px bg-wg-border-subtle" />
        <Activity size={16} className="cursor-pointer transition-colors hover:text-wg-text-primary" />
        <ShieldQuestion size={16} className="cursor-pointer transition-colors hover:text-wg-text-primary" />
        <Settings size={16} className="cursor-pointer transition-colors hover:text-wg-text-primary" />
      </div>
    </div>
  );
}
