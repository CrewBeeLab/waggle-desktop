import { useEffect, useState } from 'react';
import type { RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { useNavigate, useParams } from 'react-router-dom';
import { Check, Send, StopCircle } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { useSelectedModelLabel } from '@/features/models/components/ModelProviderControls';
import { ComposerSelectors } from '@/features/runs/components/ComposerSelectors';
import { ToolCallCard } from '@/features/runs/components/ToolCallCard';
import { demoRunContext } from '@/shared/fixtures/demo-workspace';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

const taskStatusLabel = (status?: string) => {
  if (!status) return 'Waiting for approval';
  if (status.includes('confirm') || status.includes('wait')) return 'Waiting for approval';
  if (status.includes('run')) return 'Running';
  if (status.includes('fail')) return 'Failed';
  if (status.includes('succeed') || status.includes('complete')) return 'Completed';
  return status.replace(/[_-]+/g, ' ');
};

const humanizeRunEvent = (type: string) => {
  const normalized = type.toLowerCase();
  if (normalized.includes('provider') && normalized.includes('surface')) return 'Capability scope prepared';
  if (normalized.includes('boundary')) return 'Scope prepared';
  if (normalized.includes('worker')) return 'Worker started';
  if (normalized.includes('tool') && normalized.includes('started')) return 'Agent used a tool';
  if (normalized.includes('confirmation')) return 'Needs your approval';
  if (normalized.includes('evidence')) return 'Audit updated';
  if (normalized.includes('terminal') || normalized.includes('complete')) return 'Task completed';
  return type.replace(/[._-]+/g, ' ');
};

const jsonRecord = (value: unknown): Record<string, unknown> | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
};

const jsonString = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);

const firstText = (...values: unknown[]) => {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
};

const extractRunEventText = (event: RunViewState['events'][number]) => {
  if (event.kind !== 'run_event') return '';
  const payload = jsonRecord(event.payload);
  const message = jsonRecord(payload?.message);
  const delta = jsonRecord(payload?.delta);
  const output = jsonRecord(payload?.output);
  const result = jsonRecord(payload?.result);

  return firstText(
    payload?.text,
    payload?.content,
    payload?.delta,
    payload?.summary,
    payload?.message,
    message?.content,
    message?.text,
    delta?.content,
    delta?.text,
    output?.content,
    output?.text,
    result?.summary,
    result?.content,
  );
};

const confirmationPath = (confirmation: unknown) => {
  const record = jsonRecord(confirmation);
  const direct = jsonString(record?.path, jsonString(record?.filePath, jsonString(record?.target)));
  if (direct) return direct;
  const payload = jsonRecord(record?.payload);
  return jsonString(payload?.path, jsonString(payload?.filePath, jsonString(payload?.target, 'pending-change')));
};

const confirmationSummary = (confirmation: unknown) => {
  const record = jsonRecord(confirmation);
  return jsonString(record?.summary, jsonString(record?.requestedAction, 'The agent wants to perform an action that needs your approval.'));
};

export function RunConsolePage() {
  const { projectId, sessionId, runId } = useParams();
  const navigate = useNavigate();
  const setRunId = useUIStore((state) => state.setRunId);
  const selectedObject = useUIStore((state) => state.selectedObject);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setActiveInspectorTab = useUIStore((state) => state.setActiveInspectorTab);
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
  const createWorkbenchRun = useWaggleRuntimeStore((state) => state.createWorkbenchRun);
  const refreshPendingActions = useWaggleRuntimeStore((state) => state.refreshPendingActions);
  const refreshProjectChanges = useWaggleRuntimeStore((state) => state.refreshProjectChanges);
  const decidePendingAction = useWaggleRuntimeStore((state) => state.decidePendingAction);
  const [liveRunState, setLiveRunState] = useState<RunViewState | null>(null);
  const [liveRunError, setLiveRunError] = useState<string | null>(null);
  const [composerText, setComposerText] = useState('');
  const [creatingRun, setCreatingRun] = useState(false);
  const [runActionError, setRunActionError] = useState<string | null>(null);
  const isFixture = server.mode === 'fixture';
  const recentEventTypes = liveRunState?.events.filter((event) => event.kind === 'run_event').map((event) => event.type.toLowerCase()) ?? [];
  const hasBoundary = recentEventTypes.some((type) => type.includes('boundary'));
  const hasWorker = recentEventTypes.some((type) => type.includes('worker') || type.includes('running'));
  const needsApproval = (liveRunState?.pendingConfirmations.length ?? 0) > 0 || String(liveRunState?.status ?? '').includes('confirmation');
  const packageLabel = isFixture ? demoRunContext.packageRef : (agentPackages[0]?.displayName ?? agentPackages[0]?.id ?? 'Control Plane default package');
  const taskTitle = selectedObject.type === 'run' && selectedObject.runId === runId ? `Task ${runId}` : 'Task Console';
  const currentProvider = modelProviders.find((provider) => provider.id === selectedModel.providerId);
  const currentModel = currentProvider?.models.find((model) => model.modelId === selectedModel.modelId);
  const modelNeedsConnection = !currentProvider || !currentModel || currentModel.disabled || currentProvider.status === 'missing_key' || currentProvider.status === 'invalid_key' || currentProvider.status === 'disabled';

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
          setLiveRunError(error instanceof Error ? error.message : 'Unable to watch run events.');
        }
      }
    })();

    return () => controller.abort();
  }, [client, projectId, refreshPendingActions, refreshProjectChanges, runId, server.mode]);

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
        ? `Fixture approval is illustrative. Connect to a live Control Plane to ${decision === 'approve' ? 'approve' : 'deny'} this change.`
        : `Select the live pending confirmation from Pending Actions to ${decision === 'approve' ? 'approve' : 'deny'} this change.`,
    );
  };

  const createFollowUpRun = async () => {
    if (!projectId || !composerText.trim() || server.mode === 'fixture') return;
    if (modelNeedsConnection) {
      setRunActionError('Choose or connect a model before sending this task.');
      setConnectProviderOpen(true);
      return;
    }

    setCreatingRun(true);
    setRunActionError(null);
    try {
      const nextRunId = await createWorkbenchRun(projectId, {
        agentPackageId: selectedAgent.agentPackageId,
        agentId: selectedAgent.agentId,
        teamId: selectedAgent.teamId,
        sessionId: sessionId === 'sdk' ? undefined : sessionId,
        task: composerText,
        model: {
          ...selectedModel,
          baseURL: currentProvider?.baseURL,
          credentialEnvKey: currentProvider?.credentialEnvKey,
        },
        reasoningEffort,
      });
      setComposerText('');
      navigate(`/workbench/${projectId}/session/${nextRunId.sessionId ?? sessionId ?? 'sdk'}/run/${nextRunId.runId}`);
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
      <div className="z-10 flex h-12 flex-shrink-0 items-center justify-between border-b border-wg-border-subtle bg-wg-bg-surface px-5" onClick={(event) => event.stopPropagation()}>
        <div>
          <div className="flex items-center gap-3">
            <span className="font-medium text-wg-text-primary">{isFixture ? 'Refactor task' : taskTitle}</span>
            <span className="flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-wg-honey">
              <span className="h-1.5 w-1.5 rounded-full bg-wg-honey" />
              {liveRunState ? taskStatusLabel(liveRunState.status) : isFixture ? taskStatusLabel(undefined) : 'Waiting for events'}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-wg-text-muted">
            {selectedAgent.agentId ?? 'Control Plane default agent'} · {modelLabel} · {reasoningEffort}
            <span className="ml-2 text-wg-text-faint">{liveRunState ? `${liveRunState.lastSequence} task updates` : isFixture ? packageLabel : 'Waiting for Control Plane events'}</span>
            {developerMode && <span className="ml-2 font-mono text-wg-text-faint">run {runId}</span>}
          </div>
        </div>
        <button type="button" onClick={() => void cancelRun()} disabled={server.mode === 'fixture'} className="flex items-center gap-1.5 rounded border border-wg-border-subtle bg-transparent px-2.5 py-1.5 text-xs font-medium text-wg-text-muted transition-colors hover:border-wg-danger/35 hover:text-wg-danger disabled:cursor-not-allowed disabled:opacity-50">
          <StopCircle size={14} />
          Stop
        </button>
      </div>

      <div className="flex h-7 select-none items-center gap-2 border-b border-wg-border-subtle bg-wg-bg-panel px-5 font-mono text-[11px] text-wg-text-muted" onClick={(event) => event.stopPropagation()}>
        <span className={hasBoundary || isFixture ? 'flex items-center gap-1' : 'flex items-center gap-1 text-wg-text-faint'}><Check size={12} /> Scope prepared</span>
        <span className="text-wg-text-faint">→</span>
        <span className={hasWorker || isFixture ? 'flex items-center gap-1' : 'flex items-center gap-1 text-wg-text-faint'}><Check size={12} /> Worker started</span>
        <span className="text-wg-text-faint">→</span>
        <span className={needsApproval || isFixture ? 'flex items-center gap-1 text-wg-honey' : 'flex items-center gap-1 text-wg-text-faint'}><span className={needsApproval || isFixture ? 'h-1.5 w-1.5 rounded-full bg-wg-honey' : 'h-1.5 w-1.5 rounded-full bg-wg-border-default'} /> Needs approval</span>
      </div>

      {(liveRunState || liveRunError) && (
        <div className="border-b border-wg-border-subtle bg-wg-bg-surface px-6 py-3" onClick={(event) => event.stopPropagation()}>
          {liveRunError ? (
            <div className="rounded border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs text-wg-honey">
              Live task updates are unavailable. Open Doctor for connection details: {liveRunError}
            </div>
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
                <div className="mb-3 text-sm font-medium text-wg-text-primary">Needs approval</div>
                <div className="space-y-2">
                  {liveRunState.pendingConfirmations.map((confirmation, index) => {
                    const record = jsonRecord(confirmation);
                    const confirmationId = jsonString(record?.id, jsonString(record?.confirmationId, `confirmation-${index}`));
                    const path = confirmationPath(confirmation);
                    return (
                      <div key={confirmationId}>
                        <ToolCallCard
                          id={confirmationId}
                          selected={isSelected(confirmationId)}
                          mode="ask"
                          toolName={jsonString(record?.toolName, 'workspace.patch')}
                          summary={confirmationSummary(confirmation)}
                          targetLabel={path}
                          onSelect={selectToolCall}
                          onReviewDiff={() => reviewDiff(path)}
                          onApprove={() => void decideLiveApproval(confirmationId, 'approve')}
                          onDeny={() => void decideLiveApproval(confirmationId, 'deny')}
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
            {liveRunError ? 'Live task updates are unavailable. Open Doctor for connection details.' : 'Waiting for live run events from the Control Plane. No conversation, tool activity, or approval has been reported yet.'}
          </div>
        )}
      </div>

      <div className="z-10 flex-shrink-0 border-t border-wg-border-subtle bg-wg-bg-app p-4 pb-6" onClick={(event) => event.stopPropagation()}>
        <div className="relative mx-auto w-full max-w-4xl rounded-xl border border-wg-border-default bg-wg-bg-surface shadow-sm focus-within:border-wg-honey/50 focus-within:ring-1 focus-within:ring-wg-honey/20 transition-all">
          {runActionError && <div className="mb-3 mx-3 mt-3 rounded border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs text-wg-honey">{runActionError}</div>}
          <div className="absolute left-4 top-[-10px] flex items-center gap-1.5 bg-wg-bg-app px-2 font-mono text-[10px] uppercase tracking-wider text-wg-text-faint rounded-full border border-wg-border-subtle">
            <span className={server.mode === 'live' ? 'h-1.5 w-1.5 rounded-full bg-wg-success' : 'h-1.5 w-1.5 rounded-full bg-wg-honey'} />
             {server.mode === 'live' ? 'Ask Waggle to start a new task' : 'Fixture mode: connect to send tasks'}
          </div>
          <textarea
            value={composerText}
            onChange={(event) => setComposerText(event.target.value)}
            className="h-[70px] w-full resize-none rounded-t-xl border-0 bg-transparent py-4 pl-4 pr-12 text-[14px] text-wg-text-primary transition-all focus:outline-none placeholder:text-wg-text-muted"
            placeholder="Ask Waggle to…  Use @ to reference files or / for commands."
            disabled={server.mode === 'fixture' || creatingRun}
          />
          <button type="button" onClick={() => void createFollowUpRun()} disabled={server.mode === 'fixture' || creatingRun || !composerText.trim() || modelNeedsConnection} className="absolute right-3 top-3 rounded-lg bg-wg-honey p-2 text-[#1a1510] transition-colors hover:bg-wg-honey-soft disabled:cursor-not-allowed disabled:opacity-50 disabled:bg-wg-bg-panel disabled:text-wg-text-muted" title={modelNeedsConnection ? 'Choose or connect a model' : 'Send task'}>
            <Send size={16} />
          </button>
          <ComposerSelectors />
        </div>
      </div>
    </div>
  );
}
