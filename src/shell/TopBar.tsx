import { cn } from '@/lib/utils';
import { Search, ChevronRight, Settings, Activity, ShieldQuestion } from 'lucide-react';
import { useUIStore } from '@/store/ui-store';

export function TopBar() {
  const selectedProjectId = useUIStore(s => s.selectedProjectId);

  return (
    <div className="h-12 border-b border-wg-border-subtle bg-wg-bg-shell flex items-center px-4 select-none flex-shrink-0 drag-region justify-between">
      {/* Left side: Breadcrumbs / Context */}
      <div className="flex items-center gap-2 text-sm">
        {selectedProjectId ? (
          <>
            <span className="text-wg-text-secondary font-medium">Code Refactor Service</span>
            <ChevronRight size={14} className="text-wg-text-faint" />
            <span className="text-wg-text-primary">Refactor Authentication</span>
            <span className="ml-3 badge-ask px-1.5 py-0.5 rounded text-[10px] uppercase font-medium tracking-wider flex items-center gap-1.5 border-none bg-wg-honey/10">
              <span className="w-1.5 h-1.5 bg-wg-honey rounded-full animate-pulse" />
              Waiting for confirmation
            </span>
          </>
        ) : (
          <span className="text-wg-text-primary font-medium tracking-tight">Waggle Desktop</span>
        )}
      </div>

      {/* Center: Command Palette Trigger */}
      <div className="flex-1 flex justify-center items-center">
        <div className="flex items-center justify-center bg-wg-bg-surface border border-wg-border-subtle rounded-md px-4 py-1.5 text-xs text-wg-text-secondary gap-2 w-[400px] max-w-full hover:border-wg-border-default transition-colors cursor-pointer">
          <Search size={14} className="text-wg-text-muted" />
          <span>Search projects, runs, or commands...</span>
          <div className="ml-auto flex gap-1">
            <span className="bg-wg-border-subtle/50 px-1.5 rounded text-[10px] font-mono">Cmd</span>
            <span className="bg-wg-border-subtle/50 px-1.5 rounded text-[10px] font-mono">K</span>
          </div>
        </div>
      </div>

      {/* Right controls */}
      <div className="flex items-center justify-end gap-3 text-wg-text-muted">
        <div className="flex items-center gap-1 bg-wg-bg-surface px-2 py-1 rounded border border-wg-border-subtle text-xs">
          <span className="w-2 h-2 rounded-full bg-wg-cyan animate-pulse" />
          <span className="text-wg-text-primary font-mono text-[10px]">Local: 8080</span>
        </div>
        <div className="w-px h-4 bg-wg-border-subtle mx-1" />
        <Activity size={16} className="hover:text-wg-text-primary cursor-pointer transition-colors" />
        <ShieldQuestion size={16} className="hover:text-wg-text-primary cursor-pointer transition-colors" />
        <Settings size={16} className="hover:text-wg-text-primary cursor-pointer transition-colors" />
      </div>
    </div>
  );
}
