import assert from 'node:assert/strict';
import type { RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { buildActivities, buildLiveMessages } from '../../../src/features/runs/components/ChatStream.tsx';
import { AssistantTextStreamBuffer, buildTimelineSegments } from '../../../src/features/runs/timeline-segments.ts';
import { describeComposerSendError, describeLiveRunError } from '../../../src/features/runs/run-error-view-model.ts';
import { deriveRunLoopSummary } from '../../../src/features/runs/run-view-model.ts';
import { readProjectFile } from '../helpers/project.ts';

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
  assert.doesNotMatch(assistantMessage?.content ?? '', /private reasoning/);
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
  verifyMessageDeltaStreamingSmoke();
  verifyLegacyPartialDeltaStreamingSmoke();
  verifyToolFailureSmoke();
  verifyTimelineInterleavingSmoke();
  verifyHistoricalMessagesDoNotHideNewRunSmoke();
  verifyStreamBufferSmoke();
  verifyUserMessageCompletedIsNotAssistantSmoke();

  const runConsole = await readProjectFile('src/features/runs/pages/RunConsolePage.tsx');
  const runViewModel = await readProjectFile('src/features/runs/run-view-model.ts');
  const composerRunRequest = await readProjectFile('src/features/runs/composer-run-request.ts');
  const chatStream = await readProjectFile('src/features/runs/components/ChatStream.tsx');
  const timelineSegments = await readProjectFile('src/features/runs/timeline-segments.ts');
  assert.match(runConsole, /pendingConfirmations/);
  assert.match(runConsole, /streamRun/);
  assert.match(runConsole, /reduceRunViewState/);
  assert.match(runConsole, /decidePendingAction/);
  assert.match(runConsole, /deriveRunLoopSummary/);
  assert.match(runViewModel, /deriveRunLoopSummary/);
  assert.match(runViewModel, /Waiting for your approval/);
  assert.match(runViewModel, /confirmationToolName/);
  assert.match(chatStream, /assistantTextFromEvent/);
  assert.match(chatStream, /MarkdownText/);
  assert.match(chatStream, /renderInlineMarkdown/);
  assert.match(chatStream, /<pre/);
  assert.match(timelineSegments, /withLegacyMessagePartIds/);
  assert.match(timelineSegments, /text_delta/);
  assert.match(chatStream, /toolFailureDetail/);
  assert.match(chatStream, /ConversationTimeline/);
  assert.match(chatStream, /ToolCallSegmentView/);
  assert.match(chatStream, /requestAnimationFrame/);
  assert.match(chatStream, /visibleText \?\? ''/);
  assert.match(chatStream, /canApproveConfirmation/);
  assert.match(chatStream, /approveDisabledReason/);
  assert.match(timelineSegments, /AssistantTextStreamBuffer/);
  assert.match(timelineSegments, /buildTimelineSegments/);
  assert.match(timelineSegments, /OrderedRunEventQueue/);
  assert.match(timelineSegments, /reduceTimelineEvent/);
  assert.match(timelineSegments, /buildToolSegmentView/);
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
  assert.match(runConsole, /optimisticMessages/);
  assert.match(runConsole, /scheduleLiveRunStateFlush/);
  assert.match(runConsole, /requestAnimationFrame/);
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
