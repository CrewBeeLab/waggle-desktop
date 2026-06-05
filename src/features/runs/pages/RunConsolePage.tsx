import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Check, Send, StopCircle } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { ToolCallCard } from '@/features/runs/components/ToolCallCard';
import { demoRunContext } from '@/shared/fixtures/demo-workspace';

export function RunConsolePage() {
  const { projectId, sessionId, runId } = useParams();
  const setRunId = useUIStore((state) => state.setRunId);
  const selectedObject = useUIStore((state) => state.selectedObject);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);

  useEffect(() => {
    setRunId(runId);
    if (projectId && sessionId && runId) {
      setSelectedObject({ type: 'run', projectId, sessionId, runId });
    }
    return () => setRunId(undefined);
  }, [projectId, sessionId, runId, setRunId, setSelectedObject]);

  const selectToolCall = (toolCallId: string) => {
    if (projectId && sessionId && runId) {
      setSelectedObject({ type: 'toolCall', projectId, sessionId, runId, toolCallId });
    }
  };

  const isSelected = (toolCallId: string) => selectedObject.type === 'toolCall' && selectedObject.toolCallId === toolCallId;

  return (
    <div
      className="relative flex h-full flex-col bg-wg-bg-app"
      onClick={() => {
        if (projectId && sessionId && runId && selectedObject.type !== 'run') {
          setSelectedObject({ type: 'run', projectId, sessionId, runId });
        }
      }}
    >
      <div className="z-10 flex h-14 flex-shrink-0 items-center justify-between border-b border-wg-border-subtle bg-wg-bg-surface px-6" onClick={(event) => event.stopPropagation()}>
        <div>
          <div className="flex items-center gap-3">
            <span className="font-medium text-wg-text-primary">Run {runId}</span>
            <span className="badge-ask flex items-center gap-1.5 rounded border-none bg-wg-honey/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-wg-honey" />
              Waiting for confirmation
            </span>
          </div>
          <div className="mt-0.5 font-mono text-xs text-wg-text-muted">
            {demoRunContext.packageRef} · {demoRunContext.boundaryId}
          </div>
        </div>
        <button className="flex items-center gap-2 rounded border border-wg-border-default bg-wg-bg-panel px-3 py-1.5 text-xs font-medium text-wg-danger transition-colors hover:bg-wg-bg-elevated">
          <StopCircle size={14} />
          Cancel Run
        </button>
      </div>

      <div className="flex h-8 select-none items-center gap-2 border-b border-wg-border-subtle bg-wg-bg-panel px-6 font-mono text-xs" onClick={(event) => event.stopPropagation()}>
        <span className="flex items-center gap-1 text-wg-cyan"><Check size={12} /> Boundary compiled</span>
        <span className="text-wg-text-faint">→</span>
        <span className="flex items-center gap-1 text-wg-cyan"><Check size={12} /> Worker scheduled</span>
        <span className="text-wg-text-faint">→</span>
        <span className="flex items-center gap-1 text-wg-honey"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-wg-honey" /> Tool requested</span>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto scroll-smooth p-6">
        <div className="mx-auto flex w-full max-w-4xl gap-4">
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded border border-wg-border-default bg-wg-bg-surface text-xs font-medium text-wg-text-secondary shadow-sm">U</div>
          <div className="flex-1 pt-1.5">
            <div className="mb-1 text-sm font-medium text-wg-text-primary">User</div>
            <div className="inline-block rounded-lg border border-wg-border-subtle bg-wg-bg-surface p-4 text-sm leading-relaxed text-wg-text-secondary shadow-sm">
              Refactor the authentication middleware to use standard fetch API instead of node-fetch.
            </div>
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-4xl gap-4">
          <div className="relative flex h-8 w-8 flex-shrink-0 items-center justify-center rounded border border-wg-honey/30 bg-wg-bg-panel text-wg-honey shadow-softHoney">
            <div className="absolute inset-0 animate-pulse rounded bg-wg-honey/10" />
            <span className="font-mono text-xs font-bold">W</span>
          </div>
          <div className="flex-1 pt-1.5">
            <div className="mb-2 flex items-center gap-2 text-sm font-medium text-wg-honey">
              Assistant
              <span className="text-xs font-normal text-wg-text-muted">streaming...</span>
            </div>
            <div className="space-y-4 text-sm leading-relaxed text-wg-text-primary">
              <p>
                I understand. I need to modify the authentication middleware to replace <code className="rounded border border-wg-border-subtle bg-wg-bg-surface px-1.5 py-0.5 font-mono text-xs text-wg-text-secondary">node-fetch</code> with the standard native <code className="rounded border border-wg-border-subtle bg-wg-bg-surface px-1.5 py-0.5 font-mono text-xs text-wg-text-secondary">fetch</code> API.
              </p>

              <ToolCallCard id="call_123" selected={isSelected('call_123')} mode="allow" toolName="workspace.read" summary="Reading contents of src/middleware/auth.ts" onSelect={selectToolCall} />

              <p>
                I have read the file. I will now modify it to use the global <code className="rounded border border-wg-border-subtle bg-wg-bg-surface px-1.5 py-0.5 font-mono text-xs text-wg-text-secondary">fetch</code> API.
              </p>

              <ToolCallCard id="call_124" selected={isSelected('call_124')} mode="ask" toolName="workspace.patch" summary="Modifying src/middleware/auth.ts" onSelect={selectToolCall} />
            </div>
          </div>
        </div>
      </div>

      <div className="z-10 flex-shrink-0 border-t border-wg-border-subtle bg-wg-bg-panel p-4" onClick={(event) => event.stopPropagation()}>
        <div className="relative mx-auto w-full max-w-4xl">
          <div className="absolute left-3 top-[-10px] flex items-center gap-1.5 bg-wg-bg-panel px-1 font-mono text-[10px] uppercase tracking-wider text-wg-text-muted">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-wg-honey" />
            Agent is waiting for confirmation
          </div>
          <textarea
            className="h-[56px] w-full resize-none rounded-xl border border-wg-border-default bg-wg-bg-surface py-3 pl-4 pr-12 text-sm text-wg-text-primary shadow-sm transition-all focus:border-wg-honey focus:outline-none focus:ring-4 focus:ring-wg-honey/10"
            placeholder="Type a message or instruction..."
            disabled
          />
          <button disabled className="absolute right-2 top-2 cursor-not-allowed rounded-lg border border-wg-border-subtle bg-wg-bg-panel p-2 text-wg-text-muted">
            <Send size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
