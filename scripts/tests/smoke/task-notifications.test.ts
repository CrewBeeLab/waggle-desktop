import assert from 'node:assert/strict';
import type { ProjectResponse } from '@crewbeelab/waggle-sdk/contracts';
import { useUIStore } from '../../../src/app/state/ui-store.ts';
import type { DesktopNotificationRequest, DesktopNotificationResult, WaggleDesktopAPI } from '../../../src/electron/shared/desktop-api.ts';
import { activateTaskNotification, dispatchTaskNotification, runIdFromTaskNotification, taskNotificationId, taskNotificationRoute } from '../../../src/features/notifications/task-notifications.ts';
import { useWaggleRuntimeStore } from '../../../src/shared/waggle/runtime-store.ts';

class MemoryStorage {
  readonly values = new Map<string, string>();

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
}

const notificationApi = (
  show: (request: DesktopNotificationRequest) => Promise<DesktopNotificationResult>,
): WaggleDesktopAPI['notification'] => ({
  isSupported: async () => true,
  show,
  onActivate: () => () => undefined,
});

export const verifyTaskNotifications = async () => {
  const genericStorage = new MemoryStorage();
  const genericRequests: DesktopNotificationRequest[] = [];
  const event = { id: taskNotificationId('run:with:separator', 'completed'), kind: 'completed' as const, sessionTitle: 'Private customer migration' };
  const shown = await dispatchTaskNotification(event, {
    mode: 'always',
    showTaskNames: false,
    storage: genericStorage,
    api: notificationApi(async (request) => {
      genericRequests.push(request);
      return { status: 'shown' };
    }),
  });
  assert.equal(shown, 'shown');
  assert.deepEqual(genericRequests, [{
    id: 'run:with:separator:completed',
    title: 'Waggle',
    body: 'A background task completed.',
    suppressWhenFocused: false,
  }]);
  assert.equal(runIdFromTaskNotification(event.id), 'run:with:separator');
  assert.equal(taskNotificationRoute('project/one', 'session two', 'run?three'), '#/workbench/project%2Fone/session/session%20two?runId=run%3Fthree');
  assert.equal(await dispatchTaskNotification(event, {
    mode: 'always', showTaskNames: false, storage: genericStorage, api: notificationApi(async () => ({ status: 'shown' })),
  }), 'duplicate');

  const namedRequests: DesktopNotificationRequest[] = [];
  const suppressed = await dispatchTaskNotification({
    id: taskNotificationId('run-private', 'approval'),
    kind: 'approval',
    sessionTitle: '  Sensitive\n task\tname  ',
  }, {
    mode: 'background',
    showTaskNames: true,
    storage: new MemoryStorage(),
    api: notificationApi(async (request) => {
      namedRequests.push(request);
      return { status: 'suppressed_focused' };
    }),
  });
  assert.equal(suppressed, 'suppressed_focused');
  assert.equal(namedRequests[0]?.body, 'Sensitive task name needs your approval.');
  assert.equal(namedRequests[0]?.suppressWhenFocused, true);

  let disabledCalls = 0;
  assert.equal(await dispatchTaskNotification({ id: 'disabled:failed', kind: 'failed', sessionTitle: 'Hidden' }, {
    mode: 'off',
    showTaskNames: true,
    storage: new MemoryStorage(),
    api: notificationApi(async () => {
      disabledCalls += 1;
      return { status: 'shown' };
    }),
  }), 'disabled');
  assert.equal(disabledCalls, 0);

  const retryStorage = new MemoryStorage();
  let retryCalls = 0;
  const retryEvent = { id: 'run-retry:timed_out', kind: 'timed_out' as const, sessionTitle: 'Retryable dispatch' };
  const flakyApi = notificationApi(async () => {
    retryCalls += 1;
    if (retryCalls === 1) throw new Error('notification_service_unavailable');
    return { status: 'shown' };
  });
  assert.equal(await dispatchTaskNotification(retryEvent, { mode: 'always', showTaskNames: false, storage: retryStorage, api: flakyApi }), 'failed');
  assert.equal(await dispatchTaskNotification(retryEvent, { mode: 'always', showTaskNames: false, storage: retryStorage, api: flakyApi }), 'shown');
  assert.equal(retryCalls, 2);
  assert.equal(runIdFromTaskNotification('invalid'), undefined);

  const originalUi = useUIStore.getState();
  const originalRuntime = useWaggleRuntimeStore.getState();
  const originalWindow = globalThis.window;
  const location = { hash: '#/workbench/current' };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location } });
  const activationId = taskNotificationId('run-notification', 'completed');
  const attentionItem = {
    id: activationId,
    projectId: 'project-notification',
    sessionId: 'session-notification',
    runId: 'run-notification',
    sessionTitle: 'Background task',
    kind: 'completed' as const,
    updatedAt: '2026-07-22T00:00:00.000Z',
  };
  const activationProject = (status: 'active' | 'archived'): ProjectResponse => ({
    project: {
      projectId: attentionItem.projectId,
      displayName: 'Notification project',
      status,
      createdAt: attentionItem.updatedAt,
      updatedAt: attentionItem.updatedAt,
    },
  });
  const resetActivationState = (getProject: (projectId: string) => Promise<ProjectResponse>) => {
    useUIStore.setState({
      pendingActionsOpen: false,
      selectedObject: { type: 'none' },
      taskAttentionItems: [attentionItem],
      taskAttentionReadIds: [],
      taskAttentionNotice: undefined,
    });
    useWaggleRuntimeStore.setState({
      server: { ...originalRuntime.server, mode: 'live', status: 'connected' },
      sessions: [],
      client: {
        ...originalRuntime.client,
        sdk: {
          ...originalRuntime.client.sdk,
          projects: { ...originalRuntime.client.sdk.projects, get: getProject },
        },
      },
      refreshProjects: async () => undefined,
    });
  };
  try {
    let accessChecks = 0;
    resetActivationState(async () => { accessChecks += 1; return activationProject('active'); });
    assert.equal(await activateTaskNotification(activationId), true);
    assert.equal(accessChecks, 1);
    assert.equal(location.hash, '#/workbench/project-notification/session/session-notification?runId=run-notification');
    assert.deepEqual(useUIStore.getState().selectedObject, { type: 'run', projectId: 'project-notification', sessionId: 'session-notification', runId: 'run-notification' });
    assert.equal(useUIStore.getState().taskAttentionItems.length, 0);

    location.hash = '#/workbench/current';
    resetActivationState(async () => activationProject('archived'));
    assert.equal(await activateTaskNotification(activationId), false);
    assert.equal(location.hash, '#/workbench/current');
    assert.equal(useUIStore.getState().taskAttentionItems.length, 0);
    assert.equal(useUIStore.getState().pendingActionsOpen, true);
    assert.match(useUIStore.getState().taskAttentionNotice ?? '', /no longer available/);

    resetActivationState(async () => { throw Object.assign(new Error('authentication failed'), { status: 401 }); });
    assert.equal(await activateTaskNotification(activationId), false);
    assert.equal(useUIStore.getState().taskAttentionItems.length, 1);
    assert.match(useUIStore.getState().taskAttentionNotice ?? '', /\(401\)/);

    resetActivationState(async () => activationProject('active'));
    useWaggleRuntimeStore.setState({ server: { ...useWaggleRuntimeStore.getState().server, mode: 'offline', status: 'disconnected' } });
    assert.equal(await activateTaskNotification(activationId), false);
    assert.equal(useUIStore.getState().taskAttentionItems.length, 1);
    assert.match(useUIStore.getState().taskAttentionNotice ?? '', /not an access grant/);

    useUIStore.setState({ taskAttentionItems: [], pendingActionsOpen: false, taskAttentionNotice: undefined });
    useWaggleRuntimeStore.setState({ server: { ...useWaggleRuntimeStore.getState().server, mode: 'live', status: 'connected' } });
    assert.equal(await activateTaskNotification(activationId), false);
    assert.equal(useUIStore.getState().pendingActionsOpen, true);
    assert.match(useUIStore.getState().taskAttentionNotice ?? '', /no longer available on this device/);
  } finally {
    useUIStore.setState(originalUi, true);
    useWaggleRuntimeStore.setState(originalRuntime, true);
    if (originalWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else Object.defineProperty(globalThis, 'window', { configurable: true, value: originalWindow });
  }
};
