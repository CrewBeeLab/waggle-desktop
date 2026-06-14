import { useEffect, useState, type KeyboardEvent } from 'react';
import type { RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { useNavigate, useParams } from 'react-router-dom';
import { Send, StopCircle } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { useSelectedModelLabel } from '@/features/models/components/ModelProviderControls';
import { ComposerSelectors } from '@/features/runs/components/ComposerSelectors';
import { RunErrorNoticePanel } from '@/features/runs/components/RunErrorNoticePanel';
import { createComposerRunOptions, resolveComposerModel } from '@/features/runs/composer-run-request';
import { ToolCallCard } from '@/features/runs/components/ToolCallCard';
import { describeComposerSendError, describeLiveRunError, type RunErrorNotice } from '@/features/runs/run-error-view-model';
import { confirmationId, confirmationPath, confirmationSummary, confirmationToolName, deriveRunLoopSummary, extractRunEventText, humanizeRunEvent, taskStatusLabel } from '@/features/runs/run-view-model';
import { demoRunContext } from '@/shared/fixtures/demo-workspace';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function RunConsolePage() {
  const { projectId, sessionId, runId } = useParams();
  const navigate = useNavigate();
  const setRunId = useUIStore((state) => state.setRunId);
  const selectedObject = useUIStore((state) => state.selectedObject);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setActiveInspectorTab = useUIStore((state) => state.setActiveInspectorTab);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const setConnectControlPlaneOpen = useUIStore((state) => state.setConnectControlPlaneOpen);
  const developerMode = useUIStore((state) => state.developerMode);
  const selectedAgent = useUIStore((state) => state.selectedAgent);
  const selectedModel = useUIStore((state) => state.selectedModel);
  const reasoningEffort = useUIStore((state) => state.reasoningEffort);
  const modelProviders = useUIStore((state) => state.modelProviders);
  const setConnectProviderOpen = useUIStore((state) => state.setConnectProviderOpen);
  const modelLabel = useSelectedModelLabel();
  const client = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const agentPackages = useWaggleRuntimeStore((state) => state.agentPackages);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const createWorkbenchRun = useWaggleRuntimeStore((state) => state.createWorkbenchRun);
  const refreshPendingActions = useWaggleRuntimeStore((state) => state.refreshPendingActions);
  const refreshProjectChanges = useWaggleRuntimeStore((state) => state.refreshProjectChanges);
  const decidePendingAction = useWaggleRuntimeStore((state) => state.decidePendingAction);
  const [liveRunState, setLiveRunState] = useState<RunViewState | null>(null);
  const [liveRunError, setLiveRunError] = useState<RunErrorNotice | null>(null);
  const [composerText, setComposerText] = useState('');
  const [creatingRun, setCreatingRun] = useState(false);
  const [runActionError, setRunActionError] = useState<RunErrorNotice | string | null>(null);
  const isFixture = server.mode === 'fixture';
  const isOffline = server.mode === 'fixture' || server.status !== 'connected';
  const needsApproval = (liveRunState?.pendingConfirmations.length ?? 0) > 0 || String(liveRunState?.status ?? '').includes('confirmation');
  const packageLabel = isFixture ? demoRunContext.packageRef : (agentPackages[0]?.displayName ?? agentPackages[0]?.id ?? 'Control Plane default package');
  const activeSession = sessions.find((session) => session.id === sessionId || session.runId === runId);
  const sessionTitle = activeSession?.title ?? 'Current Session';
  const { currentProvider, modelNeedsConnection } = resolveComposerModel(modelProviders, selectedModel);
  const runIsActive = Boolean(liveRunState && !liveRunState.completed && !liveRunState.failed && server.mode === 'live');
  const canSubmitFollowUp = (isOffline || Boolean(composerText.trim())) && !creatingRun;
  const runLoopSummary = deriveRunLoopSummary(liveRunState, { disconnected: isOffline, fixture: isFixture, streamError: Boolean(liveRunError) });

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

    if (projectId) {
      void refreshProjectChanges(projectId, runId);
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
          setLiveRunError(describeLiveRunError(error));
        }
      }
    })();

    return () => controller.abort();
  }, [client, projectId, refreshPendingActions, refreshProjectChanges, runId, server.mode]);

  useEffect(() => {
    if (!runIsActive) return undefined;

    const stopOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      void cancelRun();
    };

    window.addEventListener('keydown', stopOnEscape);
    return () => window.removeEventListener('keydown', stopOnEscape);
  }, [runIsActive]);

  const selectToolCall = (toolCallId: string) => {
    if (projectId && sessionId && runId) {
      setSelectedObject({ type: 'toolCall', projectId, sessionId, runId, toolCallId });
    }
  };

  const isSelected = (toolCallId: string) => selectedObject.type === 'toolCall' && selectedObject.toolCallId === toolCallId;

  const reviewDiff = (path = 'src/middleware/auth.ts') => {
    setActiveInspectorTab('diff');
    if (projectId) {
      setSelectedObject({ type: 'file', projectId, path });
    }
  };

  const decideLiveApproval = async (confirmationId: string, decision: 'approve' | 'deny') => {
    if (!runId) return;
    setRunActionError(null);
    try {
      await decidePendingAction(runId, confirmationId, decision);
      if (projectId) {
        await refreshProjectChanges(projectId, runId);
      }
    } catch (error) {
      setRunActionError(error instanceof Error ? error.message : `Unable to ${decision} confirmation.`);
    }
  };

  const decideFixtureApproval = (decision: 'approve' | 'deny') => {
    setRunActionError(
      server.mode === 'fixture'
        ? `Demo approval is illustrative. Connect Control Plane to ${decision === 'approve' ? 'approve' : 'deny'} this change.`
        : `Select the requested action to ${decision === 'approve' ? 'approve' : 'deny'} this change.`,
    );
  };

  const createFollowUpRun = async () => {
    if (!projectId || !composerText.trim() || creatingRun) return;
    if (isOffline) {
      setRunActionError('Waggle Control Plane is not connected. Connect before sending tasks.');
      setConnectControlPlaneOpen(true);
      return;
    }
    if (modelNeedsConnection) {
      setRunActionError('Choose or connect a model before sending this task.');
      setConnectProviderOpen(true);
      return;
    }

    setCreatingRun(true);
    setRunActionError(null);
    try {
      const nextRunId = await createWorkbenchRun(projectId, createComposerRunOptions({
        selectedAgent,
        selectedModel,
        currentProvider,
        reasoningEffort,
        sessionId: sessionId === 'sdk' ? undefined : sessionId,
        task: composerText,
      }));
      setComposerText('');
      navigate(`/workbench/${projectId}/session/${nextRunId.sessionId ?? sessionId ?? 'sdk'}/run/${nextRunId.runId}`);
    } catch (error) {
      setRunActionError(describeComposerSendError(error, 'follow-up'));
    } finally {
      setCreatingRun(false);
    }
  };

  const sendFollowUpOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void createFollowUpRun();
  };

  const handleComposerAction = () => {
    if (isOffline) {
      setConnectControlPlaneOpen(true);
      return;
    }
    if (runIsActive) {
      void cancelRun();
      return;
    }
    void createFollowUpRun();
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
      <div className="z-10 flex h-12 flex-shrink-0 items-center justify-between border-b border-wg-border-subtle bg-wg-bg-surface px-5" onClick={(event) => event.stopPropagation()}>
        <div>
          <div className="flex items-center gap-3">
            <span className="font-medium text-wg-text-primary">{sessionTitle}</span>
            <span className={needsApproval ? 'flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-wg-honey' : 'flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-wg-text-muted'}>
              <span className={needsApproval ? 'h-1.5 w-1.5 rounded-full bg-wg-honey' : 'h-1.5 w-1.5 rounded-full bg-wg-text-faint'} />
              {liveRunState ? taskStatusLabel(liveRunState.status) : isOffline ? 'Offline draft' : 'Ready'}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-wg-text-muted">
            {modelLabel}
            <span className="ml-2 text-wg-text-faint">{liveRunState ? `${liveRunState.lastSequence} updates` : isFixture ? packageLabel : 'Waiting for events'}</span>
            {developerMode && <span className="ml-2 font-mono text-wg-text-faint">run {runId}</span>}
          </div>
        </div>
      </div>

      <div className="flex h-8 select-none items-center gap-3 border-b border-wg-border-subtle bg-wg-bg-panel px-5 text-[11px] text-wg-text-muted" onClick={(event) => { event.stopPropagation(); setActiveInspectorTab('activity'); }}>
        <span className={needsApproval ? 'font-medium text-wg-honey' : 'font-medium text-wg-text-secondary'}>{runLoopSummary.label}</span>
        <span className="text-wg-text-faint">·</span>
        <span className="truncate">{runLoopSummary.detail}</span>
        <div className="ml-auto flex items-center gap-1.5 overflow-hidden">
          {runLoopSummary.chips.slice(0, 3).map((chip) => <span key={chip} className="rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-0.5 font-mono text-[10px] text-wg-text-muted">{chip}</span>)}
        </div>
      </div>

      {isOffline && (
        <div className="border-b border-wg-border-subtle bg-wg-bg-surface px-6 py-3" onClick={(event) => event.stopPropagation()}>
          <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center gap-3 rounded-lg border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs text-wg-honey">
            <span className="font-medium">Waggle Control Plane is not connected.</span>
            <span className="text-wg-text-secondary">Connect before sending tasks.</span>
            <button type="button" onClick={() => setConnectControlPlaneOpen(true)} className="ml-auto rounded border border-wg-honey/40 px-2 py-1 font-medium hover:bg-wg-honey/10">Connect Control Plane</button>
            <button type="button" onClick={() => setConnectControlPlaneOpen(true)} className="rounded border border-wg-border-subtle px-2 py-1 text-wg-text-secondary hover:bg-wg-bg-surface">Edit Server URL</button>
            <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-2 py-1 text-wg-text-secondary hover:bg-wg-bg-surface">Diagnostics</button>
          </div>
        </div>
      )}

      {(liveRunState || liveRunError) && (
        <div className="border-b border-wg-border-subtle bg-wg-bg-surface px-6 py-3" onClick={(event) => event.stopPropagation()}>
          {liveRunError ? (
            <RunErrorNoticePanel notice={liveRunError} onOpenDiagnostics={() => setDiagnosticsOpen(true)} />
          ) : (
            <div className="flex items-center gap-3 overflow-x-auto text-xs text-wg-text-muted">
              <span>Live task updates</span>
              {liveRunState?.events.slice(-5).map((event, index) => (
                <span key={`${event.kind}-${event.kind === 'run_event' ? event.sequence : index}`} className="rounded border border-wg-border-subtle bg-wg-bg-panel px-2 py-1 font-mono">
                  {event.kind === 'run_event' ? `${event.sequence}:${developerMode ? event.type : humanizeRunEvent(event.type)}` : 'unknown'}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex-1 space-y-6 overflow-y-auto scroll-smooth p-6">
        {liveRunState && liveRunState.events.length > 0 ? (
          <div className="mx-auto w-full max-w-4xl space-y-3">
            {liveRunState.pendingConfirmations.length > 0 && (
              <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4">
                <div className="mb-3 text-sm font-medium text-wg-text-primary">Action required</div>
                <div className="space-y-2">
                  {liveRunState.pendingConfirmations.map((confirmation, index) => {
                    const confirmationIdValue = confirmationId(confirmation, index);
                    const path = confirmationPath(confirmation);
                    return (
                      <div key={confirmationIdValue}>
                        <ToolCallCard
                          id={confirmationIdValue}
                          selected={isSelected(confirmationIdValue)}
                          mode="ask"
                          toolName={confirmationToolName(confirmation)}
                          summary={confirmationSummary(confirmation)}
                          targetLabel={path}
                          onSelect={selectToolCall}
                          onReviewDiff={() => reviewDiff(path)}
                          onApprove={() => void decideLiveApproval(confirmationIdValue, 'approve')}
                          onDeny={() => void decideLiveApproval(confirmationIdValue, 'deny')}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-sm font-medium text-wg-text-primary">Conversation Timeline</div>
                <span className="text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">{taskStatusLabel(liveRunState.status)}</span>
              </div>
              <div className="space-y-2">
                {liveRunState.events.map((event, index) => {
                  const eventText = extractRunEventText(event);
                  return (
                  <button key={`${event.kind}-${event.kind === 'run_event' ? event.sequence : index}`} type="button" className="flex w-full items-start gap-3 rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2 text-left transition-colors hover:border-wg-border-default">
                      <span className="mt-0.5 w-10 flex-shrink-0 font-mono text-[10px] text-wg-text-faint">{event.kind === 'run_event' ? `#${event.sequence}` : '#?'}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-wg-text-primary">{event.kind === 'run_event' ? humanizeRunEvent(event.type) : 'Unknown activity'}</span>
                        <span className={eventText ? 'mt-1 block whitespace-pre-wrap text-[13px] leading-relaxed text-wg-text-secondary' : 'mt-0.5 block truncate font-mono text-[11px] text-wg-text-muted'}>
                          {eventText || (developerMode && event.kind === 'run_event' ? JSON.stringify(event.payload) : 'Waiting for agent output details.')}
                        </span>
                      </span>
                  </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : isFixture ? (
          <>
            <div className="mx-auto flex w-full max-w-4xl gap-4">
              <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-wg-bg-surface text-xs font-semibold text-wg-text-primary shadow-sm border border-wg-border-subtle">
                U
              </div>
              <div className="flex-1 pt-1">
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-wg-text-muted">User</div>
                <div className="text-[14px] leading-relaxed text-wg-text-primary">
                  Refactor the authentication middleware to use standard fetch API instead of node-fetch.
                </div>
              </div>
            </div>

            <div className="mx-auto flex w-full max-w-4xl gap-4">
              <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-b from-wg-honey/20 to-transparent border border-wg-honey/30 text-wg-honey shadow-sm">
                <span className="font-mono text-xs font-bold">W</span>
              </div>
              <div className="flex-1 pt-1">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-wg-text-muted">
                  Assistant
                  <span className="text-[10px] font-medium normal-case tracking-normal text-wg-text-faint animate-pulse">streaming...</span>
                </div>
                <div className="space-y-5 text-[14px] leading-relaxed text-wg-text-primary">
                  <p>
                    I understand. I need to modify the authentication middleware to replace <code className="rounded-md border border-wg-border-subtle bg-wg-bg-surface px-1.5 py-0.5 font-mono text-[13px] text-wg-text-secondary">node-fetch</code> with the standard native <code className="rounded-md border border-wg-border-subtle bg-wg-bg-surface px-1.5 py-0.5 font-mono text-[13px] text-wg-text-secondary">fetch</code> API.
                  </p>

                  <ToolCallCard id="call_123" selected={isSelected('call_123')} mode="allow" toolName="workspace.read" summary="Read src/middleware/auth.ts from the project workspace." targetLabel="src/middleware/auth.ts" onSelect={selectToolCall} />

                  <p>
                    I have read the file. I will now modify it to use the global <code className="rounded-md border border-wg-border-subtle bg-wg-bg-surface px-1.5 py-0.5 font-mono text-[13px] text-wg-text-secondary">fetch</code> API.
                  </p>

                  <ToolCallCard
                    id="call_124"
                    selected={isSelected('call_124')}
                    mode="ask"
                    toolName="workspace.patch"
                    summary="The agent wants to modify src/middleware/auth.ts."
                    targetLabel="src/middleware/auth.ts"
                    onSelect={selectToolCall}
                    onReviewDiff={() => reviewDiff('src/middleware/auth.ts')}
                    onApprove={() => decideFixtureApproval('approve')}
                    onDeny={() => decideFixtureApproval('deny')}
                  />
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="mx-auto w-full max-w-4xl rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-5 text-sm text-wg-text-muted">
            {liveRunError ? 'Live task updates are unavailable. Open Diagnostics for connection details.' : 'Waiting for live run events from the Control Plane. No conversation, tool activity, or approval has been reported yet.'}
          </div>
        )}
      </div>

      <div className="z-10 flex-shrink-0 border-t border-wg-border-subtle bg-wg-bg-app p-4 pb-6" onClick={(event) => event.stopPropagation()}>
        <div className="relative mx-auto w-full max-w-4xl rounded-xl border border-wg-border-default bg-wg-bg-surface shadow-sm focus-within:border-wg-honey/50 focus-within:ring-1 focus-within:ring-wg-honey/20 transition-all">
          {runActionError && <RunErrorNoticePanel notice={runActionError} onOpenDiagnostics={() => setDiagnosticsOpen(true)} className="mb-3 mx-3 mt-3" />}
          <textarea
            value={composerText}
            onChange={(event) => setComposerText(event.target.value)}
            onKeyDown={sendFollowUpOnEnter}
            className="h-[70px] w-full resize-none rounded-t-xl border-0 bg-transparent py-4 pl-4 pr-12 text-[14px] text-wg-text-primary transition-all focus:outline-none placeholder:text-wg-text-muted"
            placeholder={isOffline ? 'Draft a task. Connect to send it.' : 'Ask Waggle to…  Use @ to reference files or / for commands.'}
            disabled={creatingRun}
          />
          <button type="button" onClick={handleComposerAction} disabled={!runIsActive && !canSubmitFollowUp} className={runIsActive ? 'absolute right-3 top-3 rounded-lg border border-wg-honey/40 bg-wg-honey/10 p-2 text-wg-honey transition-colors hover:bg-wg-honey/15' : isOffline ? 'absolute right-3 top-3 rounded-lg border border-wg-honey/40 bg-wg-honey/10 px-3 py-2 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-50' : 'absolute right-3 top-3 rounded-lg bg-wg-honey p-2 text-[#1a1510] transition-colors hover:bg-wg-honey-soft disabled:cursor-not-allowed disabled:opacity-50 disabled:bg-wg-bg-panel disabled:text-wg-text-muted'} title={runIsActive ? 'Stop current response' : isOffline ? 'Connect Control Plane' : modelNeedsConnection ? 'Choose or connect a model' : 'Send message'}>
            {runIsActive ? <StopCircle size={16} /> : isOffline ? 'Connect' : <Send size={16} />}
          </button>
          <ComposerSelectors />
        </div>
      </div>
    </div>
  );
}
