import assert from 'node:assert/strict';
import type { RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { buildActivities, buildLiveMessages } from '../../../src/features/runs/components/ChatStream.tsx';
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

export const verifyRunComposerSmoke = async () => {
  verifyMessageDeltaStreamingSmoke();
  verifyToolFailureSmoke();

  const runConsole = await readProjectFile('src/features/runs/pages/RunConsolePage.tsx');
  const runViewModel = await readProjectFile('src/features/runs/run-view-model.ts');
  const composerRunRequest = await readProjectFile('src/features/runs/composer-run-request.ts');
  const chatStream = await readProjectFile('src/features/runs/components/ChatStream.tsx');
  assert.match(runConsole, /pendingConfirmations/);
  assert.match(runConsole, /decidePendingAction/);
  assert.match(runConsole, /deriveRunLoopSummary/);
  assert.match(runViewModel, /deriveRunLoopSummary/);
  assert.match(runViewModel, /Waiting for your approval/);
  assert.match(runViewModel, /confirmationToolName/);
  assert.match(chatStream, /assistantTextFromEvent/);
  assert.match(chatStream, /message_update/);
  assert.match(chatStream, /text_delta/);
  assert.match(chatStream, /toolFailureDetail/);
  assert.match(chatStream, /Activity · \{activities\.length\}/);
  assert.match(runConsole, /runLoopSummary\.label/);
  assert.match(runConsole, /Connect Control Plane/);
  assert.match(runConsole, /ComposerSelectors/);
  assert.match(runConsole, /handleComposerAction/);
  assert.match(runConsole, /runIsActive/);
  assert.match(runConsole, /optimisticMessages/);
  assert.match(runConsole, /streaming=\{runIsActive \|\| creatingRun\}/);
  assert.match(runConsole, /setActiveInspectorTab\('diff'\)/);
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
