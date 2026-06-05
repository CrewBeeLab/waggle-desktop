import { AlertTriangle, Circle, Cpu, Globe, ShieldQuestion } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';

export function StatusBar() {
  const setPendingActionsOpen = useUIStore((state) => state.setPendingActionsOpen);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);

  return (
    <div className="flex h-6 flex-shrink-0 items-center justify-between border-t border-wg-border-subtle bg-wg-bg-shell px-4 text-[11px] text-wg-text-faint">
      <div className="flex items-center gap-4">
        <button type="button" onClick={() => setDiagnosticsOpen(true)} className="flex cursor-pointer items-center gap-1.5 transition-colors hover:text-wg-text-secondary" title="Connection & Runtime diagnostics">
          <Globe size={12} className="text-wg-cyan" />
          <span>Local Server (Connected)</span>
        </button>
        <div className="flex cursor-pointer items-center gap-1.5 transition-colors hover:text-wg-text-secondary">
          <Circle size={8} className="fill-wg-cyan text-wg-cyan" />
          <span>SSE Stream Active</span>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <button type="button" onClick={() => setPendingActionsOpen(true)} className="flex cursor-pointer items-center gap-1.5 text-wg-honey transition-colors hover:text-wg-honey-soft" title="Pending actions appear inline in the current session">
          <ShieldQuestion size={12} />
          <span>1 Pending Action</span>
        </button>
        <button type="button" onClick={() => setDiagnosticsOpen(true)} className="flex cursor-pointer items-center gap-1.5 transition-colors hover:text-wg-text-secondary">
          <AlertTriangle size={12} className="text-wg-honey" />
          <span>0 Warnings</span>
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
