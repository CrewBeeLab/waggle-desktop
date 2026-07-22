import type { RunEvent, RunProgressPhase } from '@crewbeelab/waggle-sdk/contracts';
import type { RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { createRunLoopStripState, reduceRunLoopStripEvent } from '@crewbeelab/waggle-sdk/view';

export const taskStatusLabel = (status?: string) => {
  if (!status) return 'Ready';
  if (status.includes('confirm') || status.includes('wait')) return 'Action required';
  if (status.includes('expire') || status.includes('timeout')) return 'Timed out';
  if (status.includes('cancel')) return 'Stopped';
  if (status.includes('run')) return 'Running';
  if (status.includes('fail')) return 'Failed';
  if (status.includes('succeed') || status.includes('complete')) return 'Completed';
  return status.replace(/[_-]+/g, ' ');
};

export const humanizeRunEvent = (type: string) => {
  const normalized = type.toLowerCase();
  if (normalized.includes('provider') && normalized.includes('surface')) return 'Capability scope prepared';
  if (normalized.includes('boundary')) return 'Scope checked';
  if (normalized.includes('worker')) return 'Worker active';
  if (normalized.includes('tool') && normalized.includes('started')) return 'Tool started';
  if (normalized.includes('confirmation')) return 'Approval requested';
  if (normalized.includes('evidence')) return 'Audit updated';
  if (normalized.includes('terminal') || normalized.includes('complete')) return 'Task completed';
  return type.replace(/[._-]+/g, ' ');
};

const runProgressPresentation: Record<RunProgressPhase, { label: string; detail: string; chips: string[] }> = {
  preparing: { label: 'Preparing task', detail: 'Resolving governed context and permissions.', chips: ['Preparing context'] },
  model: { label: 'Working with model', detail: 'The model is reasoning or producing a response.', chips: ['Model active'] },
  tool: { label: 'Using tools', detail: 'A governed tool action is in progress.', chips: ['Tool active'] },
  waiting_for_confirmation: { label: 'Waiting for your approval', detail: 'Review the requested action before the agent continues.', chips: ['Action required'] },
  finalizing: { label: 'Finalizing', detail: 'Saving the response, changes, and evidence.', chips: ['Recording evidence'] },
};

export const latestRunProgress = (events: RunViewState['events'], runId?: string) => {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event.kind !== 'run_event' || event.type !== 'run.progress' || (runId && event.runId !== runId)) continue;
    const payload = jsonRecord(event.payload);
    const phase = jsonString(payload?.phase) as RunProgressPhase;
    const lastProgressAt = jsonString(payload?.lastProgressAt);
    if (!Object.hasOwn(runProgressPresentation, phase) || !lastProgressAt || !Number.isFinite(Date.parse(lastProgressAt))) continue;
    return { phase, lastProgressAt, ...runProgressPresentation[phase] };
  }
  return null;
};

export const deriveRunLoopSummary = (state: RunViewState | null, options: {
  disconnected: boolean;
  fixture: boolean;
  streamError: boolean;
  needsApproval?: boolean;
}) => {
  if (options.disconnected) {
    return { label: 'Disconnected', detail: 'Connect Control Plane before sending tasks.', chips: ['Draft locally', 'Connect to send'] };
  }
  if (options.streamError) {
    return { label: 'Reconnecting', detail: 'Live task updates are unavailable.', chips: ['Retry stream', 'Open diagnostics'] };
  }
  if (options.fixture) {
    return { label: 'Demo data', detail: 'Connect Control Plane to run real tasks.', chips: ['Read file', 'Patch needs approval'] };
  }
  if (!state) {
    return { label: 'Idle', detail: 'Waiting for agent activity.', chips: ['Ready'] };
  }

  const runEvents = state.events.flatMap((event) => event.kind === 'run_event' ? [event] : []);
  const sdkStrip = runEvents
    .map(toRunEvent)
    .reduce(reduceRunLoopStripEvent, createRunLoopStripState());
  const eventTypes = runEvents.map((event) => event.type.toLowerCase());
  const runExpired = eventTypes.includes('run.expired') || String(state.status).toLowerCase().includes('expired');
  const runCancelled = eventTypes.includes('run.cancelled') || String(state.status).toLowerCase().includes('cancelled');
  const runSucceeded = eventTypes.includes('run.succeeded') || eventTypes.includes('run.completed');
  const toolEvents = runEvents.filter((event) => event.type.toLowerCase().startsWith('tool.call.'));
  const toolCount = countToolCalls(toolEvents);
  const failedToolCount = countToolCalls(toolEvents.filter((event) => event.type.toLowerCase().includes('failed')));
  const actionCount = state.pendingConfirmations.length;
  const latestActivityType = [...eventTypes].reverse().find((type) => (
    type.startsWith('message.')
    || type.startsWith('tool.call.')
    || type.includes('artifact')
    || type.includes('patch')
    || type.includes('write')
    || type.includes('boundary')
    || type.includes('provider')
    || type.includes('context')
  ));
  const toolUsage = `${toolCount} tool${toolCount === 1 ? '' : 's'} used`;

  if (runExpired) return { label: 'Timed out', detail: 'The last task timed out before it could finish.', chips: ['Retry task', 'Open activity'] };
  if (state.failed || eventTypes.includes('run.failed')) return { label: 'Failed', detail: 'The run stopped with an error.', chips: ['Open activity'] };
  if (runCancelled) return { label: 'Stopped', detail: 'The task was stopped before it finished.', chips: ['Retry task', 'Open activity'] };
  if (state.completed || runSucceeded) {
    if (failedToolCount > 0) {
      const failureLabel = `${failedToolCount} tool failure${failedToolCount === 1 ? '' : 's'}`;
      return {
        label: 'Done',
        detail: `Completed with ${failureLabel}.`,
        chips: [`Review tool result${failedToolCount === 1 ? '' : 's'}`, 'Evidence ready'],
      };
    }
    return { label: sdkStrip.phase === 'done' ? sdkStrip.label : 'Done', detail: toolCount > 0 ? `${toolUsage}.` : 'Response complete.', chips: ['Evidence ready', 'Review changes'].slice(0, 3) };
  }
  const actionRequired = options.needsApproval
    ?? (actionCount > 0 || String(state.status).toLowerCase().includes('confirmation'));
  if (actionRequired) {
    return { label: sdkStrip.phase === 'waiting_for_approval' ? 'Waiting for your approval' : 'Waiting for your approval', detail: sdkStrip.detail ?? 'Review the requested action before the agent continues.', chips: ['Review diff', `${actionCount || 1} action required`] };
  }
  const publicProgress = latestRunProgress(state.events);
  if (publicProgress) return publicProgress;
  if (latestActivityType?.includes('artifact')) return { label: 'Writing artifacts', detail: 'Saving generated output.', chips: ['Artifact updated'] };
  if (latestActivityType?.includes('patch') || latestActivityType?.includes('write')) return { label: 'Applying changes', detail: 'Preparing file changes.', chips: ['Preparing patch'] };
  if (latestActivityType?.startsWith('tool.call.') && latestActivityType.includes('failed')) return { label: 'Reviewing tool issue', detail: 'The agent is deciding how to continue after a failed tool.', chips: ['Tool result available'] };
  if (latestActivityType?.startsWith('tool.call.')) return { label: 'Using tools', detail: 'Waiting for tool results.', chips: ['Tool allowed', 'Observing result'] };
  if (latestActivityType?.startsWith('message.')) return { label: 'Thinking', detail: 'Generating response.', chips: ['Generating response'] };
  if (latestActivityType?.includes('boundary') || latestActivityType?.includes('provider') || latestActivityType?.includes('context')) return { label: 'Preparing context', detail: 'Resolving scope and runtime context.', chips: ['Context ready', 'Policy checked'] };

  return { label: sdkStrip.phase === 'idle' ? 'Running' : sdkStrip.label, detail: sdkStrip.detail ?? 'Agent is working.', chips: toolCount > 0 ? [toolUsage] : ['Worker active'] };
};

export const deriveVisibleRunFreshness = (
  events: RunViewState['events'],
  runId: string | undefined,
  active: boolean,
  now = Date.now(),
) => {
  if (!active || !runId) return null;

  let latestVisibleUpdate = Number.NEGATIVE_INFINITY;
  let latestVisibleUpdateAt: string | undefined;
  for (const event of events) {
    if (event.kind !== 'run_event' || event.runId !== runId || !event.timestamp) continue;
    const timestamp = Date.parse(event.timestamp);
    if (!Number.isFinite(timestamp) || timestamp <= latestVisibleUpdate) continue;
    latestVisibleUpdate = timestamp;
    latestVisibleUpdateAt = event.timestamp;
  }
  if (!latestVisibleUpdateAt) return null;

  const elapsedSeconds = Math.max(0, Math.floor((now - latestVisibleUpdate) / 1_000));
  if (elapsedSeconds < 60) return null;
  const age = elapsedSeconds < 3_600
    ? `${Math.floor(elapsedSeconds / 60)}m`
    : elapsedSeconds < 86_400
      ? `${Math.floor(elapsedSeconds / 3_600)}h`
      : `${Math.floor(elapsedSeconds / 86_400)}d`;
  return {
    label: `Still running · last visible update ${age} ago`,
    timestamp: latestVisibleUpdateAt,
    detail: 'The Control Plane still reports this task as active. Some model work may not produce visible events.',
  };
};

const countToolCalls = (events: Array<Extract<RunViewState['events'][number], { kind: 'run_event' }>>) => {
  const knownToolCallIds = new Set<string>();
  let anonymousTerminalCount = 0;
  let anonymousStartedCount = 0;

  for (const event of events) {
    const payload = jsonRecord(event.payload);
    const publicView = jsonRecord(payload?.publicView);
    const raw = jsonRecord(event.raw);
    const correlation = jsonRecord(raw?.correlation);
    const toolCallId = jsonString(correlation?.toolCallId, jsonString(payload?.toolCallId, jsonString(publicView?.toolCallId)));
    if (toolCallId) {
      knownToolCallIds.add(toolCallId);
      continue;
    }

    const type = event.type.toLowerCase();
    if (type.includes('completed') || type.includes('failed') || type.includes('denied')) anonymousTerminalCount += 1;
    else if (type.includes('started')) anonymousStartedCount += 1;
  }

  return knownToolCallIds.size + (anonymousTerminalCount || anonymousStartedCount);
};

const toRunEvent = (event: Extract<RunViewState['events'][number], { kind: 'run_event' }>): RunEvent => {
  const raw = jsonRecord(event.raw);
  return {
    id: event.id,
    runId: event.runId,
    sessionId: jsonString(raw?.sessionId, `session:${event.runId}`),
    sequence: event.sequence,
    type: event.type,
    timestamp: event.timestamp ?? new Date().toISOString(),
    visibility: jsonString(raw?.visibility, 'product') as RunEvent['visibility'],
    payload: (jsonRecord(event.payload) ?? {}) as RunEvent['payload'],
    ...(jsonRecord(raw?.correlation) ? { correlation: jsonRecord(raw?.correlation) as RunEvent['correlation'] } : {}),
  };
};

const jsonRecord = (value: unknown): Record<string, unknown> | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
};

const jsonString = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);

export const hasAssistantMessageEvents = (events: RunViewState['events'], runId?: string) => events.some((event) => {
  if (event.kind !== 'run_event' || (runId && event.runId !== runId)) return false;
  const type = event.type.toLowerCase();
  if (type !== 'message.delta' && type !== 'message.completed' && !type.startsWith('message.part.')) return false;
  const payload = jsonRecord(event.payload);
  const message = jsonRecord(payload?.message);
  const role = jsonString(payload?.role, jsonString(message?.role)).toLowerCase();
  if (role === 'user') return false;
  const hasPublicAssistantIdentity = Boolean(
    jsonString(payload?.messageId)
    || jsonString(payload?.messagePartId),
  );
  return role === 'assistant'
    || hasPublicAssistantIdentity
    || Boolean(jsonRecord(payload?.assistantMessageEvent))
    || type.startsWith('message.part.');
});

const firstText = (...values: unknown[]) => {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
};

export const extractRunEventText = (event: RunViewState['events'][number]) => {
  if (event.kind !== 'run_event') return '';
  const payload = jsonRecord(event.payload);
  const message = jsonRecord(payload?.message);
  const delta = jsonRecord(payload?.delta);
  const output = jsonRecord(payload?.output);
  const result = jsonRecord(payload?.result);
  const resultSummary = jsonRecord(payload?.resultSummary);
  const runtimeResult = jsonRecord(payload?.runtimeResult);

  return firstText(
    payload?.finalText,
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
    output?.finalText,
    result?.finalText,
    result?.summary,
    result?.content,
    resultSummary?.finalText,
    runtimeResult?.finalText,
  );
};

export const confirmationPath = (confirmation: unknown) => {
  const record = jsonRecord(confirmation);
  const direct = jsonString(record?.path, jsonString(record?.filePath, jsonString(record?.target)));
  if (direct) return direct;
  const payload = jsonRecord(record?.payload);
  return jsonString(payload?.path, jsonString(payload?.filePath, jsonString(payload?.target, 'pending-change')));
};

export const confirmationSummary = (confirmation: unknown) => {
  const record = jsonRecord(confirmation);
  return jsonString(record?.summary, jsonString(record?.requestedAction, jsonString(record?.description, 'The agent wants to perform an action that needs your approval.')));
};

export const confirmationId = (confirmation: unknown, index: number) => {
  const record = jsonRecord(confirmation);
  return jsonString(record?.id, jsonString(record?.confirmationId, `confirmation-${index}`));
};

export const confirmationToolName = (confirmation: unknown) => {
  const record = jsonRecord(confirmation);
  return jsonString(record?.toolName, 'workspace.patch');
};
