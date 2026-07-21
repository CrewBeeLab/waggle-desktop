import assert from 'node:assert/strict';
import type { DesktopNotificationRequest, DesktopNotificationResult, WaggleDesktopAPI } from '../../../src/electron/shared/desktop-api.ts';
import { dispatchTaskNotification, runIdFromTaskNotification, taskNotificationId, taskNotificationRoute } from '../../../src/features/notifications/task-notifications.ts';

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
};
