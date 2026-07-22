import { lazy, memo, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { AlertTriangle, Check, ChevronDown, ChevronRight, Clock, FilePenLine, FileText, GitPullRequest, RefreshCw, Settings2, ShieldQuestion, Terminal, X } from 'lucide-react';
import type { ToolInspectorSnapshot } from '@/app/state/ui-store';
import { cn } from '@/shared/lib/cn';
import {
  AssistantTextStreamBuffer,
  assistantTextFromEvent,
  buildTimelineSegments,
  resolvedConfirmationDecisionsFromEvents,
  toolFailureDetail,
  type TimelineSegment,
  type TimelineToolCallRecord,
  type ToolCallSegment,
} from '@/features/runs/timeline-segments';
import { confirmationId, confirmationPath, confirmationSummary, confirmationToolName } from '@/features/runs/run-view-model';
import { describeRunFailureRecovery, formatRunFailureTechnicalDetails, retryTaskForFailure } from '@/features/runs/run-failure-recovery';

type ChatStreamProps = {
  events: RunViewState['events'];
  messages?: ChatMessage[];
  developerMode: boolean;
  streaming?: boolean;
  toolCalls?: readonly TimelineToolCallRecord[];
  pendingConfirmations?: readonly unknown[];
  onSelectTool?: (toolCallId: string, detail?: ToolInspectorSnapshot) => void;
  onReviewDiff?: (path?: string, confirmationId?: string, diffId?: string) => void;
  onApproveConfirmation?: (confirmationId: string) => void | Promise<void>;
  onDenyConfirmation?: (confirmationId: string) => void | Promise<void>;
  canApproveConfirmation?: (confirmationId: string, target: string | undefined, requiredReview: 'diff' | 'command' | 'file' | 'none', diffId?: string) => boolean;
  confirmationDecisionsInFlight?: Readonly<Record<string, 'approve' | 'deny'>>;
  resolvedConfirmationDecisions?: Readonly<Record<string, 'approve' | 'deny'>>;
  onRetryRun?: (runId: string, task?: string) => void | Promise<void>;
  onReviseRun?: (task?: string) => void;
  onOpenModelSettings?: () => void;
  onOpenDiagnostics?: () => void;
  retryingRunId?: string;
};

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

type PendingDiffApprovalIdentity = {
  diffId?: string;
  toolCallId?: string;
  target?: string;
};

export const isDiffReviewOwnedByPendingApproval = (
  diff: Extract<TimelineSegment, { type: 'diff_summary' }>,
  approvals: readonly PendingDiffApprovalIdentity[],
) => approvals.some((approval) => (
  (approval.diffId !== undefined && approval.diffId === diff.diffId)
  || (approval.toolCallId !== undefined && approval.toolCallId === diff.toolCallId)
  || (approval.target !== undefined && diff.changedFilePaths.includes(approval.target))
));

const record = (value: unknown): Record<string, unknown> | undefined => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined);
const StableMarkdown = lazy(() => import('@/features/runs/components/StableMarkdown'));

const sameMessage = (left: ChatMessage, right: ChatMessage) => left.role === right.role && left.content === right.content && (left.runId === undefined || right.runId === undefined || left.runId === right.runId);

const appendIfMissing = (messages: ChatMessage[], message: ChatMessage) => {
  if (!message.content.trim() && !message.pending) return;
  if (!messages.some((existing) => sameMessage(existing, message))) messages.push(message);
};

export const buildLiveMessages = (events: RunViewState['events'], messages: ChatMessage[], developerMode: boolean, streaming: boolean, toolCalls?: readonly TimelineToolCallRecord[]): ChatMessage[] => {
  const merged = [...messages];
  const timeline = buildTimelineSegments(events, messages, developerMode, streaming, toolCalls);
  for (const segment of timeline) {
    if (segment.type === 'user_message') appendIfMissing(merged, { role: 'user', content: segment.text, runId: segment.runId });
    if (segment.type === 'assistant_text') appendIfMissing(merged, { role: 'assistant', content: segment.text, runId: segment.runId, pending: segment.streaming && !segment.text });
  }
  return merged;
};

export const buildActivities = (events: RunViewState['events'], developerMode: boolean): ActivityItem[] => {
  const timeline = buildTimelineSegments(events, [], developerMode, false);
  return timeline.flatMap((segment) => {
    if (segment.type !== 'tool_call') return [];
    return [{ id: segment.id, label: segment.status === 'failed' ? 'tool call failed' : segment.title, detail: segment.status === 'failed' ? segment.summary : segment.target ?? segment.summary }];
  });
};

type TextBufferEntry = {
  buffer: AssistantTextStreamBuffer;
  sourceText: string;
  visibleText: string;
};

const revealSizeForText = (pending: string) => {
  if (!pending) return 0;
  const codeFenceOpen = (pending.match(/```/g)?.length ?? 0) % 2 === 1;
  if (codeFenceOpen) {
    const newline = pending.indexOf('\n');
    return newline >= 0 ? newline + 1 : Math.min(24, pending.length);
  }
  const hasCjk = /[\u3400-\u9fff]/.test(pending.slice(0, 12));
  const base = hasCjk ? 2 : 6;
  const boosted = pending.length > 1000 ? base * 10 : pending.length > 320 ? base * 4 : pending.length > 120 ? base * 2 : base;
  const punctuation = pending.slice(0, boosted + 4).search(/[。！？.!?\n]/);
  if (punctuation >= 0 && punctuation < boosted + 4) return punctuation + 1;
  return Math.min(boosted, pending.length);
};

const useBufferedTimeline = (segments: TimelineSegment[]) => {
  const buffersRef = useRef(new Map<string, TextBufferEntry>());
  const [visibleText, setVisibleText] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    let frame: number | undefined;
    let fallbackTimer: number | undefined;

    const scheduleFlush = () => {
      if (cancelled) return;
      if (frame === undefined) {
        frame = window.requestAnimationFrame((now) => {
          frame = undefined;
          if (fallbackTimer !== undefined) {
            window.clearTimeout(fallbackTimer);
            fallbackTimer = undefined;
          }
          flush(now);
        });
      }
      if (fallbackTimer === undefined) {
        fallbackTimer = window.setTimeout(() => {
          fallbackTimer = undefined;
          if (frame !== undefined) {
            window.cancelAnimationFrame(frame);
            frame = undefined;
          }
          flush(performance.now());
        }, 80);
      }
    };

    const flush = (now: number) => {
      if (cancelled) return;
      const updates: Record<string, string> = {};
      let hasPending = false;

      for (const segment of segments) {
        if (segment.type !== 'assistant_text') continue;
        const existing = buffersRef.current.get(segment.id);
        if (!segment.streaming) {
          const entry = existing ?? { buffer: new AssistantTextStreamBuffer(), sourceText: '', visibleText: '' };
          entry.sourceText = segment.text;
          entry.visibleText = entry.buffer.complete(segment.text);
          updates[segment.id] = entry.visibleText;
          buffersRef.current.set(segment.id, entry);
          continue;
        }

        const entry = existing ?? { buffer: new AssistantTextStreamBuffer(), sourceText: '', visibleText: '' };
        if (!existing) buffersRef.current.set(segment.id, entry);
        const delta = segment.text.startsWith(entry.sourceText) ? segment.text.slice(entry.sourceText.length) : segment.text;
        entry.sourceText = segment.text;
        if (delta) entry.buffer.append(delta);
        const shouldFlushBuffer = entry.buffer.shouldFlush(now);
        if (shouldFlushBuffer) entry.buffer.flush(now);
        if (shouldFlushBuffer || entry.visibleText.length < segment.text.length) {
          const pending = segment.text.startsWith(entry.visibleText) ? segment.text.slice(entry.visibleText.length) : segment.text;
          const revealSize = revealSizeForText(pending);
          if (revealSize > 0) {
            entry.visibleText = segment.text.startsWith(entry.visibleText)
              ? `${entry.visibleText}${pending.slice(0, revealSize)}`
              : pending.slice(0, revealSize);
            updates[segment.id] = entry.visibleText;
          }
        }
        hasPending = hasPending || entry.visibleText.length < segment.text.length || Boolean(entry.buffer.getPending());
      }

      if (Object.keys(updates).length > 0) {
        setVisibleText((current) => ({ ...current, ...updates }));
      }

      if (hasPending && !cancelled) {
        scheduleFlush();
      }
    };

    scheduleFlush();

    return () => {
      cancelled = true;
      if (fallbackTimer !== undefined) window.clearTimeout(fallbackTimer);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, [segments]);

  return visibleText;
};

export function ChatStream({ events, messages = [], developerMode, streaming = false, toolCalls, pendingConfirmations = [], onSelectTool, onReviewDiff, onApproveConfirmation, onDenyConfirmation, canApproveConfirmation, confirmationDecisionsInFlight = {}, resolvedConfirmationDecisions = {}, onRetryRun, onReviseRun, onOpenModelSettings, onOpenDiagnostics, retryingRunId }: ChatStreamProps) {
  const effectiveResolvedConfirmationDecisions = useMemo(() => ({
    ...resolvedConfirmationDecisionsFromEvents(events),
    ...resolvedConfirmationDecisions,
  }), [events, resolvedConfirmationDecisions]);
  const segments = useMemo(() => buildTimelineSegments(events, messages, developerMode, streaming, toolCalls).map((segment) => {
    if (segment.type !== 'approval') return segment;
    const localDecision = effectiveResolvedConfirmationDecisions[segment.confirmationId];
    if (!localDecision || segment.status !== 'needs_approval') return segment;
    return {
      ...segment,
      decision: localDecision === 'deny' ? 'denied' as const : 'approved' as const,
      status: localDecision === 'deny' ? 'denied' as const : 'succeeded' as const,
    };
  }), [developerMode, effectiveResolvedConfirmationDecisions, events, messages, streaming, toolCalls]);
  const visibleText = useBufferedTimeline(segments);

  if (segments.length === 0) {
    return <div className="text-[12px] text-wg-text-muted">Waiting for the first timeline event.</div>;
  }

  return (
    <ConversationTimeline
      segments={segments}
      visibleText={visibleText}
      developerMode={developerMode}
      onSelectTool={onSelectTool}
      onReviewDiff={onReviewDiff}
      pendingConfirmations={pendingConfirmations}
      onApproveConfirmation={onApproveConfirmation}
      onDenyConfirmation={onDenyConfirmation}
      canApproveConfirmation={canApproveConfirmation}
      confirmationDecisionsInFlight={confirmationDecisionsInFlight}
      resolvedConfirmationDecisions={effectiveResolvedConfirmationDecisions}
      onRetryRun={onRetryRun}
      onReviseRun={onReviseRun}
      onOpenModelSettings={onOpenModelSettings}
      onOpenDiagnostics={onOpenDiagnostics}
      retryingRunId={retryingRunId}
    />
  );
}

function ConversationTimeline({ segments, visibleText, developerMode, pendingConfirmations, onSelectTool, onReviewDiff, onApproveConfirmation, onDenyConfirmation, canApproveConfirmation, confirmationDecisionsInFlight, resolvedConfirmationDecisions, onRetryRun, onReviseRun, onOpenModelSettings, onOpenDiagnostics, retryingRunId }: { segments: TimelineSegment[]; visibleText: Record<string, string>; developerMode: boolean; pendingConfirmations: readonly unknown[]; onSelectTool?: (toolCallId: string, detail?: ToolInspectorSnapshot) => void; onReviewDiff?: (path?: string, confirmationId?: string, diffId?: string) => void; onApproveConfirmation?: (confirmationId: string) => void | Promise<void>; onDenyConfirmation?: (confirmationId: string) => void | Promise<void>; canApproveConfirmation?: (confirmationId: string, target: string | undefined, requiredReview: 'diff' | 'command' | 'file' | 'none', diffId?: string) => boolean; confirmationDecisionsInFlight: Readonly<Record<string, 'approve' | 'deny'>>; resolvedConfirmationDecisions: Readonly<Record<string, 'approve' | 'deny'>>; onRetryRun?: (runId: string, task?: string) => void | Promise<void>; onReviseRun?: (task?: string) => void; onOpenModelSettings?: () => void; onOpenDiagnostics?: () => void; retryingRunId?: string }) {
  const existingApprovals = new Set(segments.flatMap((segment) => segment.type === 'approval' ? [segment.confirmationId] : []));
  const inlinePendingConfirmations = pendingConfirmations
    .map((confirmation, index) => ({
      id: confirmationId(confirmation, index),
      title: confirmationToolName(confirmation).toLowerCase().includes('shell') ? 'Approve command?' : 'Approve file modification?',
      reason: confirmationSummary(confirmation),
      target: confirmationPath(confirmation),
      requiredReview: confirmationToolName(confirmation).toLowerCase().includes('shell') ? 'command' as const : 'diff' as const,
    }))
    .filter((confirmation) => !existingApprovals.has(confirmation.id));
  const pendingDiffApprovals = [
    ...segments.flatMap((segment) => segment.type === 'approval' && segment.status === 'needs_approval' && segment.requiredReview === 'diff' ? [segment] : []),
    ...inlinePendingConfirmations,
  ];

  return (
    <div className="space-y-5">
      {segments.map((segment) => (
        <TimelineSegmentView
          key={segment.id}
          segment={segment}
          diffReviewOwnedByApproval={segment.type === 'diff_summary' && isDiffReviewOwnedByPendingApproval(segment, pendingDiffApprovals)}
          visibleText={visibleText[segment.id]}
          developerMode={developerMode}
          onSelectTool={onSelectTool}
          onReviewDiff={onReviewDiff}
          onApproveConfirmation={onApproveConfirmation}
          onDenyConfirmation={onDenyConfirmation}
          canApproveConfirmation={canApproveConfirmation}
          confirmationDecisionInFlight={segment.type === 'approval' ? confirmationDecisionsInFlight[segment.confirmationId] : undefined}
          onRetryRun={onRetryRun}
          onReviseRun={onReviseRun}
          retryTask={segment.type === 'error' ? retryTaskForFailure(segments, segment.runId) : undefined}
          onOpenModelSettings={onOpenModelSettings}
          onOpenDiagnostics={onOpenDiagnostics}
          retrying={retryingRunId === segment.runId}
        />
      ))}
      {inlinePendingConfirmations.map((confirmation) => (
        <div key={confirmation.id}>
          {resolvedConfirmationDecisions[confirmation.id] ? <ResolvedApprovalSegmentView segment={{
            id: `approval:${confirmation.id}`,
            runId: '',
            sequenceStart: 0,
            createdAt: '',
            type: 'approval',
            confirmationId: confirmation.id,
            title: confirmation.title,
            reason: confirmation.reason,
            target: confirmation.target,
            risk: confirmation.requiredReview === 'command' ? 'high' : 'medium',
            requiredReview: confirmation.requiredReview,
            actions: [],
            decision: resolvedConfirmationDecisions[confirmation.id] === 'deny' ? 'denied' : 'approved',
            status: resolvedConfirmationDecisions[confirmation.id] === 'deny' ? 'denied' : 'succeeded',
          }} /> : <ApprovalSegmentView
            confirmationId={confirmation.id}
            title={confirmation.title}
            reason={confirmation.reason}
            target={confirmation.target}
            reviewLabel={confirmation.requiredReview === 'command' ? 'Review command' : 'Review diff'}
            onReview={() => onReviewDiff?.(confirmation.target, confirmation.id)}
            canApprove={canApproveConfirmation?.(confirmation.id, confirmation.target, confirmation.requiredReview) ?? true}
            approveDisabledReason={confirmation.requiredReview === 'diff' ? 'Diff is not ready yet.' : 'Review details are not ready yet.'}
            onApprove={() => onApproveConfirmation?.(confirmation.id)}
            onDeny={() => onDenyConfirmation?.(confirmation.id)}
            decisionInFlight={confirmationDecisionsInFlight[confirmation.id]}
          />}
        </div>
      ))}
    </div>
  );
}

const TimelineSegmentView = memo(function TimelineSegmentView({ segment, visibleText, developerMode, diffReviewOwnedByApproval = false, onSelectTool, onReviewDiff, onApproveConfirmation, onDenyConfirmation, canApproveConfirmation, confirmationDecisionInFlight, onRetryRun, onReviseRun, retryTask, onOpenModelSettings, onOpenDiagnostics, retrying = false }: { segment: TimelineSegment; visibleText?: string; developerMode: boolean; diffReviewOwnedByApproval?: boolean; onSelectTool?: (toolCallId: string, detail?: ToolInspectorSnapshot) => void; onReviewDiff?: (path?: string, confirmationId?: string, diffId?: string) => void; onApproveConfirmation?: (confirmationId: string) => void | Promise<void>; onDenyConfirmation?: (confirmationId: string) => void | Promise<void>; canApproveConfirmation?: (confirmationId: string, target: string | undefined, requiredReview: 'diff' | 'command' | 'file' | 'none', diffId?: string) => boolean; confirmationDecisionInFlight?: 'approve' | 'deny'; onRetryRun?: (runId: string, task?: string) => void | Promise<void>; onReviseRun?: (task?: string) => void; retryTask?: string; onOpenModelSettings?: () => void; onOpenDiagnostics?: () => void; retrying?: boolean }) {
  if (segment.type === 'user_message') return <ChatBubble role="user" text={segment.text} pending={segment.status === 'running' || segment.status === 'pending'} />;
  if (segment.type === 'assistant_text') {
    const displayText = segment.streaming ? visibleText ?? '' : segment.text;
    if (!displayText) return null;
    return <ChatBubble role="assistant" text={displayText} label={segment.streamKind === 'thinking' ? 'Thinking' : undefined} streaming={segment.streaming} stableMarkdown={segment.renderMode === 'markdown_stable'} subtle={segment.streamKind === 'thinking'} />;
  }
  if (segment.type === 'tool_call') return <ToolCallSegmentView segment={segment} developerMode={developerMode} onSelectTool={onSelectTool} onReviewDiff={onReviewDiff} />;
  if (segment.type === 'diff_summary') {
    const previewLimit = 5;
    const remaining = Math.max(0, segment.changedFiles.length - previewLimit);
    const detail = [...segment.changedFiles.slice(0, previewLimit), ...(remaining > 0 ? [`+${remaining} more files`] : [])].join('\n');
    return <InlineSummarySegment icon="diff" title={segment.summary} detail={detail} onAction={diffReviewOwnedByApproval ? undefined : () => onReviewDiff?.(segment.changedFilePaths[0])} actionLabel={diffReviewOwnedByApproval ? undefined : 'Review diff'} />;
  }
  if (segment.type === 'artifact') return <InlineSummarySegment icon="file" title={segment.title} detail={segment.path ?? segment.artifactId} />;
  if (segment.type === 'approval') {
    if (segment.status !== 'needs_approval') {
      return <ResolvedApprovalSegmentView segment={segment} />;
    }
    return (
      <ApprovalSegmentView
        confirmationId={segment.confirmationId}
        title={segment.title}
        reason={segment.reason}
        target={segment.target}
        reviewLabel={segment.requiredReview === 'command' ? 'Review command' : 'Review diff'}
        onReview={() => onReviewDiff?.(segment.target, segment.confirmationId, segment.diffId)}
        canApprove={canApproveConfirmation?.(segment.confirmationId, segment.target, segment.requiredReview ?? 'none', segment.diffId) ?? true}
        approveDisabledReason={segment.requiredReview === 'diff' ? 'Diff is not ready yet.' : 'Review details are not ready yet.'}
        onApprove={() => onApproveConfirmation?.(segment.confirmationId)}
        onDeny={() => onDenyConfirmation?.(segment.confirmationId)}
        decisionInFlight={confirmationDecisionInFlight}
      />
    );
  }
  return <RunFailureSegmentView segment={segment} developerMode={developerMode} onRetryRun={onRetryRun} onReviseRun={onReviseRun} retryTask={retryTask} onOpenModelSettings={onOpenModelSettings} onOpenDiagnostics={onOpenDiagnostics} retrying={retrying} />;
});

function RunFailureSegmentView({ segment, developerMode, onRetryRun, onReviseRun, retryTask, onOpenModelSettings, onOpenDiagnostics, retrying }: { segment: Extract<TimelineSegment, { type: 'error' }>; developerMode: boolean; onRetryRun?: (runId: string, task?: string) => void | Promise<void>; onReviseRun?: (task?: string) => void; retryTask?: string; onOpenModelSettings?: () => void; onOpenDiagnostics?: () => void; retrying: boolean }) {
  const recovery = describeRunFailureRecovery(segment);
  const technicalDetails = formatRunFailureTechnicalDetails(segment);
  return (
    <section
      data-run-failure-category={segment.category ?? 'unknown'}
      data-run-failure-retryable={String(segment.retryable === true)}
      aria-label={recovery.title}
      className="rounded-md border border-wg-danger/30 bg-wg-danger/5 p-3 text-[12px] text-wg-danger"
    >
      <div className="font-medium">{recovery.title}</div>
      <div className="mt-1 leading-relaxed text-wg-danger">{segment.detail}</div>
      <p className="mt-2 leading-relaxed text-wg-text-secondary">{recovery.guidance}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {recovery.canRetry && onRetryRun && (
          <button type="button" data-run-failure-action="retry" disabled={retrying} onClick={() => void onRetryRun(segment.runId, retryTask)} className="inline-flex min-h-8 items-center gap-1.5 rounded border border-wg-danger/40 bg-wg-danger/10 px-2.5 py-1 font-medium text-wg-danger transition-colors hover:bg-wg-danger/15 disabled:cursor-wait disabled:opacity-60">
            <RefreshCw size={12} className={retrying ? 'animate-spin' : undefined} />
            {retrying ? 'Retrying…' : 'Retry task'}
          </button>
        )}
        {recovery.canRevise && onReviseRun && (
          <button type="button" data-run-failure-action="revise" onClick={() => onReviseRun(retryTask)} className="inline-flex min-h-8 items-center gap-1.5 rounded border border-wg-danger/40 bg-wg-danger/10 px-2.5 py-1 font-medium text-wg-danger transition-colors hover:bg-wg-danger/15">
            <FilePenLine size={12} /> Revise task
          </button>
        )}
        {recovery.showModelSettings && onOpenModelSettings && (
          <button type="button" data-run-failure-action="model-settings" onClick={onOpenModelSettings} className="inline-flex min-h-8 items-center gap-1.5 rounded border border-wg-border-default bg-wg-bg-surface px-2.5 py-1 font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary">
            <Settings2 size={12} /> Model settings
          </button>
        )}
        {recovery.showDiagnostics && onOpenDiagnostics && (
          <button type="button" data-run-failure-action="diagnostics" onClick={onOpenDiagnostics} className="min-h-8 rounded border border-wg-border-subtle px-2.5 py-1 text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">Diagnostics</button>
        )}
      </div>
      {developerMode && technicalDetails.length > 0 && (
        <div data-run-failure-technical className="mt-3 flex flex-wrap gap-1.5 border-t border-wg-danger/15 pt-2 font-mono text-[10px] text-wg-text-muted">
          {technicalDetails.map((detail) => <span key={detail} className="rounded border border-wg-border-subtle bg-wg-bg-surface px-1.5 py-0.5">{detail}</span>)}
        </div>
      )}
    </section>
  );
}

function ResolvedApprovalSegmentView({ segment }: { segment: Extract<TimelineSegment, { type: 'approval' }> }) {
  const denied = segment.decision === 'denied' || segment.status === 'denied';
  const expired = segment.decision === 'expired';
  const label = denied ? 'Permission denied' : expired ? 'Request expired' : 'Permission approved';
  const Icon = denied || expired ? X : Check;
  return (
    <div data-confirmation-status={segment.decision ?? 'approved'} className="rounded-md border border-wg-border-subtle bg-wg-bg-panel px-3 py-2 text-[12px]">
      <div className="flex min-w-0 items-center gap-2">
        <Icon size={13} className={denied || expired ? 'shrink-0 text-wg-text-muted' : 'shrink-0 text-wg-success'} />
        <ShieldQuestion size={14} className="shrink-0 text-wg-text-muted" />
        <span className="font-medium text-wg-text-secondary">{label}</span>
        {segment.target && <span className="min-w-0 truncate font-mono text-[11px] text-wg-text-muted">{segment.target}</span>}
      </div>
    </div>
  );
}

function ChatBubble({ role, text, label, muted, pending = false, streaming, stableMarkdown = true, subtle = false }: { role: 'user' | 'assistant'; text: string; label?: string; muted?: string; pending?: boolean; streaming?: boolean; stableMarkdown?: boolean; subtle?: boolean }) {
  return (
    <div
      data-message-role={role}
      data-message-kind={role === 'assistant' ? label === 'Thinking' ? 'thinking' : 'answer' : 'user'}
      data-message-streaming={role === 'assistant' ? streaming ? 'true' : 'false' : undefined}
      data-message-delivery-status={role === 'user' ? pending ? 'sending' : 'sent' : undefined}
      className={role === 'user' ? 'rounded-md bg-wg-bg-surface/55 px-3 py-2' : 'px-1 py-0.5'}
    >
      <div className="min-w-0">
        <div className="mb-1 flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-faint">
          <span>{label ?? (role === 'user' ? 'You' : 'Waggle')}</span>
          {role === 'user' && pending && <span className="flex items-center gap-1 normal-case tracking-normal" role="status"><Clock size={10} /> Sending…</span>}
        </div>
        {text ? (
          <div className={role === 'user' ? 'text-[13px] leading-relaxed text-wg-text-primary font-medium break-words' : subtle ? 'text-[12px] leading-relaxed text-wg-text-muted break-words' : 'text-[13px] leading-relaxed text-wg-text-secondary break-words'}>
            {stableMarkdown ? <MarkdownText text={text} /> : <StreamingText text={text} />}
            {streaming && role === 'assistant' && <span className="ml-1 inline-block h-3 w-1 animate-pulse rounded bg-wg-honey align-[-1px]" />}
          </div>
        ) : muted ? (
          <div className="text-[12px] text-wg-text-muted">{muted}{streaming && role === 'assistant' && <span className="ml-1 animate-pulse text-wg-honey">●</span>}</div>
        ) : null}
      </div>
    </div>
  );
}

function InlineSummarySegment({ icon, title, detail, actionLabel, onAction }: { icon: 'diff' | 'file'; title: string; detail?: string; actionLabel?: string; onAction?: () => void }) {
  const Icon = icon === 'diff' ? GitPullRequest : FileText;
  return (
    <div className="rounded-md border border-wg-border-subtle bg-wg-bg-panel px-3 py-2 text-[12px]">
      <div className="flex items-center gap-2">
        <Check size={13} className="text-wg-success" />
        <Icon size={14} className="text-wg-text-muted" />
        <span className="font-medium text-wg-text-secondary">{title}</span>
        {actionLabel && (
          <button type="button" onClick={onAction} className="ml-auto rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1 text-[11px] font-medium text-wg-text-secondary transition-colors hover:border-wg-border-default hover:text-wg-text-primary">
            {actionLabel}
          </button>
        )}
      </div>
      {detail && <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap rounded bg-wg-bg-surface p-2 font-mono text-[11px] leading-relaxed text-wg-text-muted">{detail}</pre>}
    </div>
  );
}

function StreamingText({ text }: { text: string }) {
  return <span className="block whitespace-pre-wrap">{renderInlineMarkdown(text)}</span>;
}

export function MarkdownText({ text }: { text: string }) {
  return (
    <Suspense fallback={<StreamingText text={text} />}>
      <StableMarkdown text={text} />
    </Suspense>
  );
}

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts.map((part, index) => {
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={index} className="rounded border border-wg-border-subtle bg-wg-bg-surface px-1 py-0.5 font-mono text-[12px] text-wg-text-primary">{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index} className="font-semibold text-wg-text-primary">{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

const toolFailureRecoveryGuidance = (action: NonNullable<ToolCallSegment['failure']>['recoveryAction'], retryable: boolean) => {
  if (action === 'revise_input') return 'Revise the requested action before trying again.';
  if (action === 'request_permission') return 'Review the required permission before continuing.';
  if (action === 'inspect_workspace') return 'Inspect the governed workspace and choose a valid target.';
  if (action === 'retry') return retryable ? 'Retry this action if the task does not continue automatically.' : 'Review the failure before trying a different action.';
  if (action === 'contact_operator') return 'Open Diagnostics and contact the Control Plane operator.';
  return 'Stop this task before continuing.';
};

function ToolCallSegmentView({ segment, developerMode, onSelectTool, onReviewDiff }: { segment: ToolCallSegment; developerMode: boolean; onSelectTool?: (toolCallId: string, detail?: ToolInspectorSnapshot) => void; onReviewDiff?: (path?: string, confirmationId?: string, diffId?: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const isPatch = segment.toolName.toLowerCase().includes('patch') || segment.toolName.toLowerCase().includes('write');
  const isShell = segment.toolName.toLowerCase().includes('shell') || segment.toolName.toLowerCase().includes('sh');
  const Icon = segment.toolName.toLowerCase().includes('shell') ? Terminal : isPatch ? GitPullRequest : FileText;
  const issue = segment.status === 'failed' || segment.status === 'denied' ? toolFailureDetail(record({ output: { error: segment.summary } })) ?? segment.summary : undefined;
  const outputPreviewContent = segment.outputPreview?.content ?? (isShell && segment.outputPreview ? 'No stdout reported.' : undefined);
  const statusLabel = segment.status === 'needs_approval' ? 'needs approval' : segment.status === 'succeeded' ? 'done' : segment.status;
  const titlePrefix = segment.title.split(/\s+·\s+/)[0]?.trim() || segment.title;
  const displayTitle = titlePrefix.length > 48 ? `${titlePrefix.slice(0, 45).trimEnd()}...` : titlePrefix;
  const recovery = segment.failure ? toolFailureRecoveryGuidance(segment.failure.recoveryAction, segment.failure.retryable) : undefined;

  return (
    <div>
      <div
        className={cn(
          'rounded-md border bg-wg-bg-panel transition-colors',
          segment.status === 'failed' ? 'border-wg-danger/30' : segment.status === 'denied' || segment.status === 'needs_approval' ? 'border-wg-honey/30' : 'border-wg-border-subtle',
        )}
      >
        <button
          type="button"
          data-tool-call-id={segment.toolCallId}
          data-tool-status={segment.status}
          aria-expanded={expanded}
          aria-controls={detailsId}
          aria-label={`${segment.title}${segment.target ? ` ${segment.target}` : ''}, ${statusLabel}`}
          title={expanded ? 'Hide tool details' : 'Show tool details'}
          onClick={(event) => {
            event.stopPropagation();
            onSelectTool?.(segment.toolCallId, {
              toolCallId: segment.toolCallId,
              toolName: segment.toolName,
              title: segment.title,
              summary: segment.summary,
              target: segment.target,
              status: segment.status,
              durationMs: segment.durationMs,
              inputPreview: segment.inputPreview,
              outputPreview: segment.outputPreview,
              failure: segment.failure,
            });
            setExpanded((current) => !current);
          }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px]"
        >
          <StatusIcon status={segment.status} />
          <Icon size={14} className="text-wg-text-muted" />
          <span className="shrink-0 font-medium text-wg-text-secondary">{displayTitle}</span>
          {segment.target && <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-wg-text-muted">{segment.target}</span>}
          <span className="ml-auto flex shrink-0 items-center gap-1.5 font-mono text-[10px] text-wg-text-faint">
            {segment.durationMs ? `${segment.durationMs}ms` : statusLabel}
          </span>
          {expanded ? <ChevronDown size={13} className="text-wg-text-faint" /> : <ChevronRight size={13} className="text-wg-text-faint" />}
        </button>

        {!expanded && issue && (
          <div className={segment.status === 'failed' ? 'border-t border-wg-danger/15 px-3 py-2 text-[11px] leading-relaxed text-wg-danger' : 'border-t border-wg-honey/15 px-3 py-2 text-[11px] leading-relaxed text-wg-honey'} title={issue}>
            <span className="line-clamp-2">{issue}</span>
          </div>
        )}

        {expanded && (
          <div id={detailsId} className="space-y-2 border-t border-wg-border-subtle px-3 py-3 text-[12px]">
            <p className={segment.status === 'failed' ? 'text-wg-danger' : segment.status === 'denied' ? 'text-wg-honey' : 'text-wg-text-secondary'}>{issue ?? segment.summary}</p>
            {recovery && <p data-tool-failure-recovery className="rounded border border-wg-border-subtle bg-wg-bg-surface px-2.5 py-2 text-[11px] leading-relaxed text-wg-text-secondary"><span className="font-medium text-wg-text-primary">Next step:</span> {recovery}</p>}
            {segment.inputPreview && <ToolPreviewBlock title={segment.inputPreview.label ?? 'Input'} content={segment.inputPreview.content} path={segment.inputPreview.path} lineCount={segment.inputPreview.lineCount} />}
            {segment.outputPreview && <ToolPreviewBlock title={segment.outputPreview.label ?? 'Output'} content={outputPreviewContent} path={segment.outputPreview.path} lineCount={segment.outputPreview.lineCount} />}
            <div className="flex flex-wrap gap-2">
              {isPatch && (
                <button type="button" onClick={() => onReviewDiff?.(segment.target)} className="rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1 text-[11px] font-medium text-wg-text-secondary transition-colors hover:border-wg-border-default hover:text-wg-text-primary">
                  Review diff
                </button>
              )}
              {developerMode && <span className="rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1 font-mono text-[10px] text-wg-text-faint">{segment.toolName}</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function StatusIcon({ status }: { status: ToolCallSegment['status'] }) {
  if (status === 'running') return <Clock size={13} className="text-wg-honey" />;
  if (status === 'failed') return <X size={13} className="text-wg-danger" />;
  if (status === 'denied') return <AlertTriangle size={13} className="text-wg-honey" />;
  if (status === 'needs_approval') return <ShieldQuestion size={13} className="text-wg-honey" />;
  return <Check size={13} className="text-wg-success" />;
}

function ToolPreviewBlock({ title, content, path, lineCount }: { title: string; content?: string; path?: string; lineCount?: number }) {
  return (
    <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-2">
      <div className="mb-1 flex items-center justify-between gap-3 text-[10px] font-semibold uppercase tracking-wider text-wg-text-faint">
        <span>{title}</span>
        {lineCount ? <span>{lineCount} lines</span> : null}
      </div>
      {path && <div className="mb-1 truncate font-mono text-[11px] text-wg-text-secondary">{path}</div>}
      {content && <pre className="max-h-44 overflow-auto whitespace-pre-wrap rounded bg-wg-bg-app p-2 font-mono text-[11px] leading-relaxed text-wg-text-muted">{content}</pre>}
    </div>
  );
}

function ApprovalSegmentView({ confirmationId, title, reason, target, reviewLabel, canApprove = true, approveDisabledReason = 'Required review is not ready yet.', onReview, onApprove, onDeny, decisionInFlight }: { confirmationId: string; title: string; reason: string; target?: string; reviewLabel: string; canApprove?: boolean; approveDisabledReason?: string; onReview?: () => void; onApprove?: () => void | Promise<void>; onDeny?: () => void | Promise<void>; decisionInFlight?: 'approve' | 'deny' }) {
  const submissionLockRef = useRef(false);
  const [localDecisionInFlight, setLocalDecisionInFlight] = useState<'approve' | 'deny'>();
  const activeDecision = decisionInFlight ?? localDecisionInFlight;
  const submitting = Boolean(activeDecision);
  const submitDecision = (decision: 'approve' | 'deny', submit: (() => void | Promise<void>) | undefined) => {
    if (!submit || submissionLockRef.current || decisionInFlight) return;
    submissionLockRef.current = true;
    setLocalDecisionInFlight(decision);
    void Promise.resolve()
      .then(submit)
      .finally(() => {
        submissionLockRef.current = false;
        setLocalDecisionInFlight(undefined);
      });
  };
  return (
    <div data-approval-status="pending" data-confirmation-id={confirmationId} aria-busy={submitting} className="rounded-md border border-wg-honey/30 bg-wg-bg-panel p-3">
        <div className="mb-1 text-[10px] font-semibold text-wg-honey">Action required</div>
      <div className="mb-1 flex items-center gap-2 text-[13px] font-medium text-wg-text-primary">
        <ShieldQuestion size={14} className="text-wg-honey" />
        {title}
      </div>
      <p className="text-[12px] leading-relaxed text-wg-text-secondary">{reason}</p>
      {target && <div className="mt-2 rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1 font-mono text-[11px] text-wg-text-secondary">{target}</div>}
      <div className="mt-3 flex items-center justify-between gap-2">
        <button type="button" data-approval-review onClick={onReview} className="rounded border border-wg-border-default bg-wg-bg-surface px-2.5 py-1 text-[11px] font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary">
          {reviewLabel}
        </button>
        <div className="flex gap-2">
          <button type="button" data-approval-decision="deny" onClick={() => submitDecision('deny', onDeny)} disabled={!onDeny || submitting} className="rounded px-2.5 py-1 text-[11px] font-medium text-wg-text-muted transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">{activeDecision === 'deny' ? 'Denying…' : 'Deny'}</button>
          <button type="button" data-approval-decision="approve" onClick={() => submitDecision('approve', onApprove)} disabled={!onApprove || !canApprove || submitting} title={!canApprove ? approveDisabledReason : submitting ? 'Decision is being submitted' : 'Approve once'} className="rounded border border-wg-border-subtle bg-wg-bg-elevated px-2.5 py-1 text-[11px] font-medium text-wg-text-primary transition-colors hover:bg-wg-bg-surface hover:border-wg-border-default disabled:cursor-not-allowed disabled:opacity-50">{activeDecision === 'approve' ? 'Approving…' : 'Approve once'}</button>
        </div>
      </div>
      {!canApprove && <div className="mt-2 text-[11px] text-wg-text-muted">{approveDisabledReason}</div>}
      {submitting && <div className="mt-2 text-[11px] text-wg-text-muted" role="status">Submitting decision to the Control Plane…</div>}
    </div>
  );
}

export { assistantTextFromEvent };
