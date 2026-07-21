import type { DesktopNotificationResult, WaggleDesktopAPI } from '@/electron/shared/desktop-api';
import { useUIStore, type TaskAttentionKind } from '@/app/state/ui-store';
import { formatAttentionTargetAccessError, validateAttentionTargetAccess } from '@/features/notifications/attention-target-access';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export type TaskNotificationKind = TaskAttentionKind | 'approval';
export type TaskNotificationMode = 'off' | 'background' | 'always';
export interface TaskNotificationPreferences {
  mode: TaskNotificationMode;
  showNames: boolean;
}

export interface TaskNotificationEvent {
  id: string;
  kind: TaskNotificationKind;
  sessionTitle: string;
}

interface NotificationStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface DispatchTaskNotificationOptions {
  mode: TaskNotificationMode;
  showTaskNames: boolean;
  api?: WaggleDesktopAPI['notification'];
  storage?: NotificationStorage;
}

const sentNotificationStorageKey = 'waggle.desktop.taskNotificationSent';
const notificationPreferenceStorageKey = 'waggle.desktop.taskNotifications';
const maxSentNotificationIds = 100;
const inFlightNotificationIds = new Set<string>();
const notificationKinds: TaskNotificationKind[] = ['approval', 'completed', 'failed', 'stopped', 'timed_out'];

export const readTaskNotificationPreferences = (storage?: NotificationStorage): TaskNotificationPreferences => {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return { mode: 'background', showNames: false };
  try {
    const parsed = JSON.parse(target.getItem(notificationPreferenceStorageKey) ?? '{}') as Record<string, unknown>;
    const mode = parsed.mode === 'off' || parsed.mode === 'always' || parsed.mode === 'background' ? parsed.mode : 'background';
    return { mode, showNames: parsed.showNames === true };
  } catch {
    return { mode: 'background', showNames: false };
  }
};

export const persistTaskNotificationPreferences = (preferences: TaskNotificationPreferences, storage?: NotificationStorage) => {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  try {
    target.setItem(notificationPreferenceStorageKey, JSON.stringify(preferences));
  } catch {
    // Preferences contain no task content and remain best effort.
  }
};

const safeTaskName = (value: string) => value
  .replace(/[\u0000-\u001f\u007f]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 80);

const genericNotificationBody = (kind: TaskNotificationKind) => ({
  approval: 'A background task needs your approval.',
  completed: 'A background task completed.',
  failed: 'A background task failed.',
  stopped: 'A background task stopped.',
  timed_out: 'A background task timed out.',
})[kind];

const namedNotificationBody = (kind: TaskNotificationKind, sessionTitle: string) => {
  const name = safeTaskName(sessionTitle);
  if (!name) return genericNotificationBody(kind);
  return ({
    approval: `${name} needs your approval.`,
    completed: `${name} completed.`,
    failed: `${name} failed.`,
    stopped: `${name} stopped.`,
    timed_out: `${name} timed out.`,
  })[kind];
};

const readSentNotificationIds = (storage: NotificationStorage): string[] => {
  try {
    const parsed = JSON.parse(storage.getItem(sentNotificationStorageKey) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string').slice(0, maxSentNotificationIds) : [];
  } catch {
    return [];
  }
};

const persistSentNotificationId = (storage: NotificationStorage, id: string) => {
  const ids = [id, ...readSentNotificationIds(storage).filter((item) => item !== id)].slice(0, maxSentNotificationIds);
  storage.setItem(sentNotificationStorageKey, JSON.stringify(ids));
};

export const taskNotificationId = (runId: string, kind: TaskNotificationKind) => `${runId}:${kind}`;

export const runIdFromTaskNotification = (notificationId: string): string | undefined => {
  const kind = notificationKinds.find((candidate) => notificationId.endsWith(`:${candidate}`));
  if (!kind) return undefined;
  const runId = notificationId.slice(0, -(kind.length + 1));
  return runId || undefined;
};

export const taskNotificationRoute = (projectId: string, sessionId: string, runId: string) => (
  `#/workbench/${encodeURIComponent(projectId)}/session/${encodeURIComponent(sessionId)}?runId=${encodeURIComponent(runId)}`
);

const showTaskNotificationActivationNotice = (message: string) => {
  const ui = useUIStore.getState();
  ui.setPendingActionsOpen(true);
  ui.setTaskAttentionNotice(message);
};

export const activateTaskNotification = async (notificationId: string) => {
  const runId = runIdFromTaskNotification(notificationId);
  if (!runId) return false;
  const runtime = useWaggleRuntimeStore.getState();
  const session = runtime.sessions.find((item) => item.runId === runId);
  const ui = useUIStore.getState();
  const attention = ui.taskAttentionItems.find((item) => item.id === notificationId);
  const projectId = session?.projectId ?? attention?.projectId;
  const sessionId = session?.id ?? attention?.sessionId;
  if (!projectId || !sessionId) {
    showTaskNotificationActivationNotice('This task update is no longer available on this device. Task activity has been refreshed.');
    return false;
  }
  if (runtime.server.mode !== 'live' || runtime.server.status !== 'connected') {
    showTaskNotificationActivationNotice('Reconnect to the Control Plane before opening this notification. A saved notification is not an access grant.');
    return false;
  }
  try {
    const accessible = await validateAttentionTargetAccess(runtime.client.sdk, projectId);
    if (!accessible) {
      if (attention) ui.dismissTaskAttention(notificationId);
      showTaskNotificationActivationNotice('This task is no longer available. Its Project may have been archived or your access may have changed.');
      void runtime.refreshProjects();
      return false;
    }
  } catch (error) {
    showTaskNotificationActivationNotice(formatAttentionTargetAccessError(error));
    return false;
  }
  if (ui.taskAttentionItems.some((item) => item.id === notificationId)) ui.dismissTaskAttention(notificationId);
  ui.setSelectedObject({ type: 'run', projectId, sessionId, runId });
  window.location.hash = taskNotificationRoute(projectId, sessionId, runId);
  return true;
};

export const dispatchBackgroundTaskNotification = (
  update: { runId: string; status: string },
  sessionTitle: string,
  terminalKind?: TaskAttentionKind,
) => {
  const status = update.status.toLowerCase();
  const kind: TaskNotificationKind | undefined = status.includes('approval') || status.includes('confirmation')
    ? 'approval'
    : terminalKind;
  if (!kind) return;
  const preferences = readTaskNotificationPreferences();
  void dispatchTaskNotification({
    id: taskNotificationId(update.runId, kind),
    kind,
    sessionTitle,
  }, {
    mode: preferences.mode,
    showTaskNames: preferences.showNames,
  });
};

export async function dispatchTaskNotification(
  event: TaskNotificationEvent,
  options: DispatchTaskNotificationOptions,
): Promise<DesktopNotificationResult['status'] | 'disabled' | 'duplicate' | 'unavailable' | 'failed'> {
  if (options.mode === 'off') return 'disabled';
  const api = options.api ?? (typeof window !== 'undefined' ? window.waggleDesktop?.notification : undefined);
  const storage = options.storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!api || !storage) return 'unavailable';
  if (inFlightNotificationIds.has(event.id) || readSentNotificationIds(storage).includes(event.id)) return 'duplicate';

  inFlightNotificationIds.add(event.id);
  try {
    const result = await api.show({
      id: event.id,
      title: 'Waggle',
      body: options.showTaskNames ? namedNotificationBody(event.kind, event.sessionTitle) : genericNotificationBody(event.kind),
      suppressWhenFocused: options.mode === 'background',
    });
    persistSentNotificationId(storage, event.id);
    return result.status;
  } catch {
    return 'failed';
  } finally {
    inFlightNotificationIds.delete(event.id);
  }
}
