import type { TaskAttentionFeedResponse, TaskAttentionItem as FeedItem } from '@crewbeelab/waggle-sdk/contracts';
import type { TaskNotificationKind } from '@/features/notifications/task-notifications';
import { dispatchTaskNotification, readTaskNotificationPreferences, taskNotificationId } from '@/features/notifications/task-notifications';
import { useUIStore, type TaskAttentionKind } from '@/app/state/ui-store';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

interface CursorStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface AttentionClient {
  list(options?: { afterCursor?: string; limit?: number }): Promise<TaskAttentionFeedResponse>;
  pages(options?: { afterCursor?: string; limit?: number }): AsyncIterable<TaskAttentionFeedResponse>;
}

interface AttentionTargetClient {
  projects: {
    get(projectId: string): Promise<{ project: { status: string } }>;
  };
}

const attentionTargetErrorStatus = (error: unknown) => {
  const candidate = error as { status?: unknown; statusCode?: unknown; response?: { status?: unknown } };
  for (const value of [candidate?.status, candidate?.statusCode, candidate?.response?.status]) {
    if (typeof value === 'number' && Number.isInteger(value)) return value;
  }
  return undefined;
};

export const validateAttentionTargetAccess = async (client: AttentionTargetClient, projectId: string) => {
  try {
    const response = await client.projects.get(projectId);
    return response.project.status === 'active';
  } catch (error) {
    if ([403, 404, 410].includes(attentionTargetErrorStatus(error) ?? 0)) return false;
    throw error;
  }
};

export const formatAttentionTargetAccessError = (error: unknown) => {
  const status = attentionTargetErrorStatus(error);
  return status
    ? `Unable to verify this task with the Control Plane (${status}). Check the connection and try again.`
    : 'Unable to verify this task with the Control Plane. Check the connection and try again.';
};

interface AttentionSyncOptions {
  client: AttentionClient;
  serverUrl: string;
  storage: CursorStorage;
  onItem(item: FeedItem): void;
}

const cursorStorageKey = 'waggle.desktop.taskAttentionCursor';
const pageLimit = 100;

const readCursor = (storage: CursorStorage, serverUrl: string) => {
  try {
    const value = JSON.parse(storage.getItem(cursorStorageKey) ?? '{}') as Record<string, unknown>;
    return value.serverUrl === serverUrl && typeof value.cursor === 'string' ? value.cursor : undefined;
  } catch {
    return undefined;
  }
};

const persistCursor = (storage: CursorStorage, serverUrl: string, cursor?: string) => {
  if (!cursor) return;
  storage.setItem(cursorStorageKey, JSON.stringify({ serverUrl, cursor }));
};

const expiredCursor = (error: unknown) => {
  const candidate = error as { status?: unknown; code?: unknown; responseBody?: { error?: unknown; code?: unknown } };
  return candidate?.status === 410
    && [candidate.code, candidate.responseBody?.error, candidate.responseBody?.code].includes('attention_cursor_expired');
};

export const createAttentionFeedSync = ({ client, serverUrl, storage, onItem }: AttentionSyncOptions) => {
  let inFlight: Promise<'baseline' | 'synced' | 'rebaselined'> | undefined;

  const baseline = async (emitItems = false) => {
    let cursor: string | undefined;
    for await (const page of client.pages({ limit: pageLimit })) {
      if (emitItems) page.items.forEach(onItem);
      cursor = page.nextCursor ?? cursor;
      persistCursor(storage, serverUrl, cursor);
    }
    return cursor;
  };

  const run = async (): Promise<'baseline' | 'synced' | 'rebaselined'> => {
    const cursor = readCursor(storage, serverUrl);
    if (!cursor) {
      await baseline();
      return 'baseline';
    }
    try {
      for await (const page of client.pages({ afterCursor: cursor, limit: pageLimit })) {
        page.items.forEach(onItem);
        persistCursor(storage, serverUrl, page.nextCursor);
      }
      return 'synced';
    } catch (error) {
      if (!expiredCursor(error)) throw error;
      storage.removeItem(cursorStorageKey);
      await baseline(true);
      return 'rebaselined';
    }
  };

  return () => {
    if (!inFlight) inFlight = run().finally(() => { inFlight = undefined; });
    return inFlight;
  };
};

const taskKind = (item: FeedItem): TaskAttentionKind => ({
  approval_required: 'approval',
  completed: 'completed',
  failed: 'failed',
  cancelled: 'stopped',
  expired: 'timed_out',
} satisfies Record<FeedItem['kind'], TaskAttentionKind>)[item.kind];

const notificationKind = (kind: TaskAttentionKind): TaskNotificationKind => kind;

export const connectAttentionFeed = () => {
  const state = useWaggleRuntimeStore.getState();
  const client = state.client.sdk.attention;
  const serverUrl = state.server.url;
  const sync = createAttentionFeedSync({
    client,
    serverUrl,
    storage: window.localStorage,
    onItem: (item) => {
      const kind = taskKind(item);
      const id = taskNotificationId(item.runId, kind);
      const ui = useUIStore.getState();
      if (item.kind === 'approval_required' && !item.requiresAction) {
        if (ui.taskAttentionItems.some((entry) => entry.id === id)) ui.dismissTaskAttention(id);
        return;
      }
      if (kind !== 'approval' && ui.taskAttentionItems.some((entry) => entry.runId === item.runId && entry.kind === 'approval')) {
        ui.dismissTaskAttention(taskNotificationId(item.runId, 'approval'));
      }
      if (ui.taskAttentionItems.some((entry) => entry.id === id) || ui.taskAttentionReadIds.includes(id)) return;
      ui.recordTaskAttention({
        id,
        projectId: item.projectId,
        sessionId: item.sessionId,
        runId: item.runId,
        sessionTitle: 'Background task',
        kind,
        updatedAt: item.occurredAt,
      });
      const preferences = readTaskNotificationPreferences();
      void dispatchTaskNotification({ id, kind: notificationKind(kind), sessionTitle: 'Background task' }, {
        mode: preferences.mode,
        showTaskNames: false,
      });
    },
  });
  const refresh = () => { void sync().catch((error) => console.error('Task attention sync failed.', error)); };
  refresh();
  const interval = window.setInterval(refresh, 30_000);
  const onFocus = () => refresh();
  window.addEventListener('focus', onFocus);
  return () => {
    window.clearInterval(interval);
    window.removeEventListener('focus', onFocus);
  };
};
