import { AlertTriangle, Circle, Code2, Globe, ShieldQuestion } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function StatusBar() {
  const setPendingActionsOpen = useUIStore((state) => state.setPendingActionsOpen);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const developerMode = useUIStore((state) => state.developerMode);
  const toggleDeveloperMode = useUIStore((state) => state.toggleDeveloperMode);
  const server = useWaggleRuntimeStore((state) => state.server);
  const pendingActions = useWaggleRuntimeStore((state) => state.pendingActions);
  const activeRunTransport = useWaggleRuntimeStore((state) => state.activeRunTransport);
  const eventPreference = useWaggleRuntimeStore((state) => state.eventPreference);
  const warningCount = server.mode === 'fixture' || server.lastError ? 1 : 0;
  const streamLabel = server.eventStream === 'fixture' || server.eventStream === 'unavailable'
    ? 'Not streaming'
    : activeRunTransport?.mode === 'polling'
      ? eventPreference === 'polling' ? 'Polling live' : 'Polling fallback'
      : activeRunTransport?.mode === 'reconnecting'
        ? 'Reconnecting events'
        : activeRunTransport?.mode === 'connecting'
          ? 'Connecting stream'
          : activeRunTransport?.mode === 'sse'
            ? 'SSE live'
            : `${server.eventStream.toUpperCase()} ready`;

  return (
    <div className="flex h-6 flex-shrink-0 items-center justify-between border-t border-wg-border-subtle bg-wg-bg-shell px-4 text-[11px] text-wg-text-faint">
      <div className="flex items-center gap-4">
        <button type="button" onClick={() => setDiagnosticsOpen(true)} className="flex h-6 cursor-pointer items-center gap-1.5 px-1 transition-colors hover:text-wg-text-secondary" title="Connection & Runtime diagnostics">
          <Globe size={12} className={server.status === 'connected' ? 'text-wg-text-muted' : 'text-wg-honey'} />
          <span>{server.mode === 'fixture' ? 'Demo data' : server.mode === 'offline' ? 'Control Plane unavailable' : `Control Plane ${server.status}`}</span>
        </button>
        <button type="button" onClick={() => setDiagnosticsOpen(true)} className="flex h-6 cursor-pointer items-center gap-1.5 px-1 transition-colors hover:text-wg-text-secondary" title="Event transport diagnostics">
          <Circle size={8} className={(activeRunTransport?.mode === 'polling' && eventPreference !== 'polling') || activeRunTransport?.mode === 'reconnecting' || server.eventStream !== 'sse' ? 'fill-wg-honey text-wg-honey' : 'fill-wg-text-muted text-wg-text-muted'} />
          <span>{streamLabel}</span>
        </button>
      </div>

      <div className="flex items-center gap-4">
        {pendingActions.length > 0 ? (
          <button type="button" onClick={() => setPendingActionsOpen(true)} className="flex h-6 cursor-pointer items-center gap-1.5 px-1 text-wg-honey transition-colors hover:text-wg-honey-soft" title="Open actions required">
            <ShieldQuestion size={12} />
            <span>{pendingActions.length} action{pendingActions.length === 1 ? '' : 's'} required</span>
          </button>
        ) : (
          <div className="flex items-center gap-1.5" aria-label="No action required">
            <ShieldQuestion size={12} />
            <span>No action required</span>
          </div>
        )}
        {warningCount > 0 ? (
          <button type="button" onClick={() => setDiagnosticsOpen(true)} className="flex h-6 cursor-pointer items-center gap-1.5 px-1 text-wg-honey transition-colors hover:text-wg-honey-soft" title="Open warnings in diagnostics">
            <AlertTriangle size={12} />
            <span>{warningCount} warning{warningCount === 1 ? '' : 's'}</span>
          </button>
        ) : (
          <div className="flex items-center gap-1.5" aria-label="No warnings">
            <AlertTriangle size={12} className="text-wg-text-faint" />
            <span>0 warnings</span>
          </div>
        )}
        {developerMode && (
          <button type="button" onClick={toggleDeveloperMode} className="flex h-6 cursor-pointer items-center gap-1.5 px-1 transition-colors hover:text-wg-text-secondary" title="Exit Developer Mode">
            <Code2 size={12} />
            <span>Developer Mode</span>
          </button>
        )}
      </div>
    </div>
  );
}
