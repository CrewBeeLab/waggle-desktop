import { AlertTriangle, Circle, Cpu, Globe, ShieldQuestion } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function StatusBar() {
  const setPendingActionsOpen = useUIStore((state) => state.setPendingActionsOpen);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const server = useWaggleRuntimeStore((state) => state.server);
  const pendingActions = useWaggleRuntimeStore((state) => state.pendingActions);
  const warningCount = server.mode === 'fixture' || server.lastError ? 1 : 0;

  return (
    <div className="flex h-6 flex-shrink-0 items-center justify-between border-t border-wg-border-subtle bg-wg-bg-shell px-4 text-[11px] text-wg-text-faint">
      <div className="flex items-center gap-4">
        <button type="button" onClick={() => setDiagnosticsOpen(true)} className="flex cursor-pointer items-center gap-1.5 transition-colors hover:text-wg-text-secondary" title="Connection & Runtime diagnostics">
          <Globe size={12} className={server.status === 'connected' ? 'text-wg-cyan' : 'text-wg-honey'} />
          <span>{server.mode === 'fixture' ? 'Fixture Mode' : `Control Plane (${server.status})`}</span>
        </button>
        <div className="flex cursor-pointer items-center gap-1.5 transition-colors hover:text-wg-text-secondary">
          <Circle size={8} className={server.eventStream === 'sse' ? 'fill-wg-cyan text-wg-cyan' : 'fill-wg-honey text-wg-honey'} />
          <span>{server.eventStream === 'fixture' ? 'SDK fallback active' : `${server.eventStream.toUpperCase()} Stream`}</span>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <button type="button" onClick={() => setPendingActionsOpen(true)} className="flex cursor-pointer items-center gap-1.5 text-wg-honey transition-colors hover:text-wg-honey-soft" title="Pending actions appear inline in the current session">
          <ShieldQuestion size={12} />
          <span>{pendingActions.length} Pending Action{pendingActions.length === 1 ? '' : 's'}</span>
        </button>
        <button type="button" onClick={() => setDiagnosticsOpen(true)} className="flex cursor-pointer items-center gap-1.5 transition-colors hover:text-wg-text-secondary">
          <AlertTriangle size={12} className="text-wg-honey" />
          <span>{warningCount} Warning{warningCount === 1 ? '' : 's'}</span>
        </button>
        <div className="flex cursor-pointer items-center gap-1.5 transition-colors hover:text-wg-text-secondary">
          <Cpu size={12} />
          <span>Local Worker</span>
        </div>
        <div className="cursor-pointer transition-colors hover:text-wg-text-secondary">
          <span className="font-mono">14ms latency</span>
        </div>
      </div>
    </div>
  );
}
