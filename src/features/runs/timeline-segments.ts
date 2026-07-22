import type { RunEvent as SdkRunEvent, ToolCallPublicView, ToolFailure, ToolPreview as SdkToolPreview } from '@crewbeelab/waggle-sdk/contracts';
import { OrderedRunEventQueue, parseRunEvent } from '@crewbeelab/waggle-sdk/events';
import type { ClientRunEvent, RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import {
  AssistantTextStreamBuffer as SdkAssistantTextStreamBuffer,
  buildToolSegmentView,
  createTimelineState,
  fallbackToolTarget,
  fallbackToolTitle,
  reduceTimelineEvent,
  type TimelineSegment as SdkTimelineSegment,
} from '@crewbeelab/waggle-sdk/view';
import type { ChatMessage } from '@/features/runs/components/ChatStream';
import { confirmationId, confirmationPath, confirmationSummary, confirmationToolName } from '@/features/runs/run-view-model';

export type TimelineStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'denied' | 'needs_approval';

export interface TimelineSegmentBase {
  id: string;
  runId: string;
  sessionId?: string;
  sequenceStart: number;
  sequenceEnd?: number;
  createdAt: string;
  updatedAt?: string;
  status?: TimelineStatus;
}

export interface UserMessageSegment extends TimelineSegmentBase {
  type: 'user_message';
  text: string;
}

export interface AssistantTextSegment extends TimelineSegmentBase {
  type: 'assistant_text';
  messageId: string;
  partId: string;
  streamKind: 'thinking' | 'answer';
  text: string;
  streaming: boolean;
  renderMode: 'plain_streaming' | 'markdown_stable';
}

export interface ToolPreview {
  kind: 'text' | 'code' | 'file' | 'diff' | 'terminal' | 'json_summary';
  label?: string;
  content?: string;
  path?: string;
  lineCount?: number;
  truncated?: boolean;
}

export interface ToolCallSegment extends TimelineSegmentBase {
  type: 'tool_call';
  toolCallId: string;
  toolName: string;
  title: string;
  subtitle?: string;
  summary: string;
  target?: string;
  inputPreview?: ToolPreview;
  outputPreview?: ToolPreview;
  durationMs?: number;
  status: Exclude<TimelineStatus, 'pending'>;
  risk?: 'low' | 'medium' | 'high' | 'critical';
  failure?: ToolFailure;
}

export interface ApprovalSegment extends TimelineSegmentBase {
  type: 'approval';
  confirmationId: string;
  title: string;
  reason: string;
  target?: string;
  diffId?: string;
  risk: 'medium' | 'high' | 'critical';
  requiredReview?: 'diff' | 'command' | 'file' | 'none';
  actions: Array<'review_diff' | 'approve_once' | 'deny' | 'approve_always'>;
  toolCallId?: string;
  decision?: 'approved' | 'denied' | 'expired';
}

export interface ErrorSegment extends TimelineSegmentBase {
  type: 'error';
  title: string;
  detail: string;
  code?: string;
  category?: string;
  retryable?: boolean;
  upstreamStatus?: number;
  providerCode?: string;
}

export interface DiffSummarySegment extends TimelineSegmentBase {
  type: 'diff_summary';
  diffId: string;
  summary: string;
  changedFiles: string[];
  changedFilePaths: string[];
  toolCallId?: string;
}

export interface ArtifactSegment extends TimelineSegmentBase {
  type: 'artifact';
  artifactId: string;
  title: string;
  path?: string;
}

export type TimelineSegment = UserMessageSegment | AssistantTextSegment | ToolCallSegment | ApprovalSegment | DiffSummarySegment | ArtifactSegment | ErrorSegment;

export interface TimelineToolCallRecord {
  id?: string;
  toolCallId?: string;
  toolName?: string;
  input?: unknown;
  arguments?: unknown;
  output?: unknown;
  result?: unknown;
  status?: string;
  durationMs?: number;
  publicView?: ToolCallPublicView;
}

type LegacyRunEvent = Extract<ClientRunEvent, { kind: 'run_event' }>;
type NormalizedRunEvent = SdkRunEvent;
export type TimelineInputEvent = RunViewState['events'][number] | SdkRunEvent | unknown;
export { SdkAssistantTextStreamBuffer as AssistantTextStreamBuffer };

const record = (value: unknown): Record<string, unknown> | undefined => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined);
const stringValue = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
const rawStringValue = (value: unknown) => (typeof value === 'string' && value.length > 0 ? value : undefined);
const numberValue = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
const richerText = (current: string | undefined, incoming: string | undefined) => [current, incoming]
  .filter((value): value is string => Boolean(value))
  .sort((left, right) => right.length - left.length)[0];

const textFromContentPart = (part: unknown, developerMode: boolean, includeThinking = developerMode): string | undefined => {
  const partRecord = record(part);
  if (!partRecord) return stringValue(part);
  const type = stringValue(partRecord.type)?.toLowerCase();
  if (type === 'thinking' && !includeThinking) return undefined;
  return stringValue(partRecord.text) ?? (includeThinking ? stringValue(partRecord.thinking) : undefined);
};

const textFromMessageLike = (value: unknown, developerMode: boolean, includeThinking = developerMode): string | undefined => {
  const direct = stringValue(value);
  if (direct) return direct;
  if (Array.isArray(value)) {
    const text = value.flatMap((part) => textFromContentPart(part, developerMode, includeThinking) ?? []).join('');
    return text.trim() || undefined;
  }
  const valueRecord = record(value);
  if (!valueRecord) return undefined;
  return textFromMessageLike(valueRecord.content, developerMode, includeThinking)
    ?? textFromMessageLike(valueRecord.text, developerMode, includeThinking)
    ?? textFromMessageLike(valueRecord.delta, developerMode, includeThinking)
    ?? textFromMessageLike(valueRecord.partial, developerMode, includeThinking);
};

const normalizedEventText = (event: NormalizedRunEvent) => {
  const payload = record(event.payload);
  const message = record(payload?.message);
  const delta = record(payload?.delta);
  const output = record(payload?.output);
  const result = record(payload?.result);
  const resultSummary = record(payload?.resultSummary);
  const runtimeResult = record(payload?.runtimeResult);
  return stringValue(payload?.finalText)
    ?? stringValue(payload?.text)
    ?? stringValue(payload?.content)
    ?? stringValue(payload?.delta)
    ?? stringValue(payload?.summary)
    ?? stringValue(payload?.message)
    ?? stringValue(payload?.error)
    ?? stringValue(message?.content)
    ?? stringValue(message?.text)
    ?? stringValue(message?.errorMessage)
    ?? stringValue(delta?.content)
    ?? stringValue(delta?.text)
    ?? stringValue(output?.content)
    ?? stringValue(output?.text)
    ?? stringValue(output?.finalText)
    ?? stringValue(result?.finalText)
    ?? stringValue(result?.summary)
    ?? stringValue(result?.content)
    ?? stringValue(resultSummary?.finalText)
    ?? stringValue(runtimeResult?.finalText)
    ?? '';
};

const normalizeEventPayload = (type: string, payloadValue: unknown): SdkRunEvent['payload'] => {
  const payload = { ...(record(payloadValue) ?? {}) };
  const message = record(payload.message);
  const assistantMessageEvent = record(payload.assistantMessageEvent);
  const assistantDelta = rawStringValue(assistantMessageEvent?.delta);
  const assistantDeltaType = stringValue(assistantMessageEvent?.type)?.toLowerCase();
  if ((type === 'message.delta' || type === 'message.part.delta') && assistantDeltaType === 'text_delta' && assistantDelta && !payload.delta) {
    payload.delta = assistantDelta;
  }
  if ((type === 'message.delta' || type === 'message.part.delta') && assistantDeltaType && assistantDeltaType !== 'text_delta') {
    delete payload.delta;
    delete payload.content;
  }
  if ((type === 'message.completed' || type === 'message.part.completed') && !payload.content && stringValue(message?.role)?.toLowerCase() === 'assistant') {
    const text = textFromMessageLike(message?.content, false, false) ?? stringValue(message?.errorMessage);
    if (text) payload.content = text;
  }
  return payload as SdkRunEvent['payload'];
};

const normalizeRunEvent = (value: TimelineInputEvent): NormalizedRunEvent | undefined => {
  const legacy = record(value) as LegacyRunEvent | undefined;
  if (legacy?.kind === 'run_event') {
    return {
      id: legacy.id,
      runId: legacy.runId,
      sessionId: stringValue(record(legacy.raw)?.sessionId) ?? `session:${legacy.runId}`,
      sequence: legacy.sequence,
      type: legacy.type,
      timestamp: legacy.timestamp ?? new Date().toISOString(),
      payload: normalizeEventPayload(legacy.type, legacy.payload),
      visibility: stringValue(record(legacy.raw)?.visibility) as SdkRunEvent['visibility'] | undefined ?? 'product',
      correlation: record(record(legacy.raw)?.correlation) as SdkRunEvent['correlation'] | undefined,
    };
  }

  const candidate = record(value);
  if (
    candidate
    && typeof candidate.id === 'string'
    && typeof candidate.runId === 'string'
    && typeof candidate.type === 'string'
    && typeof candidate.sequence === 'number'
    && record(candidate.payload)
  ) {
    return {
      id: candidate.id,
      runId: candidate.runId,
      sessionId: stringValue(candidate.sessionId) ?? `session:${candidate.runId}`,
      sequence: candidate.sequence,
      type: candidate.type,
      timestamp: stringValue(candidate.timestamp) ?? new Date().toISOString(),
      payload: normalizeEventPayload(candidate.type, candidate.payload),
      visibility: stringValue(candidate.visibility) as SdkRunEvent['visibility'] | undefined ?? 'product',
      correlation: record(candidate.correlation) as SdkRunEvent['correlation'] | undefined,
    };
  }

  const parsed = parseRunEvent(value);
  if ('raw' in parsed) return undefined;
  return { ...parsed, payload: normalizeEventPayload(parsed.type, parsed.payload) };
};

export const assistantTextFromEvent = (input: TimelineInputEvent, developerMode: boolean): string => {
  const event = normalizeRunEvent(input);
  if (!event) return '';
  const type = event.type.toLowerCase();
  const payload = record(event.payload);
  const message = record(payload?.message);
  const messageRole = stringValue(message?.role)?.toLowerCase();
  const assistantMessageEvent = record(payload?.assistantMessageEvent);

  if (type.includes('message') && messageRole && messageRole !== 'assistant') return '';

  if (type === 'message.delta') {
    const deltaType = stringValue(assistantMessageEvent?.type)?.toLowerCase();
    if (deltaType === 'text_delta') return rawStringValue(assistantMessageEvent?.delta) ?? rawStringValue(payload?.delta) ?? '';
    if (!assistantMessageEvent && rawStringValue(payload?.delta)) return rawStringValue(payload?.delta) ?? '';
    return '';
  }

  const candidates = [
    payload?.finalText,
    payload?.content,
    payload?.text,
    payload?.delta,
    payload?.error,
    message,
    message?.errorMessage,
    record(payload?.partial),
    record(payload?.output),
    record(payload?.result),
    record(payload?.resultSummary),
    record(payload?.runtimeResult),
    record(assistantMessageEvent?.partial),
    assistantMessageEvent?.delta,
  ];
  const shouldShow = type.includes('message')
    || type.includes('delta')
    || type.includes('assistant')
    || type === 'run.succeeded'
    || type === 'run.completed';
  if (!shouldShow) return '';
  for (const candidate of candidates) {
    const text = textFromMessageLike(candidate, developerMode);
    if (text) return text;
  }
  return normalizedEventText(event);
};

const eventCorrelation = (event: NormalizedRunEvent) => record(record(event)?.correlation);

const eventTimestamp = (event: NormalizedRunEvent) => stringValue(event.timestamp) ?? new Date().toISOString();

const taskFromEvent = (event: NormalizedRunEvent) => {
  if (event.type !== 'run.started') return undefined;
  const payload = record(event.payload);
  const input = record(payload?.input);
  return stringValue(input?.task);
};

const payloadInput = (payload: Record<string, unknown> | undefined) => record(payload?.input) ?? record(payload?.arguments) ?? record(payload?.params);
const payloadOutput = (payload: Record<string, unknown> | undefined) => record(payload?.output) ?? record(payload?.result) ?? record(payload?.runtimeResult);

const firstTarget = (payload: Record<string, unknown> | undefined) => {
  const input = payloadInput(payload);
  const output = payloadOutput(payload);
  return stringValue(payload?.path)
    ?? stringValue(payload?.filePath)
    ?? stringValue(payload?.target)
    ?? stringValue(payload?.command)
    ?? stringValue(payload?.query)
    ?? stringValue(input?.path)
    ?? stringValue(input?.filePath)
    ?? stringValue(input?.target)
    ?? stringValue(input?.command)
    ?? stringValue(input?.query)
    ?? stringValue(input?.url)
    ?? stringValue(input?.name)
    ?? stringValue(output?.path)
    ?? stringValue(output?.filePath)
    ?? stringValue(output?.artifactPath)
    ?? stringValue(output?.uri);
};

const toolNameFromPayload = (payload: Record<string, unknown> | undefined, fallback: string) => stringValue(payload?.toolName) ?? stringValue(payload?.name) ?? fallback;

const toolCallIdFromPayload = (payload: Record<string, unknown> | undefined, event: NormalizedRunEvent) => stringValue(payload?.toolCallId)
  ?? stringValue(eventCorrelation(event)?.toolCallId)
  ?? stringValue(payload?.callId)
  ?? stringValue(payload?.id)
  ?? `${event.runId}:tool:${event.sequence}`;

const durationFromPayload = (payload: Record<string, unknown> | undefined) => numberValue(payload?.durationMs) ?? numberValue(payload?.elapsedMs) ?? numberValue(payloadOutput(payload)?.durationMs);

const toolFailureFromValue = (value: unknown): ToolFailure | undefined => {
  const failure = record(value);
  const category = stringValue(failure?.category) as ToolFailure['category'];
  const code = stringValue(failure?.code);
  const reason = stringValue(failure?.reason);
  const recoveryAction = stringValue(failure?.recoveryAction) as ToolFailure['recoveryAction'];
  if (!category || !code || !reason || !recoveryAction || typeof failure?.retryable !== 'boolean') return undefined;
  return {
    category,
    code,
    reason,
    recoveryAction,
    retryable: failure.retryable,
    ...(stringValue(failure.inputFingerprint) ? { inputFingerprint: stringValue(failure.inputFingerprint) } : {}),
  };
};

const statusFromString = (value: unknown): ToolCallSegment['status'] | undefined => {
  const status = stringValue(value)?.toLowerCase();
  if (!status) return undefined;
  if (status.includes('confirmation') || status.includes('approval') || status.includes('ask')) return 'needs_approval';
  if (status.includes('denied') || status.includes('rejected')) return 'denied';
  if (status.includes('fail') || status.includes('error')) return 'failed';
  if (status.includes('running') || status.includes('pending') || status.includes('started')) return 'running';
  if (status.includes('succeed') || status.includes('success') || status.includes('complete') || status === 'ok') return 'succeeded';
  return undefined;
};

const toolStatusFromPayload = (payload: Record<string, unknown> | undefined): ToolCallSegment['status'] | undefined => {
  const output = payloadOutput(payload);
  const details = record(payload?.details);
  if (output?.requiresConfirmation === true || details?.requiresConfirmation === true) return 'needs_approval';
  if (output?.denied === true || details?.denied === true) return 'denied';
  return statusFromString(payload?.status)
    ?? statusFromString(output?.status)
    ?? statusFromString(details?.status)
    ?? (output?.ok === false ? 'failed' : undefined)
    ?? (output?.ok === true ? 'succeeded' : undefined);
};

const toolStatusFromType = (type: string): ToolCallSegment['status'] => {
  const normalized = type.toLowerCase();
  if (normalized.includes('failed') || normalized.includes('error')) return 'failed';
  if (normalized.includes('denied') || normalized.includes('rejected')) return 'denied';
  if (normalized.includes('confirmation') || normalized.includes('required') || normalized.includes('ask')) return 'needs_approval';
  if (normalized.includes('started') || normalized.includes('delta') || normalized.includes('running')) return 'running';
  return 'succeeded';
};

const humanToolTitle = (toolName: string) => {
  const normalized = toolName.toLowerCase();
  if (normalized.includes('read')) return 'Read file';
  if (normalized.includes('search') || normalized.includes('grep')) return 'Search project';
  if (normalized.includes('artifact') || normalized.includes('create')) return normalized.includes('write') ? 'Write file' : 'Created file';
  if (normalized.includes('patch') || normalized.includes('write')) return 'Prepared file change';
  if (normalized.includes('shell') || normalized.includes('exec') || normalized.includes('bash')) return 'Shell';
  if (normalized.includes('network') || normalized.includes('fetch')) return 'Network request';
  return toolName.replace(/[._-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
};

const toolSummary = (toolName: string, target: string | undefined, status: ToolCallSegment['status'], payload: Record<string, unknown> | undefined) => {
  const explicit = stringValue(payload?.summary) ?? stringValue(payloadOutput(payload)?.summary);
  if (explicit) return explicit;
  if (status === 'failed') return toolFailureDetail(payload) ?? `${humanToolTitle(toolName)} failed.`;
  if (status === 'denied') return toolFailureDetail(payload) ?? `${humanToolTitle(toolName)} was denied.`;
  if (status === 'needs_approval') {
    const reason = toolFailureDetail(payload);
    return `${humanToolTitle(toolName)} requires confirmation${reason ? `: ${reason}` : '.'}`;
  }
  const output = payloadOutput(payload);
  const exitCode = numberValue(output?.exitCode) ?? numberValue(payload?.exitCode);
  const additions = numberValue(output?.additions) ?? numberValue(payload?.additions);
  const deletions = numberValue(output?.deletions) ?? numberValue(payload?.deletions);
  if ((toolName.includes('shell') || toolName.includes('exec')) && exitCode !== undefined) return `${humanToolTitle(toolName)} · ${target ?? 'command'} · exit ${exitCode}`;
  if ((toolName.includes('patch') || toolName.includes('write')) && (additions !== undefined || deletions !== undefined)) return `${humanToolTitle(toolName)} · ${target ?? 'file'} · +${additions ?? 0} -${deletions ?? 0}`;
  if (target) return `${humanToolTitle(toolName)} · ${target}`;
  return humanToolTitle(toolName);
};

export const toolFailureDetail = (payload: Record<string, unknown> | undefined) => {
  const output = payloadOutput(payload);
  const error = record(payload?.error);
  const details = record(payload?.details);
  const schemaErrors = Array.isArray(payload?.schemaErrors) ? payload.schemaErrors.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : [];
  if (schemaErrors.length > 0) return schemaErrors.join('; ');
  return stringValue(output?.error)
    ?? stringValue(output?.reason)
    ?? stringValue(output?.message)
    ?? stringValue(details?.reason)
    ?? stringValue(details?.status)
    ?? stringValue(error?.message)
    ?? stringValue(payload?.error)
    ?? stringValue(payload?.message);
};

const redactText = (value: string | undefined, context = '') => {
  if (!value) return undefined;
  if (/\.env(?:\.|$|\/|\\)/i.test(context)) return '[redacted .env content]';
  return value
    .replace(/((?:api[_-]?key|token|secret|password|authorization)\s*[:=]\s*)([^\s"'`,;]+)/gi, '$1[redacted]')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+\-/=]+/gi, '$1[redacted]');
};

const truncatePreview = (value: string | undefined, context = '') => {
  const redacted = redactText(value, context);
  if (!redacted) return undefined;
  const lines = redacted.split(/\r?\n/).slice(0, 12).join('\n');
  return lines.length > 1200 ? `${lines.slice(0, 1200)}…` : lines;
};

const stringifyResults = (value: unknown) => {
  if (!Array.isArray(value)) return undefined;
  return value.slice(0, 12).map((item) => {
    const itemRecord = record(item);
    if (!itemRecord) return typeof item === 'string' ? item : JSON.stringify(item);
    const path = stringValue(itemRecord.path) ?? stringValue(itemRecord.filePath) ?? stringValue(itemRecord.uri) ?? 'result';
    const line = numberValue(itemRecord.line) ?? numberValue(itemRecord.lineNumber);
    const text = stringValue(itemRecord.preview) ?? stringValue(itemRecord.text) ?? stringValue(itemRecord.content);
    return `${path}${line ? `:${line}` : ''}${text ? ` ${text}` : ''}`;
  }).join('\n');
};

const previewFromRecord = (label: string, value: Record<string, unknown> | undefined, target?: string, kindHint?: ToolPreview['kind']): ToolPreview | undefined => {
  if (!value) return undefined;
  const command = stringValue(value.command);
  const cwd = stringValue(value.cwd);
  const exitCode = numberValue(value.exitCode);
  const stdout = stringValue(value.stdout) ?? stringValue(value.stdoutPreview);
  const stderr = stringValue(value.stderr) ?? stringValue(value.stderrPreview);
  const denied = value.denied === true;
  const deniedReason = stringValue(value.reason);
  const requiresConfirmation = value.requiresConfirmation === true;
  const query = stringValue(value.query);
  const results = stringifyResults(value.results ?? value.matches);
  const additions = numberValue(value.additions);
  const deletions = numberValue(value.deletions);
  const artifactId = stringValue(value.artifactId);
  const uri = stringValue(value.uri);
  const terminalOutput = stdout !== undefined || stderr !== undefined || exitCode !== undefined;
  const content = command
    ? [`Command: ${command}`, cwd ? `CWD: ${cwd}` : undefined, exitCode !== undefined ? `exit ${exitCode}` : undefined, stdout ? `stdout:\n${stdout}` : undefined, stderr ? `stderr:\n${stderr}` : undefined].filter(Boolean).join('\n')
    : terminalOutput
      ? [exitCode !== undefined ? `exit ${exitCode}` : undefined, stdout ? `stdout:\n${stdout}` : undefined, stderr ? `stderr:\n${stderr}` : undefined].filter(Boolean).join('\n')
      : query
      ? [`Query: ${query}`, results].filter(Boolean).join('\n')
      : additions !== undefined || deletions !== undefined
        ? [`+${additions ?? 0} -${deletions ?? 0}`, stringValue(value.diff) ?? stringValue(value.patch)].filter(Boolean).join('\n')
        : artifactId || uri
          ? [`artifactId: ${artifactId ?? 'unknown'}`, uri ? `uri: ${uri}` : undefined, stringValue(value.preview) ?? stringValue(value.content)].filter(Boolean).join('\n')
          : stringValue(value.preview)
            ?? stringValue(value.content)
            ?? stringValue(value.text)
            ?? stdout
            ?? stderr
            ?? stringValue(value.error)
            ?? stringValue(value.message)
            ?? (requiresConfirmation ? `Requires confirmation${deniedReason ? `: ${deniedReason}` : ''}` : undefined)
            ?? (denied ? `Denied${deniedReason ? `: ${deniedReason}` : ''}` : undefined)
            ?? deniedReason;
  const path = target ?? stringValue(value.path) ?? stringValue(value.filePath) ?? stringValue(value.artifactPath) ?? uri;
  const lineCount = numberValue(value.lineCount) ?? numberValue(value.lines);
  if (!content && !path && !lineCount) return undefined;
  const kind: ToolPreview['kind'] = kindHint ?? (command || stdout || stderr ? 'terminal' : additions !== undefined || deletions !== undefined || value.diff || value.patch ? 'diff' : path ? 'file' : 'json_summary');
  const redactedContent = truncatePreview(content, `${label} ${path ?? ''}`);
  return { kind, label, content: redactedContent, path, lineCount, truncated: Boolean(content && (content.length > 1200 || content.split(/\r?\n/).length > 12)) };
};

const toolPreviewKind = (toolName: string, side: 'input' | 'output'): ToolPreview['kind'] | undefined => {
  const normalized = toolName.toLowerCase();
  if (normalized.includes('shell') || normalized.includes('exec') || normalized.includes('bash')) return 'terminal';
  if (normalized.includes('patch')) return 'diff';
  if (normalized.includes('search') || normalized.includes('grep')) return 'text';
  if (normalized.includes('read') || normalized.includes('artifact') || normalized.includes('write')) return side === 'output' && normalized.includes('patch') ? 'diff' : 'file';
  return undefined;
};

const isToolEvent = (event: NormalizedRunEvent) => {
  const type = event.type.toLowerCase();
  return type.includes('tool') || type.includes('shell.') || Boolean(record(event.payload)?.publicView);
};

const toolCallInputFromPart = (part: Record<string, unknown>) => record(part.input)
  ?? record(part.arguments)
  ?? record(part.args)
  ?? record(part.parameters)
  ?? record(part.params);

const toolNameFromToolCallPart = (part: Record<string, unknown>) => {
  const functionRecord = record(part.function);
  return stringValue(part.toolName)
    ?? stringValue(part.name)
    ?? stringValue(functionRecord?.name);
};

const isToolCallPart = (part: Record<string, unknown>) => {
  const type = stringValue(part.type)?.toLowerCase().replace(/[_-]/g, '');
  return Boolean(toolNameFromToolCallPart(part) && (
    type === 'toolcall'
    || type === 'tooluse'
    || type === 'functioncall'
    || type === 'tool'
    || part.toolCallId
    || part.arguments
    || part.input
  ));
};

const collectToolCallParts = (value: unknown, depth = 0): Record<string, unknown>[] => {
  if (depth > 4) return [];
  if (Array.isArray(value)) return value.flatMap((item) => collectToolCallParts(item, depth + 1));
  const valueRecord = record(value);
  if (!valueRecord) return [];
  if (isToolCallPart(valueRecord)) return [valueRecord];
  return [
    ...collectToolCallParts(valueRecord.content, depth + 1),
    ...collectToolCallParts(valueRecord.partial, depth + 1),
    ...collectToolCallParts(valueRecord.delta, depth + 1),
  ];
};

const embeddedToolCallPayloadsFromEvent = (event: NormalizedRunEvent): Record<string, unknown>[] => {
  const type = event.type.toLowerCase();
  if (type !== 'message.delta' && type !== 'message.part.delta' && type !== 'message.completed' && type !== 'message.part.completed') return [];
  const payload = record(event.payload);
  const message = record(payload?.message);
  const messageRole = stringValue(message?.role)?.toLowerCase();
  if (messageRole && messageRole !== 'assistant') return [];
  const assistantMessageEvent = record(payload?.assistantMessageEvent);
  const sources = [
    message?.content,
    record(assistantMessageEvent?.partial)?.content,
    assistantMessageEvent?.partial,
  ];
  return sources.flatMap((source) => collectToolCallParts(source)).map((part) => {
    const toolName = toolNameFromToolCallPart(part) ?? 'tool.call';
    const input = toolCallInputFromPart(part);
    return {
      toolCallId: stringValue(part.toolCallId) ?? stringValue(part.id) ?? stringValue(part.callId) ?? `${event.runId}:tool:${event.sequence}`,
      toolName,
      input,
      arguments: input,
      status: 'running',
    };
  });
};

const toolResultPayloadFromEvent = (event: NormalizedRunEvent): Record<string, unknown> | undefined => {
  const type = event.type.toLowerCase();
  if (type !== 'message.completed' && type !== 'message.part.completed' && type !== 'message.delta' && type !== 'message.part.delta') return undefined;
  const payload = record(event.payload);
  const message = record(payload?.message);
  const messageRole = stringValue(message?.role)?.toLowerCase();
  if (messageRole !== 'toolresult' && messageRole !== 'tool_result' && messageRole !== 'tool') return undefined;
  const details = record(message?.details) ?? record(payload?.details);
  const output = record(details?.output) ?? record(message?.output) ?? record(payload?.output) ?? record(payload?.result) ?? (() => {
    const text = textFromMessageLike(message?.content, false, true);
    return text ? { text } : undefined;
  })();
  const toolName = stringValue(details?.toolName) ?? stringValue(message?.toolName) ?? stringValue(payload?.toolName) ?? 'tool.call';
  return {
    toolCallId: stringValue(details?.toolCallId) ?? stringValue(message?.toolCallId) ?? stringValue(payload?.toolCallId) ?? stringValue(eventCorrelation(event)?.toolCallId) ?? `${event.runId}:tool:${event.sequence}`,
    toolName,
    output,
    result: output,
    status: toolStatusFromPayload({ output, details }) ?? 'succeeded',
  };
};

const isConfirmationEvent = (event: NormalizedRunEvent) => {
  const type = event.type.toLowerCase();
  return type.includes('confirmation') || type.includes('permission');
};

interface MessageSequenceHint {
  firstSequence: number;
  lastSequence: number;
}

const appendMessages = (
  segments: TimelineSegment[],
  messages: ChatMessage[],
  sequenceHints = new Map<string, MessageSequenceHint>(),
) => {
  messages.forEach((message, index) => {
    if (!message.content.trim() && !message.pending) return;
    if (message.role === 'assistant' && message.pending) return;
    const sequenceHint = message.runId ? sequenceHints.get(message.runId) : undefined;
    const sequenceStart = sequenceHint
      ? message.role === 'user'
        ? sequenceHint.firstSequence - 0.5
        : message.pending
          ? sequenceHint.lastSequence + 0.25
          : sequenceHint.lastSequence + 0.5
      : -1000 + index;
    const base = {
      id: `message:${message.runId ?? 'session'}:${index}`,
      runId: message.runId ?? 'session',
      sequenceStart,
      createdAt: '',
      status: message.pending ? 'running' as const : 'succeeded' as const,
    };
    if (message.role === 'user') {
      segments.push({ ...base, type: 'user_message', text: message.content });
      return;
    }
    segments.push({
      ...base,
      type: 'assistant_text',
      messageId: base.id,
      partId: `${base.id}:part`,
      streamKind: 'answer',
      text: message.content,
      streaming: Boolean(message.pending),
      renderMode: message.pending ? 'plain_streaming' : 'markdown_stable',
    });
  });
};

const upsertToolSegment = (segments: TimelineSegment[], event: NormalizedRunEvent) => {
  const payload = record(event.payload);
  const publicView = record(payload?.publicView);
  const toolName = toolNameFromPayload(publicView ?? payload, event.type);
  const toolCallId = toolCallIdFromPayload(payload, event);
  const existing = segments.find((segment): segment is ToolCallSegment => segment.type === 'tool_call' && segment.toolCallId === toolCallId);
  const status = toolStatusFromPayload(payload)
    ?? statusFromString(publicView?.status)
    ?? toolStatusFromType(event.type);
  const target = stringValue(publicView?.target) ?? firstTarget(payload) ?? existing?.target;
  const incomingTitle = stringValue(publicView?.title) ?? stringValue(publicView?.displayName) ?? humanToolTitle(toolName);
  const incomingSummary = stringValue(publicView?.summary) ?? toolSummary(toolName, target, status, payload);
  const next: ToolCallSegment = {
    id: `tool:${toolCallId}`,
    runId: event.runId,
    sequenceStart: existing?.sequenceStart ?? event.sequence,
    sequenceEnd: event.sequence,
    createdAt: existing?.createdAt ?? eventTimestamp(event),
    updatedAt: eventTimestamp(event),
    type: 'tool_call',
    toolCallId,
    toolName,
    title: richerText(existing?.title, incomingTitle) ?? incomingTitle,
    subtitle: richerText(existing?.subtitle, stringValue(publicView?.subtitle)),
    summary: status === 'failed' || status === 'denied' ? incomingSummary : richerText(existing?.summary, incomingSummary) ?? incomingSummary,
    target,
    inputPreview: previewFromRecord('Input', record(publicView?.inputPreview) ?? payloadInput(payload), target, toolPreviewKind(toolName, 'input')) ?? existing?.inputPreview,
    outputPreview: previewFromRecord('Output', record(publicView?.outputPreview) ?? payloadOutput(payload), target, toolPreviewKind(toolName, 'output')) ?? existing?.outputPreview,
    durationMs: numberValue(publicView?.durationMs) ?? durationFromPayload(payload) ?? existing?.durationMs,
    status: status === 'running' ? existing?.status === 'needs_approval' ? 'needs_approval' : 'running' : status,
    risk: stringValue(publicView?.riskLevel) as ToolCallSegment['risk'] | undefined ?? existing?.risk,
    failure: toolFailureFromValue(publicView?.failure) ?? toolFailureFromValue(payload?.failure) ?? existing?.failure,
  };

  if (existing) {
    Object.assign(existing, next);
    return;
  }
  segments.push(next);
};

const applyEmbeddedToolMessageEvents = (segments: TimelineSegment[], events: NormalizedRunEvent[]) => {
  for (const event of events) {
    for (const payload of embeddedToolCallPayloadsFromEvent(event)) {
      upsertToolSegment(segments, { ...event, type: 'tool.call.started', payload: { ...event.payload, ...payload } as SdkRunEvent['payload'] });
    }
    const resultPayload = toolResultPayloadFromEvent(event);
    if (resultPayload) {
      const resultStatus = toolStatusFromPayload(resultPayload) ?? statusFromString(resultPayload.status) ?? 'succeeded';
      const resultType = resultStatus === 'denied'
        ? 'tool.call.denied'
        : resultStatus === 'failed'
          ? 'tool.call.failed'
          : resultStatus === 'needs_approval'
            ? 'confirmation.required'
            : 'tool.call.completed';
      upsertToolSegment(segments, { ...event, type: resultType, payload: { ...event.payload, ...resultPayload } as SdkRunEvent['payload'] });
    }
  }
};

const appendApprovalSegment = (segments: TimelineSegment[], event: NormalizedRunEvent) => {
  const payload = record(event.payload);
  const confirmation = record(payload?.confirmation) ?? payload;
  const index = segments.filter((segment) => segment.type === 'approval').length;
  const id = stringValue(eventCorrelation(event)?.confirmationId) ?? confirmationId(confirmation, index);
  const target = confirmationPath(confirmation);
  const toolName = confirmationToolName(confirmation);
  const toolCallId = stringValue(confirmation?.toolCallId) ?? stringValue(payload?.toolCallId) ?? stringValue(eventCorrelation(event)?.toolCallId);
  const diffRef = record(confirmation?.diffRef) ?? record(payload?.diffRef);
  const diffId = stringValue(confirmation?.diffId) ?? stringValue(diffRef?.diffId) ?? stringValue(eventCorrelation(event)?.diffId);
  const existing = segments.find((segment): segment is ApprovalSegment => segment.type === 'approval' && segment.confirmationId === id);
  const next: ApprovalSegment = {
    id: `approval:${id}`,
    runId: event.runId,
    sequenceStart: existing?.sequenceStart ?? event.sequence,
    sequenceEnd: event.sequence,
    createdAt: existing?.createdAt ?? eventTimestamp(event),
    updatedAt: eventTimestamp(event),
    type: 'approval',
    confirmationId: id,
    title: toolName.toLowerCase().includes('shell') ? 'Approve command?' : 'Approve file modification?',
    reason: confirmationSummary(confirmation),
    target,
    diffId,
    risk: toolName.toLowerCase().includes('shell') ? 'high' : 'medium',
    requiredReview: toolName.toLowerCase().includes('shell') ? 'command' : 'diff',
    actions: ['review_diff', 'deny', 'approve_once'],
    status: event.type.toLowerCase().includes('resolved') ? 'succeeded' : 'needs_approval',
    toolCallId,
  };
  if (existing) Object.assign(existing, next);
  else segments.push(next);
};

const previewKind = (kind: SdkToolPreview['kind'] | undefined): ToolPreview['kind'] | undefined => {
  if (!kind || kind === 'none') return undefined;
  return kind;
};

const previewFromSdk = (preview: SdkToolPreview | undefined): ToolPreview | undefined => {
  const kind = previewKind(preview?.kind);
  if (!preview || !kind) return undefined;
  const content = truncatePreview([
    preview.content,
    preview.exitCode !== undefined ? `exit ${preview.exitCode}` : undefined,
    preview.stdoutPreview ? `stdout:\n${preview.stdoutPreview}` : undefined,
    preview.stderrPreview ? `stderr:\n${preview.stderrPreview}` : undefined,
    preview.summaryItems?.map((item) => `${item.label}: ${item.value}`).join('\n'),
  ].filter(Boolean).join('\n'), preview.path);
  return {
    kind,
    label: preview.label,
    content,
    path: preview.path,
    lineCount: preview.lineCount,
    truncated: preview.truncated,
  };
};

const changedFileLabel = (value: unknown) => {
  const item = record(value);
  if (!item) return stringValue(value) ?? 'changed file';
  const path = stringValue(item.path) ?? stringValue(item.filePath) ?? stringValue(item.name) ?? 'changed file';
  const additions = numberValue(item.additions);
  const deletions = numberValue(item.deletions);
  return additions !== undefined || deletions !== undefined ? `${path} +${additions ?? 0} -${deletions ?? 0}` : path;
};

const approvalDecisionFromValue = (value: unknown): ApprovalSegment['decision'] => {
  const decision = stringValue(value)?.toLowerCase();
  if (!decision) return undefined;
  if (decision.includes('reject') || decision.includes('deny')) return 'denied';
  if (decision.includes('expire')) return 'expired';
  if (decision.includes('approve') || decision.includes('confirm') || decision === 'allow') return 'approved';
  return undefined;
};

const applyApprovalResolutions = (segments: TimelineSegment[], events: readonly NormalizedRunEvent[]) => {
  const approvals = new Map(segments.flatMap((segment) => segment.type === 'approval' ? [[segment.confirmationId, segment] as const] : []));
  for (const event of events) {
    const type = event.type.toLowerCase();
    if (!type.includes('confirmation.resolved') && !type.includes('confirmation.recorded')) continue;
    const payload = record(event.payload);
    const confirmation = record(payload?.confirmation) ?? payload;
    const id = stringValue(eventCorrelation(event)?.confirmationId) ?? stringValue(confirmation?.confirmationId) ?? stringValue(confirmation?.proposalId);
    const decision = approvalDecisionFromValue(confirmation?.decision);
    const approval = id ? approvals.get(id) : undefined;
    if (!approval || !decision) continue;
    approval.decision = decision;
    approval.status = decision === 'denied' ? 'denied' : 'succeeded';
    approval.sequenceEnd = event.sequence;
    approval.updatedAt = eventTimestamp(event);
  }
};

export const resolvedConfirmationDecisionsFromEvents = (events: readonly TimelineInputEvent[]) => {
  const decisions: Record<string, 'approve' | 'deny'> = {};
  for (const candidate of events) {
    const event = normalizeRunEvent(candidate);
    if (!event) continue;
    const type = event.type.toLowerCase();
    if (!type.includes('confirmation.resolved') && !type.includes('confirmation.recorded')) continue;
    const payload = record(event.payload);
    const confirmation = record(payload?.confirmation) ?? payload;
    const id = stringValue(eventCorrelation(event)?.confirmationId) ?? stringValue(confirmation?.confirmationId) ?? stringValue(confirmation?.proposalId);
    const decision = approvalDecisionFromValue(confirmation?.decision);
    if (id && decision && decision !== 'expired') decisions[id] = decision === 'denied' ? 'deny' : 'approve';
  }
  return decisions;
};

const applyPublicToolEvents = (segments: TimelineSegment[], events: NormalizedRunEvent[]) => {
  for (const event of events) {
    if (!isToolEvent(event)) continue;
    const payload = record(event.payload);
    const publicView = record(payload?.publicView);
    const correlation = eventCorrelation(event);
    const hasStableToolCallId = Boolean(stringValue(payload?.toolCallId) ?? stringValue(publicView?.toolCallId) ?? stringValue(correlation?.toolCallId));
    if (hasStableToolCallId) upsertToolSegment(segments, event);
  }
};

const changedFilePath = (value: unknown) => {
  const item = record(value);
  if (!item) return stringValue(value) ?? 'changed-file';
  return stringValue(item.path) ?? stringValue(item.filePath) ?? stringValue(item.name) ?? 'changed-file';
};

const buildSdkSegments = (events: NormalizedRunEvent[]) => {
  const first = events[0];
  let state = createTimelineState(first?.runId ?? 'run', first?.sessionId);
  const queue = new OrderedRunEventQueue({
    fromSequence: Math.max(0, (first?.sequence ?? 1) - 1),
    maxBufferSize: Math.max(1000, events.length + 1),
    allowSparseSequences: true,
  });
  const queuedEvents: NormalizedRunEvent[] = [];
  for (const event of events) {
    queuedEvents.push(...queue.push(event));
  }
  const queuedIds = new Set(queuedEvents.map((event) => event.id));
  const orderedEvents = [
    ...queuedEvents,
    // Static rendering can receive persisted history with sparse sequence numbers.
    // After the SDK queue has applied every contiguous event, render the remaining
    // already-sorted public events as the documented sequence/timestamp fallback.
    ...events.filter((event) => !queuedIds.has(event.id)),
  ];
  for (const event of orderedEvents) {
    state = reduceTimelineEvent(state, event);
  }
  return state.orderedSegmentIds.map((id) => state.segmentsById[id]).filter(Boolean);
};

const messageStreamKind = (event: NormalizedRunEvent): AssistantTextSegment['streamKind'] => {
  const payload = record(event.payload);
  const contentKind = stringValue(payload?.kind)?.toLowerCase();
  if (contentKind === 'thinking') return 'thinking';
  const assistantMessageEvent = record(payload?.assistantMessageEvent);
  const assistantDeltaType = stringValue(assistantMessageEvent?.type)?.toLowerCase();
  if (assistantDeltaType?.startsWith('thinking')) return 'thinking';
  return 'answer';
};

const hasMessagePartId = (event: NormalizedRunEvent) => Boolean(event.correlation?.messagePartId ?? stringValue(record(event.payload)?.messagePartId));
const eventMessagePartId = (event: NormalizedRunEvent) => stringValue(event.correlation?.messagePartId) ?? stringValue(record(event.payload)?.messagePartId) ?? `${event.runId}:message:${messageStreamKind(event)}`;

const withLegacyMessagePartIds = (events: NormalizedRunEvent[]) => {
  const partIndexByRunId = new Map<string, number>();
  return events.map((event) => {
    const type = event.type.toLowerCase();
    if (type.includes('tool') || type.includes('confirmation') || type === 'diff.created' || type === 'artifact.created') {
      partIndexByRunId.set(event.runId, (partIndexByRunId.get(event.runId) ?? 0) + 1);
      return event;
    }
    if (!type.includes('message') || hasMessagePartId(event)) return event;
    const messagePartId = `message_part:${event.runId}:${partIndexByRunId.get(event.runId) ?? 0}:${messageStreamKind(event)}`;
    return {
      ...event,
      payload: { ...event.payload, messagePartId },
      correlation: { ...event.correlation, messagePartId },
    };
  });
};

const fullTextFromLegacyDelta = (event: NormalizedRunEvent, developerMode: boolean) => {
  const type = event.type.toLowerCase();
  if (type !== 'message.delta' && type !== 'message.part.delta') return undefined;
  const payload = record(event.payload);
  const message = record(payload?.message);
  const messageRole = stringValue(message?.role)?.toLowerCase();
  if (messageRole && messageRole !== 'assistant') return undefined;

  const assistantMessageEvent = record(payload?.assistantMessageEvent);
  const assistantDeltaType = stringValue(assistantMessageEvent?.type)?.toLowerCase();
  if (assistantDeltaType === 'thinking_start' || assistantDeltaType === 'text_start' || assistantDeltaType === 'thinking_end' || assistantDeltaType === 'text_end') return undefined;
  if (assistantDeltaType?.startsWith('thinking')) {
    return rawStringValue(assistantMessageEvent?.delta)
      ?? textFromMessageLike(assistantMessageEvent?.partial, developerMode, true)
      ?? textFromMessageLike(message?.content, developerMode, true)
      ?? textFromMessageLike(message?.text, developerMode, true);
  }
  if (assistantDeltaType && assistantDeltaType !== 'text_delta') return undefined;

  return textFromMessageLike(assistantMessageEvent?.partial, developerMode)
    ?? textFromMessageLike(message?.content, developerMode)
    ?? textFromMessageLike(message?.text, developerMode);
};

const withLegacyMessageDeltas = (events: NormalizedRunEvent[], developerMode: boolean) => {
  const fullTextByPartId = new Map<string, string>();
  return events.map((event) => {
    const type = event.type.toLowerCase();
    if (type !== 'message.delta' && type !== 'message.part.delta') return event;

    const payload = record(event.payload) ?? {};
    const partId = eventMessagePartId(event);
    const explicitDelta = rawStringValue(payload.delta);
    const fullText = fullTextFromLegacyDelta(event, developerMode);

    if (explicitDelta) {
      fullTextByPartId.set(partId, fullText ?? `${fullTextByPartId.get(partId) ?? ''}${explicitDelta}`);
      return event;
    }

    if (!fullText) return event;
    const previous = fullTextByPartId.get(partId) ?? '';
    const delta = fullText.startsWith(previous) ? fullText.slice(previous.length) : fullText;
    fullTextByPartId.set(partId, fullText);

    return {
      ...event,
      payload: {
        ...payload,
        delta,
      } as SdkRunEvent['payload'],
    };
  });
};

const isZeroTextMessageDelta = (event: NormalizedRunEvent) => {
  const type = event.type.toLowerCase();
  if (type !== 'message.delta' && type !== 'message.part.delta') return false;
  const payload = record(event.payload);
  const assistantMessageEvent = record(payload?.assistantMessageEvent);
  const assistantDeltaType = stringValue(assistantMessageEvent?.type)?.toLowerCase();
  if (!assistantDeltaType) return !rawStringValue(payload?.delta) && !rawStringValue(payload?.content);
  if (assistantDeltaType === 'thinking_delta' || assistantDeltaType === 'text_delta') return !rawStringValue(payload?.delta);
  return assistantDeltaType === 'thinking_start'
    || assistantDeltaType === 'text_start'
    || assistantDeltaType === 'thinking_end'
    || assistantDeltaType === 'text_end';
};

const isNonAssistantMessageEvent = (event: NormalizedRunEvent) => {
  const type = event.type.toLowerCase();
  if (!type.includes('message')) return false;
  const payload = record(event.payload);
  const message = record(payload?.message);
  const messageRole = stringValue(message?.role)?.toLowerCase();
  return Boolean(messageRole && messageRole !== 'assistant');
};

const indexEventsByToolCall = (events: NormalizedRunEvent[]) => {
  const byToolCallId = new Map<string, NormalizedRunEvent>();
  const richerString = (current: unknown, incoming: unknown) => {
    const currentText = stringValue(current);
    const incomingText = stringValue(incoming);
    if (!currentText) return incomingText;
    if (!incomingText) return currentText;
    return incomingText.length >= currentText.length ? incomingText : currentText;
  };
  const mergePublicView = (current: Record<string, unknown> | undefined, incoming: Record<string, unknown> | undefined) => {
    if (!current) return incoming;
    if (!incoming) return current;
    const currentInput = record(current.inputPreview);
    const incomingInput = record(incoming.inputPreview);
    const currentOutput = record(current.outputPreview);
    const incomingOutput = record(incoming.outputPreview);
    const currentActions = Array.isArray(current.actions) ? current.actions : [];
    const incomingActions = Array.isArray(incoming.actions) ? incoming.actions : [];
    const actions = [...currentActions, ...incomingActions].filter((action, index, all) => all.findIndex((candidate) => JSON.stringify(candidate) === JSON.stringify(action)) === index);
    return {
      ...current,
      ...incoming,
      title: richerString(current.title, incoming.title),
      subtitle: richerString(current.subtitle, incoming.subtitle),
      summary: richerString(current.summary, incoming.summary),
      target: richerString(current.target, incoming.target),
      inputPreview: currentInput || incomingInput ? { ...currentInput, ...incomingInput } : undefined,
      outputPreview: currentOutput || incomingOutput ? { ...currentOutput, ...incomingOutput } : undefined,
      actions,
    };
  };
  const upsert = (toolCallId: string, event: NormalizedRunEvent, payload: Record<string, unknown>) => {
    const existing = byToolCallId.get(toolCallId);
    if (!existing) {
      byToolCallId.set(toolCallId, event);
      return;
    }
    const existingPayload = record(existing.payload) ?? {};
    byToolCallId.set(toolCallId, {
      ...event,
      payload: {
        ...existingPayload,
        ...payload,
        input: payload.input ?? existingPayload.input,
        arguments: payload.arguments ?? existingPayload.arguments,
        params: payload.params ?? existingPayload.params,
        output: payload.output ?? existingPayload.output,
        result: payload.result ?? existingPayload.result,
        runtimeResult: payload.runtimeResult ?? existingPayload.runtimeResult,
        publicView: mergePublicView(record(existingPayload.publicView), record(payload.publicView)),
      } as SdkRunEvent['payload'],
    });
  };
  for (const event of events) {
    const payload = record(event.payload);
    if (!payload || !isToolEvent(event)) continue;
    upsert(toolCallIdFromPayload(payload, event), event, payload);
    upsert(`tool_${event.sequence}`, event, payload);
  }
  return byToolCallId;
};

const mapSdkToolSegment = (segment: Extract<SdkTimelineSegment, { kind: 'tool_call' }>, sourceEvent: NormalizedRunEvent | undefined, developerMode: boolean): ToolCallSegment => {
  const payload = record(sourceEvent?.payload);
  const sourcePublicView = record(payload?.publicView);
  const publicView = buildToolSegmentView(segment.publicView, { developerMode });
  const toolName = publicView.toolName ?? segment.toolName ?? toolNameFromPayload(payload, sourceEvent?.type ?? 'tool.call');
  const status = publicView.status === 'pending' ? 'running' : publicView.status;
  const target = publicView.target ?? stringValue(sourcePublicView?.target) ?? fallbackToolTarget(publicView.inputPreview) ?? firstTarget(payload);
  const failure = status === 'failed' ? toolFailureDetail(payload) : undefined;
  return {
    id: segment.id,
    runId: segment.runId,
    sequenceStart: segment.sequence,
    sequenceEnd: sourceEvent?.sequence,
    createdAt: segment.timestamp ?? eventTimestamp(sourceEvent ?? {
      id: segment.id,
      runId: segment.runId,
      sessionId: 'session',
      sequence: segment.sequence,
      type: 'tool.call',
      timestamp: new Date().toISOString(),
      visibility: 'product',
      payload: {},
    }),
    updatedAt: sourceEvent ? eventTimestamp(sourceEvent) : segment.timestamp,
    type: 'tool_call',
    toolCallId: segment.toolCallId,
    toolName,
    title: [publicView.title, stringValue(sourcePublicView?.title), publicView.displayName].filter((value): value is string => Boolean(value)).sort((left, right) => right.length - left.length)[0] ?? fallbackToolTitle(toolName),
    subtitle: publicView.subtitle ?? stringValue(sourcePublicView?.subtitle),
    summary: failure ?? [publicView.summary, stringValue(sourcePublicView?.summary)].filter((value): value is string => Boolean(value)).sort((left, right) => right.length - left.length)[0] ?? toolSummary(toolName, target, status, payload),
    target,
    inputPreview: previewFromSdk(publicView.inputPreview) ?? previewFromRecord('Input', record(sourcePublicView?.inputPreview) ?? payloadInput(payload), target, toolPreviewKind(toolName, 'input')),
    outputPreview: previewFromSdk(publicView.outputPreview) ?? previewFromRecord('Output', record(sourcePublicView?.outputPreview) ?? payloadOutput(payload), target, toolPreviewKind(toolName, 'output')),
    durationMs: publicView.durationMs ?? durationFromPayload(payload),
    status,
    risk: stringValue(publicView.riskLevel) as ToolCallSegment['risk'] | undefined,
    failure: publicView.failure,
  };
};

const toolCallRecordId = (toolCall: TimelineToolCallRecord) => stringValue(toolCall.publicView?.toolCallId) ?? stringValue(toolCall.toolCallId) ?? stringValue(toolCall.id);

const toolCallRecordPayload = (toolCall: TimelineToolCallRecord): Record<string, unknown> => ({
  toolCallId: toolCallRecordId(toolCall),
  toolName: toolCall.toolName,
  input: toolCall.input ?? toolCall.arguments,
  output: toolCall.output ?? toolCall.result,
  status: toolCall.status,
  durationMs: toolCall.durationMs,
});

const toolCallRecordStatus = (toolCall: TimelineToolCallRecord, currentStatus: ToolCallSegment['status']): ToolCallSegment['status'] => {
  const status = stringValue(toolCall.publicView?.status ?? toolCall.status)?.toLowerCase();
  const output = record(toolCall.output) ?? record(toolCall.result);
  if (output?.requiresConfirmation === true) return 'needs_approval';
  if (output?.denied === true || status === 'denied') return 'denied';
  if (status?.includes('fail') || status?.includes('error') || status === 'rejected') return 'failed';
  if (status?.includes('running') || status === 'pending') return 'running';
  if (status && currentStatus !== 'needs_approval') return 'succeeded';
  return currentStatus;
};

const applyToolCallRecords = (segments: TimelineSegment[], toolCalls: readonly TimelineToolCallRecord[] | undefined) => {
  if (!toolCalls?.length) return;
  const byId = new Map(toolCalls.flatMap((toolCall) => {
    const id = toolCallRecordId(toolCall);
    return id ? [[id, toolCall] as const] : [];
  }));

  for (const segment of segments) {
    if (segment.type !== 'tool_call') continue;
    const toolCall = byId.get(segment.toolCallId);
    if (!toolCall) continue;

    const payload = toolCallRecordPayload(toolCall);
    const publicView = toolCall.publicView;
    const status = toolCallRecordStatus(toolCall, segment.status);
    const target = publicView?.target ?? fallbackToolTarget(publicView?.inputPreview) ?? segment.target ?? firstTarget(payload);
    const outputPreview = publicView?.outputPreview
      ? previewFromSdk(publicView.outputPreview)
      : previewFromRecord('Output', record(toolCall.output) ?? record(toolCall.result), target, toolPreviewKind(segment.toolName, 'output'));
    const inputPreview = publicView?.inputPreview
      ? previewFromSdk(publicView.inputPreview)
      : previewFromRecord('Input', record(toolCall.input) ?? record(toolCall.arguments), target, toolPreviewKind(segment.toolName, 'input'));

    segment.status = status;
    segment.target = target;
    segment.title = richerText(segment.title, publicView?.title) ?? segment.title;
    segment.summary = richerText(segment.summary, publicView?.summary) ?? segment.summary;
    segment.durationMs = numberValue(publicView?.durationMs ?? toolCall.durationMs) ?? segment.durationMs;
    segment.inputPreview = inputPreview ?? segment.inputPreview;
    segment.outputPreview = outputPreview ?? segment.outputPreview;
    segment.failure = publicView?.failure ?? segment.failure;
    if ((status === 'denied' || status === 'failed') && !publicView) {
      segment.summary = toolFailureDetail(payload) ?? toolSummary(segment.toolName, target, status, payload);
    } else if (status === 'needs_approval' && !publicView) {
      const output = record(toolCall.output) ?? record(toolCall.result);
      const reason = stringValue(output?.reason);
      segment.summary = `${humanToolTitle(segment.toolName)} requires confirmation${reason ? `: ${reason}` : '.'}`;
    }
  }
};

const mapSdkSegment = (
  segment: SdkTimelineSegment,
  sourceEventsByToolCallId: Map<string, NormalizedRunEvent>,
  sourceEventsByRunSequence: Map<string, NormalizedRunEvent>,
  developerMode: boolean,
): TimelineSegment => {
  if (segment.kind === 'assistant_text') {
    const streamKind = segment.contentKind === 'thinking'
      || (!segment.contentKind && segment.messagePartId.includes(':thinking'))
      ? 'thinking'
      : 'answer';
    const renderMode = segment.completed && segment.renderHint === 'markdown'
      ? 'markdown_stable'
      : segment.completed && streamKind === 'answer'
        ? 'markdown_stable'
        : 'plain_streaming';
    return {
      id: segment.id,
      runId: segment.runId,
      sequenceStart: segment.sequence,
      createdAt: segment.timestamp ?? '',
      type: 'assistant_text',
      messageId: segment.messageId ?? `message:${segment.runId}`,
      partId: segment.messagePartId,
      streamKind,
      text: segment.text,
      streaming: !segment.completed,
      renderMode,
      status: segment.completed ? 'succeeded' : 'running',
    };
  }
  if (segment.kind === 'tool_call') {
    return mapSdkToolSegment(segment, sourceEventsByToolCallId.get(segment.toolCallId), developerMode);
  }
  if (segment.kind === 'approval') {
    return {
      id: segment.id,
      runId: segment.runId,
      sequenceStart: segment.sequence,
      createdAt: segment.timestamp ?? '',
      type: 'approval',
      confirmationId: segment.confirmationId,
      title: segment.title,
      reason: segment.reason ?? 'The agent needs your approval before continuing.',
      target: stringValue(record(segment.diffRef)?.path),
      diffId: stringValue(record(segment.diffRef)?.diffId),
      risk: segment.diffRef ? 'medium' : 'high',
      requiredReview: segment.diffRef ? 'diff' : 'none',
      actions: segment.diffRef ? ['review_diff', 'deny', 'approve_once'] : ['deny', 'approve_once'],
      toolCallId: segment.toolCallId,
      status: segment.resolved ? 'succeeded' : 'needs_approval',
    };
  }
  if (segment.kind === 'diff_summary') {
    return {
      id: segment.id,
      runId: segment.runId,
      sequenceStart: segment.sequence,
      createdAt: segment.timestamp ?? '',
      type: 'diff_summary',
      diffId: segment.diffId,
      summary: segment.summary,
      changedFiles: segment.changedFiles.map(changedFileLabel),
      changedFilePaths: segment.changedFiles.map(changedFilePath),
      toolCallId: segment.toolCallId,
      status: 'succeeded',
    };
  }
  if (segment.kind === 'artifact') {
    return {
      id: segment.id,
      runId: segment.runId,
      sequenceStart: segment.sequence,
      createdAt: segment.timestamp ?? '',
      type: 'artifact',
      artifactId: segment.artifactId,
      title: segment.title ?? 'Artifact created',
      path: segment.path,
      status: 'succeeded',
    };
  }
  if (segment.kind === 'error') {
    const sourceEvent = sourceEventsByRunSequence.get(`${segment.runId}:${segment.sequence}`);
    const publicFailureDetail = redactText(toolFailureDetail(record(sourceEvent?.payload)), sourceEvent?.type);
    return {
      id: segment.id,
      runId: segment.runId,
      sequenceStart: segment.sequence,
      createdAt: segment.timestamp ?? '',
      type: 'error',
      title: 'Task failed',
      detail: publicFailureDetail ?? segment.message,
      code: segment.code,
      category: segment.category,
      retryable: segment.retryable,
      upstreamStatus: segment.upstreamStatus,
      providerCode: segment.providerCode,
      status: 'failed',
    };
  }
  return {
    id: segment.id,
    runId: segment.runId,
    sequenceStart: segment.sequence,
    createdAt: segment.timestamp ?? '',
    type: 'error',
    title: segment.label,
    detail: segment.label,
  };
};

export const buildTimelineSegments = (events: readonly TimelineInputEvent[], messages: ChatMessage[], developerMode: boolean, streaming: boolean, toolCalls?: readonly TimelineToolCallRecord[]): TimelineSegment[] => {
  const segments: TimelineSegment[] = [];
  const sortedEvents = events
    .flatMap((event) => normalizeRunEvent(event) ?? [])
    .filter((event) => event.visibility === 'user' || event.visibility === 'product')
    .slice()
    .sort((left, right) => left.sequence - right.sequence);
  const sequenceHints = new Map<string, MessageSequenceHint>();
  for (const event of sortedEvents) {
    const existing = sequenceHints.get(event.runId);
    sequenceHints.set(event.runId, {
      firstSequence: existing ? Math.min(existing.firstSequence, event.sequence) : event.sequence,
      lastSequence: existing ? Math.max(existing.lastSequence, event.sequence) : event.sequence,
    });
  }
  appendMessages(segments, messages, sequenceHints);
  const reducerEvents = withLegacyMessageDeltas(withLegacyMessagePartIds(sortedEvents), developerMode);

  const timelineEvents = reducerEvents.filter((event) => !isZeroTextMessageDelta(event) && !isNonAssistantMessageEvent(event));
  const sourceEventsByToolCallId = indexEventsByToolCall(timelineEvents);
  const sourceEventsByRunSequence = new Map(timelineEvents.map((event) => [`${event.runId}:${event.sequence}`, event]));
  const hasAuthoritativeAssistantMessageForRun = (runId: string) => messages.some((message) => message.role === 'assistant' && !message.pending && (!message.runId || message.runId === runId));
  for (const event of reducerEvents) {
    const task = taskFromEvent(event);
    if (task && !segments.some((segment) => segment.type === 'user_message' && segment.text === task)) {
      segments.push({ id: `user:${event.runId}:${event.sequence}`, runId: event.runId, sequenceStart: event.sequence, createdAt: eventTimestamp(event), type: 'user_message', text: task, status: 'succeeded' });
    }
  }

  const sdkSegments = buildSdkSegments(timelineEvents)
    .map((segment) => mapSdkSegment(segment, sourceEventsByToolCallId, sourceEventsByRunSequence, developerMode))
    .filter((segment) => segment.type !== 'assistant_text' || segment.streamKind === 'thinking' || !hasAuthoritativeAssistantMessageForRun(segment.runId));

  const hasAnswerSegment = sdkSegments.some((segment) => segment.type === 'assistant_text' && segment.streamKind === 'answer' && segment.text.trim());
  const terminal = reducerEvents.some((event) => ['run.succeeded', 'run.completed', 'run.failed', 'run.cancelled', 'run.expired'].includes(event.type));
  if (hasAnswerSegment || terminal) {
    for (const segment of sdkSegments) {
      if (segment.type === 'assistant_text' && segment.streamKind === 'thinking') {
        segment.streaming = false;
        segment.status = 'succeeded';
      }
    }
  }

  segments.push(...sdkSegments);
  applyApprovalResolutions(segments, timelineEvents);
  applyPublicToolEvents(segments, timelineEvents);
  applyEmbeddedToolMessageEvents(segments, reducerEvents);
  applyToolCallRecords(segments, toolCalls);

  void streaming;

  return segments.sort((left, right) => left.sequenceStart - right.sequenceStart);
};
