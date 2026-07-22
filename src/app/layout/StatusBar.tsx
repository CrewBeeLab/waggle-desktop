import { AlertTriangle, Circle, Globe, ShieldQuestion } from 'lucide-react';
import { hasReadTerminalTaskAttention, useUIStore } from '@/app/state/ui-store';
import { activeTaskPhase, selectActiveTaskSessions } from '@/shared/waggle/active-task-presentation';
import { liveUpdatePresentation, selectRunTransport } from '@/shared/waggle/live-update-view-model';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function StatusBar() {
  const setPendingActionsOpen = useUIStore((state) => state.setPendingActionsOpen);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const developerMode = useUIStore((state) => state.developerMode);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const taskAttentionItems = useUIStore((state) => state.taskAttentionItems);
  const taskAttentionReadIds = useUIStore((state) => state.taskAttentionReadIds);
  const server = useWaggleRuntimeStore((state) => state.server);
  const pendingActions = useWaggleRuntimeStore((state) => state.pendingActions);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const backgroundSessions = useWaggleRuntimeStore((state) => state.backgroundSessions);
  const backgroundSessionWatchLimitReached = useWaggleRuntimeStore((state) => state.backgroundSessionWatchLimitReached);
  const activeTaskSnapshotStatus = useWaggleRuntimeStore((state) => state.activeTaskSnapshotStatus);
  const runTransports = useWaggleRuntimeStore((state) => state.runTransports);
  const eventPreference = useWaggleRuntimeStore((state) => state.eventPreference);
  const warningCount = server.mode === 'fixture' || server.lastError ? 1 : 0;
  const activeRunTransport = selectRunTransport(runTransports, selectedRunId);
  const activeTasks = selectActiveTaskSessions(sessions, backgroundSessions);
  const detailedApprovalRunIds = new Set(pendingActions.map((action) => action.runId));
  const summarizedApprovalCount = activeTasks.reduce((total, session) => total + (
    (session.pendingActions > 0 || session.status === 'waiting_approval')
      && !detailedApprovalRunIds.has(session.runId ?? '')
      && !hasReadTerminalTaskAttention(taskAttentionReadIds, session.runId)
      ? 1
      : 0
  ), 0);
  const attentionCount = taskAttentionItems.length + summarizedApprovalCount + pendingActions.length;
  const runningTaskCount = activeTasks.filter((session) => activeTaskPhase(session) === 'running').length;
  const startingTaskCount = activeTasks.filter((session) => activeTaskPhase(session) === 'starting').length;
  const queuedTaskCount = activeTasks.filter((session) => activeTaskPhase(session) === 'queued').length;
  const activeTaskCount = runningTaskCount + startingTaskCount + queuedTaskCount;
  const activeTaskLabel = [
    runningTaskCount > 0 ? `${runningTaskCount} running` : undefined,
    startingTaskCount > 0 ? `${startingTaskCount} starting` : undefined,
    queuedTaskCount > 0 ? `${queuedTaskCount} queued` : undefined,
  ].filter(Boolean).join(' · ');
  const liveUpdates = liveUpdatePresentation({
    activeRunTransport,
    eventPreference,
    serverEventStream: server.eventStream,
    developerMode,
  });

  return (
    <div className="flex h-6 flex-shrink-0 items-center justify-between border-t border-wg-border-subtle bg-wg-bg-shell px-4 text-[11px] text-wg-text-faint">
      <div className="flex items-center gap-4">
        <button type="button" onClick={() => setDiagnosticsOpen(true)} className="flex h-6 cursor-pointer items-center gap-1.5 px-1 transition-colors hover:text-wg-text-secondary" title="Connection & Runtime diagnostics">
          <Globe size={12} className={server.status === 'connected' ? 'text-wg-text-muted' : 'text-wg-honey'} />
          <span>{server.mode === 'fixture' ? 'Demo data' : server.mode === 'offline' ? 'Control Plane unavailable' : `Control Plane ${server.status}`}</span>
        </button>
        <button type="button" onClick={() => setDiagnosticsOpen(true)} data-live-update-status={liveUpdates.label} data-live-update-technical-status={liveUpdates.technicalLabel} data-live-update-run-id={activeRunTransport?.runId} className="flex h-6 cursor-pointer items-center gap-1.5 px-1 transition-colors hover:text-wg-text-secondary" title={developerMode ? 'Event transport diagnostics' : 'Open live update status'}>
          <Circle size={8} className={liveUpdates.tone === 'warning' ? 'fill-wg-honey text-wg-honey' : 'fill-wg-text-muted text-wg-text-muted'} />
          <span>{liveUpdates.label}</span>
        </button>
      </div>

      <div className="flex items-center gap-4">
        {backgroundSessionWatchLimitReached && (
          <button type="button" onClick={() => setPendingActionsOpen(true)} className="flex h-6 cursor-pointer items-center gap-1.5 px-1 text-wg-honey transition-colors hover:text-wg-honey-soft" title="Open background task watch warning">
            <AlertTriangle size={12} />
            <span>Task watch limit</span>
          </button>
        )}
        {activeTaskSnapshotStatus === 'error' && (
          <button type="button" onClick={() => setDiagnosticsOpen(true)} className="flex h-6 cursor-pointer items-center gap-1.5 px-1 text-wg-honey transition-colors hover:text-wg-honey-soft" title="Open task recovery diagnostics">
            <AlertTriangle size={12} />
            <span>Task recovery unavailable</span>
          </button>
        )}
        {(activeTaskCount > 0 || attentionCount > 0) && (
          <button type="button" onClick={() => setPendingActionsOpen(true)} data-active-task-count={activeTaskCount} data-active-task-running-count={runningTaskCount} data-active-task-starting-count={startingTaskCount} data-active-task-queued-count={queuedTaskCount} data-task-attention-count={attentionCount} className="flex h-6 cursor-pointer items-center gap-1.5 px-1 text-wg-honey transition-colors hover:text-wg-honey-soft" title="Open task activity">
            <ShieldQuestion size={12} />
            <span>{activeTaskCount > 0 && attentionCount > 0
              ? `${activeTaskLabel} · ${attentionCount} update${attentionCount === 1 ? '' : 's'}`
              : activeTaskCount > 0
                ? activeTaskLabel
                : `${attentionCount} task update${attentionCount === 1 ? '' : 's'}`}</span>
          </button>
        )}
        {warningCount > 0 && (
          <button type="button" onClick={() => setDiagnosticsOpen(true)} className="flex h-6 cursor-pointer items-center gap-1.5 px-1 text-wg-honey transition-colors hover:text-wg-honey-soft" title="Open warnings in diagnostics">
            <AlertTriangle size={12} />
            <span>{warningCount} warning{warningCount === 1 ? '' : 's'}</span>
          </button>
        )}
      </div>
    </div>
  );
}
