import type { RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { extractRunEventText, humanizeRunEvent } from '../run-view-model';

type ChatStreamProps = {
  events: RunViewState['events'];
  messages?: ChatMessage[];
  developerMode: boolean;
  streaming?: boolean;
};

const record = (value: unknown): Record<string, unknown> | undefined => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined);
const stringValue = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
const rawStringValue = (value: unknown) => (typeof value === 'string' && value.length > 0 ? value : undefined);

export type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  runId?: string;
  pending?: boolean;
};

type ActivityItem = {
  id: string;
  label: string;
  detail?: string;
};

const toolTarget = (payload: Record<string, unknown> | undefined) => stringValue(payload?.path) ?? stringValue(payload?.filePath) ?? stringValue(payload?.target) ?? stringValue(record(payload?.input)?.path);

const toolFailureDetail = (payload: Record<string, unknown> | undefined) => {
  const output = record(payload?.output);
  const error = record(payload?.error);
  const details = record(payload?.details);
  const schemaErrors = Array.isArray(payload?.schemaErrors) ? payload.schemaErrors.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : [];
  if (schemaErrors.length > 0) return schemaErrors.join('; ');
  return stringValue(output?.error)
    ?? stringValue(output?.message)
    ?? stringValue(details?.reason)
    ?? stringValue(details?.status)
    ?? stringValue(error?.message)
    ?? stringValue(payload?.error)
    ?? stringValue(payload?.message);
};

const textFromContentPart = (part: unknown, developerMode: boolean): string | undefined => {
  const partRecord = record(part);
  if (!partRecord) return stringValue(part);
  const type = stringValue(partRecord.type)?.toLowerCase();
  if (type === 'thinking' && !developerMode) return undefined;
  return stringValue(partRecord.text) ?? (developerMode ? stringValue(partRecord.thinking) : undefined);
};

const textFromMessageLike = (value: unknown, developerMode: boolean): string | undefined => {
  const direct = stringValue(value);
  if (direct) return direct;
  if (Array.isArray(value)) {
    const text = value.flatMap((part) => textFromContentPart(part, developerMode) ?? []).join('');
    return text.trim() || undefined;
  }
  const valueRecord = record(value);
  if (!valueRecord) return undefined;
  return textFromMessageLike(valueRecord.content, developerMode)
    ?? textFromMessageLike(valueRecord.text, developerMode)
    ?? textFromMessageLike(valueRecord.delta, developerMode)
    ?? textFromMessageLike(valueRecord.partial, developerMode);
};

const assistantTextFromEvent = (event: RunViewState['events'][number], developerMode: boolean): string => {
  if (event.kind !== 'run_event') return '';
  const type = event.type.toLowerCase();
  const payload = record(event.payload);
  const assistantMessageEvent = record(payload?.assistantMessageEvent);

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
    record(payload?.message),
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
  return extractRunEventText(event);
};

const taskFromEvent = (event: RunViewState['events'][number]) => {
  if (event.kind !== 'run_event' || event.type !== 'run.started') return undefined;
  const payload = record(event.payload);
  const input = record(payload?.input);
  return stringValue(input?.task);
};

const sameMessage = (left: ChatMessage, right: ChatMessage) => left.role === right.role && left.content === right.content && (left.runId === undefined || right.runId === undefined || left.runId === right.runId);

const appendIfMissing = (messages: ChatMessage[], message: ChatMessage) => {
  if (!message.content.trim() && !message.pending) return;
  if (!messages.some((existing) => sameMessage(existing, message))) messages.push(message);
};

export const buildLiveMessages = (events: RunViewState['events'], messages: ChatMessage[], developerMode: boolean, streaming: boolean): ChatMessage[] => {
  const merged = [...messages];
  const runId = events.find((event) => event.kind === 'run_event')?.runId;
  const eventTask = events.map(taskFromEvent).find(Boolean);
  if (eventTask) appendIfMissing(merged, { role: 'user', content: eventTask, runId });

  let assistantText = '';
  for (const event of events) {
    if (event.kind !== 'run_event') continue;
    const text = assistantTextFromEvent(event, developerMode);
    if (!text) continue;
    const type = event.type.toLowerCase();
    if (type.includes('message_update') || type === 'message.completed' || type === 'run.succeeded' || type === 'run.completed') {
      assistantText = text;
    } else if (type.includes('delta')) {
      assistantText += text;
    } else {
      assistantText = assistantText ? `${assistantText}\n${text}` : text;
    }
  }

  if (assistantText.trim()) {
    for (let index = merged.length - 1; index >= 0; index -= 1) {
      const message = merged[index];
      if (message?.pending && message.role === 'assistant' && (runId === undefined || message.runId === runId)) merged.splice(index, 1);
    }
    appendIfMissing(merged, { role: 'assistant', content: assistantText.trim(), runId });
  } else if (streaming && runId && !merged.some((message) => message.role === 'assistant' && message.runId === runId)) {
    appendIfMissing(merged, { role: 'assistant', content: '', runId, pending: true });
  }
  return merged;
};

export const buildActivities = (events: RunViewState['events'], developerMode: boolean): ActivityItem[] => events.flatMap((event) => {
  if (event.kind !== 'run_event') return [];
  const normalizedType = event.type.toLowerCase();
  const isTool = normalizedType.includes('tool') || normalizedType.includes('workspace.') || normalizedType.includes('shell.');
  if (!developerMode && !isTool) return [];

  const payload = record(event.payload);
  const detail = normalizedType.includes('failed')
    ? toolFailureDetail(payload) ?? toolTarget(payload) ?? extractRunEventText(event) ?? stringValue(payload?.toolName) ?? stringValue(payload?.name)
    : toolTarget(payload) ?? extractRunEventText(event) ?? stringValue(payload?.toolName) ?? stringValue(payload?.name);
  return [{ id: `${event.sequence}:${event.type}`, label: humanizeRunEvent(event.type), detail }];
});

export function ChatStream({ events, messages = [], developerMode, streaming = false }: ChatStreamProps) {
  const activities = buildActivities(events, developerMode);
  const liveMessages = buildLiveMessages(events, messages, developerMode, streaming);

  if (liveMessages.length > 0) {
    return (
      <div className="space-y-6">
        {liveMessages.map((message, index) => (
          <div key={`${message.runId ?? 'message'}:${index}`}>
            <ChatBubble role={message.role} text={message.content} muted={message.pending ? 'Thinking…' : undefined} streaming={message.pending || (streaming && message.role === 'assistant' && index === liveMessages.length - 1)} />
          </div>
        ))}
        <ActivityList activities={activities} developerMode={developerMode} />
      </div>
    );
  }

  const blocks: { role: 'user' | 'assistant'; text: string; input?: string }[] = [];
  let currentBlock: { role: 'assistant'; text: string } | null = null;

  for (const event of events) {
    if (event.kind !== 'run_event') continue;
    
    const payload = record(event.payload);
    const input = record(payload?.input);
    const task = typeof input?.task === 'string' ? input.task : undefined;
    const isUser = event.type === 'run.started' && task;

    if (isUser) {
      if (currentBlock) blocks.push(currentBlock);
      blocks.push({ role: 'user', input: task, text: '' });
      currentBlock = null;
    } else {
      if (!currentBlock) {
        currentBlock = { role: 'assistant', text: '' };
      }
      
      const text = extractRunEventText(event);
      const shouldShowEventText = developerMode || (!event.type.includes('tool') && !event.type.includes('confirmation') && !event.type.includes('context') && !event.type.includes('provider') && !event.type.includes('permission'));
      if (text && shouldShowEventText) {
        currentBlock.text += (currentBlock.text ? '\n' : '') + text;
      }
    }
  }
  if (currentBlock) blocks.push(currentBlock);

  return (
    <div className="space-y-6">
      {blocks.map((block, idx) => (
        <div key={idx}>
          <ChatBubble role={block.role} text={block.role === 'user' ? block.input ?? '' : block.text} muted={block.role === 'assistant' && (!block.text || developerMode) ? 'Thinking…' : undefined} streaming={streaming && block.role === 'assistant' && idx === blocks.length - 1} />
        </div>
      ))}
      <ActivityList activities={activities} developerMode={developerMode} />
    </div>
  );
}

function ChatBubble({ role, text, muted, streaming }: { role: 'user' | 'assistant'; text: string; muted?: string; streaming?: boolean }) {
  return (
    <div className="flex gap-4">
      <div className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-bold shadow-sm ${role === 'user' ? 'bg-wg-bg-surface border border-wg-border-subtle text-wg-text-primary' : 'bg-gradient-to-b from-wg-honey/20 to-transparent border border-wg-honey/30 text-wg-honey'}`}>
        {role === 'user' ? 'U' : 'W'}
      </div>
      <div className="flex-1 pt-0.5">
        {text ? (
          <div className={role === 'user' ? 'text-[13px] leading-relaxed text-wg-text-primary font-medium whitespace-pre-wrap break-words' : 'text-[13px] leading-relaxed text-wg-text-secondary whitespace-pre-wrap break-words'}>{text}{streaming && role === 'assistant' && <span className="ml-1 inline-block h-3 w-1 animate-pulse rounded bg-wg-honey align-[-1px]" />}</div>
        ) : muted ? (
          <div className="text-[12px] text-wg-text-muted">{muted}{streaming && role === 'assistant' && <span className="ml-1 animate-pulse text-wg-honey">●</span>}</div>
        ) : null}
      </div>
    </div>
  );
}

function ActivityList({ activities, developerMode }: { activities: ActivityItem[]; developerMode: boolean }) {
  if (activities.length === 0) return null;

  return (
    <details className="ml-10 rounded-md border border-wg-border-subtle bg-wg-bg-panel/40 px-3 py-2 text-[12px] text-wg-text-muted">
      <summary className="cursor-pointer select-none font-medium text-wg-text-secondary hover:text-wg-text-primary">
        Activity · {activities.length} {developerMode ? 'events' : 'tool actions'}
      </summary>
      <div className="mt-2 space-y-1.5">
        {activities.map((activity) => (
          <div key={activity.id} className="flex items-start gap-2 rounded border border-wg-border-subtle/60 bg-wg-bg-surface/60 px-2 py-1.5">
            <span className="mt-1 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-wg-text-faint" />
            <span className="min-w-0">
              <span className="block text-wg-text-secondary">{activity.label}</span>
              {activity.detail && <span className="mt-0.5 block truncate font-mono text-[11px] text-wg-text-faint">{activity.detail}</span>}
            </span>
          </div>
        ))}
      </div>
    </details>
  );
}
