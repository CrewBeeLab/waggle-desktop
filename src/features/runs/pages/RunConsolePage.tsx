import { useEffect, useState } from 'react';
import type { RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { useNavigate, useParams } from 'react-router-dom';
import { Check, Send, StopCircle } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { ToolCallCard } from '@/features/runs/components/ToolCallCard';
import { demoRunContext } from '@/shared/fixtures/demo-workspace';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function RunConsolePage() {
  const { projectId, sessionId, runId } = useParams();
  const navigate = useNavigate();
  const setRunId = useUIStore((state) => state.setRunId);
  const selectedObject = useUIStore((state) => state.selectedObject);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const client = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const agentPackages = useWaggleRuntimeStore((state) => state.agentPackages);
  const createWorkbenchRun = useWaggleRuntimeStore((state) => state.createWorkbenchRun);
  const refreshPendingActions = useWaggleRuntimeStore((state) => state.refreshPendingActions);
  const [liveRunState, setLiveRunState] = useState<RunViewState | null>(null);
  const [liveRunError, setLiveRunError] = useState<string | null>(null);
  const [composerText, setComposerText] = useState('');
  const [creatingRun, setCreatingRun] = useState(false);
  const [runActionError, setRunActionError] = useState<string | null>(null);

  useEffect(() => {
    setRunId(runId);
    if (projectId && sessionId && runId) {
      setSelectedObject({ type: 'run', projectId, sessionId, runId });
    }
    return () => setRunId(undefined);
  }, [projectId, sessionId, runId, setRunId, setSelectedObject]);

  useEffect(() => {
    if (!runId || server.mode === 'fixture') {
      setLiveRunState(null);
      setLiveRunError(null);
      return;
    }

    const controller = new AbortController();

    void (async () => {
      try {
        for await (const state of client.watchRun(runId, { signal: controller.signal })) {
          setLiveRunState(state);
          setLiveRunError(null);

          if (state.pendingConfirmations.length > 0) {
            void refreshPendingActions(runId);
          }

          if (state.completed) break;
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLiveRunError(error instanceof Error ? error.message : 'Unable to watch run events.');
        }
      }
    })();

    return () => controller.abort();
  }, [client, refreshPendingActions, runId, server.mode]);

  const selectToolCall = (toolCallId: string) => {
    if (projectId && sessionId && runId) {
      setSelectedObject({ type: 'toolCall', projectId, sessionId, runId, toolCallId });
    }
  };

  const isSelected = (toolCallId: string) => selectedObject.type === 'toolCall' && selectedObject.toolCallId === toolCallId;

  const createFollowUpRun = async () => {
    if (!projectId || !composerText.trim() || server.mode === 'fixture') return;

    setCreatingRun(true);
    setRunActionError(null);
    try {
      const nextRunId = await createWorkbenchRun(projectId, {
        agentPackageId: agentPackages[0]?.id,
        task: composerText,
      });
      setComposerText('');
      navigate(`/workbench/${projectId}/session/${sessionId ?? 'sdk'}/run/${nextRunId}`);
    } catch (error) {
      setRunActionError(error instanceof Error ? error.message : 'Unable to create AgentRun.');
    } finally {
      setCreatingRun(false);
    }
  };

  const cancelRun = async () => {
    if (!runId || server.mode === 'fixture') return;
    setRunActionError(null);
    try {
      await client.sdk.runs.cancel(runId, { cancelledBy: 'desktop:user' });
    } catch (error) {
      setRunActionError(error instanceof Error ? error.message : 'Unable to cancel AgentRun.');
    }
  };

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
              {liveRunState?.status ?? 'Waiting for confirmation'}
            </span>
          </div>
          <div className="mt-0.5 font-mono text-xs text-wg-text-muted">
            {demoRunContext.packageRef} · {liveRunState ? `${liveRunState.lastSequence} events` : demoRunContext.boundaryId}
          </div>
        </div>
        <button type="button" onClick={() => void cancelRun()} disabled={server.mode === 'fixture'} className="flex items-center gap-2 rounded border border-wg-border-default bg-wg-bg-panel px-3 py-1.5 text-xs font-medium text-wg-danger transition-colors hover:bg-wg-bg-elevated disabled:cursor-not-allowed disabled:opacity-60">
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

      {(liveRunState || liveRunError) && (
        <div className="border-b border-wg-border-subtle bg-wg-bg-surface px-6 py-3" onClick={(event) => event.stopPropagation()}>
          {liveRunError ? (
            <div className="rounded border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs text-wg-honey">
              SDK event stream unavailable for this run: {liveRunError}
            </div>
          ) : (
            <div className="flex items-center gap-3 overflow-x-auto text-xs text-wg-text-muted">
              <span className="font-mono text-wg-cyan">SDK live run stream</span>
              {liveRunState?.events.slice(-5).map((event, index) => (
                <span key={`${event.kind}-${event.kind === 'run_event' ? event.sequence : index}`} className="rounded border border-wg-border-subtle bg-wg-bg-panel px-2 py-1 font-mono">
                  {event.kind === 'run_event' ? `${event.sequence}:${event.type}` : 'unknown'}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex-1 space-y-6 overflow-y-auto scroll-smooth p-6">
        {liveRunState && liveRunState.events.length > 0 ? (
          <div className="mx-auto w-full max-w-4xl space-y-3">
            <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-sm font-medium text-wg-text-primary">SDK Run Event Stream</div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-wg-cyan">{liveRunState.status}</span>
              </div>
              <div className="space-y-2">
                {liveRunState.events.map((event, index) => (
                  <button key={`${event.kind}-${event.kind === 'run_event' ? event.sequence : index}`} type="button" className="flex w-full items-start gap-3 rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2 text-left transition-colors hover:border-wg-border-default">
                    <span className="mt-0.5 w-10 flex-shrink-0 font-mono text-[10px] text-wg-text-faint">{event.kind === 'run_event' ? `#${event.sequence}` : '#?'}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-wg-text-primary">{event.kind === 'run_event' ? event.type : 'unknown event'}</span>
                      <span className="mt-0.5 block truncate font-mono text-[11px] text-wg-text-muted">
                        {event.kind === 'run_event' ? JSON.stringify(event.payload) : 'Unrecognized event payload'}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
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
          </>
        )}
      </div>

      <div className="z-10 flex-shrink-0 border-t border-wg-border-subtle bg-wg-bg-panel p-4" onClick={(event) => event.stopPropagation()}>
        <div className="relative mx-auto w-full max-w-4xl">
          {runActionError && <div className="mb-3 rounded border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs text-wg-honey">{runActionError}</div>}
          <div className="absolute left-3 top-[-10px] flex items-center gap-1.5 bg-wg-bg-panel px-1 font-mono text-[10px] uppercase tracking-wider text-wg-text-muted">
            <span className={server.mode === 'live' ? 'h-1.5 w-1.5 animate-pulse rounded-full bg-wg-cyan' : 'h-1.5 w-1.5 animate-pulse rounded-full bg-wg-honey'} />
            {server.mode === 'live' ? 'Create a new AgentRun through SDK' : 'Fixture mode composer disabled'}
          </div>
          <textarea
            value={composerText}
            onChange={(event) => setComposerText(event.target.value)}
            className="h-[56px] w-full resize-none rounded-xl border border-wg-border-default bg-wg-bg-surface py-3 pl-4 pr-12 text-sm text-wg-text-primary shadow-sm transition-all focus:border-wg-honey focus:outline-none focus:ring-4 focus:ring-wg-honey/10"
            placeholder="Type a task for a new governed AgentRun..."
            disabled={server.mode === 'fixture' || creatingRun}
          />
          <button type="button" onClick={() => void createFollowUpRun()} disabled={server.mode === 'fixture' || creatingRun || !composerText.trim()} className="absolute right-2 top-2 rounded-lg border border-wg-border-subtle bg-wg-bg-panel p-2 text-wg-text-muted transition-colors hover:text-wg-honey disabled:cursor-not-allowed disabled:opacity-60">
            <Send size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
