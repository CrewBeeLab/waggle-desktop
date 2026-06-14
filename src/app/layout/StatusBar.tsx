import { AlertTriangle, Circle, Code2, Globe, ShieldQuestion } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function StatusBar() {
  const setPendingActionsOpen = useUIStore((state) => state.setPendingActionsOpen);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const developerMode = useUIStore((state) => state.developerMode);
  const server = useWaggleRuntimeStore((state) => state.server);
  const pendingActions = useWaggleRuntimeStore((state) => state.pendingActions);
  const warningCount = server.mode === 'fixture' || server.lastError ? 1 : 0;

  return (
    <div className="flex h-6 flex-shrink-0 items-center justify-between border-t border-wg-border-subtle bg-wg-bg-shell px-4 text-[11px] text-wg-text-faint">
      <div className="flex items-center gap-4">
        <button type="button" onClick={() => setDiagnosticsOpen(true)} className="flex cursor-pointer items-center gap-1.5 transition-colors hover:text-wg-text-secondary" title="Connection & Runtime diagnostics">
          <Globe size={12} className={server.status === 'connected' ? 'text-wg-text-muted' : 'text-wg-honey'} />
          <span>{server.mode === 'fixture' ? 'Demo data' : `Control Plane ${server.status}`}</span>
        </button>
        <div className="flex cursor-pointer items-center gap-1.5 transition-colors hover:text-wg-text-secondary">
          <Circle size={8} className={server.eventStream === 'sse' ? 'fill-wg-text-muted text-wg-text-muted' : 'fill-wg-honey text-wg-honey'} />
          <span>{server.eventStream === 'fixture' ? 'Not streaming' : `${server.eventStream.toUpperCase()} stream`}</span>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <button type="button" onClick={() => setPendingActionsOpen(true)} className={pendingActions.length > 0 ? 'flex cursor-pointer items-center gap-1.5 text-wg-honey transition-colors hover:text-wg-honey-soft' : 'flex cursor-pointer items-center gap-1.5 transition-colors hover:text-wg-text-secondary'} title="Actions required appear inline in the current session">
          <ShieldQuestion size={12} />
          <span>{pendingActions.length > 0 ? `${pendingActions.length} action${pendingActions.length === 1 ? '' : 's'} required` : 'No action required'}</span>
        </button>
        <button type="button" onClick={() => setDiagnosticsOpen(true)} className="flex cursor-pointer items-center gap-1.5 transition-colors hover:text-wg-text-secondary">
          <AlertTriangle size={12} className={warningCount > 0 ? 'text-wg-honey' : 'text-wg-text-faint'} />
          <span>{warningCount} warning{warningCount === 1 ? '' : 's'}</span>
        </button>
        {developerMode && (
          <div className="flex cursor-pointer items-center gap-1.5 transition-colors hover:text-wg-text-secondary">
            <Code2 size={12} />
            <span>Developer Mode</span>
          </div>
        )}
      </div>
    </div>
  );
}
