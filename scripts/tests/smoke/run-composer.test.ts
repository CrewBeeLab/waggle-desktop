import assert from 'node:assert/strict';
import type { RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildActivities, buildLiveMessages } from '../../../src/features/runs/components/ChatStream.tsx';
import { StableMarkdown } from '../../../src/features/runs/components/StableMarkdown.tsx';
import { AssistantTextStreamBuffer, buildTimelineSegments } from '../../../src/features/runs/timeline-segments.ts';
import { describeComposerSendError, describeLiveRunError } from '../../../src/features/runs/run-error-view-model.ts';
import { deriveRunLoopSummary } from '../../../src/features/runs/run-view-model.ts';
import { readProjectFile } from '../helpers/project.ts';

const verifyMarkdownGfmRenderingSmoke = () => {
  const markdown = [
    '| Tool | Status |',
    '| --- | --- |',
    '| `shell.exec` | **Denied** |',
    '| `workspace.read` | Available |',
    '',
    '~~obsolete~~',
  ].join('\n');
  const html = renderToStaticMarkup(createElement(StableMarkdown, { text: markdown }));
  assert.match(html, /<table/);
  assert.match(html, /<th[^>]*>Tool<\/th>/);
  assert.match(html, /<code[^>]*>shell\.exec<\/code>/);
  assert.match(html, /<strong[^>]*>Denied<\/strong>/);
  assert.match(html, /<del[^>]*>obsolete<\/del>/);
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
  assert.equal(summary.label, 'Tool failed');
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
      id: 'event_text_delta_2',
      runId: 'run_timeline_smoke',
      sequence: 5,
      type: 'message.delta',
      timestamp: '2026-01-01T00:00:00.004Z',
      payload: { assistantMessageEvent: { type: 'text_delta', delta: 'I found the import.' } },
    },
    {
      kind: 'run_event',
      id: 'event_message_completed',
      runId: 'run_timeline_smoke',
      sequence: 6,
      type: 'message.completed',
      timestamp: '2026-01-01T00:00:00.005Z',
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
  const events = Array.from({ length: 1000 }, (_, index) => ({
    kind: 'run_event',
    id: `event_large_delta_${index + 1}`,
    runId: 'run_large_delta_smoke',
    sequence: index + 1,
    type: 'message.delta',
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, 0, index)).toISOString(),
    payload: { assistantMessageEvent: { type: 'text_delta', delta: index % 2 === 0 ? '中' : 'a' } },
  })) as unknown as RunViewState['events'];

  const timeline = buildTimelineSegments(events, [], false, true);
  const assistantSegments = timeline.filter((segment) => segment.type === 'assistant_text');
  assert.equal(assistantSegments.length, 1);
  assert.equal(assistantSegments[0]?.text.length, 1000);
  assert.doesNotMatch(assistantSegments[0]?.text ?? '', /undefined/);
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
  assert.ok(approval?.actions.includes('approve_once'));
  const diff = timeline.find((segment) => segment.type === 'diff_summary');
  assert.equal(diff?.changedFiles[0], 'src/app.ts +3 -1');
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

export const verifyRunComposerSmoke = async () => {
  verifyMarkdownGfmRenderingSmoke();
  verifyMessageDeltaStreamingSmoke();
  verifyThinkingStartDoesNotPreloadFullReasoningSmoke();
  verifyLegacyPartialDeltaStreamingSmoke();
  verifyToolFailureSmoke();
  verifyTimelineInterleavingSmoke();
  verifyLargeDeltaTimelineSmoke();
  verifyOutOfOrderDuplicateTimelineSmoke();
  verifyApprovalDiffArtifactTimelineSmoke();
  verifyEmbeddedToolCallMessagePartSmoke();
  verifyToolResultMessageUpdatesEmbeddedToolSmoke();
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

  const runConsole = await readProjectFile('src/features/runs/pages/RunConsolePage.tsx');
  const runViewModel = await readProjectFile('src/features/runs/run-view-model.ts');
  const composerRunRequest = await readProjectFile('src/features/runs/composer-run-request.ts');
  const chatStream = await readProjectFile('src/features/runs/components/ChatStream.tsx');
  const timelineSegments = await readProjectFile('src/features/runs/timeline-segments.ts');
  const runtimeConnection = await readProjectFile('src/shared/waggle/runtime-connection.ts');
  const runtimeStore = await readProjectFile('src/shared/waggle/runtime-store.ts');
  assert.match(runConsole, /pendingConfirmations/);
  assert.match(runConsole, /streamRun/);
  assert.match(runConsole, /reduceRunViewState/);
  assert.match(runConsole, /decidePendingAction/);
  assert.match(runConsole, /deriveRunLoopSummary/);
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
  assert.match(runConsole, /handleComposerAction/);
  assert.match(runConsole, /runIsActive/);
  assert.match(runConsole, /liveTimelineEvents/);
  assert.match(runConsole, /appendLiveTimelineEvent/);
  assert.match(runConsole, /displayEvents/);
  assert.match(runConsole, /events=\{displayEvents\}/);
  assert.match(runConsole, /optimisticMessages/);
  assert.match(runConsole, /stableSessionMessages/);
  assert.match(runConsole, /liveRunHasEvents/);
  assert.match(runConsole, /liveRunHasEvents && \(!message\.runId \|\| message\.runId === runId\)/);
  assert.match(runConsole, /!hasTerminalRunEvent && message\.runId === runId/);
  assert.match(runConsole, /optimisticUserMessage/);
  assert.doesNotMatch(runConsole, /void loadSessionMessages\(\);\n\s*\/\/ No URL change needed/);
  assert.doesNotMatch(runConsole, /role: 'assistant', content: '', runId: nextRunId\.runId, pending: true/);
  assert.match(runConsole, /scheduleLiveRunStateFlush/);
  assert.match(runConsole, /requestAnimationFrame/);
  assert.match(runConsole, /streamRun\(runId, \{ afterSequence: 0/);
  assert.match(runConsole, /hasTerminalRunEvent/);
  assert.match(runtimeConnection, /events:stream/);
  assert.match(runtimeConnection, /events\/stream/);
  assert.match(runtimeConnection, /fromSequence/);
  assert.match(runtimeConnection, /streamRunEventsFromSse/);
  assert.match(runtimeConnection, /replayRunEvents/);
  assert.match(runtimeConnection, /text\/event-stream/);
  assert.doesNotMatch(runtimeConnection, /streamRunRobust/);
  assert.match(runConsole, /firstNonEmpty\(localRunId, routeRunId/);
  assert.match(runConsole, /pollMissingEvents/);
  assert.match(runConsole, /recoverLatestRun/);
  assert.match(runConsole, /client\.sdk\.runs\.events\(runId, \{ afterSequence: state\.lastSequence/);
  assert.match(runtimeStore, /void get\(\)\.refreshProjectSessions\(projectId\)\.then/);
  assert.doesNotMatch(runtimeStore, /runtimeClient\.sdk\.runs\.execute\(createdRunId\)[\s\S]{0,300}await get\(\)\.refreshProjectSessions\(projectId\);/);
  assert.doesNotMatch(runConsole, /watchRun/);
  assert.match(runConsole, /canApproveConfirmation/);
  assert.match(runConsole, /relatedChange\?\.diff/);
  assert.match(runConsole, /streaming=\{runIsActive \|\| creatingRun\}/);
  assert.match(runConsole, /setActiveInspectorTab\('changes'\)/);
  assert.doesNotMatch(runConsole, /setActiveSidebarTab/);
  assert.match(runConsole, /Choose or connect a model/);
  assert.match(runConsole, /createComposerRunOptions/);
  assert.match(runConsole, /describeComposerSendError\(error, 'follow-up'\)/);
  assert.match(runConsole, /describeLiveRunError\(error\)/);
  assert.match(runConsole, /RunErrorNoticePanel/);
  assert.match(runConsole, /resolveComposerModel/);
  assert.match(composerRunRequest, /resolveComposerModel/);
  assert.match(composerRunRequest, /createComposerRunOptions/);
  assert.match(composerRunRequest, /credentialEnvKey/);
  assert.match(composerRunRequest, /credentialSource/);
  assert.match(composerRunRequest, /credentialRef/);
  assert.doesNotMatch(runConsole, /Connect to a live Waggle Control Plane before sending/);
  assert.match(runConsole, /sendFollowUpOnEnter/);
  assert.match(runConsole, /disabled=\{creatingRun\}/);
  assert.match(runConsole, /routeSessionUnavailable/);
  assert.match(runConsole, /This session is archived or unavailable/);
  assert.match(runConsole, /disabled=\{routeSessionUnavailable \|\| \(!runIsActive && !canSubmitFollowUp\)\}/);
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
  assert.match(emptyWorkbench, /Waggle Agent Workbench/);
  assert.match(emptyWorkbench, /ComposerSelectors/);
  assert.match(emptyWorkbench, /createComposerRunOptions/);
  assert.match(emptyWorkbench, /describeComposerSendError\(nextError, 'new-task'\)/);
  assert.match(emptyWorkbench, /RunErrorNoticePanel/);
  assert.match(emptyWorkbench, /resolveComposerModel/);
  assert.match(emptyWorkbench, /routeSessionId/);
  assert.match(emptyWorkbench, /optimisticUserMessage: text/);
  assert.match(emptyWorkbench, /type: 'session'/);
  assert.match(emptyWorkbench, /Connect Control Plane/);
  assert.match(emptyWorkbench, /Draft a task\. Connect to send it/);
  assert.doesNotMatch(emptyWorkbench, /Connect to a live Waggle Control Plane before sending/);
  assert.match(emptyWorkbench, /sendOnEnter/);
  assert.match(emptyWorkbench, /disabled=\{creatingRun\}/);
  assert.match(emptyWorkbench, /disabled=\{!canSubmit\}/);
  assert.doesNotMatch(emptyWorkbench, /disabled=\{server\.mode === 'fixture' \|\| creatingRun/);
  assert.doesNotMatch(emptyWorkbench, /disabled=\{server\.mode === 'fixture'[\s\S]*modelNeedsConnection\}/);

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

  const liveServerError = describeLiveRunError(new Error('Waggle API request failed: 500 Internal Server Error'));
  assert.equal(liveServerError.title, 'Control Plane request failed: 500 Internal Server Error');
  assert.equal(liveServerError.reason, 'Run updates failed on the Control Plane.');
  assert.equal(liveServerError.rawError, 'Waggle API request failed: 500 Internal Server Error');
  assert.equal(liveServerError.userImpact, 'Live task updates are unavailable.');

  const runErrorNoticePanel = await readProjectFile('src/features/runs/components/RunErrorNoticePanel.tsx');
  assert.match(runErrorNoticePanel, /normalized\.rawError/);
  assert.match(runErrorNoticePanel, /Impact:/);
  assert.doesNotMatch(runErrorNoticePanel, /<details/);
};
