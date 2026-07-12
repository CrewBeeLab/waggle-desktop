import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { RunEvent as SdkRunEvent } from '@crewbeelab/waggle-sdk/contracts';
import type { ParsedRunEvent } from '@crewbeelab/waggle-sdk/events';
import { reduceRunViewState, type ClientRunEvent, type RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Send, StopCircle } from 'lucide-react';
import { useUIStore, type ToolInspectorSnapshot } from '@/app/state/ui-store';
import { useSelectedModelLabel } from '@/features/models/components/ModelProviderControls';
import { ComposerSelectors } from '@/features/runs/components/ComposerSelectors';
import { RunErrorNoticePanel } from '@/features/runs/components/RunErrorNoticePanel';
import { createComposerRunOptions, resolveComposerModel } from '@/features/runs/composer-run-request';
import { ChatStream } from '@/features/runs/components/ChatStream';
import type { ChatMessage } from '@/features/runs/components/ChatStream';
import { ToolCallCard } from '@/features/runs/components/ToolCallCard';
import { describeComposerSendError, describeLiveRunError, type RunErrorNotice } from '@/features/runs/run-error-view-model';
import { deriveRunLoopSummary } from '@/features/runs/run-view-model';
import type { TimelineToolCallRecord } from '@/features/runs/timeline-segments';
import { demoRunContext } from '@/shared/fixtures/demo-workspace';
import { extractLatestRunId } from '@/shared/waggle/runtime-projections';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

const toClientRunEvent = (event: ParsedRunEvent): ClientRunEvent => {
  if ('raw' in event) return { kind: 'unknown', raw: event.raw };
  const runEvent = event as SdkRunEvent;
  return {
    kind: 'run_event',
    id: runEvent.id,
    runId: runEvent.runId,
    sequence: runEvent.sequence,
    type: runEvent.type,
    timestamp: runEvent.timestamp,
    payload: runEvent.payload,
    raw: runEvent,
  };
};

const firstNonEmpty = (...values: Array<string | undefined>) => values.find((value) => typeof value === 'string' && value.trim())?.trim();
const record = (value: unknown): Record<string, unknown> | undefined => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined);

export function RunConsolePage() {
  const { projectId, sessionId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const setRunId = useUIStore((state) => state.setRunId);
  const selectedStoreRunId = useUIStore((state) => state.selectedRunId);
  const selectedObject = useUIStore((state) => state.selectedObject);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setSelectedToolDetail = useUIStore((state) => state.setSelectedToolDetail);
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
  const projectChanges = useWaggleRuntimeStore((state) => state.projectChanges);
  const pendingActions = useWaggleRuntimeStore((state) => state.pendingActions);
  const decidePendingAction = useWaggleRuntimeStore((state) => state.decidePendingAction);
  const [liveRunState, setLiveRunState] = useState<RunViewState | null>(null);
  const [liveTimelineEvents, setLiveTimelineEvents] = useState<RunViewState['events']>([]);
  const [liveToolCalls, setLiveToolCalls] = useState<TimelineToolCallRecord[]>([]);
  const [liveRunError, setLiveRunError] = useState<RunErrorNotice | null>(null);
  const pendingLiveRunStateRef = useRef<RunViewState | null>(null);
  const liveRunStateFrameRef = useRef<number | null>(null);
  const liveRunStateTimerRef = useRef<number | null>(null);
  const liveToolCallsTimerRef = useRef<number | null>(null);
  const lastLiveRunStateFlushAtRef = useRef(0);
  const conversationScrollRef = useRef<HTMLDivElement | null>(null);
  const conversationContentRef = useRef<HTMLDivElement | null>(null);
  const shouldStickToBottomRef = useRef(true);
  const [sessionMessages, setSessionMessages] = useState<ChatMessage[]>([]);
  const [optimisticMessages, setOptimisticMessages] = useState<ChatMessage[]>([]);
  const [composerText, setComposerText] = useState('');
  const [creatingRun, setCreatingRun] = useState(false);
  const [runActionError, setRunActionError] = useState<RunErrorNotice | string | null>(null);
  const [localRunId, setLocalRunId] = useState<string | undefined>();
  const [recoveredRunId, setRecoveredRunId] = useState<string | undefined>();
  const [reviewedChangeTargets, setReviewedChangeTargets] = useState<Set<string>>(() => new Set());
  const isFixture = server.mode === 'fixture';
  const isOffline = server.mode === 'fixture' || server.status !== 'connected';
  const needsApproval = (liveRunState?.pendingConfirmations.length ?? 0) > 0 || String(liveRunState?.status ?? '').includes('confirmation');
  const packageLabel = isFixture ? demoRunContext.packageRef : (agentPackages[0]?.displayName ?? agentPackages[0]?.id ?? 'Control Plane default package');
  const activeSession = sessions.find((session) => session.id === sessionId);
  const sessionTitle = activeSession?.title ?? 'Current Session';
  const routeRunId = new URLSearchParams(location.search).get('runId') ?? undefined;
  const routeState = record(location.state);
  const routeOptimisticRunId = typeof routeState?.runId === 'string' ? routeState.runId : undefined;
  const routeOptimisticUserMessage = typeof routeState?.optimisticUserMessage === 'string' ? routeState.optimisticUserMessage.trim() : undefined;
  const selectedObjectRunId = selectedObject.type === 'run' && selectedObject.sessionId === sessionId ? selectedObject.runId : undefined;
  const pendingActionRunId = pendingActions.find((action) => action.runId && action.runId !== 'run')?.runId;
  const runId = firstNonEmpty(localRunId, routeRunId, selectedObjectRunId, selectedStoreRunId, activeSession?.runId, recoveredRunId, pendingActionRunId);
  const routeSessionUnavailable = Boolean(sessionId && sessionId !== 'sdk' && sessions.length > 0 && !activeSession);

  const { currentProvider, modelNeedsConnection } = resolveComposerModel(modelProviders, selectedModel);
  const hasTerminalRunEvent = Boolean(liveRunState?.events.some((event) => event.kind === 'run_event' && ['run.succeeded', 'run.completed', 'run.failed', 'run.cancelled', 'run.expired'].includes(event.type)));
  const runIsActive = Boolean(liveRunState && !liveRunState.completed && !liveRunState.failed && !hasTerminalRunEvent && server.mode === 'live');
  const canSubmitFollowUp = (isOffline || Boolean(composerText.trim())) && !creatingRun;
  const runLoopSummary = deriveRunLoopSummary(liveRunState, { disconnected: isOffline, fixture: isFixture, streamError: Boolean(liveRunError) });
  const displayEvents = liveTimelineEvents.length > 0 ? liveTimelineEvents : liveRunState?.events ?? [];
  const liveRunHasEvents = Boolean(runId && displayEvents.some((event) => event.kind === 'run_event' && event.runId === runId));
  const stableSessionMessages = sessionMessages.filter((message) => {
    if (message.role !== 'assistant') return true;
    if (!runId) return true;
    if (liveRunHasEvents && (!message.runId || message.runId === runId)) return false;
    if (!hasTerminalRunEvent && message.runId === runId) return false;
    return true;
  });
  const visibleMessages = [...stableSessionMessages, ...optimisticMessages];
  const hasConversation = displayEvents.length > 0 || visibleMessages.length > 0;

  const scrollConversationToBottom = (behavior: ScrollBehavior = 'auto') => {
    const container = conversationScrollRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior });
  };

  const updateStickToBottom = () => {
    const container = conversationScrollRef.current;
    if (!container) return;
    const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
    shouldStickToBottomRef.current = distanceFromBottom < 96;
  };

  const scheduleLiveRunStateFlush = (state: RunViewState) => {
    pendingLiveRunStateRef.current = state;
    if (liveRunStateFrameRef.current !== null || liveRunStateTimerRef.current !== null) return;

    const scheduleFrame = () => {
      liveRunStateTimerRef.current = null;
      liveRunStateFrameRef.current = window.requestAnimationFrame(() => {
        liveRunStateFrameRef.current = null;
        const nextState = pendingLiveRunStateRef.current;
        if (nextState) {
          lastLiveRunStateFlushAtRef.current = performance.now();
          setLiveRunState(nextState);
        }
      });
    };

    const elapsed = performance.now() - lastLiveRunStateFlushAtRef.current;
    if (elapsed >= 50) scheduleFrame();
    else liveRunStateTimerRef.current = window.setTimeout(scheduleFrame, 50 - elapsed);
  };

  const loadSessionMessages = async () => {
    if (!sessionId || sessionId === 'sdk' || server.mode === 'fixture') {
      setSessionMessages([]);
      return;
    }

    const response = await client.sdk.sessions.messages(sessionId).catch(() => undefined);
    const responseRecord = response && typeof response === 'object' && !Array.isArray(response) ? response as Record<string, unknown> : undefined;
    const rawMessages = Array.isArray(responseRecord?.messages) ? responseRecord.messages : [];
    const messages = rawMessages.flatMap((item): ChatMessage[] => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
      const record = item as Record<string, unknown>;
      const role = record.role === 'user' || record.role === 'assistant' ? record.role : undefined;
      const content = typeof record.content === 'string' ? record.content.trim() : '';
      const metadata = record.metadata && typeof record.metadata === 'object' && !Array.isArray(record.metadata) ? record.metadata as Record<string, unknown> : undefined;
      const messageRunId = typeof metadata?.runId === 'string' ? metadata.runId : undefined;
      return role && content ? [{ role, content, runId: messageRunId }] : [];
    });
    setSessionMessages(messages);
    setOptimisticMessages((current) => current.filter((optimistic) => !messages.some((message) => message.role === optimistic.role && (!message.runId || !optimistic.runId || message.runId === optimistic.runId) && (message.content === optimistic.content || optimistic.pending))));
  };

  const loadLiveToolCalls = async (targetRunId: string) => {
    const response = await client.sdk.runs.toolCalls(targetRunId).catch(() => undefined);
    const responseRecord = response && typeof response === 'object' && !Array.isArray(response) ? response as Record<string, unknown> : undefined;
    const rawToolCalls = Array.isArray(responseRecord?.toolCalls) ? responseRecord.toolCalls : [];
    setLiveToolCalls(rawToolCalls.filter((item): item is TimelineToolCallRecord => Boolean(item && typeof item === 'object' && !Array.isArray(item))));
  };

  const scheduleLiveToolCallsRefresh = (targetRunId: string) => {
    if (liveToolCallsTimerRef.current !== null) return;
    liveToolCallsTimerRef.current = window.setTimeout(() => {
      liveToolCallsTimerRef.current = null;
      void loadLiveToolCalls(targetRunId);
    }, 500);
  };

  const appendLiveTimelineEvent = (event: ClientRunEvent) => {
    if (event.kind !== 'run_event') return;
    setLiveTimelineEvents((current) => {
      const existingIndex = current.findIndex((item) => item.kind === 'run_event' && (item.id === event.id || (item.runId === event.runId && item.sequence === event.sequence)));
      const next = existingIndex >= 0 ? current.slice() : [...current, event];
      if (existingIndex >= 0) next[existingIndex] = event;
      return next.sort((left, right) => {
        const leftSequence = left.kind === 'run_event' ? left.sequence : Number.MAX_SAFE_INTEGER;
        const rightSequence = right.kind === 'run_event' ? right.sequence : Number.MAX_SAFE_INTEGER;
        return leftSequence - rightSequence;
      });
    });
  };

  useEffect(() => {
    setLocalRunId(undefined);
    setRecoveredRunId(undefined);
    setReviewedChangeTargets(new Set());
    shouldStickToBottomRef.current = true;
    window.requestAnimationFrame(() => scrollConversationToBottom('auto'));
  }, [projectId, sessionId]);

  useEffect(() => {
    shouldStickToBottomRef.current = true;
    window.requestAnimationFrame(() => scrollConversationToBottom('auto'));
  }, [runId]);

  useEffect(() => {
    const content = conversationContentRef.current;
    if (!content) return undefined;
    const observer = new ResizeObserver(() => {
      if (!shouldStickToBottomRef.current) return;
      window.requestAnimationFrame(() => scrollConversationToBottom('auto'));
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!shouldStickToBottomRef.current) return;
    window.requestAnimationFrame(() => scrollConversationToBottom(runIsActive ? 'auto' : 'smooth'));
  }, [creatingRun, displayEvents.length, hasConversation, liveRunState?.lastSequence, runIsActive, visibleMessages.length]);

  useEffect(() => {
    if (runId || !sessionId || sessionId === 'sdk' || server.mode === 'fixture') return undefined;
    let cancelled = false;
    let timer: number | undefined;

    const recoverLatestRun = async () => {
      const runs = await client.sdk.sessions.runs(sessionId).catch(() => undefined);
      const latestRunId = extractLatestRunId(runs);
      if (!cancelled && latestRunId) {
        setRecoveredRunId(latestRunId);
        return;
      }
      if (!cancelled) timer = window.setTimeout(() => void recoverLatestRun(), 500);
    };

    void recoverLatestRun();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [client, runId, server.mode, sessionId]);

  useEffect(() => {
    if (runId) setRunId(runId);
    if (projectId && sessionId && runId) {
      setSelectedObject({ type: 'run', projectId, sessionId, runId });
    }
  }, [projectId, sessionId, runId, setRunId, setSelectedObject]);

  useEffect(() => {
    if (!routeOptimisticUserMessage || !routeOptimisticRunId || routeOptimisticRunId !== runId) return;
    setOptimisticMessages((current) => current.some((message) => message.role === 'user' && message.runId === routeOptimisticRunId && message.content === routeOptimisticUserMessage)
      ? current
      : [...current, { role: 'user', content: routeOptimisticUserMessage, runId: routeOptimisticRunId }]);
  }, [routeOptimisticRunId, routeOptimisticUserMessage, runId]);

  useEffect(() => {
    if (!runId || server.mode === 'fixture') {
      setLiveRunState(null);
      setLiveTimelineEvents([]);
      setLiveToolCalls([]);
      setLiveRunError(null);
      setOptimisticMessages([]);
      return;
    }

    if (projectId) {
      void refreshProjectChanges(projectId, runId);
    }

    const controller = new AbortController();
    setLiveRunState(null);
    setLiveTimelineEvents([]);
    pendingLiveRunStateRef.current = null;
    lastLiveRunStateFlushAtRef.current = 0;

    void (async () => {
      try {
        let state: RunViewState = {
          runId,
          status: 'unknown',
          lastSequence: 0,
          events: [],
          pendingConfirmations: [],
          completed: false,
          failed: false,
        };

        const applyEvent = (event: ClientRunEvent) => {
          appendLiveTimelineEvent(event);
          state = reduceRunViewState(state, event);
          scheduleLiveRunStateFlush(state);
          setLiveRunError(null);

          if (state.pendingConfirmations.length > 0) {
            void refreshPendingActions(runId);
          }
          scheduleLiveToolCallsRefresh(runId);
        };

        const pollMissingEvents = async () => {
          while (!controller.signal.aborted && !state.completed && !state.failed) {
            try {
              for await (const event of client.sdk.runs.events(runId, { afterSequence: state.lastSequence, includeDeveloperEvents: true, includeUnknown: true })) {
                applyEvent(toClientRunEvent(event));
              }
            } catch {
              // SSE remains the primary live path; polling is only a best-effort gap filler.
            }
            if (state.completed || state.failed) break;
            await new Promise((resolve) => window.setTimeout(resolve, 500));
          }
        };

        void pollMissingEvents();

        for await (const event of client.streamRun(runId, { afterSequence: 0, signal: controller.signal })) {
          applyEvent(event);

          if (state.completed) break;
        }
        await loadSessionMessages();
        await loadLiveToolCalls(runId);
      } catch (error) {
        if (!controller.signal.aborted) {
          setLiveRunError(describeLiveRunError(error));
        }
      }
    })();

    return () => {
      controller.abort();
      if (liveRunStateFrameRef.current !== null) {
        window.cancelAnimationFrame(liveRunStateFrameRef.current);
        liveRunStateFrameRef.current = null;
      }
      if (liveRunStateTimerRef.current !== null) {
        window.clearTimeout(liveRunStateTimerRef.current);
        liveRunStateTimerRef.current = null;
      }
      if (liveToolCallsTimerRef.current !== null) {
        window.clearTimeout(liveToolCallsTimerRef.current);
        liveToolCallsTimerRef.current = null;
      }
    };
  }, [client, projectId, refreshPendingActions, refreshProjectChanges, runId, server.mode, sessionId]);

  useEffect(() => {
    if (!runId || server.mode === 'fixture') return;
    scheduleLiveToolCallsRefresh(runId);
  }, [runId, server.mode, liveRunState?.lastSequence]);

  useEffect(() => {
    void loadSessionMessages();
  }, [sessionId, server.mode]);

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

  const selectToolCall = (toolCallId: string, detail?: ToolInspectorSnapshot) => {
    if (projectId && sessionId && runId) {
      setSelectedToolDetail(detail);
      setSelectedObject({ type: 'toolCall', projectId, sessionId, runId, toolCallId });
    }
  };

  const isSelected = (toolCallId: string) => selectedObject.type === 'toolCall' && selectedObject.toolCallId === toolCallId;

  const reviewDiff = (path = 'src/middleware/auth.ts') => {
    setReviewedChangeTargets((current) => new Set(current).add(path));
    setActiveInspectorTab('changes');
    if (projectId) {
      if (runId) void refreshProjectChanges(projectId, runId);
      setSelectedObject({ type: 'file', projectId, path });
    }
  };

  const canApproveConfirmation = (_confirmationId: string, target: string | undefined, requiredReview: 'diff' | 'command' | 'file' | 'none') => {
    if (requiredReview === 'none') return true;
    if (requiredReview === 'command') return Boolean(target && target !== 'pending-change');
    if (requiredReview === 'diff' || requiredReview === 'file') {
      if (!target || target === 'pending-change') return false;
      const relatedChange = projectChanges.changes.find((change) => change.path === target);
      return Boolean(relatedChange?.diff || (relatedChange && reviewedChangeTargets.has(target)));
    }
    return false;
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
    if (routeSessionUnavailable) {
      setRunActionError('This session is archived or unavailable. Choose an active session or create a new one before sending.');
      return;
    }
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
    const task = composerText.trim();
    try {
      const nextRunId = await createWorkbenchRun(projectId, createComposerRunOptions({
        selectedAgent,
        selectedModel,
        currentProvider,
        reasoningEffort,
        sessionId: sessionId === 'sdk' ? undefined : sessionId,
        task,
      }));
      setLocalRunId(nextRunId.runId);
      setComposerText('');
      setOptimisticMessages((current) => [...current, { role: 'user', content: task, runId: nextRunId.runId }]);
      // No URL change needed since we are staying in the same session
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
              {liveRunState ? runLoopSummary.label : isOffline ? 'Offline draft' : 'Ready'}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-wg-text-muted">
            {modelLabel}
            <span className="ml-2 text-wg-text-faint">{liveRunState ? runLoopSummary.detail : isFixture ? packageLabel : 'Ready'}</span>
            {developerMode && <span className="ml-2 font-mono text-wg-text-faint">run {runId}</span>}
          </div>
        </div>
      </div>

      {isOffline && (
        <div className="border-b border-wg-border-subtle bg-wg-bg-surface px-6 py-3" onClick={(event) => event.stopPropagation()}>
          <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center gap-3 rounded-md border border-wg-danger/30 bg-wg-danger/5 px-3 py-2 text-[12px] text-wg-danger">
            <span className="font-medium">Waggle Control Plane is not connected.</span>
            <span className="text-wg-danger/80">Connect before sending tasks.</span>
            <button type="button" onClick={() => setConnectControlPlaneOpen(true)} className="ml-auto rounded border border-wg-danger/40 bg-wg-danger/10 px-2 py-1 font-medium hover:bg-wg-danger/20 transition-colors">Connect Control Plane</button>
            <button type="button" onClick={() => setConnectControlPlaneOpen(true)} className="rounded border border-wg-border-subtle px-2 py-1 text-wg-text-secondary hover:bg-wg-bg-surface transition-colors">Edit Server URL</button>
            <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-2 py-1 text-wg-text-secondary hover:bg-wg-bg-surface transition-colors">Diagnostics</button>
          </div>
        </div>
      )}

      {liveRunError && (
        <div className="border-b border-wg-border-subtle bg-wg-bg-surface px-6 py-3" onClick={(event) => event.stopPropagation()}>
          <RunErrorNoticePanel notice={liveRunError} onOpenDiagnostics={() => setDiagnosticsOpen(true)} />
        </div>
      )}

      {routeSessionUnavailable && (
        <div className="border-b border-wg-border-subtle bg-wg-bg-surface px-6 py-3" onClick={(event) => event.stopPropagation()}>
          <div className="mx-auto w-full max-w-4xl rounded-md border border-wg-honey/30 bg-wg-honey/5 px-3 py-2 text-[12px] text-wg-honey">
            This session is archived or unavailable. Select an active session from the list, or create a new session.
          </div>
        </div>
      )}

      <div ref={conversationScrollRef} onScroll={updateStickToBottom} className="flex-1 overflow-y-auto scroll-smooth px-6 py-5">
        <div ref={conversationContentRef} className="space-y-6">
          {hasConversation ? (
            <div className="mx-auto w-full max-w-4xl">
              <ChatStream
                events={displayEvents}
                messages={visibleMessages}
                developerMode={developerMode}
                streaming={runIsActive || creatingRun}
                toolCalls={liveToolCalls}
                pendingConfirmations={liveRunState?.pendingConfirmations ?? []}
                onSelectTool={selectToolCall}
                onReviewDiff={reviewDiff}
                onApproveConfirmation={(id) => void decideLiveApproval(id, 'approve')}
                onDenyConfirmation={(id) => void decideLiveApproval(id, 'deny')}
                canApproveConfirmation={canApproveConfirmation}
              />
            </div>
          ) : isFixture ? (
            <>
              <div className="mx-auto flex w-full max-w-4xl gap-4">
                <div className="flex-1">
                  <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-wg-text-muted">User</div>
                  <div className="text-[13px] leading-relaxed text-wg-text-primary">
                    Refactor the authentication middleware to use standard fetch API instead of node-fetch.
                  </div>
                </div>
              </div>

              <div className="mx-auto flex w-full max-w-4xl gap-4">
                <div className="flex-1">
                  <div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-wg-text-muted">
                    Assistant
                    <span className="text-[10px] font-medium normal-case tracking-normal text-wg-text-faint animate-pulse">streaming...</span>
                  </div>
                  <div className="space-y-4 text-[13px] leading-relaxed text-wg-text-primary">
                    <p>
                      I understand. I need to modify the authentication middleware to replace <code className="rounded border border-wg-border-subtle bg-wg-bg-surface px-1 py-0.5 font-mono text-[12px] text-wg-text-secondary">node-fetch</code> with the standard native <code className="rounded border border-wg-border-subtle bg-wg-bg-surface px-1 py-0.5 font-mono text-[12px] text-wg-text-secondary">fetch</code> API.
                    </p>

                    <ToolCallCard id="call_123" selected={isSelected('call_123')} mode="allow" toolName="workspace.read" summary="Read src/middleware/auth.ts from the project workspace." targetLabel="src/middleware/auth.ts" onSelect={selectToolCall} />

                    <p>
                      I have read the file. I will now modify it to use the global <code className="rounded border border-wg-border-subtle bg-wg-bg-surface px-1 py-0.5 font-mono text-[12px] text-wg-text-secondary">fetch</code> API.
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
      </div>

      <div className="z-10 flex-shrink-0 border-t border-wg-border-subtle bg-wg-bg-app p-4 pb-6" onClick={(event) => event.stopPropagation()}>
        <div className="relative mx-auto w-full max-w-4xl rounded-md border border-wg-border-default bg-wg-bg-surface shadow-sm focus-within:border-wg-border-strong focus-within:ring-1 focus-within:ring-wg-border-strong transition-all">
          {runActionError && <RunErrorNoticePanel notice={runActionError} onOpenDiagnostics={() => setDiagnosticsOpen(true)} className="m-2 mb-0" />}
          <textarea
            value={composerText}
            onChange={(event) => setComposerText(event.target.value)}
            onKeyDown={sendFollowUpOnEnter}
            className="h-[70px] w-full resize-none rounded-t-md border-0 bg-transparent py-3 pl-3 pr-12 text-[13px] text-wg-text-primary transition-all focus:outline-none placeholder:text-wg-text-muted"
            placeholder={isOffline ? 'Draft a task. Connect to send it.' : 'Ask Waggle to…  Use @ to reference files or / for commands.'}
            disabled={creatingRun}
          />
          <button type="button" onClick={handleComposerAction} disabled={routeSessionUnavailable || (!runIsActive && !canSubmitFollowUp)} className={runIsActive ? 'absolute right-3 top-3 rounded-md border border-wg-danger/40 bg-wg-danger/5 p-1.5 text-wg-danger transition-colors hover:bg-wg-danger/10' : isOffline ? 'absolute right-3 top-3 rounded-md border border-wg-danger/40 bg-wg-danger/5 px-3 py-1.5 text-[11px] font-medium text-wg-danger transition-colors hover:bg-wg-danger/10 disabled:cursor-not-allowed disabled:opacity-50' : 'absolute right-3 top-3 rounded-md border border-wg-border-subtle bg-wg-bg-panel p-1.5 text-wg-text-primary transition-colors hover:bg-wg-border-default disabled:cursor-not-allowed disabled:opacity-50 disabled:text-wg-text-muted'} title={routeSessionUnavailable ? 'Choose an active session' : runIsActive ? 'Stop current response' : isOffline ? 'Connect Control Plane' : modelNeedsConnection ? 'Choose or connect a model' : 'Send message'}>
            {runIsActive ? <StopCircle size={14} /> : isOffline ? 'Connect' : <Send size={14} />}
          </button>
          <ComposerSelectors />
        </div>
      </div>
    </div>
  );
}
