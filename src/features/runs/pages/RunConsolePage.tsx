import { useEffect, useMemo, useRef, useState } from 'react';
import type { RunEvent as SdkRunEvent, ToolCallPublicView } from '@crewbeelab/waggle-sdk/contracts';
import type { ParsedRunEvent } from '@crewbeelab/waggle-sdk/events';
import { type ClientRunEvent, type RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, LoaderCircle, Send, StopCircle } from 'lucide-react';
import { useUIStore, type ToolInspectorSnapshot } from '@/app/state/ui-store';
import { useSelectedModelLabel } from '@/features/models/components/ModelProviderControls';
import { ComposerSelectors } from '@/features/runs/components/ComposerSelectors';
import { WorkbenchComposerInput } from '@/features/runs/components/WorkbenchComposerInput';
import { RunErrorNoticePanel } from '@/features/runs/components/RunErrorNoticePanel';
import { createComposerRunOptions, resolveComposerModel } from '@/features/runs/composer-run-request';
import { evaluateConfirmationReview } from '@/features/runs/confirmation-review';
import { ChatStream } from '@/features/runs/components/ChatStream';
import type { ChatMessage } from '@/features/runs/components/ChatStream';
import { LiveRunEventBuffer, reduceRunViewStateWithoutHistory } from '@/features/runs/live-run-event-buffer';
import { ToolCallCard } from '@/features/runs/components/ToolCallCard';
import { describeComposerSendError, describeLiveRunError, type RunErrorNotice } from '@/features/runs/run-error-view-model';
import { describeModelSelectionSetupRecovery } from '@/features/runs/model-selection-setup-recovery';
import { confirmationId, deriveRunLoopSummary, deriveVisibleRunFreshness, hasAssistantMessageEvents } from '@/features/runs/run-view-model';
import { resolvedConfirmationDecisionsFromEvents, type TimelineToolCallRecord } from '@/features/runs/timeline-segments';
import { sessionStatusDetail, sessionStatusDotClass, sessionStatusLabel } from '@/features/workbench/session-view-model';
import { demoRunContext } from '@/shared/fixtures/demo-workspace';
import { extractLatestRunId, terminalSessionStatusFromRunStatus } from '@/shared/waggle/runtime-projections';
import { liveUpdatePresentation } from '@/shared/waggle/live-update-view-model';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';
import { focusWithPaintFallback } from '@/shared/lib/focus';
import { useComposerDraft } from '@/features/runs/use-composer-draft';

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

const collectPublicToolCallIds = (events: readonly ClientRunEvent[]) => {
  const ids = new Set<string>();
  for (const event of events) {
    if (event.kind !== 'run_event') continue;
    const raw = record(event.raw);
    const correlation = record(raw?.correlation);
    const payload = record(event.payload);
    const publicView = record(payload?.publicView);
    const toolCall = record(payload?.toolCall);
    const id = firstNonEmpty(
      typeof correlation?.toolCallId === 'string' ? correlation.toolCallId : undefined,
      typeof payload?.toolCallId === 'string' ? payload.toolCallId : undefined,
      typeof publicView?.toolCallId === 'string' ? publicView.toolCallId : undefined,
      typeof toolCall?.toolCallId === 'string' ? toolCall.toolCallId : undefined,
      typeof toolCall?.id === 'string' ? toolCall.id : undefined,
    );
    if (id) ids.add(id);
    if (ids.size >= 200) break;
  }
  return Array.from(ids);
};

export function RunConsolePage() {
  const { projectId, sessionId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const setRunId = useUIStore((state) => state.setRunId);
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const selectedStoreRunId = useUIStore((state) => state.selectedRunId);
  const selectedObject = useUIStore((state) => state.selectedObject);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setSelectedToolDetail = useUIStore((state) => state.setSelectedToolDetail);
  const setActiveInspectorTab = useUIStore((state) => state.setActiveInspectorTab);
  const setInspectorCollapsed = useUIStore((state) => state.setInspectorCollapsed);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const setConnectControlPlaneOpen = useUIStore((state) => state.setConnectControlPlaneOpen);
  const developerMode = useUIStore((state) => state.developerMode);
  const selectedAgent = useUIStore((state) => state.selectedAgent);
  const selectedModel = useUIStore((state) => state.selectedModel);
  const reasoningEffort = useUIStore((state) => state.reasoningEffort);
  const modelProviders = useUIStore((state) => state.modelProviders);
  const refreshModelProvidersFromControlPlane = useUIStore((state) => state.refreshModelProvidersFromControlPlane);
  const setConnectProviderOpen = useUIStore((state) => state.setConnectProviderOpen);
  const composerAuthority = useUIStore((state) => state.composerAuthority);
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
  const confirmationDecisionsInFlight = useWaggleRuntimeStore((state) => state.confirmationDecisionsInFlight);
  const runTransports = useWaggleRuntimeStore((state) => state.runTransports);
  const eventPreference = useWaggleRuntimeStore((state) => state.eventPreference);
  const setRunTransport = useWaggleRuntimeStore((state) => state.setRunTransport);
  const setRunEventCursor = useWaggleRuntimeStore((state) => state.setRunEventCursor);
  const updateSessionRunState = useWaggleRuntimeStore((state) => state.updateSessionRunState);
  const decidePendingAction = useWaggleRuntimeStore((state) => state.decidePendingAction);
  const [liveRunState, setLiveRunState] = useState<RunViewState | null>(null);
  const [liveTimelineEvents, setLiveTimelineEvents] = useState<RunViewState['events']>([]);
  const [liveToolCalls, setLiveToolCalls] = useState<TimelineToolCallRecord[]>([]);
  const [liveRunError, setLiveRunError] = useState<RunErrorNotice | null>(null);
  const [resolvedConfirmationDecisions, setResolvedConfirmationDecisions] = useState<Record<string, 'approve' | 'deny'>>({});
  const pendingLiveRunStateRef = useRef<RunViewState | null>(null);
  const liveRunEventBufferRef = useRef(new LiveRunEventBuffer());
  const liveRunStateFrameRef = useRef<number | null>(null);
  const liveRunStateTimerRef = useRef<number | null>(null);
  const liveRunStateFallbackTimerRef = useRef<number | null>(null);
  const liveToolCallsTimerRef = useRef<number | null>(null);
  const liveToolCallPublicViewsRef = useRef(new Map<string, ToolCallPublicView>());
  const liveToolCallPublicViewRequestsRef = useRef(new Map<string, Promise<ToolCallPublicView | undefined>>());
  const liveToolCallRunIdRef = useRef<string | undefined>(undefined);
  const pendingActionsTimerRef = useRef<number | null>(null);
  const lastPendingActionsSequenceRef = useRef(0);
  const lastLiveRunStateFlushAtRef = useRef(0);
  const conversationScrollRef = useRef<HTMLDivElement | null>(null);
  const conversationContentRef = useRef<HTMLDivElement | null>(null);
  const composerContainerRef = useRef<HTMLDivElement | null>(null);
  const shouldStickToBottomRef = useRef(true);
  const pendingSubmissionSequenceRef = useRef(0);
  const activeSessionIdRef = useRef(sessionId);
  activeSessionIdRef.current = sessionId;
  const [sessionMessages, setSessionMessages] = useState<ChatMessage[]>([]);
  const [optimisticMessages, setOptimisticMessages] = useState<ChatMessage[]>([]);
  const composerDraftScope = useMemo(() => projectId && sessionId ? {
    authority: composerAuthority,
    projectId,
    sessionId,
  } : undefined, [composerAuthority, projectId, sessionId]);
  const {
    text: composerText,
    setText: setComposerText,
    clear: clearComposerDraft,
    persistence: composerDraftPersistence,
    maxLength: composerDraftMaxLength,
  } = useComposerDraft(composerDraftScope);
  const [creatingRun, setCreatingRun] = useState(false);
  const [retryingRunId, setRetryingRunId] = useState<string | undefined>();
  const runCreationInFlightRef = useRef(false);
  const [cancellingRun, setCancellingRun] = useState(false);
  const cancelRequestInFlightRef = useRef(false);
  const [runActionError, setRunActionError] = useState<RunErrorNotice | string | null>(null);
  const [modelRecoveryReady, setModelRecoveryReady] = useState(false);
  const [localRunId, setLocalRunId] = useState<string | undefined>();
  const [recoveredRunId, setRecoveredRunId] = useState<string | undefined>();
  const [reviewedChangeTargets, setReviewedChangeTargets] = useState<Set<string>>(() => new Set());
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [activityClock, setActivityClock] = useState(() => Date.now());
  const isFixture = server.mode === 'fixture';
  const isOffline = server.mode !== 'live' || server.status !== 'connected';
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
  const displayEvents = liveTimelineEvents.length > 0 ? liveTimelineEvents : liveRunState?.events ?? [];
  const hasTerminalRunEvent = Boolean(displayEvents.some((event) => event.kind === 'run_event' && ['run.succeeded', 'run.completed', 'run.failed', 'run.cancelled', 'run.expired'].includes(event.type)));
  const sessionReportsTerminalRun = activeSession?.status === 'done' || activeSession?.status === 'failed' || activeSession?.status === 'cancelled' || activeSession?.status === 'expired';
  const replayingHistoricalTerminalRun = Boolean(sessionReportsTerminalRun && liveRunState && !hasTerminalRunEvent);
  const effectiveResolvedConfirmationDecisions = useMemo(() => ({
    ...resolvedConfirmationDecisionsFromEvents(displayEvents),
    ...resolvedConfirmationDecisions,
  }), [displayEvents, resolvedConfirmationDecisions]);
  const authoritativePendingActions = useMemo(
    () => pendingActions.filter((action) => action.runId === runId),
    [pendingActions, runId],
  );
  const timelinePendingConfirmations = useMemo(() => {
    const reducerConfirmations = replayingHistoricalTerminalRun ? [] : liveRunState?.pendingConfirmations ?? [];
    const existingIds = new Set(reducerConfirmations.map((confirmation, index) => confirmationId(confirmation, index)));
    const recoveredConfirmations = authoritativePendingActions.filter((action) => !existingIds.has(action.id));
    return [...reducerConfirmations, ...recoveredConfirmations];
  }, [authoritativePendingActions, liveRunState?.pendingConfirmations, replayingHistoricalTerminalRun]);
  const unresolvedConfirmationCount = timelinePendingConfirmations.filter((confirmation, index) => !effectiveResolvedConfirmationDecisions[confirmationId(confirmation, index)]).length;
  const needsApproval = authoritativePendingActions.length > 0 || (!replayingHistoricalTerminalRun && (unresolvedConfirmationCount > 0
    || (Object.keys(effectiveResolvedConfirmationDecisions).length === 0 && String(liveRunState?.status ?? '').includes('confirmation'))));
  const routeSessionUnavailable = Boolean(sessionId && sessionId !== 'sdk' && sessions.length > 0 && !activeSession);
  const currentRunTransport = runId ? runTransports[runId] : undefined;
  const liveUpdates = liveUpdatePresentation({
    activeRunTransport: currentRunTransport,
    eventPreference,
    serverEventStream: server.eventStream,
    developerMode,
  });

  const { currentProvider, modelNeedsConnection } = resolveComposerModel(modelProviders, selectedModel, projectId, activeSession?.actorRef ?? 'desktop:user');
  const sessionReportsActiveRun = activeSession?.status === 'running' || activeSession?.status === 'waiting_approval';
  const runIsActive = Boolean(server.mode === 'live' && (needsApproval
    || (!sessionReportsTerminalRun && (sessionReportsActiveRun || (liveRunState && !liveRunState.completed && !liveRunState.failed && !hasTerminalRunEvent)))));
  const canSubmitFollowUp = (isOffline || Boolean(composerText.trim())) && !creatingRun && !runIsActive;
  const runLoopSummary = deriveRunLoopSummary(liveRunState, {
    disconnected: isOffline,
    fixture: isFixture,
    streamError: Boolean(liveRunError),
    needsApproval,
  });
  const terminalRunEvent = [...(liveRunState?.events ?? [])].reverse().find((event) => event.kind === 'run_event' && event.type.startsWith('run.'));
  const terminalRunEventType = terminalRunEvent?.kind === 'run_event' ? terminalRunEvent.type : undefined;
  const latestRunEvent = [...(liveRunState?.events ?? [])].reverse().find((event) => event.kind === 'run_event' && event.runId === runId);
  const liveRunUpdatedAt = latestRunEvent?.kind === 'run_event' ? latestRunEvent.timestamp : undefined;
  const visibleRunFreshness = deriveVisibleRunFreshness(displayEvents, runId, runIsActive && !needsApproval, activityClock);
  const liveSessionStatus = needsApproval
    ? 'waiting_approval'
    : terminalRunEventType === 'run.expired'
      ? 'expired'
      : terminalRunEventType === 'run.cancelled'
        ? 'cancelled'
        : liveRunState?.failed || terminalRunEventType === 'run.failed'
      ? 'failed'
        : liveRunState?.completed || terminalRunEventType === 'run.succeeded' || terminalRunEventType === 'run.completed'
          ? 'done'
          : runIsActive
            ? 'running'
            : undefined;
  const headerSessionProjection = {
    status: creatingRun ? 'running' : liveSessionStatus ?? activeSession?.status ?? 'ready',
    pendingActions: unresolvedConfirmationCount || activeSession?.pendingActions || 0,
  };
  const useLiveRunSummary = Boolean(liveRunState && !replayingHistoricalTerminalRun && !creatingRun);
  const headerStatusLabel = creatingRun
    ? 'Starting'
    : useLiveRunSummary
    ? runLoopSummary.label
    : isOffline
      ? 'Offline draft'
      : sessionStatusLabel(headerSessionProjection);
  const headerStatusDetail = creatingRun
    ? 'Creating a governed task…'
    : useLiveRunSummary
    ? runLoopSummary.detail
    : isOffline
      ? 'Connect Control Plane before sending tasks.'
      : isFixture
        ? packageLabel
        : sessionStatusDetail(headerSessionProjection);
  const liveRunHasAssistantEvents = hasAssistantMessageEvents(displayEvents, runId);
  const stableSessionMessages = sessionMessages.filter((message) => {
    if (message.role !== 'assistant') return true;
    if (!runId) return true;
    if (liveRunHasAssistantEvents && message.runId === runId) return false;
    return true;
  });
  const visibleMessages = [...stableSessionMessages, ...optimisticMessages];
  const hasConversation = displayEvents.length > 0 || visibleMessages.length > 0;

  useEffect(() => {
    if (!runIsActive || !liveRunUpdatedAt) return;
    setActivityClock(Date.now());
    const interval = window.setInterval(() => setActivityClock(Date.now()), 15_000);
    return () => window.clearInterval(interval);
  }, [liveRunUpdatedAt, runIsActive]);

  useEffect(() => {
    if (!projectId || !sessionId || selectedProjectId !== projectId) return;
    setSelectedObject(routeRunId
      ? { type: 'run', projectId, sessionId, runId: routeRunId }
      : { type: 'session', projectId, sessionId });
  }, [projectId, routeRunId, selectedProjectId, sessionId, setSelectedObject]);

  const scrollConversationToBottom = (behavior: ScrollBehavior = 'auto') => {
    const container = conversationScrollRef.current;
    if (!container) return;
    if (behavior === 'auto') {
      const previousScrollBehavior = container.style.scrollBehavior;
      container.style.scrollBehavior = 'auto';
      container.scrollTop = container.scrollHeight;
      window.requestAnimationFrame(() => {
        container.style.scrollBehavior = previousScrollBehavior;
      });
      return;
    }
    container.scrollTo({ top: container.scrollHeight, behavior });
  };

  const updateStickToBottom = () => {
    const container = conversationScrollRef.current;
    if (!container) return;
    const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
    const shouldStick = distanceFromBottom < 96;
    shouldStickToBottomRef.current = shouldStick;
    setShowJumpToLatest(!shouldStick);
  };

  const jumpToLatest = () => {
    shouldStickToBottomRef.current = true;
    setShowJumpToLatest(false);
    scrollConversationToBottom('auto');
  };

  const scheduleLiveRunStateFlush = (state: RunViewState) => {
    pendingLiveRunStateRef.current = state;
    if (liveRunStateFrameRef.current !== null || liveRunStateTimerRef.current !== null) return;

    const flush = () => {
      if (liveRunStateFrameRef.current !== null) {
        window.cancelAnimationFrame(liveRunStateFrameRef.current);
        liveRunStateFrameRef.current = null;
      }
      if (liveRunStateFallbackTimerRef.current !== null) {
        window.clearTimeout(liveRunStateFallbackTimerRef.current);
        liveRunStateFallbackTimerRef.current = null;
      }
      const nextState = pendingLiveRunStateRef.current;
      if (!nextState) return;
      const eventSnapshot = liveRunEventBufferRef.current.snapshot();
      lastLiveRunStateFlushAtRef.current = performance.now();
      setLiveTimelineEvents(eventSnapshot);
      setLiveRunState({ ...nextState, events: eventSnapshot });
    };

    const scheduleFrame = () => {
      liveRunStateTimerRef.current = null;
      liveRunStateFrameRef.current = window.requestAnimationFrame(flush);
      // Chromium may pause rAF for an occluded or minimized Electron window.
      // Keep SSE state visible without waiting for the next painted frame.
      liveRunStateFallbackTimerRef.current = window.setTimeout(flush, 80);
    };

    const elapsed = performance.now() - lastLiveRunStateFlushAtRef.current;
    if (elapsed >= 50) scheduleFrame();
    else liveRunStateTimerRef.current = window.setTimeout(scheduleFrame, 50 - elapsed);
  };

  const loadSessionMessages = async (targetSessionId = sessionId) => {
    if (!targetSessionId || targetSessionId === 'sdk' || isOffline) {
      if (activeSessionIdRef.current !== targetSessionId) return;
      setSessionMessages([]);
      return;
    }

    const response = await client.sdk.sessions.messages(targetSessionId).catch(() => undefined);
    if (activeSessionIdRef.current !== targetSessionId) return;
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
    if (liveToolCallRunIdRef.current !== targetRunId) {
      liveToolCallRunIdRef.current = targetRunId;
      liveToolCallPublicViewsRef.current.clear();
      liveToolCallPublicViewRequestsRef.current.clear();
    }
    const toolCallIds = collectPublicToolCallIds(liveRunEventBufferRef.current.snapshot());
    const publicViews = await Promise.all(toolCallIds.map(async (toolCallId) => {
      const cached = liveToolCallPublicViewsRef.current.get(toolCallId);
      if (cached && ['succeeded', 'failed', 'denied'].includes(cached.status)) return cached;
      let request = liveToolCallPublicViewRequestsRef.current.get(toolCallId);
      if (!request) {
        request = client.sdk.runs.toolCall(targetRunId, toolCallId)
          .catch(() => undefined)
          .finally(() => liveToolCallPublicViewRequestsRef.current.delete(toolCallId));
        liveToolCallPublicViewRequestsRef.current.set(toolCallId, request);
      }
      const publicView = await request;
      if (publicView) liveToolCallPublicViewsRef.current.set(toolCallId, publicView);
      return publicView ?? cached;
    }));
    if (liveToolCallRunIdRef.current !== targetRunId) return;
    setLiveToolCalls(publicViews.flatMap((publicView): TimelineToolCallRecord[] => publicView ? [{
      toolCallId: publicView.toolCallId,
      toolName: publicView.toolName,
      status: publicView.status,
      durationMs: publicView.durationMs,
      publicView,
    }] : []));
  };

  const scheduleLiveToolCallsRefresh = (targetRunId: string) => {
    if (liveToolCallsTimerRef.current !== null) return;
    liveToolCallsTimerRef.current = window.setTimeout(() => {
      liveToolCallsTimerRef.current = null;
      void loadLiveToolCalls(targetRunId);
    }, 500);
  };

  const appendLiveTimelineEvent = (event: ClientRunEvent) => {
    liveRunEventBufferRef.current.append(event);
  };

  const schedulePendingActionsRefresh = (targetRunId: string, sequence: number) => {
    if (sequence <= lastPendingActionsSequenceRef.current) return;
    lastPendingActionsSequenceRef.current = sequence;
    if (pendingActionsTimerRef.current !== null) return;
    pendingActionsTimerRef.current = window.setTimeout(() => {
      pendingActionsTimerRef.current = null;
      void refreshPendingActions(targetRunId);
    }, 250);
  };

  useEffect(() => {
    setLocalRunId(undefined);
    setRecoveredRunId(undefined);
    setReviewedChangeTargets(new Set());
    shouldStickToBottomRef.current = true;
    setShowJumpToLatest(false);
    window.requestAnimationFrame(() => scrollConversationToBottom('auto'));
  }, [projectId, sessionId]);

  useEffect(() => {
    shouldStickToBottomRef.current = true;
    setShowJumpToLatest(false);
    setResolvedConfirmationDecisions({});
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
    if (runId || !sessionId || sessionId === 'sdk' || isOffline) return undefined;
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
  }, [client, isOffline, runId, sessionId]);

  useEffect(() => {
    if (runId) setRunId(runId);
    if (projectId && sessionId && runId) {
      setSelectedObject({ type: 'run', projectId, sessionId, runId });
    }
  }, [projectId, sessionId, runId, setRunId, setSelectedObject]);

  useEffect(() => {
    if (!sessionId || !runId || !liveSessionStatus) return;
    updateSessionRunState(sessionId, {
      runId,
      status: liveSessionStatus,
      pendingActions: unresolvedConfirmationCount,
      updatedAt: liveRunUpdatedAt,
    });
  }, [liveRunUpdatedAt, liveSessionStatus, runId, sessionId, unresolvedConfirmationCount, updateSessionRunState]);

  useEffect(() => {
    if (!routeOptimisticUserMessage || !routeOptimisticRunId || routeOptimisticRunId !== runId) return;
    setOptimisticMessages((current) => current.some((message) => message.role === 'user' && message.runId === routeOptimisticRunId && message.content === routeOptimisticUserMessage)
      ? current
      : [...current, { role: 'user', content: routeOptimisticUserMessage, runId: routeOptimisticRunId }]);
  }, [routeOptimisticRunId, routeOptimisticUserMessage, runId]);

  useEffect(() => {
    if (!runId || isOffline) {
      setLiveRunState(null);
      setLiveTimelineEvents([]);
      liveRunEventBufferRef.current.clear();
      liveToolCallPublicViewsRef.current.clear();
      liveToolCallRunIdRef.current = undefined;
      setLiveToolCalls([]);
      setLiveRunError(null);
      setOptimisticMessages([]);
      return;
    }

    if (projectId) {
      void refreshProjectChanges(projectId, runId);
    }

    const controller = new AbortController();
    let terminalReconciliationInFlight = false;
    const reconcileTerminalRun = async () => {
      if (controller.signal.aborted || terminalReconciliationInFlight || !sessionId) return;
      terminalReconciliationInFlight = true;
      try {
        const response = await client.sdk.runs.get(runId);
        if (controller.signal.aborted || activeSessionIdRef.current !== sessionId) return;
        const record = response && typeof response === 'object' && !Array.isArray(response) ? response as Record<string, unknown> : undefined;
        const terminalStatus = terminalSessionStatusFromRunStatus(record?.status);
        if (!terminalStatus) return;
        updateSessionRunState(sessionId, {
          runId,
          status: terminalStatus,
          pendingActions: 0,
          updatedAt: typeof record?.updatedAt === 'string' ? record.updatedAt : undefined,
        });
        await loadSessionMessages(sessionId);
        controller.abort();
      } catch {
        // The ordered event transport owns visible reconnect errors. This
        // low-frequency authority check must not create a second error surface.
      } finally {
        terminalReconciliationInFlight = false;
      }
    };
    const terminalReconciliationTimer = window.setInterval(() => {
      void reconcileTerminalRun();
    }, 5_000);
    setLiveRunState(null);
    setLiveTimelineEvents([]);
    liveRunEventBufferRef.current.clear();
    pendingLiveRunStateRef.current = null;
    lastLiveRunStateFlushAtRef.current = 0;
    lastPendingActionsSequenceRef.current = 0;

    const clearCurrentRunTransport = () => {
      setRunTransport(runId, undefined);
    };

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
          const previousPendingConfirmationIds = state.pendingConfirmations
            .map((confirmation, index) => confirmationId(confirmation, index))
            .sort()
            .join('|');
          state = reduceRunViewStateWithoutHistory(state, event);
          setRunEventCursor(runId, state.lastSequence);
          scheduleLiveRunStateFlush(state);
          setLiveRunError(null);

          const nextPendingConfirmationIds = state.pendingConfirmations
            .map((confirmation, index) => confirmationId(confirmation, index))
            .sort()
            .join('|');
          const confirmationStateChanged = nextPendingConfirmationIds !== previousPendingConfirmationIds;
          if (confirmationStateChanged) {
            schedulePendingActionsRefresh(runId, event.kind === 'run_event' ? event.sequence : state.lastSequence);
          }
          scheduleLiveToolCallsRefresh(runId);
        };

        for await (const event of client.streamRunWithStatus(runId, {
          afterSequence: 0,
          signal: controller.signal,
          onTransportStatus: (status) => {
            setRunTransport(runId, status);
            if (status.mode === 'reconnecting' && status.consecutiveFailures >= 3) {
              setLiveRunError(describeLiveRunError(new Error(status.lastError ?? status.detail)));
            } else if (status.mode !== 'reconnecting') {
              setLiveRunError(null);
            }
          },
        })) {
          applyEvent(event);

          if (state.completed) break;
        }
        clearCurrentRunTransport();
        await loadSessionMessages();
        await loadLiveToolCalls(runId);
      } catch (error) {
        clearCurrentRunTransport();
        if (!controller.signal.aborted) {
          setLiveRunError(describeLiveRunError(error));
        }
      } finally {
        window.clearInterval(terminalReconciliationTimer);
      }
    })();

    return () => {
      controller.abort();
      window.clearInterval(terminalReconciliationTimer);
      clearCurrentRunTransport();
      if (liveRunStateFrameRef.current !== null) {
        window.cancelAnimationFrame(liveRunStateFrameRef.current);
        liveRunStateFrameRef.current = null;
      }
      if (liveRunStateTimerRef.current !== null) {
        window.clearTimeout(liveRunStateTimerRef.current);
        liveRunStateTimerRef.current = null;
      }
      if (liveRunStateFallbackTimerRef.current !== null) {
        window.clearTimeout(liveRunStateFallbackTimerRef.current);
        liveRunStateFallbackTimerRef.current = null;
      }
      if (liveToolCallsTimerRef.current !== null) {
        window.clearTimeout(liveToolCallsTimerRef.current);
        liveToolCallsTimerRef.current = null;
      }
      if (pendingActionsTimerRef.current !== null) {
        window.clearTimeout(pendingActionsTimerRef.current);
        pendingActionsTimerRef.current = null;
      }
    };
  }, [client, isOffline, projectId, refreshPendingActions, refreshProjectChanges, runId, sessionId, setRunEventCursor, setRunTransport, updateSessionRunState]);

  useEffect(() => {
    if (!runId || isOffline) return;
    scheduleLiveToolCallsRefresh(runId);
  }, [isOffline, runId, liveRunState?.lastSequence]);

  useEffect(() => {
    void loadSessionMessages();
  }, [sessionId, server.mode]);

  useEffect(() => {
    if (!runIsActive) return undefined;

    const stopOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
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
      setInspectorCollapsed(false);
    }
  };

  const isSelected = (toolCallId: string) => selectedObject.type === 'toolCall' && selectedObject.toolCallId === toolCallId;

  const reviewDiff = async (path?: string, confirmationId?: string, explicitDiffId?: string) => {
    setActiveInspectorTab('changes');
    setInspectorCollapsed(false);
    if (!projectId) return;
    const requestedPath = path && path !== 'pending-change' ? path : undefined;
    if (requestedPath) setSelectedObject({ type: 'file', projectId, path: requestedPath });
    if (runId) await refreshProjectChanges(projectId, runId);
    const runtime = useWaggleRuntimeStore.getState();
    const actionDiffId = explicitDiffId ?? (confirmationId ? runtime.pendingActions.find((action) => action.id === confirmationId)?.diffId : undefined);
    const relatedChange = runtime.projectChanges.changes.find((change) => change.path !== 'pending-change' && (actionDiffId
      ? change.diffId === actionDiffId
      : requestedPath ? change.path === requestedPath : change.runId === runId && Boolean(change.diffId)));
    const targetPath = relatedChange?.path ?? requestedPath;
    if (!targetPath) return;
    setSelectedObject({ type: 'file', projectId, path: targetPath });
    setReviewedChangeTargets((current) => new Set(current).add(targetPath));
    if (relatedChange?.runId && relatedChange.diffId) {
      await runtime.loadProjectChangeDiff(relatedChange.runId, relatedChange.diffId, relatedChange.path);
    }
  };

  const canApproveConfirmation = (confirmationId: string, target: string | undefined, requiredReview: 'diff' | 'command' | 'file' | 'none', explicitDiffId?: string) => {
    const action = pendingActions.find((candidate) => candidate.id === confirmationId);
    return evaluateConfirmationReview({
      id: confirmationId,
      runId: action?.runId ?? runId ?? '',
      target: action?.target ?? target,
      diffId: explicitDiffId ?? action?.diffId,
      requiredReview,
    }, projectChanges.changes, reviewedChangeTargets).ready;
  };

  const decideLiveApproval = async (confirmationId: string, decision: 'approve' | 'deny') => {
    if (!runId) return;
    setRunActionError(null);
    try {
      await decidePendingAction(runId, confirmationId, decision);
      setResolvedConfirmationDecisions((current) => ({ ...current, [confirmationId]: decision }));
      if (projectId) {
        await refreshProjectChanges(projectId, runId);
      }
    } catch (error) {
      setRunActionError(error instanceof Error ? error.message : `Unable to ${decision} confirmation.`);
    }
  };

  const decideFixtureApproval = (decision: 'approve' | 'deny') => {
    setRunActionError(
      isOffline
        ? `Demo approval is illustrative. Connect Control Plane to ${decision === 'approve' ? 'approve' : 'deny'} this change.`
        : `Select the requested action to ${decision === 'approve' ? 'approve' : 'deny'} this change.`,
    );
  };

  const submitTask = async (taskInput: string, retryOfRunId?: string, newSessionAgentPackageId?: string) => {
    if (!projectId || !taskInput.trim() || creatingRun || runCreationInFlightRef.current || runIsActive) return;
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

    runCreationInFlightRef.current = true;
    setCreatingRun(true);
    setRetryingRunId(retryOfRunId);
    setModelRecoveryReady(false);
    setRunActionError(null);
    const task = taskInput.trim();
    const draftBeforeRetry = composerText;
    const pendingRunId = `pending:${Date.now()}:${pendingSubmissionSequenceRef.current++}`;
    setOptimisticMessages((current) => [...current, { role: 'user', content: task, runId: pendingRunId, pending: true }]);
    try {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      const nextRunId = await createWorkbenchRun(projectId, createComposerRunOptions({
        selectedAgent: newSessionAgentPackageId ? { agentPackageId: newSessionAgentPackageId } : selectedAgent,
        selectedModel,
        currentProvider,
        reasoningEffort,
        sessionId: newSessionAgentPackageId ? undefined : sessionId === 'sdk' ? undefined : sessionId,
        task,
      }));
      setLocalRunId(nextRunId.runId);
      if (!retryOfRunId) await clearComposerDraft();
      setOptimisticMessages((current) => current.map((message) => message.runId === pendingRunId
        ? { ...message, runId: nextRunId.runId, pending: false }
        : message));
      const nextSessionId = nextRunId.sessionId ?? (newSessionAgentPackageId ? undefined : sessionId) ?? 'sdk';
      navigate(`/workbench/${encodeURIComponent(projectId)}/session/${encodeURIComponent(nextSessionId)}?runId=${encodeURIComponent(nextRunId.runId)}`, {
        replace: true,
        state: { optimisticUserMessage: task, runId: nextRunId.runId },
      });
    } catch (error) {
      setOptimisticMessages((current) => current.filter((message) => message.runId !== pendingRunId));
      setComposerText(retryOfRunId ? draftBeforeRetry : task);
      const modelRecovery = describeModelSelectionSetupRecovery(error, 'follow-up');
      setRunActionError(modelRecovery ?? describeComposerSendError(error, 'follow-up'));
      if (modelRecovery) {
        await refreshModelProvidersFromControlPlane(client.sdk.models);
        setModelRecoveryReady(true);
        focusWithPaintFallback(() => composerContainerRef.current?.querySelector('button[data-run-error-action="choose-model"]'));
      } else {
        setModelRecoveryReady(false);
        focusWithPaintFallback(() => composerContainerRef.current?.querySelector('textarea'));
      }
    } finally {
      runCreationInFlightRef.current = false;
      setCreatingRun(false);
      setRetryingRunId(undefined);
    }
  };

  const createFollowUpRun = async () => submitTask(composerText);

  const startTaskInNewSession = async () => {
    const agentPackageId = activeSession?.agentPackageId;
    if (!agentPackageId || !agentPackages.some((agentPackage) => agentPackage.id === agentPackageId && agentPackage.canStartRuns)) {
      setRunActionError('The current Agent package is unavailable. Refresh the Workbench or choose an Agent package in a new Session.');
      return;
    }
    await submitTask(composerText, undefined, agentPackageId);
  };

  const openComposerModelPicker = () => {
    composerContainerRef.current?.querySelector<HTMLButtonElement>('button[aria-label="Choose model"]')?.click();
  };

  const retryFailedRun = async (failedRunId: string, projectedTask?: string) => {
    const originalTask = projectedTask?.trim();
    if (!originalTask) {
      setRunActionError('The original task is unavailable for a safe retry. Copy or re-enter it in the composer.');
      focusWithPaintFallback(() => composerContainerRef.current?.querySelector('textarea'));
      return;
    }
    await submitTask(originalTask, failedRunId);
  };

  const reviseFailedTask = (projectedTask?: string) => {
    setRunActionError(null);
    const originalTask = projectedTask?.trim();
    const composer = composerContainerRef.current?.querySelector<HTMLTextAreaElement>('textarea');
    if (!composer?.value.trim() && originalTask) setComposerText(originalTask);
    focusWithPaintFallback(() => composerContainerRef.current?.querySelector('textarea'));
  };

  useEffect(() => {
    if (modelRecoveryReady && typeof runActionError !== 'string' && runActionError?.recoveryAction === 'choose_model' && !modelNeedsConnection) {
      setModelRecoveryReady(false);
      setRunActionError(null);
    }
  }, [modelNeedsConnection, modelRecoveryReady, runActionError]);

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
    if (!runId || isOffline || cancelRequestInFlightRef.current) return;
    cancelRequestInFlightRef.current = true;
    setCancellingRun(true);
    setRunActionError(null);
    try {
      await client.sdk.runs.cancel(runId, { cancelledBy: 'desktop:user' });
    } catch (error) {
      const rawError = error instanceof Error ? error.message : 'Unable to cancel AgentRun.';
      setRunActionError({
        title: 'Could not stop the current task.',
        reason: 'The Control Plane rejected the stop request.',
        rawError,
        userImpact: 'The task may still be running.',
        action: 'Retry Stop or open Diagnostics before sending another task.',
      });
    } finally {
      cancelRequestInFlightRef.current = false;
      setCancellingRun(false);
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
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-3">
            <span className="min-w-0 truncate font-medium text-wg-text-primary" title={sessionTitle}>{sessionTitle}</span>
            <span data-run-header-status-label={headerStatusLabel} className={needsApproval ? 'flex shrink-0 items-center gap-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-wg-honey' : headerSessionProjection.status === 'failed' ? 'flex shrink-0 items-center gap-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-wg-danger' : 'flex shrink-0 items-center gap-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-wg-text-muted'}>
              <span className={`h-1.5 w-1.5 rounded-full ${sessionStatusDotClass(headerSessionProjection)}`} />
              {headerStatusLabel}
            </span>
          </div>
          <div className="mt-0.5 flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap text-xs text-wg-text-muted">
            <span className="min-w-0 truncate">{modelLabel}</span>
            {visibleRunFreshness
              ? <time dateTime={visibleRunFreshness.timestamp} data-run-visible-update-freshness className="shrink-0 text-wg-honey" title={visibleRunFreshness.detail}>{visibleRunFreshness.label}</time>
              : <span className="min-w-0 truncate text-wg-text-faint">{headerStatusDetail}</span>}
            {liveUpdates.showInRunHeader && <span data-run-live-update-status={liveUpdates.label} className={liveUpdates.tone === 'warning' ? 'shrink-0 text-wg-honey' : 'shrink-0 text-wg-text-muted'} title={developerMode ? currentRunTransport?.lastError ?? currentRunTransport?.detail : 'Open Diagnostics for live update details.'}>{liveUpdates.label}</span>}
            {developerMode && <span className="shrink-0 font-mono text-wg-text-faint">run {runId}</span>}
          </div>
        </div>
      </div>

      {isOffline && (
        <div className="border-b border-wg-border-subtle bg-wg-bg-surface px-6 py-3" onClick={(event) => event.stopPropagation()}>
          <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center gap-3 rounded-md border border-wg-danger/30 bg-wg-danger/5 px-3 py-2 text-[12px] text-wg-danger">
            <span className="font-medium">Waggle Control Plane is not connected.</span>
            <span className="text-wg-danger">Connect before sending tasks.</span>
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

      <div ref={conversationScrollRef} data-conversation-scroll onScroll={updateStickToBottom} className="flex-1 overflow-y-auto scroll-smooth px-6 py-5">
        <div ref={conversationContentRef} data-conversation-content className="space-y-6">
          {hasConversation ? (
            <div className="mx-auto w-full max-w-4xl">
              <ChatStream
                events={displayEvents}
                messages={visibleMessages}
                developerMode={developerMode}
                streaming={runIsActive || creatingRun}
                toolCalls={liveToolCalls}
                pendingConfirmations={timelinePendingConfirmations}
                onSelectTool={selectToolCall}
                onReviewDiff={reviewDiff}
                onApproveConfirmation={(id) => decideLiveApproval(id, 'approve')}
                onDenyConfirmation={(id) => decideLiveApproval(id, 'deny')}
                canApproveConfirmation={canApproveConfirmation}
                confirmationDecisionsInFlight={confirmationDecisionsInFlight}
                resolvedConfirmationDecisions={effectiveResolvedConfirmationDecisions}
                onRetryRun={retryFailedRun}
                onReviseRun={reviseFailedTask}
                onOpenModelSettings={() => navigate('/settings?focus=models', { state: { returnTo: `${location.pathname}${location.search}` } })}
                onOpenDiagnostics={() => setDiagnosticsOpen(true)}
                retryingRunId={retryingRunId}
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

      {showJumpToLatest && (
        <button
          type="button"
          onClick={jumpToLatest}
          aria-label="Jump to latest"
          title="Jump to latest"
          className="absolute bottom-[148px] left-1/2 z-20 flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full border border-wg-border-default bg-wg-bg-panel text-wg-text-secondary shadow-lg shadow-black/25 transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary focus-visible:ring-2 focus-visible:ring-wg-honey/70"
        >
          <ArrowDown size={15} />
        </button>
      )}

      <div className="z-10 flex-shrink-0 border-t border-wg-border-subtle bg-wg-bg-app p-4 pb-6" onClick={(event) => event.stopPropagation()}>
        <div ref={composerContainerRef} className="relative mx-auto w-full max-w-4xl rounded-md border border-wg-border-default bg-wg-bg-surface shadow-sm focus-within:border-wg-border-strong focus-within:ring-1 focus-within:ring-wg-border-strong transition-all">
          {runActionError && <RunErrorNoticePanel notice={runActionError} onChooseModel={openComposerModelPicker} onStartNewSession={() => void startTaskInNewSession()} onOpenDiagnostics={() => setDiagnosticsOpen(true)} className="m-2 mb-0" />}
          <WorkbenchComposerInput
            value={composerText}
            onValueChange={setComposerText}
            maxLength={composerDraftMaxLength}
            onSubmit={() => void createFollowUpRun()}
            submitBlocked={runIsActive}
            projectId={projectId}
            className="h-[70px] w-full resize-none rounded-t-md border-0 bg-transparent py-3 pl-3 pr-12 text-[13px] text-wg-text-primary transition-all focus:outline-none placeholder:text-wg-text-muted"
            placeholder={isOffline ? 'Draft a task. Connect to send it.' : creatingRun ? 'Starting task…' : runIsActive ? 'Current task is running. Keep your next message as a draft.' : 'Ask Waggle to…  Use @ to reference files or / for commands.'}
            disabled={creatingRun}
          />
          <button type="button" onClick={handleComposerAction} disabled={cancellingRun || routeSessionUnavailable || (!runIsActive && !canSubmitFollowUp)} aria-busy={creatingRun || cancellingRun || undefined} className={runIsActive ? 'absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-md border border-wg-danger/40 bg-wg-danger/5 text-wg-danger transition-colors hover:bg-wg-danger/10 disabled:cursor-wait disabled:opacity-60' : isOffline ? 'absolute right-3 top-3 flex h-8 items-center justify-center rounded-md border border-wg-danger/40 bg-wg-danger/5 px-3 text-[11px] font-medium text-wg-danger transition-colors hover:bg-wg-danger/10 disabled:cursor-not-allowed disabled:opacity-50' : 'absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-md border border-wg-border-subtle bg-wg-bg-panel text-wg-text-primary transition-colors hover:bg-wg-border-default disabled:cursor-not-allowed disabled:opacity-50 disabled:text-wg-text-muted'} title={routeSessionUnavailable ? 'Choose an active session' : creatingRun ? 'Starting task' : runIsActive ? cancellingRun ? 'Stopping current response' : 'Stop current response' : isOffline ? 'Connect Control Plane' : modelNeedsConnection ? 'Choose or connect a model' : 'Send message'}>
            {creatingRun ? <LoaderCircle size={14} className="animate-spin" /> : runIsActive ? <StopCircle size={14} /> : isOffline ? 'Connect' : <Send size={14} />}
          </button>
          <ComposerSelectors />
          {composerText && composerDraftPersistence === 'unavailable' && (
            <div role="status" data-composer-draft-storage="unavailable" className="border-t border-wg-danger/20 px-3 py-2 text-[11px] text-wg-danger">
              Secure draft recovery is unavailable. Keep this window open until you send or copy the draft.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
