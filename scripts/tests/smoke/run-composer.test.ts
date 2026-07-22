import assert from 'node:assert/strict';
import type { ClientRunEvent, RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildActivities, buildLiveMessages, ChatStream, isDiffReviewOwnedByPendingApproval } from '../../../src/features/runs/components/ChatStream.tsx';
import { StableMarkdown } from '../../../src/features/runs/components/StableMarkdown.tsx';
import { LiveRunEventBuffer, reduceRunViewStateWithoutHistory } from '../../../src/features/runs/live-run-event-buffer.ts';
import {
  composerMentionQuery,
  extractComposerFileReferences,
  formatComposerFileReference,
  insertComposerFileReference,
} from '../../../src/features/runs/composer-file-references.ts';
import { AssistantTextStreamBuffer, buildTimelineSegments } from '../../../src/features/runs/timeline-segments.ts';
import { describeComposerSendError, describeLiveRunError } from '../../../src/features/runs/run-error-view-model.ts';
import { describeModelSelectionSetupRecovery } from '../../../src/features/runs/model-selection-setup-recovery.ts';
import { describeRunFailureRecovery, formatRunFailureTechnicalDetails, retryTaskForFailure } from '../../../src/features/runs/run-failure-recovery.ts';
import { createComposerRunOptions } from '../../../src/features/runs/composer-run-request.ts';
import { deriveRunLoopSummary, deriveVisibleRunFreshness, hasAssistantMessageEvents, latestRunProgress, taskStatusLabel } from '../../../src/features/runs/run-view-model.ts';
import { readProjectFile } from '../helpers/project.ts';

const verifyMarkdownGfmRenderingSmoke = () => {
  const markdown = [
    '| Tool | Status |',
    '| --- | --- |',
    '| `shell.exec` | **Denied** |',
    '| `workspace.read` | Available |',
    '',
    '~~obsolete~~',
    '',
    '```ts',
    'const copied = true;',
    '```',
    '',
    '[Waggle docs](https://example.com/waggle) [unsafe file](file:///C:/secret.txt)',
  ].join('\n');
  const html = renderToStaticMarkup(createElement(StableMarkdown, { text: markdown }));
  assert.match(html, /data-markdown-table-scroll="true"/);
  assert.match(html, /<table/);
  assert.match(html, /<th[^>]*>Tool<\/th>/);
  assert.match(html, /<code[^>]*>shell\.exec<\/code>/);
  assert.match(html, /<strong[^>]*>Denied<\/strong>/);
  assert.match(html, /<del[^>]*>obsolete<\/del>/);
  assert.match(html, /data-code-block-copy/);
  assert.match(html, /aria-label="Copy code"/);
  assert.match(html, /href="https:\/\/example\.com\/waggle"/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noreferrer noopener"/);
  assert.doesNotMatch(html, /href="file:/);
  assert.match(html, /Unsupported external link/);
};

const verifyDuplicateToolEventsPreserveRichOutputSmoke = () => {
  const toolCallId = 'call_shell_rich_output';
  const events = [
    {
      kind: 'run_event', id: 'tool_rich', runId: 'run_shell_rich', sessionId: 'session_shell_rich', sequence: 10, type: 'tool.call.completed', timestamp: '2026-07-13T00:00:00.000Z', visibility: 'product',
      payload: { toolCallId, toolName: 'shell.exec', publicView: { toolCallId, toolName: 'shell.exec', displayName: 'Run command', title: 'Run command · printf WAGGLE_SHELL_OK', summary: '$ printf WAGGLE_SHELL_OK', target: 'printf WAGGLE_SHELL_OK', status: 'succeeded', effect: 'execute', riskLevel: 'medium', outputPreview: { kind: 'terminal', stdoutPreview: 'WAGGLE_SHELL_OK', stderrPreview: '', exitCode: 0, truncated: false } } },
    },
    {
      kind: 'run_event', id: 'tool_poor', runId: 'run_shell_rich', sessionId: 'session_shell_rich', sequence: 11, type: 'tool.call.completed', timestamp: '2026-07-13T00:00:00.001Z', visibility: 'product',
      payload: { toolCallId, toolName: 'shell.exec', publicView: { toolCallId, toolName: 'shell.exec', displayName: 'Run command', title: 'Run command', summary: 'Run command', status: 'succeeded', effect: 'execute', riskLevel: 'medium', actions: [{ type: 'copy_command' }] } },
    },
  ] as unknown as RunViewState['events'];
  const segment = buildTimelineSegments(events, [], false, false).find((item) => item.type === 'tool_call');
  assert.equal(segment?.type, 'tool_call');
  if (segment?.type !== 'tool_call') return;
  assert.match(segment.title, /printf WAGGLE_SHELL_OK/);
  assert.match(segment.outputPreview?.content ?? '', /exit 0/);
  assert.match(segment.outputPreview?.content ?? '', /stdout:\nWAGGLE_SHELL_OK/);
};

const verifyRepeatedToolLifecycleSnapshotsStayIdempotentSmoke = () => {
  const toolCallId = 'call_shell_snapshot';
  const inputPreview = { kind: 'terminal', label: 'Command', content: 'echo SNAPSHOT_ONCE', truncated: false };
  const publicView = (status: 'running' | 'succeeded') => ({
    toolCallId,
    toolName: 'shell.exec',
    displayName: 'Run command',
    title: 'Run command',
    summary: 'Run command',
    status,
    effect: 'execute',
    riskLevel: 'medium',
    inputPreview,
    ...(status === 'succeeded' ? { outputPreview: { kind: 'terminal', label: 'Exit 0', stdoutPreview: 'SNAPSHOT_ONCE\n', stderrPreview: '', exitCode: 0, truncated: false } } : {}),
  });
  const events = [
    {
      kind: 'run_event', id: 'tool_snapshot_started', runId: 'run_shell_snapshot', sessionId: 'session_shell_snapshot', sequence: 1, type: 'tool.call.started', timestamp: '2026-07-13T00:00:00.000Z', visibility: 'product',
      correlation: { toolCallId }, payload: { toolCallId, publicView: publicView('running') },
    },
    {
      kind: 'run_event', id: 'tool_snapshot_completed', runId: 'run_shell_snapshot', sessionId: 'session_shell_snapshot', sequence: 2, type: 'tool.call.completed', timestamp: '2026-07-13T00:00:00.001Z', visibility: 'product',
      correlation: { toolCallId }, payload: { toolCallId, publicView: publicView('succeeded') },
    },
  ] as unknown as RunViewState['events'];

  const tool = buildTimelineSegments(events, [], false, false).find((segment) => segment.type === 'tool_call');
  assert.equal(tool?.type, 'tool_call');
  if (tool?.type !== 'tool_call') return;
  assert.equal(tool.target, 'echo SNAPSHOT_ONCE');
  assert.equal(tool.inputPreview?.content, 'echo SNAPSHOT_ONCE');
  assert.equal(tool.outputPreview?.content?.match(/SNAPSHOT_ONCE/g)?.length, 1);
};

const verifyAuthoritativeRunProgressSmoke = () => {
  const events = [
    { kind: 'run_event', id: 'progress-other', runId: 'run-other', sequence: 1, type: 'run.progress', timestamp: '2026-07-22T08:00:00.000Z', payload: { phase: 'tool', lastProgressAt: '2026-07-22T08:00:00.000Z' } },
    { kind: 'run_event', id: 'progress-model', runId: 'run-progress', sequence: 2, type: 'run.progress', timestamp: '2026-07-22T08:00:01.000Z', payload: { phase: 'model', lastProgressAt: '2026-07-22T08:00:01.000Z' } },
    { kind: 'run_event', id: 'progress-malformed', runId: 'run-progress', sequence: 3, type: 'run.progress', timestamp: '2026-07-22T08:00:02.000Z', payload: { phase: 'private_phase', lastProgressAt: 'not-a-time' } },
    { kind: 'run_event', id: 'progress-tool', runId: 'run-progress', sequence: 4, type: 'run.progress', timestamp: '2026-07-22T08:00:03.000Z', payload: { phase: 'tool', lastProgressAt: '2026-07-22T08:00:03.000Z' } },
    { kind: 'run_event', id: 'progress-finalizing', runId: 'run-progress', sequence: 5, type: 'run.progress', timestamp: '2026-07-22T08:00:04.000Z', payload: { phase: 'finalizing', lastProgressAt: '2026-07-22T08:00:04.000Z' } },
  ] as unknown as RunViewState['events'];
  const progress = latestRunProgress(events, 'run-progress');
  assert.equal(progress?.phase, 'finalizing');
  assert.equal(progress?.label, 'Finalizing');
  assert.equal(progress?.detail, 'Saving the response, changes, and evidence.');

  const summary = deriveRunLoopSummary({
    status: 'running',
    completed: false,
    failed: false,
    events,
    pendingConfirmations: [],
  } as unknown as RunViewState, { disconnected: false, fixture: false, streamError: false });
  assert.equal(summary.label, 'Finalizing');
};

const verifyStructuredToolFailureRecoverySmoke = () => {
  const toolCallId = 'call_workspace_failure';
  const events = [{
    kind: 'run_event', id: 'tool-failed', runId: 'run-tool-failure', sessionId: 'session-tool-failure', sequence: 7, type: 'tool.call.failed', timestamp: '2026-07-22T08:10:00.000Z', visibility: 'product',
    payload: {
      toolCallId,
      toolName: 'workspace.read',
      publicView: {
        toolCallId,
        toolName: 'workspace.read',
        displayName: 'Read file',
        title: 'Read file',
        summary: 'The requested file is outside the current workspace view.',
        status: 'failed',
        effect: 'read',
        riskLevel: 'low',
        failure: {
          category: 'workspace_view',
          code: 'workspace_path_unavailable',
          reason: 'The requested file is outside the current workspace view.',
          recoveryAction: 'inspect_workspace',
          retryable: false,
          inputFingerprint: 'sha256:redacted',
        },
      },
    },
  }] as unknown as RunViewState['events'];
  const segment = buildTimelineSegments(events, [], false, false).find((item) => item.type === 'tool_call');
  assert.equal(segment?.type, 'tool_call');
  if (segment?.type !== 'tool_call') return;
  assert.equal(segment.failure?.code, 'workspace_path_unavailable');
  assert.equal(segment.failure?.recoveryAction, 'inspect_workspace');
  assert.equal(segment.failure?.retryable, false);
};

const verifyHighFrequencyToolLifecycleProjectionSmoke = () => {
  const runId = 'run_high_frequency_tools';
  const sessionId = 'session_high_frequency_tools';
  const toolCount = 40;
  const events = Array.from({ length: toolCount }, (_, index) => {
    const toolCallId = `call_high_frequency_${String(index + 1).padStart(2, '0')}`;
    const toolName = index % 4 === 0 ? 'workspace.search'
      : index % 4 === 1 ? 'workspace.read'
        : index % 4 === 2 ? 'workspace.patch'
          : 'shell.exec';
    const terminalType = index === 7 ? 'tool.call.failed' : index === 19 ? 'tool.call.denied' : 'tool.call.completed';
    const terminalStatus = terminalType === 'tool.call.failed' ? 'failed' : terminalType === 'tool.call.denied' ? 'denied' : 'succeeded';
    const publicView = (status: 'running' | 'succeeded' | 'failed' | 'denied') => ({
      toolCallId,
      toolName,
      displayName: `Tool ${index + 1}`,
      title: `Tool ${index + 1}`,
      summary: `Bounded operation ${index + 1}`,
      status,
      effect: toolName === 'workspace.patch' ? 'write' : 'read',
      riskLevel: toolName === 'workspace.patch' ? 'medium' : 'low',
      inputPreview: { kind: 'text', label: 'Input', content: `input-${index + 1}`, truncated: false },
      ...(status === 'running' ? {} : { outputPreview: { kind: 'text', label: 'Result', content: `result-${index + 1}`, truncated: false } }),
    });
    const baseSequence = index * 2 + 1;
    return [
      {
        kind: 'run_event', id: `event_high_frequency_started_${index + 1}`, runId, sessionId, sequence: baseSequence,
        type: 'tool.call.started', timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, 0, baseSequence)).toISOString(), visibility: 'product',
        correlation: { toolCallId }, payload: { toolCallId, toolName, publicView: publicView('running') },
      },
      {
        kind: 'run_event', id: `event_high_frequency_terminal_${index + 1}`, runId, sessionId, sequence: baseSequence + 1,
        type: terminalType, timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, 0, baseSequence + 1)).toISOString(), visibility: 'product',
        correlation: { toolCallId }, payload: { toolCallId, toolName, publicView: publicView(terminalStatus) },
      },
    ];
  }).flat().reverse() as unknown as RunViewState['events'];

  const startedAt = performance.now();
  const tools = buildTimelineSegments(events, [], false, false).filter((segment) => segment.type === 'tool_call');
  const elapsedMs = performance.now() - startedAt;
  assert.equal(tools.length, toolCount);
  assert.equal(new Set(tools.map((tool) => tool.toolCallId)).size, toolCount);
  assert.equal(tools.filter((tool) => tool.status === 'succeeded').length, 38);
  assert.equal(tools.filter((tool) => tool.status === 'failed').length, 1);
  assert.equal(tools.filter((tool) => tool.status === 'denied').length, 1);
  assert.equal(tools[0]?.outputPreview?.content, 'result-1');
  assert.equal(tools.at(-1)?.outputPreview?.content, 'result-40');
  assert.ok(elapsedMs < 1000, `40-tool out-of-order projection exceeded the 1000ms smoke budget: ${elapsedMs.toFixed(1)}ms`);
};

const verifyVisibleRunFreshnessSmoke = () => {
  const events = [
    { kind: 'run_event', id: 'newer', runId: 'run_active', sequence: 3, type: 'message.delta', timestamp: '2026-07-22T00:03:00.000Z', payload: {} },
    { kind: 'run_event', id: 'older-out-of-order', runId: 'run_active', sequence: 1, type: 'run.started', timestamp: '2026-07-22T00:00:00.000Z', payload: {} },
    { kind: 'run_event', id: 'other-run', runId: 'run_other', sequence: 4, type: 'message.delta', timestamp: '2026-07-22T00:04:00.000Z', payload: {} },
  ] as unknown as RunViewState['events'];
  const now = Date.parse('2026-07-22T00:07:30.000Z');
  assert.deepEqual(deriveVisibleRunFreshness(events, 'run_active', true, now), {
    label: 'Still running · last visible update 4m ago',
    timestamp: '2026-07-22T00:03:00.000Z',
    detail: 'The Control Plane still reports this task as active. Some model work may not produce visible events.',
  });
  assert.equal(deriveVisibleRunFreshness(events, 'run_active', false, now), null);
  assert.equal(deriveVisibleRunFreshness(events, 'run_active', true, Date.parse('2026-07-22T00:03:59.000Z')), null);
  assert.equal(deriveVisibleRunFreshness(events, 'missing', true, now), null);
};

const verifyComposerFileReferencesSmoke = () => {
  const text = 'Review @src/auth.ts and @"docs/My Guide.md" with @src\\auth.ts';
  assert.deepEqual(extractComposerFileReferences(text), ['src/auth.ts', 'docs/My Guide.md']);
  assert.equal(formatComposerFileReference('src/auth.ts'), '@src/auth.ts');
  assert.equal(formatComposerFileReference('docs/My Guide.md'), '@"docs/My Guide.md"');

  const value = 'Review @auth before editing.';
  const cursor = 'Review @auth'.length;
  const mention = composerMentionQuery(value, cursor);
  assert.deepEqual(mention, { start: 7, end: cursor, query: 'auth' });
  assert.deepEqual(
    insertComposerFileReference(value, mention!, 'src/middleware/auth.ts'),
    {
      value: 'Review @src/middleware/auth.ts before editing.',
      cursor: 'Review @src/middleware/auth.ts'.length,
    },
  );
  assert.equal(composerMentionQuery('mail@example.com', 'mail@example.com'.length), null);
};

const verifyServerModelConnectionSelectionSmoke = () => {
  const options = createComposerRunOptions({
    selectedAgent: { agentId: 'default' },
    selectedModel: { providerId: 'connection:mconn_team', modelId: 'glm-5.1', source: 'session' },
    currentProvider: {
      id: 'connection:mconn_team',
      providerId: 'zai',
      connectionId: 'mconn_team',
      name: 'Team Z.ai',
      kind: 'openai-compatible',
      runtimeKind: 'openai-chat-completions',
      status: 'connected',
      models: [{ providerId: 'zai', modelId: 'glm-5.1', displayName: 'GLM 5.1' }],
    },
    reasoningEffort: 'medium',
    task: 'Use the server connection',
  });
  assert.equal(options.model?.providerId, 'zai');
  assert.equal(options.model?.connectionId, 'mconn_team');
  assert.equal(options.model?.providerKind, 'openai-chat-completions');
};

const verifyMessageDeltaStreamingSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_text_delta_1',
      runId: 'run_delta_smoke',
      sequence: 1,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: {
        message: { role: 'assistant', content: [{ type: 'text', text: 'Hello' }] },
        assistantMessageEvent: { type: 'text_delta', delta: 'Hello', partial: { content: [{ type: 'text', text: 'Hello' }] } },
      },
    },
    {
      kind: 'run_event',
      id: 'event_thinking_delta',
      runId: 'run_delta_smoke',
      sequence: 2,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: {
        message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'private reasoning' }, { type: 'text', text: 'Hello' }] },
        assistantMessageEvent: { type: 'thinking_delta', delta: 'private reasoning', partial: { content: [{ type: 'thinking', thinking: 'private reasoning' }] } },
      },
    },
    {
      kind: 'run_event',
      id: 'event_text_delta_2',
      runId: 'run_delta_smoke',
      sequence: 3,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.002Z',
      payload: {
        message: { role: 'assistant', content: [{ type: 'text', text: 'Hello, world' }] },
        assistantMessageEvent: { type: 'text_delta', delta: ', world', partial: { content: [{ type: 'text', text: 'Hello, world' }] } },
      },
    },
  ] as unknown as RunViewState['events'];

  const liveMessages = buildLiveMessages(events, [], false, true);
  const assistantMessage = liveMessages.find((message) => message.role === 'assistant');
  assert.equal(assistantMessage?.content, 'Hello, world');
  assert.doesNotMatch(assistantMessage?.content ?? '', /HelloHello/);
  const timeline = buildTimelineSegments(events, [], false, true);
  const assistantSegments = timeline.filter((segment) => segment.type === 'assistant_text');
  const thinkingSegment = assistantSegments.find((segment) => segment.streamKind === 'thinking');
  const answerSegment = assistantSegments.find((segment) => segment.streamKind === 'answer');
  assert.equal(thinkingSegment?.text, 'private reasoning');
  assert.equal(thinkingSegment?.streaming, false);
  assert.equal(answerSegment?.text, 'Hello, world');
  assert.doesNotMatch(answerSegment?.text ?? '', /private reasoning/);
};

const verifySlimSparsePublicTimelineSmoke = () => {
  const messageId = 'message_slim_sparse';
  const thinkingPartId = 'part_slim_thinking';
  const answerPartId = 'part_slim_answer';
  const events = [
    {
      kind: 'run_event',
      id: 'event_slim_thinking_1',
      runId: 'run_slim_sparse',
      sequence: 2,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: { messageId, messagePartId: thinkingPartId, kind: 'thinking', delta: 'Inspecting', renderHint: 'plain_streaming' },
      raw: { visibility: 'product', correlation: { messageId, messagePartId: thinkingPartId } },
    },
    {
      kind: 'run_event',
      id: 'event_slim_thinking_2',
      runId: 'run_slim_sparse',
      sequence: 5,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.002Z',
      payload: { messageId, messagePartId: thinkingPartId, kind: 'thinking', delta: ' files', renderHint: 'plain_streaming' },
      raw: { visibility: 'product', correlation: { messageId, messagePartId: thinkingPartId } },
    },
    {
      kind: 'run_event',
      id: 'event_slim_answer_1',
      runId: 'run_slim_sparse',
      sequence: 9,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.003Z',
      payload: { messageId, messagePartId: answerPartId, kind: 'text', delta: 'Done', renderHint: 'plain_streaming' },
      raw: { visibility: 'product', correlation: { messageId, messagePartId: answerPartId } },
    },
    {
      kind: 'run_event',
      id: 'event_slim_answer_2',
      runId: 'run_slim_sparse',
      sequence: 12,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.004Z',
      payload: { messageId, messagePartId: answerPartId, kind: 'text', delta: '.', renderHint: 'plain_streaming' },
      raw: { visibility: 'product', correlation: { messageId, messagePartId: answerPartId } },
    },
    {
      kind: 'run_event',
      id: 'event_slim_answer_completed',
      runId: 'run_slim_sparse',
      sequence: 15,
      type: 'message.completed',
      timestamp: '2026-01-01T00:00:00.005Z',
      payload: { messageId, messagePartId: answerPartId, kind: 'text', finalText: 'Done.', status: 'completed', renderHint: 'markdown' },
      raw: { visibility: 'product', correlation: { messageId, messagePartId: answerPartId } },
    },
  ] as unknown as RunViewState['events'];

  assert.equal(hasAssistantMessageEvents(events, 'run_slim_sparse'), true);
  const timeline = buildTimelineSegments(events, [], false, false);
  const assistantSegments = timeline.filter((segment) => segment.type === 'assistant_text');
  const thinking = assistantSegments.find((segment) => segment.streamKind === 'thinking');
  const answer = assistantSegments.find((segment) => segment.streamKind === 'answer');
  assert.equal(thinking?.text, 'Inspecting files');
  assert.equal(thinking?.streaming, false);
  assert.equal(thinking?.renderMode, 'plain_streaming');
  assert.equal(answer?.text, 'Done.');
  assert.equal(answer?.streaming, false);
  assert.equal(answer?.renderMode, 'markdown_stable');
  assert.doesNotMatch(JSON.stringify(events), /assistantMessageEvent|"message"|"partial"|"arguments"|patchText/);
};

const verifyThinkingStartDoesNotPreloadFullReasoningSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_thinking_start',
      runId: 'run_thinking_start_smoke',
      sequence: 1,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: {
        message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'full hidden reasoning' }, { type: 'text', text: 'final text should not preload' }] },
        assistantMessageEvent: { type: 'thinking_start', partial: { content: [{ type: 'thinking', thinking: 'full hidden reasoning' }] } },
      },
    },
    {
      kind: 'run_event',
      id: 'event_thinking_delta_a',
      runId: 'run_thinking_start_smoke',
      sequence: 2,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: {
        message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'full hidden reasoning' }] },
        assistantMessageEvent: { type: 'thinking_delta', delta: 'full' },
      },
    },
    {
      kind: 'run_event',
      id: 'event_thinking_delta_b',
      runId: 'run_thinking_start_smoke',
      sequence: 3,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.002Z',
      payload: {
        message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'full hidden reasoning' }] },
        assistantMessageEvent: { type: 'thinking_delta', delta: ' hidden' },
      },
    },
  ] as unknown as RunViewState['events'];

  const firstTimeline = buildTimelineSegments(events.slice(0, 1), [], false, true);
  const firstThinking = firstTimeline.filter((segment) => segment.type === 'assistant_text').find((segment) => segment.streamKind === 'thinking');
  assert.equal(firstThinking, undefined);

  const streamingTimeline = buildTimelineSegments(events, [], false, true);
  const thinking = streamingTimeline.filter((segment) => segment.type === 'assistant_text').find((segment) => segment.streamKind === 'thinking');
  assert.equal(thinking?.text, 'full hidden');
  assert.doesNotMatch(thinking?.text ?? '', /reasoning/);
};

const verifyLegacyPartialDeltaStreamingSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_legacy_partial_1',
      runId: 'run_legacy_partial_smoke',
      sequence: 1,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: {
        message: { role: 'assistant', content: [{ type: 'text', text: 'Hello' }] },
        assistantMessageEvent: { type: 'text_delta', partial: { content: [{ type: 'text', text: 'Hello' }] } },
      },
    },
    {
      kind: 'run_event',
      id: 'event_legacy_partial_2',
      runId: 'run_legacy_partial_smoke',
      sequence: 2,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: {
        message: { role: 'assistant', content: [{ type: 'text', text: 'Hello, world' }] },
        assistantMessageEvent: { type: 'text_delta', partial: { content: [{ type: 'text', text: 'Hello, world' }] } },
      },
    },
  ] as unknown as RunViewState['events'];

  const timeline = buildTimelineSegments(events, [], false, true);
  const assistantSegment = timeline.find((segment) => segment.type === 'assistant_text');
  assert.equal(assistantSegment?.text, 'Hello, world');
  assert.equal(assistantSegment?.streaming, true);
  assert.doesNotMatch(assistantSegment?.text ?? '', /HelloHello/);
};

const verifyToolFailureSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_tool_failed',
      runId: 'run_tool_failure_smoke',
      sequence: 1,
      type: 'tool.call.failed',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: {
        toolName: 'workspace.artifact.create',
        output: { error: 'run_workspace_view_required' },
      },
    },
    {
      kind: 'run_event',
      id: 'event_tool_schema_failed',
      runId: 'run_tool_failure_smoke',
      sequence: 2,
      type: 'tool.call.failed',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: {
        toolName: 'workspace.artifact.create',
        schemaErrors: ['output.artifactId is required', 'output.uri is required', 'output.contentHash is required'],
      },
    },
    {
      kind: 'run_event',
      id: 'event_run_succeeded',
      runId: 'run_tool_failure_smoke',
      sequence: 3,
      type: 'run.succeeded',
      timestamp: '2026-01-01T00:00:00.002Z',
      payload: {},
    },
  ] as unknown as RunViewState['events'];
  const activities = buildActivities(events, false);
  assert.equal(activities[0]?.label, 'tool call failed');
  assert.equal(activities[0]?.detail, 'run_workspace_view_required');
  assert.equal(activities[1]?.label, 'tool call failed');
  assert.equal(activities[1]?.detail, 'output.artifactId is required; output.uri is required; output.contentHash is required');

  const summary = deriveRunLoopSummary({
    events,
    completed: true,
    failed: false,
    lastSequence: 3,
    pendingConfirmations: [],
    status: 'succeeded',
  } as unknown as RunViewState, { disconnected: false, fixture: false, streamError: false });
  assert.equal(summary.label, 'Done');
  assert.equal(summary.detail, 'Completed with 2 tool failures.');
  assert.deepEqual(summary.chips, ['Review tool results', 'Evidence ready']);

  const activeAfterFailure = deriveRunLoopSummary({
    events: events.slice(0, 2),
    completed: false,
    failed: false,
    lastSequence: 2,
    pendingConfirmations: [],
    status: 'running',
  } as unknown as RunViewState, { disconnected: false, fixture: false, streamError: false });
  assert.equal(activeAfterFailure.label, 'Reviewing tool issue');
  assert.equal(activeAfterFailure.detail, 'The agent is deciding how to continue after a failed tool.');

  const resumedAfterFailure = deriveRunLoopSummary({
    events: [...events.slice(0, 2), {
      kind: 'run_event',
      id: 'event_recovery_thinking',
      runId: 'run_tool_failure_smoke',
      sequence: 3,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.002Z',
      payload: { kind: 'thinking', delta: 'I will explain the failure.' },
    }],
    completed: false,
    failed: false,
    lastSequence: 3,
    pendingConfirmations: [],
    status: 'running',
  } as unknown as RunViewState, { disconnected: false, fixture: false, streamError: false });
  assert.equal(resumedAfterFailure.label, 'Thinking');

  const resumedAfterApproval = deriveRunLoopSummary({
    events: [{
      kind: 'run_event',
      id: 'event_resumed_after_approval',
      runId: 'run_resumed_after_approval',
      sequence: 1,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: { kind: 'thinking', delta: 'Continuing after approval.' },
    }],
    completed: false,
    failed: false,
    lastSequence: 1,
    pendingConfirmations: [{ id: 'confirmation_resolved' }],
    status: 'waiting_confirmation',
  } as unknown as RunViewState, {
    disconnected: false,
    fixture: false,
    streamError: false,
    needsApproval: false,
  });
  assert.equal(resumedAfterApproval.label, 'Thinking');

  const oneToolEvents = ['started', 'output.delta', 'completed'].map((suffix, index) => ({
    kind: 'run_event',
    id: `event_tool_${suffix}`,
    runId: 'run_one_tool_smoke',
    sequence: index + 1,
    type: `tool.call.${suffix}`,
    timestamp: `2026-01-01T00:00:00.00${index}Z`,
    payload: { toolCallId: 'call_one', publicView: { toolCallId: 'call_one' } },
    raw: { correlation: { toolCallId: 'call_one' } },
  })) as unknown as RunViewState['events'];
  const oneToolSummary = deriveRunLoopSummary({
    events: [...oneToolEvents, {
      kind: 'run_event',
      id: 'event_one_tool_succeeded',
      runId: 'run_one_tool_smoke',
      sequence: 4,
      type: 'run.succeeded',
      timestamp: '2026-01-01T00:00:00.003Z',
      payload: {},
    }],
    completed: true,
    failed: false,
    lastSequence: 4,
    pendingConfirmations: [],
    status: 'succeeded',
  } as unknown as RunViewState, { disconnected: false, fixture: false, streamError: false });
  assert.equal(oneToolSummary.detail, '1 tool used.');
};

const verifyTerminalRunLoopSummarySmoke = () => {
  const state = (type: string, status: string, completed = true, failed = false) => ({
    events: [{
      kind: 'run_event',
      id: `event_${type}`,
      runId: 'run_terminal_summary',
      sequence: 1,
      type,
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: {},
    }],
    completed,
    failed,
    lastSequence: 1,
    pendingConfirmations: [],
    status,
  } as unknown as RunViewState);

  const options = { disconnected: false, fixture: false, streamError: false };
  assert.equal(deriveRunLoopSummary(state('run.expired', 'expired'), options).label, 'Timed out');
  assert.equal(deriveRunLoopSummary(state('run.expired', 'expired'), options).detail, 'The last task timed out before it could finish.');
  assert.equal(deriveRunLoopSummary(state('run.failed', 'failed', true, true), options).label, 'Failed');
  assert.equal(deriveRunLoopSummary(state('run.cancelled', 'cancelled'), options).label, 'Stopped');
  assert.equal(deriveRunLoopSummary(state('run.succeeded', 'succeeded'), options).label, 'Done');
  assert.equal(taskStatusLabel('run.expired'), 'Timed out');
  assert.equal(taskStatusLabel('run.cancelled'), 'Stopped');
};

const verifyTimelineInterleavingSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_run_started',
      runId: 'run_timeline_smoke',
      sequence: 1,
      type: 'run.started',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: { input: { task: 'Replace node-fetch' } },
    },
    {
      kind: 'run_event',
      id: 'event_text_delta_1',
      runId: 'run_timeline_smoke',
      sequence: 2,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: { assistantMessageEvent: { type: 'text_delta', delta: 'I will inspect the file.' } },
    },
    {
      kind: 'run_event',
      id: 'event_tool_started',
      runId: 'run_timeline_smoke',
      sequence: 3,
      type: 'tool.call.started',
      timestamp: '2026-01-01T00:00:00.002Z',
      payload: { toolCallId: 'call_read', toolName: 'workspace.read', input: { path: 'src/middleware/auth.ts' } },
    },
    {
      kind: 'run_event',
      id: 'event_tool_completed',
      runId: 'run_timeline_smoke',
      sequence: 4,
      type: 'tool.call.completed',
      timestamp: '2026-01-01T00:00:00.003Z',
      payload: { toolCallId: 'call_read', toolName: 'workspace.read', output: { lineCount: 145, preview: 'import fetch from "node-fetch";' }, durationMs: 145 },
    },
    {
      kind: 'run_event',
      id: 'event_workspace_operation_recorded',
      runId: 'run_timeline_smoke',
      sequence: 5,
      type: 'workspace.operation.recorded',
      timestamp: '2026-01-01T00:00:00.004Z',
      correlation: { toolCallId: 'call_read', workspaceOperationId: 'operation_read' },
      payload: { toolCallId: 'call_read', operation: 'read', path: 'src/middleware/auth.ts', status: 'recorded' },
    },
    {
      kind: 'run_event',
      id: 'event_text_delta_2',
      runId: 'run_timeline_smoke',
      sequence: 6,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.005Z',
      payload: { assistantMessageEvent: { type: 'text_delta', delta: 'I found the import.' } },
    },
    {
      kind: 'run_event',
      id: 'event_message_completed',
      runId: 'run_timeline_smoke',
      sequence: 7,
      type: 'message.completed',
      timestamp: '2026-01-01T00:00:00.006Z',
      payload: { message: { role: 'assistant', content: 'I found the import. Done.' } },
    },
  ] as unknown as RunViewState['events'];

  const timeline = buildTimelineSegments(events, [], false, true);
  assert.deepEqual(timeline.map((segment) => segment.type), ['user_message', 'assistant_text', 'tool_call', 'assistant_text']);
  const tool = timeline.find((segment) => segment.type === 'tool_call');
  assert.equal(tool?.title, 'Read file');
  assert.equal(tool?.target, 'src/middleware/auth.ts');
  const assistantSegments = timeline.filter((segment) => segment.type === 'assistant_text');
  assert.equal(assistantSegments.at(-1)?.text, 'I found the import. Done.');
  assert.equal(assistantSegments.at(-1)?.streaming, false);
};

const verifyLargeDeltaTimelineSmoke = () => {
  const events = Array.from({ length: 5000 }, (_, index) => ({
    kind: 'run_event',
    id: `event_large_delta_${index + 1}`,
    runId: 'run_large_delta_smoke',
    sequence: index + 1,
    type: 'message.delta',
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, 0, index)).toISOString(),
    payload: { assistantMessageEvent: { type: 'text_delta', delta: index % 2 === 0 ? '中' : 'a' } },
  })) as unknown as RunViewState['events'];

  const startedAt = performance.now();
  const timeline = buildTimelineSegments(events, [], false, true);
  const elapsedMs = performance.now() - startedAt;
  const assistantSegments = timeline.filter((segment) => segment.type === 'assistant_text');
  assert.equal(assistantSegments.length, 1);
  assert.equal(assistantSegments[0]?.text.length, 5000);
  assert.doesNotMatch(assistantSegments[0]?.text ?? '', /undefined/);
  assert.ok(elapsedMs < 3000, `5000-delta timeline exceeded the 3000ms smoke budget: ${elapsedMs.toFixed(1)}ms`);
};

const verifyLargeLiveEventBufferSmoke = () => {
  const events = Array.from({ length: 5000 }, (_, index): ClientRunEvent => ({
    kind: 'run_event',
    id: `event_buffer_${index + 1}`,
    runId: 'run_buffer_smoke',
    sequence: index + 1,
    type: 'message.delta',
    timestamp: '2026-01-01T00:00:00.000Z',
    payload: { delta: index % 2 === 0 ? '中' : 'a' },
    raw: {},
  }));
  const startedAt = performance.now();
  const buffer = new LiveRunEventBuffer();
  for (const event of events.slice().reverse()) {
    buffer.append(event);
    buffer.append(event);
  }
  const firstBufferedEvent = events[0];
  assert.equal(firstBufferedEvent?.kind, 'run_event');
  if (firstBufferedEvent?.kind !== 'run_event') return;
  assert.equal(buffer.append({ ...firstBufferedEvent, sequence: 6000 }), false);
  assert.equal(buffer.append({ ...firstBufferedEvent, id: 'event_same_sequence_distinct_fact' }), true);
  const snapshot = buffer.snapshot();
  assert.equal(buffer.size, 5001);
  assert.equal(snapshot.length, 5001);
  assert.equal(snapshot[0]?.kind === 'run_event' ? snapshot[0].sequence : undefined, 1);
  const lastEvent = snapshot.at(-1);
  assert.equal(lastEvent?.kind === 'run_event' ? lastEvent.sequence : undefined, 5000);
  assert.equal(buffer.snapshot(), snapshot);

  let state: RunViewState = { runId: 'run_buffer_smoke', status: 'unknown', lastSequence: 0, events: [], pendingConfirmations: [], completed: false, failed: false };
  for (const event of events) state = reduceRunViewStateWithoutHistory(state, event);
  assert.equal(state.lastSequence, 5000);
  assert.equal(state.events.length, 0);
  const elapsedMs = performance.now() - startedAt;
  assert.ok(elapsedMs < 1500, `5000-event buffering/reduction exceeded the 1500ms smoke budget: ${elapsedMs.toFixed(1)}ms`);
};

const verifyOutOfOrderDuplicateTimelineSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_reorder_delta_2',
      runId: 'run_reorder_smoke',
      sequence: 2,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.002Z',
      payload: { assistantMessageEvent: { type: 'text_delta', delta: 'second' } },
    },
    {
      kind: 'run_event',
      id: 'event_reorder_delta_1',
      runId: 'run_reorder_smoke',
      sequence: 1,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: { assistantMessageEvent: { type: 'text_delta', delta: 'first ' } },
    },
    {
      kind: 'run_event',
      id: 'event_reorder_duplicate',
      runId: 'run_reorder_smoke',
      sequence: 1,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: { assistantMessageEvent: { type: 'text_delta', delta: 'duplicate ' } },
    },
  ] as unknown as RunViewState['events'];

  const timeline = buildTimelineSegments(events, [], false, true);
  const assistant = timeline.find((segment) => segment.type === 'assistant_text');
  assert.equal(assistant?.text, 'first second');
  assert.doesNotMatch(assistant?.text ?? '', /duplicate/);
};

const verifyApprovalDiffArtifactTimelineSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_patch_started',
      runId: 'run_approval_diff_smoke',
      sequence: 1,
      type: 'tool.call.started',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: { toolCallId: 'call_patch', toolName: 'workspace.patch', input: { path: 'src/app.ts' } },
    },
    {
      kind: 'run_event',
      id: 'event_diff_created',
      runId: 'run_approval_diff_smoke',
      sequence: 2,
      type: 'diff.created',
      timestamp: '2026-01-01T00:00:00.002Z',
      payload: { diffId: 'diff_1', toolCallId: 'call_patch', summary: 'Prepared file change', changedFiles: [{ path: 'src/app.ts', additions: 3, deletions: 1 }] },
    },
    {
      kind: 'run_event',
      id: 'event_confirmation_required',
      runId: 'run_approval_diff_smoke',
      sequence: 3,
      type: 'confirmation.required',
      timestamp: '2026-01-01T00:00:00.003Z',
      payload: { confirmationId: 'conf_1', toolCallId: 'call_patch', title: 'Approve file modification?', reason: 'Review the diff before approving.', diffRef: { diffId: 'diff_1', path: 'src/app.ts' } },
    },
    {
      kind: 'run_event',
      id: 'event_artifact_created',
      runId: 'run_approval_diff_smoke',
      sequence: 4,
      type: 'artifact.created',
      timestamp: '2026-01-01T00:00:00.004Z',
      payload: { artifactId: 'art_1', title: 'Created file', path: 'artifacts/test_write.txt' },
    },
  ] as unknown as RunViewState['events'];

  const timeline = buildTimelineSegments(events, [], false, true);
  assert.deepEqual(timeline.map((segment) => segment.type), ['tool_call', 'diff_summary', 'approval', 'artifact']);
  const approval = timeline.find((segment) => segment.type === 'approval');
  assert.equal(approval?.requiredReview, 'diff');
  assert.equal(approval?.diffId, 'diff_1');
  assert.ok(approval?.actions.includes('approve_once'));
  const diff = timeline.find((segment) => segment.type === 'diff_summary');
  assert.equal(diff?.changedFiles[0], 'src/app.ts +3 -1');
  assert.ok(diff && approval && isDiffReviewOwnedByPendingApproval(diff, [approval]), 'the pending approval must own the matching diff review action');
  assert.ok(diff && isDiffReviewOwnedByPendingApproval({ ...diff, toolCallId: 'call_patch' }, [{ toolCallId: 'call_patch' }]), 'tool-call identity must suppress a duplicate diff review action');
  assert.ok(diff && isDiffReviewOwnedByPendingApproval(diff, [{ target: 'src/app.ts' }]), 'the governed target path must suppress a duplicate diff review action');
  assert.ok(diff && !isDiffReviewOwnedByPendingApproval(diff, [{ diffId: 'diff_other', toolCallId: 'call_other', target: 'src/other.ts' }]), 'an unrelated approval must preserve the diff summary review action');

  const pendingMarkup = renderToStaticMarkup(createElement(ChatStream, {
    events,
    developerMode: false,
    onReviewDiff: () => undefined,
  }));
  assert.equal(pendingMarkup.match(/Review diff/g)?.length, 1, 'a pending diff must expose one review action in its approval card');

  const standaloneMarkup = renderToStaticMarkup(createElement(ChatStream, {
    events: events.slice(0, 2),
    developerMode: false,
    onReviewDiff: () => undefined,
  }));
  assert.equal(standaloneMarkup.match(/Review diff/g)?.length, 1, 'a diff without an approval must retain its summary review action');
};

const verifyResolvedApprovalBecomesTerminalSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_confirmation_required_terminal',
      runId: 'run_confirmation_terminal',
      sequence: 1,
      type: 'confirmation.required',
      timestamp: '2026-01-01T00:00:00.001Z',
      visibility: 'product',
      correlation: { confirmationId: 'conf_terminal', toolCallId: 'call_terminal' },
      payload: {
        confirmationId: 'conf_terminal',
        toolCallId: 'call_terminal',
        toolName: 'shell.exec',
        title: 'Approve shell command?',
        reason: 'shell_policy_default_ask',
        target: 'echo test',
      },
    },
    {
      kind: 'run_event',
      id: 'event_confirmation_resolved_terminal',
      runId: 'run_confirmation_terminal',
      sequence: 2,
      type: 'confirmation.resolved',
      timestamp: '2026-01-01T00:00:00.002Z',
      visibility: 'product',
      correlation: { confirmationId: 'conf_terminal', toolCallId: 'call_terminal' },
      payload: {
        confirmationId: 'conf_terminal',
        toolCallId: 'call_terminal',
        decision: 'rejected',
        confirmedBy: 'desktop:user',
      },
    },
  ] as unknown as RunViewState['events'];

  const approval = buildTimelineSegments(events, [], false, false).find((segment) => segment.type === 'approval');
  assert.equal(approval?.status, 'denied');
  assert.equal(approval?.decision, 'denied');
  assert.equal(approval?.sequenceEnd, 2);
};

const verifyEmbeddedToolCallMessagePartSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_embedded_tool_call',
      runId: 'run_embedded_tool_call',
      sequence: 1,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: {
        message: {
          role: 'assistant',
          content: [
            { type: 'text', text: 'I will write a file.' },
            { type: 'toolCall', id: 'call_write_file', name: 'workspace.artifact.create', arguments: { path: 'demo_write.txt', content: 'hello' } },
          ],
        },
        assistantMessageEvent: {
          type: 'text_delta',
          delta: 'I will write a file.',
          partial: {
            content: [
              { type: 'text', text: 'I will write a file.' },
              { type: 'toolCall', id: 'call_write_file', name: 'workspace.artifact.create', arguments: { path: 'demo_write.txt', content: 'hello' } },
            ],
          },
        },
      },
    },
  ] as unknown as RunViewState['events'];

  const timeline = buildTimelineSegments(events, [], false, true);
  const tool = timeline.find((segment) => segment.type === 'tool_call');
  assert.equal(tool?.toolCallId, 'call_write_file');
  assert.equal(tool?.status, 'running');
  assert.equal(tool?.target, 'demo_write.txt');
  assert.equal(tool?.inputPreview?.path, 'demo_write.txt');
};

const verifyToolResultMessageUpdatesEmbeddedToolSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_embedded_shell_call',
      runId: 'run_embedded_tool_result',
      sequence: 1,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: {
        message: {
          role: 'assistant',
          content: [
            { type: 'text', text: 'I will run a command.' },
            { type: 'toolCall', id: 'call_shell', name: 'shell.exec', arguments: { command: 'echo hello' } },
          ],
        },
      },
    },
    {
      kind: 'run_event',
      id: 'event_tool_result_denied',
      runId: 'run_embedded_tool_result',
      sequence: 2,
      type: 'message.completed',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: {
        message: {
          role: 'toolResult',
          toolCallId: 'call_shell',
          toolName: 'shell.exec',
          content: [{ type: 'text', text: 'Shell denied by policy.' }],
          details: {
            toolCallId: 'call_shell',
            toolName: 'shell.exec',
            output: { ok: false, denied: true, reason: 'shell_policy_default_deny' },
          },
        },
      },
    },
  ] as unknown as RunViewState['events'];

  const timeline = buildTimelineSegments(events, [], false, true);
  const tool = timeline.find((segment) => segment.type === 'tool_call');
  assert.equal(tool?.toolCallId, 'call_shell');
  assert.equal(tool?.status, 'denied');
  assert.match(tool?.summary ?? '', /shell_policy_default_deny/);
  assert.match(tool?.outputPreview?.content ?? '', /Denied: shell_policy_default_deny/);
};

const verifyTimelineVisibilityBoundarySmoke = () => {
  const events = [
    {
      id: 'event_product_thinking',
      runId: 'run_visibility',
      sessionId: 'session_visibility',
      sequence: 1,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.000Z',
      visibility: 'product',
      payload: { assistantMessageEvent: { type: 'thinking_delta', delta: 'Public thinking remains visible.' } },
    },
    {
      id: 'event_developer_message',
      runId: 'run_visibility',
      sessionId: 'session_visibility',
      sequence: 2,
      type: 'message.part.delta',
      timestamp: '2026-01-01T00:00:00.001Z',
      visibility: 'developer',
      payload: { delta: 'developer-only timeline payload' },
    },
    {
      id: 'event_internal_message',
      runId: 'run_visibility',
      sessionId: 'session_visibility',
      sequence: 3,
      type: 'message.part.delta',
      timestamp: '2026-01-01T00:00:00.002Z',
      visibility: 'internal',
      payload: { delta: 'internal timeline payload' },
    },
  ] as unknown as RunViewState['events'];

  const normalText = buildTimelineSegments(events, [], false, true)
    .filter((segment) => segment.type === 'assistant_text')
    .map((segment) => segment.text)
    .join(' ');
  assert.match(normalText, /Public thinking remains visible/);
  assert.doesNotMatch(normalText, /developer-only|internal timeline/);

  const developerText = buildTimelineSegments(events, [], true, true)
    .filter((segment) => segment.type === 'assistant_text')
    .map((segment) => segment.text)
    .join(' ');
  assert.match(developerText, /Public thinking remains visible/);
  assert.doesNotMatch(developerText, /developer-only|internal timeline/);
};

const verifyPublicDeniedToolReachesTerminalStateSmoke = () => {
  const publicView = (status: 'running' | 'denied', summary: string) => ({
    toolCallId: 'call_public_denied',
    toolName: 'shell.exec',
    displayName: 'Shell',
    title: 'Run command',
    summary,
    target: 'python3 example.py',
    status,
    effect: 'execute',
    riskLevel: 'medium',
    inputPreview: { kind: 'terminal', content: 'python3 example.py' },
    ...(status === 'denied' ? { outputPreview: { kind: 'terminal', content: 'Denied: shell_policy_default_deny' } } : {}),
  });
  const events = [
    {
      id: 'event_public_tool_started', runId: 'run_public_tool', sessionId: 'session_public_tool', sequence: 1,
      type: 'tool.call.started', timestamp: '2026-01-01T00:00:00.000Z', visibility: 'product',
      correlation: { toolCallId: 'call_public_denied' }, payload: { toolCallId: 'call_public_denied', publicView: publicView('running', 'Running command') },
    },
    {
      id: 'event_public_tool_denied', runId: 'run_public_tool', sessionId: 'session_public_tool', sequence: 2,
      type: 'tool.call.denied', timestamp: '2026-01-01T00:00:00.001Z', visibility: 'product',
      correlation: { toolCallId: 'call_public_denied' }, payload: { toolCallId: 'call_public_denied', publicView: publicView('denied', 'Denied: shell_policy_default_deny') },
    },
  ] as unknown as RunViewState['events'];

  const tool = buildTimelineSegments(events, [], false, false).find((segment) => segment.type === 'tool_call');
  assert.equal(tool?.status, 'denied');
  assert.match(tool?.summary ?? '', /shell_policy_default_deny/);
  assert.match(tool?.outputPreview?.content ?? '', /shell_policy_default_deny/);
};

const verifyHistoricalMessagesDoNotHideNewRunSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_new_run_delta',
      runId: 'run_new',
      sequence: 1,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: { assistantMessageEvent: { type: 'text_delta', delta: 'New live output' } },
    },
  ] as unknown as RunViewState['events'];

  const timeline = buildTimelineSegments(events, [{ role: 'assistant', content: 'Old answer', runId: 'run_old' }], false, true);
  assert.ok(timeline.some((segment) => segment.type === 'assistant_text' && segment.runId === 'run_new' && segment.text === 'New live output'));
};

const verifyFinalSessionMessageKeepsThinkingWithoutPendingSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_thinking_delta_final_message',
      runId: 'run_final_message',
      sequence: 1,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: {
        message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'checking intent' }] },
        assistantMessageEvent: { type: 'thinking_delta', delta: 'checking intent', partial: { content: [{ type: 'thinking', thinking: 'checking intent' }] } },
      },
    },
    {
      kind: 'run_event',
      id: 'event_run_succeeded_final_message',
      runId: 'run_final_message',
      sequence: 2,
      type: 'run.succeeded',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: {},
    },
  ] as unknown as RunViewState['events'];

  const timeline = buildTimelineSegments(events, [{ role: 'assistant', content: 'Final answer', runId: 'run_final_message' }], false, true);
  const assistantSegments = timeline.filter((segment) => segment.type === 'assistant_text');
  assert.ok(assistantSegments.some((segment) => segment.streamKind === 'thinking' && segment.text === 'checking intent'));
  assert.deepEqual(assistantSegments.map((segment) => segment.streamKind), ['thinking', 'answer']);
  assert.equal(assistantSegments.at(-1)?.text, 'Final answer');
  assert.equal(assistantSegments.some((segment) => segment.streaming && segment.text === ''), false);
};

const verifyCompletedMessageDoesNotMixThinkingIntoAnswerSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_completed_mixed_content',
      runId: 'run_completed_mixed_content',
      sequence: 1,
      type: 'message.completed',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: {
        message: {
          role: 'assistant',
          content: [
            { type: 'thinking', thinking: 'private reasoning should not be in the answer' },
            { type: 'text', text: 'Public answer only.' },
          ],
        },
      },
    },
  ] as unknown as RunViewState['events'];

  const timeline = buildTimelineSegments(events, [], false, false);
  const answer = timeline.filter((segment) => segment.type === 'assistant_text').find((segment) => segment.streamKind === 'answer');
  assert.equal(answer?.text, 'Public answer only.');
  assert.doesNotMatch(answer?.text ?? '', /private reasoning/);
};

const verifyUserCompletedEventDoesNotPrecedeAssistantAnswerSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_user_completed_before_assistant',
      runId: 'run_user_completed_before_assistant',
      sequence: 1,
      type: 'message.completed',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: { message: { role: 'user', content: '234' } },
    },
    {
      kind: 'run_event',
      id: 'event_assistant_thinking_delta',
      runId: 'run_user_completed_before_assistant',
      sequence: 2,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: {
        message: {
          role: 'assistant',
          content: [
            { type: 'thinking', thinking: 'private reasoning' },
            { type: 'text', text: 'Public answer.' },
          ],
        },
        assistantMessageEvent: { type: 'thinking_delta', delta: 'private reasoning' },
      },
    },
    {
      kind: 'run_event',
      id: 'event_assistant_text_delta',
      runId: 'run_user_completed_before_assistant',
      sequence: 3,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.002Z',
      payload: {
        message: {
          role: 'assistant',
          content: [
            { type: 'thinking', thinking: 'private reasoning' },
            { type: 'text', text: 'Public answer.' },
          ],
        },
        assistantMessageEvent: { type: 'text_delta', delta: 'Public answer.' },
      },
    },
    {
      kind: 'run_event',
      id: 'event_assistant_completed',
      runId: 'run_user_completed_before_assistant',
      sequence: 4,
      type: 'message.completed',
      timestamp: '2026-01-01T00:00:00.003Z',
      payload: {
        message: {
          role: 'assistant',
          content: [
            { type: 'thinking', thinking: 'private reasoning' },
            { type: 'text', text: 'Public answer.' },
          ],
        },
      },
    },
  ] as unknown as RunViewState['events'];

  const timeline = buildTimelineSegments(events, [], false, false);
  const assistantSegments = timeline.filter((segment) => segment.type === 'assistant_text');
  const thinking = assistantSegments.find((segment) => segment.streamKind === 'thinking');
  const answer = assistantSegments.find((segment) => segment.streamKind === 'answer');
  assert.deepEqual(assistantSegments.map((segment) => segment.streamKind), ['thinking', 'answer']);
  assert.equal(thinking?.text, 'private reasoning');
  assert.equal(answer?.text, 'Public answer.');
  assert.ok((thinking?.sequenceStart ?? 0) < (answer?.sequenceStart ?? 0));
  assert.equal(assistantSegments.some((segment) => segment.text === '234'), false);
  assert.doesNotMatch(answer?.text ?? '', /private reasoning/);
};

const verifyNoSyntheticComposerPlaceholderSmoke = () => {
  const timeline = buildTimelineSegments([], [{ role: 'assistant', content: '', runId: 'run_pending_once', pending: true }], false, true);
  const pendingSegments = timeline.filter((segment) => segment.type === 'assistant_text' && segment.streaming && segment.text === '');
  assert.equal(pendingSegments.length, 0);
};

const verifyOptimisticPendingDisappearsWhenLiveEventsArriveSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_live_delta_after_optimistic',
      runId: 'run_optimistic_live',
      sequence: 1,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: { assistantMessageEvent: { type: 'text_delta', delta: 'Live' } },
    },
  ] as unknown as RunViewState['events'];

  const timeline = buildTimelineSegments(events, [{ role: 'assistant', content: '', runId: 'run_optimistic_live', pending: true }], false, true);
  const assistantSegments = timeline.filter((segment) => segment.type === 'assistant_text');
  assert.equal(assistantSegments.filter((segment) => segment.text === '' && segment.streaming).length, 0);
  assert.ok(assistantSegments.some((segment) => segment.text === 'Live'));
};

const verifySparseSequenceEventsRenderImmediatelySmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_sparse_context',
      runId: 'run_sparse_sequence',
      sequence: 1,
      type: 'run.context_packed',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: {},
    },
    {
      kind: 'run_event',
      id: 'event_sparse_delta',
      runId: 'run_sparse_sequence',
      sequence: 5,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: { assistantMessageEvent: { type: 'text_delta', delta: 'Visible despite sequence gap' } },
    },
  ] as unknown as RunViewState['events'];

  const timeline = buildTimelineSegments(events, [], false, true);
  assert.ok(timeline.some((segment) => segment.type === 'assistant_text' && segment.text === 'Visible despite sequence gap'));
};

const verifyZeroTextMessageLifecycleEventsDoNotRenderBubblesSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_text_start_only',
      runId: 'run_zero_text_lifecycle',
      sequence: 1,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: { assistantMessageEvent: { type: 'text_start', partial: { content: [{ type: 'text', text: 'already available but not a delta' }] } } },
    },
    {
      kind: 'run_event',
      id: 'event_thinking_end_only',
      runId: 'run_zero_text_lifecycle',
      sequence: 2,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: { assistantMessageEvent: { type: 'thinking_end' } },
    },
  ] as unknown as RunViewState['events'];

  const timeline = buildTimelineSegments(events, [], false, true);
  assert.equal(timeline.some((segment) => segment.type === 'assistant_text'), false);
};

const verifyStreamBufferSmoke = () => {
  const buffer = new AssistantTextStreamBuffer();
  buffer.append('一二三');
  assert.equal(buffer.shouldFlush(10), false);
  assert.equal(buffer.shouldFlush(60), true);
  assert.equal(buffer.flush(60), '一二三');
  assert.equal(buffer.getCommitted(), '一二三');
  const timedBuffer = new AssistantTextStreamBuffer();
  timedBuffer.append('短');
  assert.equal(timedBuffer.shouldFlush(10), false);
  buffer.append('四五六七八九十十一十二十三十四十五十六');
  assert.equal(buffer.shouldFlush(70), true);
};

const verifyUserMessageCompletedIsNotAssistantSmoke = () => {
  const events = [
    {
      kind: 'run_event',
      id: 'event_user_message_completed',
      runId: 'run_failed_auth_smoke',
      sequence: 1,
      type: 'message.completed',
      timestamp: '2026-01-01T00:00:00.000Z',
      payload: { type: 'message_end', message: { role: 'user', content: '1' } },
    },
    {
      kind: 'run_event',
      id: 'event_assistant_auth_failed',
      runId: 'run_failed_auth_smoke',
      sequence: 2,
      type: 'message.completed',
      timestamp: '2026-01-01T00:00:00.001Z',
      payload: { type: 'message_end', message: { role: 'assistant', content: [], errorMessage: '401 token expired' } },
    },
    {
      kind: 'run_event',
      id: 'event_run_failed',
      runId: 'run_failed_auth_smoke',
      sequence: 3,
      type: 'run.failed',
      timestamp: '2026-01-01T00:00:00.002Z',
      payload: { error: '401 token expired' },
    },
  ] as unknown as RunViewState['events'];

  const messages = buildLiveMessages(events, [
    { role: 'user', content: '1', runId: 'run_failed_auth_smoke' },
    { role: 'assistant', content: 'Run failed: 401 token expired', runId: 'run_failed_auth_smoke' },
  ], false, false);
  assert.equal(messages.filter((message) => message.role === 'assistant' && message.content === '1').length, 0);
  assert.equal(messages.filter((message) => message.role === 'assistant' && message.content.includes('401 token expired')).length, 1);
};

const verifyRunFailureKeepsPublicDetailSmoke = () => {
  const legacyEvents = [{
    kind: 'run_event',
    id: 'event_provider_connection_failed',
    runId: 'run_provider_connection_failed',
    sequence: 18,
    type: 'run.failed',
    timestamp: '2026-07-21T08:09:07.569Z',
    visibility: 'product',
    payload: { error: 'Connection error.', runtimeStatus: 'failed' },
  }] as unknown as RunViewState['events'];

  const legacyFailure = buildTimelineSegments(legacyEvents, [], false, false).find((segment) => segment.type === 'error');
  assert.equal(legacyFailure?.type, 'error');
  if (legacyFailure?.type !== 'error') return;
  assert.equal(legacyFailure.title, 'Task failed');
  assert.equal(legacyFailure.detail, 'Connection error.');

  const events = [{
    kind: 'run_event',
    id: 'event_provider_quota_failed',
    runId: 'run_provider_quota_failed',
    sequence: 19,
    type: 'run.failed',
    timestamp: '2026-07-22T00:00:00.000Z',
    visibility: 'product',
    payload: {
      code: 'model_provider_quota_exhausted',
      category: 'quota',
      message: 'Model provider quota or balance is unavailable. Check the provider account.',
      reason: 'Model provider quota or balance is unavailable. Check the provider account.',
      retryable: false,
      upstreamStatus: 429,
      providerCode: '1113',
    },
  }] as unknown as RunViewState['events'];
  const failure = buildTimelineSegments(events, [], false, false).find((segment) => segment.type === 'error');
  assert.equal(failure?.type, 'error');
  if (failure?.type !== 'error') return;
  assert.equal(failure.detail, 'Model provider quota or balance is unavailable. Check the provider account.');
  assert.equal(failure.code, 'model_provider_quota_exhausted');
  assert.equal(failure.category, 'quota');
  assert.equal(failure.retryable, false);
  assert.equal(failure.upstreamStatus, 429);
  assert.equal(failure.providerCode, '1113');

  const quota = describeRunFailureRecovery(failure);
  assert.equal(quota.title, 'Model quota unavailable');
  assert.equal(quota.canRetry, false);
  assert.equal(quota.showModelSettings, true);
  assert.equal(quota.showDiagnostics, true);
  assert.deepEqual(formatRunFailureTechnicalDetails(failure), [
    'Code model_provider_quota_exhausted',
    'Category quota',
    'HTTP 429',
    'Provider code 1113',
    'Retryable no',
  ]);

  const rateLimit = describeRunFailureRecovery({ category: 'rate_limit', retryable: true });
  assert.equal(rateLimit.canRetry, true);
  assert.equal(rateLimit.showModelSettings, false);
  const authentication = describeRunFailureRecovery({ category: 'authentication', retryable: false });
  assert.equal(authentication.canRetry, false);
  assert.equal(authentication.showModelSettings, true);
  const adapter = describeRunFailureRecovery({ category: 'adapter', retryable: false });
  assert.equal(adapter.canRetry, false);
  assert.equal(adapter.showDiagnostics, true);
  const outputLimit = describeRunFailureRecovery({ category: 'output_limit', retryable: false });
  assert.equal(outputLimit.title, 'Response limit reached');
  assert.equal(outputLimit.canRetry, false);
  assert.equal(outputLimit.canRevise, true);
  assert.match(outputLimit.guidance, /did not accept the partial response as finished work/);

  const quotaHtml = renderToStaticMarkup(createElement(ChatStream, {
    events,
    developerMode: false,
    onRetryRun: () => undefined,
    onOpenModelSettings: () => undefined,
    onOpenDiagnostics: () => undefined,
  }));
  assert.match(quotaHtml, /data-run-failure-category="quota"/);
  assert.match(quotaHtml, /Model quota unavailable/);
  assert.match(quotaHtml, /provider balance, plan, or resource package/);
  assert.match(quotaHtml, /data-run-failure-action="model-settings"/);
  assert.match(quotaHtml, /data-run-failure-action="diagnostics"/);
  assert.doesNotMatch(quotaHtml, /data-run-failure-action="retry"/);
  assert.doesNotMatch(quotaHtml, /data-run-failure-technical/);

  const developerHtml = renderToStaticMarkup(createElement(ChatStream, {
    events,
    developerMode: true,
    onOpenModelSettings: () => undefined,
    onOpenDiagnostics: () => undefined,
  }));
  assert.match(developerHtml, /data-run-failure-technical/);
  assert.match(developerHtml, /model_provider_quota_exhausted/);
  assert.match(developerHtml, /HTTP 429/);

  const retryableEvents = [{ ...events[0], id: 'event_provider_rate_limit', payload: {
    code: 'model_provider_rate_limited',
    category: 'rate_limit',
    message: 'The model provider rate limit was reached. Try again shortly.',
    retryable: true,
    upstreamStatus: 429,
  } }] as unknown as RunViewState['events'];
  const retryableHtml = renderToStaticMarkup(createElement(ChatStream, {
    events: retryableEvents,
    developerMode: false,
    onRetryRun: () => undefined,
    onOpenDiagnostics: () => undefined,
  }));
  assert.match(retryableHtml, /data-run-failure-action="retry"/);
  assert.match(retryableHtml, /Retry task/);

  const outputLimitEvents = [{ ...events[0], id: 'event_provider_output_limit', payload: {
    code: 'model_output_limit_reached',
    category: 'output_limit',
    message: 'The model response reached its configured output limit.',
    retryable: false,
  } }] as unknown as RunViewState['events'];
  const outputLimitHtml = renderToStaticMarkup(createElement(ChatStream, {
    events: outputLimitEvents,
    developerMode: false,
    onRetryRun: () => undefined,
    onReviseRun: () => undefined,
    onOpenDiagnostics: () => undefined,
  }));
  assert.match(outputLimitHtml, /data-run-failure-category="output_limit"/);
  assert.match(outputLimitHtml, /Response limit reached/);
  assert.match(outputLimitHtml, /data-run-failure-action="revise"/);
  assert.doesNotMatch(outputLimitHtml, /data-run-failure-action="retry"/);

  const retryTask = 'Retry this exact timeout task';
  const retryTimeline = buildTimelineSegments([{
    kind: 'run_event', id: 'event_timeout_started', runId: 'run_timeout', sequence: 1, type: 'run.started', timestamp: '2026-07-22T00:00:00.000Z', visibility: 'product', payload: { input: { task: retryTask } },
  }, {
    kind: 'run_event', id: 'event_timeout_failed', runId: 'run_timeout', sequence: 2, type: 'run.failed', timestamp: '2026-07-22T00:00:01.000Z', visibility: 'product', payload: { code: 'model_provider_timeout', category: 'timeout', message: 'The model provider timed out.', retryable: true },
  }] as unknown as RunViewState['events'], [], false, false);
  assert.equal(retryTaskForFailure(retryTimeline, 'run_timeout'), retryTask);
  assert.equal(retryTaskForFailure(retryTimeline, 'run_other'), undefined);
};

const verifyDurableAssistantFallbackSmoke = () => {
  const lifecycleOnly = [{
    kind: 'run_event',
    id: 'event_run_created_only',
    runId: 'run_durable_fallback',
    sequence: 1,
    type: 'run.created',
    timestamp: '2026-01-01T00:00:00.000Z',
    payload: {},
  }] as unknown as RunViewState['events'];
  assert.equal(hasAssistantMessageEvents(lifecycleOnly, 'run_durable_fallback'), false);

  const userOnly = [{
    kind: 'run_event',
    id: 'event_user_message_only',
    runId: 'run_durable_fallback',
    sequence: 2,
    type: 'message.completed',
    timestamp: '2026-01-01T00:00:00.001Z',
    payload: { role: 'user', message: { role: 'user', content: 'Task' } },
  }] as unknown as RunViewState['events'];
  assert.equal(hasAssistantMessageEvents(userOnly, 'run_durable_fallback'), false);

  const assistantDelta = [{
    kind: 'run_event',
    id: 'event_assistant_delta',
    runId: 'run_durable_fallback',
    sequence: 3,
    type: 'message.delta',
    timestamp: '2026-01-01T00:00:00.002Z',
    payload: { role: 'assistant', assistantMessageEvent: { type: 'text_delta', delta: 'Live' } },
  }] as unknown as RunViewState['events'];
  assert.equal(hasAssistantMessageEvents(assistantDelta, 'run_durable_fallback'), true);
  assert.equal(hasAssistantMessageEvents(assistantDelta, 'another_run'), false);
};

export const verifyRunComposerSmoke = async () => {
  verifyMarkdownGfmRenderingSmoke();
  verifyComposerFileReferencesSmoke();
  verifyServerModelConnectionSelectionSmoke();
  verifyDuplicateToolEventsPreserveRichOutputSmoke();
  verifyAuthoritativeRunProgressSmoke();
  verifyStructuredToolFailureRecoverySmoke();
  verifyRepeatedToolLifecycleSnapshotsStayIdempotentSmoke();
  verifyHighFrequencyToolLifecycleProjectionSmoke();
  verifyVisibleRunFreshnessSmoke();
  verifyMessageDeltaStreamingSmoke();
  verifySlimSparsePublicTimelineSmoke();
  verifyThinkingStartDoesNotPreloadFullReasoningSmoke();
  verifyLegacyPartialDeltaStreamingSmoke();
  verifyToolFailureSmoke();
  verifyTerminalRunLoopSummarySmoke();
  verifyTimelineInterleavingSmoke();
  verifyLargeDeltaTimelineSmoke();
  verifyLargeLiveEventBufferSmoke();
  verifyOutOfOrderDuplicateTimelineSmoke();
  verifyApprovalDiffArtifactTimelineSmoke();
  verifyResolvedApprovalBecomesTerminalSmoke();
  verifyEmbeddedToolCallMessagePartSmoke();
  verifyToolResultMessageUpdatesEmbeddedToolSmoke();
  verifyTimelineVisibilityBoundarySmoke();
  verifyPublicDeniedToolReachesTerminalStateSmoke();
  verifyHistoricalMessagesDoNotHideNewRunSmoke();
  verifyFinalSessionMessageKeepsThinkingWithoutPendingSmoke();
  verifyCompletedMessageDoesNotMixThinkingIntoAnswerSmoke();
  verifyUserCompletedEventDoesNotPrecedeAssistantAnswerSmoke();
  verifyNoSyntheticComposerPlaceholderSmoke();
  verifyOptimisticPendingDisappearsWhenLiveEventsArriveSmoke();
  verifySparseSequenceEventsRenderImmediatelySmoke();
  verifyZeroTextMessageLifecycleEventsDoNotRenderBubblesSmoke();
  verifyStreamBufferSmoke();
  verifyUserMessageCompletedIsNotAssistantSmoke();
  verifyRunFailureKeepsPublicDetailSmoke();
  verifyDurableAssistantFallbackSmoke();

  const runConsole = await readProjectFile('src/features/runs/pages/RunConsolePage.tsx');
  const runViewModel = await readProjectFile('src/features/runs/run-view-model.ts');
  const composerRunRequest = await readProjectFile('src/features/runs/composer-run-request.ts');
  const workbenchComposerInput = await readProjectFile('src/features/runs/components/WorkbenchComposerInput.tsx');
  const composerFileReferences = await readProjectFile('src/features/runs/composer-file-references.ts');
  const chatStream = await readProjectFile('src/features/runs/components/ChatStream.tsx');
  const timelineSegments = await readProjectFile('src/features/runs/timeline-segments.ts');
  const liveRunEventBuffer = await readProjectFile('src/features/runs/live-run-event-buffer.ts');
  const runtimeConnection = await readProjectFile('src/shared/waggle/runtime-connection.ts');
  const runtimeStore = await readProjectFile('src/shared/waggle/runtime-store.ts');
  assert.match(runConsole, /pendingConfirmations/);
  assert.match(runConsole, /streamRun/);
  assert.match(runConsole, /reduceRunViewState/);
  assert.match(runConsole, /decidePendingAction/);
  assert.match(runConsole, /deriveRunLoopSummary/);
  assert.match(runConsole, /terminalRunEventType === 'run\.expired'[\s\S]*\? 'expired'/);
  assert.match(runConsole, /activeSession\?\.status === 'expired'/);
  assert.match(runConsole, /aria-label="Jump to latest"/);
  assert.match(runConsole, /data-conversation-scroll/);
  assert.match(runConsole, /setShowJumpToLatest\(!shouldStick\)/);
  assert.match(runConsole, /replace: true,[\s\S]*optimisticUserMessage: task,[\s\S]*runId: nextRunId\.runId/);
  assert.match(runConsole, /activeSessionIdRef\.current !== targetSessionId/);
  assert.match(runViewModel, /deriveRunLoopSummary/);
  assert.match(runViewModel, /reduceRunLoopStripEvent/);
  assert.match(runViewModel, /createRunLoopStripState/);
  assert.match(runViewModel, /Waiting for your approval/);
  assert.match(runViewModel, /confirmationToolName/);
  assert.match(chatStream, /assistantTextFromEvent/);
  assert.match(chatStream, /MarkdownText/);
  assert.match(chatStream, /renderInlineMarkdown/);
  assert.match(chatStream, /<pre/);
  const stableMarkdown = await readProjectFile('src/features/runs/components/StableMarkdown.tsx');
  assert.match(stableMarkdown, /ReactMarkdown/);
  assert.match(stableMarkdown, /remarkGfm/);
  assert.match(stableMarkdown, /overflow-x-auto[\s\S]*<table/);
  assert.match(chatStream, /lazy\(\(\) => import\('@\/features\/runs\/components\/StableMarkdown'\)\)/);
  assert.match(chatStream, /stableMarkdown \? <MarkdownText[\s\S]*<StreamingText/);
  assert.match(timelineSegments, /withLegacyMessagePartIds/);
  assert.match(timelineSegments, /text_delta/);
  assert.match(chatStream, /toolFailureDetail/);
  assert.match(chatStream, /ConversationTimeline/);
  assert.match(chatStream, /ToolCallSegmentView/);
  assert.match(chatStream, /useState\(false\)/);
  assert.match(chatStream, /aria-expanded=\{expanded\}/);
  assert.match(chatStream, /data-tool-call-id=\{segment\.toolCallId\}/);
  assert.match(chatStream, /segment\.status === 'needs_approval' \? 'needs approval'/);
  assert.match(chatStream, /!expanded && issue/);
  assert.match(chatStream, /segment\.title\.split\(\/\\s\+·\\s\+\/\)/);
  assert.match(chatStream, /\{displayTitle\}/);
  assert.doesNotMatch(chatStream, /setExpanded\(true\)/);
  assert.doesNotMatch(chatStream, /streamKind === 'thinking' && !developerMode/);
  assert.match(chatStream, /requestAnimationFrame/);
  assert.match(chatStream, /const scheduleFlush/);
  assert.match(chatStream, /window\.setTimeout[\s\S]*flush\(performance\.now\(\)\)/);
  assert.match(chatStream, /visibleText \?\? ''/);
  assert.match(chatStream, /new AssistantTextStreamBuffer/);
  assert.match(chatStream, /\.shouldFlush\(now\)/);
  assert.match(chatStream, /\.getPending\(\)/);
  assert.doesNotMatch(chatStream, /Composing/);
  assert.match(chatStream, /canApproveConfirmation/);
  assert.match(chatStream, /approveDisabledReason/);
  assert.match(timelineSegments, /AssistantTextStreamBuffer/);
  assert.match(timelineSegments, /buildTimelineSegments/);
  assert.match(timelineSegments, /isNonAssistantMessageEvent/);
  assert.match(timelineSegments, /OrderedRunEventQueue/);
  assert.match(timelineSegments, /allowSparseSequences: true/);
  assert.match(timelineSegments, /segment\.contentKind === 'thinking'/);
  assert.match(timelineSegments, /reduceTimelineEvent/);
  assert.match(timelineSegments, /buildToolSegmentView/);
  assert.match(timelineSegments, /embeddedToolCallPayloadsFromEvent/);
  assert.match(timelineSegments, /toolResultPayloadFromEvent/);
  assert.match(timelineSegments, /ToolCallPublicView/);
  assert.match(timelineSegments, /redactText/);
  assert.match(timelineSegments, /secret\|password\|authorization/);
  assert.match(timelineSegments, /exitCode/);
  assert.match(timelineSegments, /stdout/);
  assert.match(timelineSegments, /additions/);
  assert.doesNotMatch(chatStream, /Activity · \{activities\.length\}/);
  assert.doesNotMatch(runViewModel, /Agent used a tool/);
  assert.match(runConsole, /runLoopSummary\.label/);
  assert.match(runConsole, /Connect Control Plane/);
  assert.match(runConsole, /ComposerSelectors/);
  assert.match(runConsole, /WorkbenchComposerInput/);
  assert.match(runConsole, /handleComposerAction/);
  assert.match(runConsole, /flex h-8 w-8 items-center justify-center/);
  assert.match(runConsole, /runIsActive/);
  assert.match(runConsole, /sessionReportsActiveRun/);
  assert.match(runConsole, /sessionReportsTerminalRun/);
  assert.match(runConsole, /replayingHistoricalTerminalRun/);
  assert.match(runConsole, /authoritativePendingActions\.length > 0/);
  assert.match(runConsole, /needsApproval[\s\S]*\|\| \(!sessionReportsTerminalRun && \(sessionReportsActiveRun/);
  assert.match(runConsole, /useLiveRunSummary/);
  assert.match(runConsole, /activeSession\?\.status === 'running'/);
  assert.match(runConsole, /activeSession\?\.status === 'waiting_approval'/);
  assert.match(runConsole, /creatingRun \|\| runCreationInFlightRef\.current \|\| runIsActive/);
  assert.match(runConsole, /submitBlocked=\{runIsActive\}/);
  assert.match(runConsole, /Current task is running\. Keep your next message as a draft\./);
  assert.match(workbenchComposerInput, /if \(submitBlocked\) return/);
  assert.match(runConsole, /liveTimelineEvents/);
  assert.match(runConsole, /appendLiveTimelineEvent/);
  assert.match(runConsole, /displayEvents/);
  assert.match(runConsole, /events=\{displayEvents\}/);
  assert.match(runConsole, /optimisticMessages/);
  assert.match(runConsole, /pendingRunId = `pending:\$\{Date\.now\(\)\}/);
  assert.match(runConsole, /content: task, runId: pendingRunId, pending: true/);
  assert.match(runConsole, /await new Promise<void>\(\(resolve\) => window\.setTimeout\(resolve, 0\)\)/);
  assert.match(runConsole, /message\.runId === pendingRunId[\s\S]*runId: nextRunId\.runId, pending: false/);
  assert.match(runConsole, /filter\(\(message\) => message\.runId !== pendingRunId\)/);
  assert.match(runConsole, /setComposerText\(retryOfRunId \? draftBeforeRetry : task\)/);
  assert.match(chatStream, /retryTaskForFailure\(segments, segment\.runId\)/);
  assert.match(runConsole, /projectedTask\?\.trim\(\)/);
  assert.match(runConsole, /submitTask\(originalTask, failedRunId\)/);
  assert.match(runConsole, /onRetryRun=\{retryFailedRun\}/);
  assert.match(runConsole, /const reviseFailedTask/);
  assert.match(runConsole, /!composer\?\.value\.trim\(\) && originalTask/);
  assert.match(runConsole, /onReviseRun=\{reviseFailedTask\}/);
  assert.match(runConsole, /\/settings\?focus=models/);
  assert.match(runConsole, /runCreationInFlightRef\.current/);
  assert.match(runConsole, /runCreationInFlightRef\.current = true/);
  assert.match(runConsole, /runCreationInFlightRef\.current = false/);
  assert.match(runConsole, /Creating a governed task/);
  assert.match(runConsole, /title=\{routeSessionUnavailable \? 'Choose an active session' : creatingRun \? 'Starting task'/);
  assert.match(chatStream, /data-message-delivery-status/);
  assert.match(chatStream, /data-message-role=\{role\}/);
  assert.match(chatStream, /data-message-kind=/);
  assert.match(chatStream, /data-message-streaming=/);
  assert.match(chatStream, /Sending…/);
  assert.match(chatStream, /data-run-failure-retryable/);
  assert.match(chatStream, /data-run-failure-action="retry"/);
  assert.match(chatStream, /data-run-failure-action="revise"/);
  assert.match(chatStream, /data-run-failure-technical/);
  assert.match(runConsole, /stableSessionMessages/);
  assert.match(runConsole, /liveRunHasAssistantEvents/);
  assert.match(runConsole, /hasAssistantMessageEvents\(displayEvents, runId\)/);
  assert.match(runConsole, /liveRunHasAssistantEvents && message\.runId === runId/);
  assert.doesNotMatch(runConsole, /!hasTerminalRunEvent && message\.runId === runId/);
  assert.match(runConsole, /optimisticUserMessage/);
  assert.doesNotMatch(runConsole, /void loadSessionMessages\(\);\n\s*\/\/ No URL change needed/);
  assert.doesNotMatch(runConsole, /role: 'assistant', content: '', runId: nextRunId\.runId, pending: true/);
  assert.match(runConsole, /scheduleLiveRunStateFlush/);
  assert.match(runConsole, /liveRunEventBufferRef/);
  assert.match(runConsole, /client\.sdk\.runs\.toolCall\(targetRunId, toolCallId\)/);
  assert.match(runConsole, /liveToolCallPublicViewsRef/);
  assert.doesNotMatch(runConsole, /setLiveToolCalls\(rawToolCalls/);
  assert.match(runConsole, /eventSnapshot/);
  assert.doesNotMatch(runConsole, /setLiveTimelineEvents\(\(current\)/);
  assert.match(liveRunEventBuffer, /eventsById/);
  assert.match(liveRunEventBuffer, /reduceRunViewStateWithoutHistory/);
  assert.match(runConsole, /requestAnimationFrame/);
  assert.match(runConsole, /liveRunStateFallbackTimerRef/);
  assert.match(runConsole, /window\.setTimeout\(flush, 80\)/);
  assert.match(runConsole, /window\.cancelAnimationFrame\(liveRunStateFrameRef\.current\)/);
  assert.match(runConsole, /window\.clearTimeout\(liveRunStateFallbackTimerRef\.current\)/);
  assert.match(runConsole, /streamRunWithStatus\(runId/);
  assert.match(runConsole, /event\.defaultPrevented/);
  assert.match(runConsole, /schedulePendingActionsRefresh/);
  assert.match(runConsole, /lastPendingActionsSequenceRef/);
  assert.match(runConsole, /if \(confirmationStateChanged\)/);
  assert.doesNotMatch(runConsole, /isConfirmationEvent/);
  assert.doesNotMatch(runConsole, /if \(state\.pendingConfirmations\.length > 0\)/);
  assert.match(runConsole, /hasTerminalRunEvent/);
  assert.match(runtimeConnection, /events:stream/);
  assert.match(runtimeConnection, /events\/stream/);
  assert.match(runtimeConnection, /fromSequence/);
  assert.match(runtimeConnection, /streamRunEventsFromSse/);
  assert.match(runtimeConnection, /replayRunEvents/);
  assert.match(runtimeConnection, /text\/event-stream/);
  assert.doesNotMatch(runtimeConnection, /streamRunRobust/);
  assert.match(runConsole, /firstNonEmpty\(localRunId, routeRunId/);
  assert.doesNotMatch(runConsole, /pollMissingEvents/);
  assert.match(runConsole, /recoverLatestRun/);
  assert.doesNotMatch(runConsole, /client\.sdk\.runs\.events\(runId, \{ afterSequence: state\.lastSequence/);
  assert.match(runtimeStore, /void get\(\)\.refreshProjectSessions\(projectId\)\.then/);
  assert.doesNotMatch(runtimeStore, /runtimeClient\.sdk\.runs\.execute\(createdRunId\)[\s\S]{0,300}await get\(\)\.refreshProjectSessions\(projectId\);/);
  assert.doesNotMatch(runConsole, /watchRun/);
  assert.match(runConsole, /canApproveConfirmation/);
  assert.match(runConsole, /evaluateConfirmationReview/);
  assert.match(runConsole, /confirmationDecisionsInFlight/);
  assert.match(chatStream, /Approving…/);
  assert.match(chatStream, /Denying…/);
  assert.match(chatStream, /aria-busy=\{submitting\}/);
  assert.match(chatStream, /Submitting decision to the Control Plane/);
  assert.match(chatStream, /data-tool-status=\{segment\.status\}/);
  assert.match(runConsole, /streaming=\{runIsActive \|\| creatingRun\}/);
  assert.match(runConsole, /setActiveInspectorTab\('changes'\)/);
  assert.match(runConsole, /selectedProjectId !== projectId/);
  assert.match(runConsole, /type: 'run', projectId, sessionId, runId: routeRunId/);
  assert.match(runConsole, /type: 'session', projectId, sessionId/);
  assert.doesNotMatch(runConsole, /setActiveSidebarTab/);
  assert.match(runConsole, /Choose or connect a model/);
  assert.match(runConsole, /createComposerRunOptions/);
  assert.match(runConsole, /describeComposerSendError\(error, 'follow-up'\)/);
  assert.match(runConsole, /describeModelSelectionSetupRecovery\(error, 'follow-up'\)/);
  assert.match(runConsole, /refreshModelProvidersFromControlPlane\(client\.sdk\.models\)/);
  assert.match(runConsole, /data-run-error-action="choose-model"/);
  assert.match(runConsole, /button\[aria-label="Choose model"\]/);
  assert.match(runConsole, /describeLiveRunError\(error\)/);
  assert.match(runConsole, /RunErrorNoticePanel/);
  assert.match(runConsole, /resolveComposerModel/);
  assert.match(composerRunRequest, /resolveComposerModel/);
  assert.match(composerRunRequest, /createComposerRunOptions/);
  assert.match(composerRunRequest, /credentialEnvKey/);
  assert.match(composerRunRequest, /credentialSource/);
  assert.match(composerRunRequest, /credentialRef/);
  assert.doesNotMatch(runConsole, /Connect to a live Waggle Control Plane before sending/);
  assert.doesNotMatch(runConsole, /sendFollowUpOnEnter/);
  assert.match(runConsole, /disabled=\{creatingRun\}/);
  assert.match(runConsole, /routeSessionUnavailable/);
  assert.match(runConsole, /This session is archived or unavailable/);
  assert.match(runConsole, /disabled=\{cancellingRun \|\| routeSessionUnavailable \|\| \(!runIsActive && !canSubmitFollowUp\)\}/);
  assert.match(runConsole, /cancelRequestInFlightRef\.current/);
  assert.match(runConsole, /Could not stop the current task\./);
  assert.match(runConsole, /The task may still be running\./);
  assert.match(runConsole, /Retry Stop or open Diagnostics/);
  assert.match(runConsole, /aria-busy=\{creatingRun \|\| cancellingRun \|\| undefined\}/);
  assert.match(runConsole, /Stop current response/);
  assert.doesNotMatch(runConsole, /<StopCircle size=\{14\} \/>\s*Stop/);
  assert.doesNotMatch(runConsole, /disabled=\{server\.mode === 'fixture' \|\| creatingRun/);
  assert.doesNotMatch(runConsole, /disabled=\{server\.mode === 'fixture'[\s\S]*modelNeedsConnection\}/);
  assert.doesNotMatch(runConsole, /Scope prepared/);
  assert.doesNotMatch(runConsole, /Worker started/);
  assert.doesNotMatch(runConsole, /const deriveRunLoopSummary/);
  assert.doesNotMatch(runConsole, /const extractRunEventText/);
  assert.doesNotMatch(runConsole, /currentProvider\?\.models\.find/);
  assert.doesNotMatch(runConsole, /const reviewDiff = \(\) =>/);
  assert.doesNotMatch(runConsole, /Provider surface resolved/);
  assert.match(runConsole, /Waiting for live run events from the Control Plane/);
  assert.doesNotMatch(runConsole, /<span className="font-medium text-wg-text-primary">Refactor task<\/span>/);

  const emptyWorkbench = await readProjectFile('src/features/workbench/pages/EmptyWorkbenchPage.tsx');
  assert.match(emptyWorkbench, /New Session/);
  assert.match(emptyWorkbench, /What would you like Waggle to work on/);
  assert.match(emptyWorkbench, /aria-label="New task message"/);
  assert.match(emptyWorkbench, /autoFocus/);
  assert.match(emptyWorkbench, /useLayoutEffect/);
  assert.match(emptyWorkbench, /focusComposerIfUnowned/);
  assert.match(emptyWorkbench, /activeElement === document\.body/);
  assert.match(emptyWorkbench, /window\.queueMicrotask\(focusComposerIfUnowned\)/);
  assert.match(emptyWorkbench, /pendingComposerFocusRef/);
  assert.match(emptyWorkbench, /useSuggestedTask/);
  assert.match(emptyWorkbench, /setSelectionRange\(text\.length, text\.length\)/);
  assert.match(emptyWorkbench, /ComposerSelectors/);
  assert.match(emptyWorkbench, /WorkbenchComposerInput/);
  assert.match(emptyWorkbench, /flex h-8 w-8 items-center justify-center/);
  assert.match(emptyWorkbench, /createComposerRunOptions/);
  assert.match(emptyWorkbench, /describeComposerSendError\(nextError, 'new-task'\)/);
  assert.match(emptyWorkbench, /describeModelSelectionSetupRecovery\(nextError, 'new-task'\)/);
  assert.match(emptyWorkbench, /refreshModelProvidersFromControlPlane\(client\.sdk\.models\)/);
  assert.match(emptyWorkbench, /data-run-error-action="choose-model"/);
  assert.match(emptyWorkbench, /button\[aria-label="Choose model"\]/);
  assert.match(emptyWorkbench, /RunErrorNoticePanel/);
  assert.match(emptyWorkbench, /resolveComposerModel/);
  assert.match(emptyWorkbench, /routeSessionId/);
  assert.match(emptyWorkbench, /routeSessionId \|\| draftMode \|\| creatingRun/);
  assert.match(emptyWorkbench, /runNavigationCommittedRef\.current/);
  assert.match(emptyWorkbench, /runNavigationCommittedRef\.current = true/);
  assert.match(emptyWorkbench, /optimisticUserMessage: text/);
  assert.match(emptyWorkbench, /type: 'session'/);
  assert.match(emptyWorkbench, /Connect Control Plane/);
  assert.match(emptyWorkbench, /Draft a task\. Connect to send it/);
  assert.doesNotMatch(emptyWorkbench, /Connect to a live Waggle Control Plane before sending/);
  assert.doesNotMatch(emptyWorkbench, /sendOnEnter/);
  assert.match(emptyWorkbench, /disabled=\{creatingRun\}/);
  assert.match(emptyWorkbench, /disabled=\{!canSubmit\}/);
  assert.match(emptyWorkbench, /data-run-submission-status="starting"/);
  assert.match(emptyWorkbench, /await new Promise<void>\(\(resolve\) => window\.setTimeout\(resolve, 0\)\)/);
  assert.match(emptyWorkbench, /Starting a governed task…/);
  assert.match(emptyWorkbench, /title=\{isOffline \? 'Connect Control Plane' : creatingRun \? 'Starting task'/);
  assert.match(emptyWorkbench, /import\('@\/features\/runs\/pages\/RunConsolePage'\)/);
  assert.doesNotMatch(emptyWorkbench, /disabled=\{server\.mode === 'fixture' \|\| creatingRun/);
  assert.doesNotMatch(emptyWorkbench, /disabled=\{server\.mode === 'fixture'[\s\S]*modelNeedsConnection\}/);

  const appSource = await readProjectFile('src/app/App.tsx');
  assert.match(appSource, /data-conversation-route-fallback/);
  assert.match(appSource, /data-run-submission-status="starting"/);
  assert.match(appSource, /Starting response…/);

  assert.match(workbenchComposerInput, /name: 'new'/);
  assert.match(workbenchComposerInput, /name: 'sessions'/);
  assert.match(workbenchComposerInput, /name: 'files'/);
  assert.match(workbenchComposerInput, /name: 'changes'/);
  assert.match(workbenchComposerInput, /name: 'doctor'/);
  assert.match(workbenchComposerInput, /name: 'settings'/);
  assert.match(workbenchComposerInput, /role="listbox"/);
  assert.match(workbenchComposerInput, /aria-autocomplete="list"/);
  assert.match(workbenchComposerInput, /event\.key === 'ArrowDown'/);
  assert.match(workbenchComposerInput, /event\.key === 'Tab'/);
  assert.match(workbenchComposerInput, /event\.nativeEvent\.isComposing/);
  assert.match(workbenchComposerInput, /event\.nativeEvent\.keyCode === 229/);
  assert.match(workbenchComposerInput, /bottom-\[calc\(100%\+8px\)\]/);
  assert.match(workbenchComposerInput, /Governed Project view/);
  assert.match(workbenchComposerInput, /projectFiles\.projectId === projectId/);
  assert.match(workbenchComposerInput, /insertComposerFileReference/);
  assert.match(workbenchComposerInput, /requestAnimationFrame/);
  assert.match(composerFileReferences, /extractComposerFileReferences/);
  assert.match(runtimeStore, /fileReferences/);
  assert.match(runtimeStore, /waggle_desktop_project_files/);

  const runErrorViewModel = await readProjectFile('src/features/runs/run-error-view-model.ts');
  assert.match(runErrorViewModel, /Message was not sent/);
  assert.match(runErrorViewModel, /Task was not started/);
  assert.match(runErrorViewModel, /Control Plane request failed: 500 Internal Server Error/);
  const composerServerError = describeComposerSendError(new Error('Waggle API request failed: 500 Internal Server Error'), 'follow-up');
  assert.equal(composerServerError.title, 'Control Plane request failed: 500 Internal Server Error');
  assert.equal(composerServerError.reason, 'Run setup failed on the Control Plane.');
  assert.equal(composerServerError.action, 'Open Diagnostics or check Control Plane logs.');
  assert.equal(composerServerError.rawError, 'Waggle API request failed: 500 Internal Server Error');
  assert.equal(composerServerError.userImpact, 'Message was not sent.');
  const agentPackageRecovery = describeComposerSendError(new Error('Waggle API request failed: 409 agent_package_version_mismatch'), 'follow-up');
  assert.equal(agentPackageRecovery.title, 'Agent package changed');
  assert.equal(agentPackageRecovery.reason, 'This Session is pinned to an older Agent package version and cannot be changed in place.');
  assert.equal(agentPackageRecovery.recoveryAction, 'new_session');
  assert.match(agentPackageRecovery.action, /new Session with the current Agent package/);

  const policyReasons = [
    'model_connection_not_found',
    'model_connection_disabled',
    'model_connection_scope_denied',
    'model_not_available_on_connection',
  ];
  for (const reason of policyReasons) {
    const recovery = describeModelSelectionSetupRecovery({
      status: 409,
      code: 'run_model_policy_denied',
      responseBody: {
        error: 'run_model_policy_denied',
        message: 'PRIVATE_SERVER_POLICY_DETAIL',
        details: { reason, connectionId: 'private-connection-id', secret: 'PRIVATE_SECRET' },
      },
    }, 'follow-up');
    assert.ok(recovery);
    assert.equal(recovery.title, 'Model connection changed');
    assert.equal(recovery.userImpact, 'Message was not sent.');
    assert.equal(recovery.recoveryAction, 'choose_model');
    assert.doesNotMatch(JSON.stringify(recovery), /PRIVATE|private-connection-id/);
  }
  const newTaskRecovery = describeModelSelectionSetupRecovery({
    status: 409,
    code: 'run_model_policy_denied',
    responseBody: { details: { reason: 'model_connection_disabled' } },
  }, 'new-task');
  assert.equal(newTaskRecovery?.userImpact, 'Task was not started.');
  assert.equal(describeModelSelectionSetupRecovery({ status: 409, code: 'run_model_policy_denied', responseBody: { details: { reason: 'unknown_reason' } } }, 'follow-up'), undefined);
  assert.equal(describeModelSelectionSetupRecovery(new Error('409 run_model_policy_denied model_connection_disabled'), 'follow-up'), undefined);
  assert.equal(describeModelSelectionSetupRecovery({ status: 400, code: 'run_model_policy_denied', responseBody: { details: { reason: 'model_connection_disabled' } } }, 'follow-up'), undefined);

  const liveServerError = describeLiveRunError(new Error('Waggle API request failed: 500 Internal Server Error'));
  assert.equal(liveServerError.title, 'Control Plane request failed: 500 Internal Server Error');
  assert.equal(liveServerError.reason, 'Run updates failed on the Control Plane.');
  assert.equal(liveServerError.rawError, 'Waggle API request failed: 500 Internal Server Error');
  assert.equal(liveServerError.userImpact, 'Live task updates are unavailable.');

  const runErrorNoticePanel = await readProjectFile('src/features/runs/components/RunErrorNoticePanel.tsx');
  assert.match(runErrorNoticePanel, /role="alert"/);
  assert.match(runErrorNoticePanel, /normalized\.rawError/);
  assert.match(runErrorNoticePanel, /Impact:/);
  assert.match(runErrorNoticePanel, /data-run-error-action="choose-model"/);
  assert.match(runErrorNoticePanel, /data-run-error-action="new-session"/);
  assert.match(runConsole, /startTaskInNewSession/);
  assert.match(runConsole, /newSessionAgentPackageId \? undefined/);
  assert.match(runConsole, /previousPendingConfirmationIds/);
  assert.match(runConsole, /nextPendingConfirmationIds !== previousPendingConfirmationIds/);
  assert.doesNotMatch(runConsole, /pendingConfirmations\.length !== previousPendingConfirmationCount/);
  assert.match(runConsole, /explicitDiffId \?\? \(confirmationId/);
  assert.match(runConsole, /diffId: explicitDiffId \?\? action\?\.diffId/);
  assert.match(runErrorNoticePanel, /Start in new Session/);
  assert.match(runErrorNoticePanel, /min-h-8/);
  assert.doesNotMatch(runErrorNoticePanel, /<details/);
  assert.match(chatStream, /data-approval-status="pending"/);
  assert.match(chatStream, /data-confirmation-id=\{confirmationId\}/);
  assert.match(chatStream, /data-approval-review/);
  assert.match(chatStream, /data-approval-decision="approve"/);
  const liveUiSend = await readProjectFile('scripts/tests/live-ui-send.mjs');
  assert.match(liveUiSend, /decidedConfirmationIds/);
  assert.match(liveUiSend, /data-approval-status="pending"/);
  assert.match(liveUiSend, /decisions=\$\{decidedConfirmationIds\.size\}/);
};
