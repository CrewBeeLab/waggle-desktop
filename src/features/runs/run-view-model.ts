import type { RunEvent } from '@crewbeelab/waggle-sdk/contracts';
import type { RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { createRunLoopStripState, reduceRunLoopStripEvent } from '@crewbeelab/waggle-sdk/view';

export const taskStatusLabel = (status?: string) => {
  if (!status) return 'Ready';
  if (status.includes('confirm') || status.includes('wait')) return 'Action required';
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

export const deriveRunLoopSummary = (state: RunViewState | null, options: { disconnected: boolean; fixture: boolean; streamError: boolean }) => {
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

  const sdkStrip = state.events
    .flatMap((event) => event.kind === 'run_event' ? [toRunEvent(event)] : [])
    .reduce(reduceRunLoopStripEvent, createRunLoopStripState());
  const eventTypes = state.events.filter((event) => event.kind === 'run_event').map((event) => event.type.toLowerCase());
  const hasTerminalEvent = eventTypes.some((type) => ['run.succeeded', 'run.completed', 'run.failed', 'run.cancelled', 'run.expired'].includes(type));
  const toolCount = eventTypes.filter((type) => type.includes('tool')).length;
  const failedToolCount = eventTypes.filter((type) => type.includes('tool') && type.includes('failed')).length;
  const actionCount = state.pendingConfirmations.length;
  const latestTypes = eventTypes.slice(-8);

  if (state.failed || eventTypes.includes('run.failed')) return { label: 'Failed', detail: 'The run stopped with an error.', chips: ['Open activity'] };
  if (failedToolCount > 0) return { label: 'Tool failed', detail: `${failedToolCount} tool failure${failedToolCount === 1 ? '' : 's'} recorded.`, chips: ['Open activity', 'Check tool result'] };
  if (state.completed || hasTerminalEvent) return { label: sdkStrip.phase === 'done' ? sdkStrip.label : 'Done', detail: toolCount > 0 ? `${Math.ceil(toolCount / 2)} tools used.` : 'Response complete.', chips: ['Evidence ready', 'Review changes'].slice(0, 3) };
  if (actionCount > 0 || String(state.status).toLowerCase().includes('confirmation')) {
    return { label: sdkStrip.phase === 'waiting_for_approval' ? 'Waiting for your approval' : 'Waiting for your approval', detail: sdkStrip.detail ?? 'Review the requested action before the agent continues.', chips: ['Review diff', `${actionCount || 1} action required`] };
  }
  if (latestTypes.some((type) => type.includes('artifact'))) return { label: 'Writing artifacts', detail: 'Saving generated output.', chips: ['Artifact updated'] };
  if (latestTypes.some((type) => type.includes('patch') || type.includes('write'))) return { label: 'Applying changes', detail: 'Preparing file changes.', chips: ['Preparing patch'] };
  if (latestTypes.some((type) => type.includes('tool'))) return { label: 'Using tools', detail: 'Waiting for tool results.', chips: ['Tool allowed', 'Observing result'] };
  if (latestTypes.some((type) => type.includes('message') || type.includes('delta'))) return { label: 'Thinking', detail: 'Generating response.', chips: ['Generating response'] };
  if (latestTypes.some((type) => type.includes('boundary') || type.includes('provider') || type.includes('context'))) return { label: 'Preparing context', detail: 'Resolving scope and runtime context.', chips: ['Context ready', 'Policy checked'] };

  return { label: sdkStrip.phase === 'idle' ? 'Running' : sdkStrip.label, detail: sdkStrip.detail ?? 'Agent is working.', chips: toolCount > 0 ? [`${Math.ceil(toolCount / 2)} tools used`] : ['Worker active'] };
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
