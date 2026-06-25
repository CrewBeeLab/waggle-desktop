import { createWaggleInteractiveClient, type ClientRunEvent, type WaggleInteractiveClient } from '@crewbeelab/waggle-sdk/interactive';
import type { JsonObject } from '@crewbeelab/waggle-sdk/contracts';
import { demoServer } from '@/shared/fixtures/demo-workspace';
import type { RuntimeServer } from '@/shared/waggle/runtime-models';

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

const getDesktopApi = () => {
  if (typeof window === 'undefined') return undefined;
  return window.waggleDesktop;
};

const hasDesktopRuntime = () => getDesktopApi() !== undefined;

export const controlPlaneUrlStorageKey = 'waggle.desktop.controlPlaneUrl';
export const defaultApiBaseUrl = hasDesktopRuntime() ? demoServer.url : env.VITE_WAGGLE_CONTROL_PLANE_URL || demoServer.url;
export const defaultAuthToken = env.VITE_WAGGLE_AUTH_TOKEN || '';
export const forceFixtureMode = env.VITE_WAGGLE_FIXTURE_MODE === '1';

const desktopDefaultProfileId = 'waggle-desktop-default';

export const normalizeControlPlaneUrl = (url: string) => url.trim().replace(/\/$/, '');

export const formatControlPlaneConnectionError = (error: unknown, apiBaseUrl: string) => {
  const baseMessage = error instanceof Error ? error.message : 'Unable to reach Waggle Control Plane.';
  const healthUrl = `${apiBaseUrl}/waggle/v1/health`;
  return `${baseMessage} Target: ${apiBaseUrl}. Waggle Control Plane default port is 8787; verify the server is running and health check passes at ${healthUrl}.`;
};

export const readStoredControlPlaneUrl = () => {
  try {
    if (hasDesktopRuntime()) return defaultApiBaseUrl;
    return globalThis.localStorage?.getItem(controlPlaneUrlStorageKey) || defaultApiBaseUrl;
  } catch {
    return defaultApiBaseUrl;
  }
};

const persistControlPlaneUrl = (url: string) => {
  try {
    globalThis.localStorage?.setItem(controlPlaneUrlStorageKey, url);
  } catch {
    // Ignore storage failures; the in-memory client still uses the requested URL.
  }
};

export const persistControlPlaneConnection = async (apiBaseUrl: string, authToken: string | undefined, activeDesktopProfileId?: string) => {
  const desktop = getDesktopApi();

  if (!desktop) {
    persistControlPlaneUrl(apiBaseUrl);
    return activeDesktopProfileId;
  }

  const existingActive = await desktop.serverProfiles.getActive().catch(() => undefined);
  const profile = await desktop.serverProfiles.save({
    id: existingActive?.id ?? activeDesktopProfileId ?? desktopDefaultProfileId,
    label: existingActive?.label ?? 'Default Control Plane',
    baseUrl: apiBaseUrl,
  });
  await desktop.serverProfiles.setActive(profile.id);

  if (authToken !== undefined) {
    if (authToken.trim()) {
      await desktop.secureToken.set(profile.id, authToken.trim());
    } else {
      await desktop.secureToken.clear(profile.id);
    }
  }

  return profile.id;
};

export const readDesktopControlPlaneConnection = async () => {
  const desktop = getDesktopApi();
  if (!desktop) return undefined;

  const profile = await desktop.serverProfiles.getActive().catch(() => undefined);
  if (!profile) return undefined;

  const token = await desktop.secureToken.get(profile.id).catch(() => undefined);
  return {
    apiBaseUrl: normalizeControlPlaneUrl(profile.baseUrl),
    authToken: token ?? '',
    profileId: profile.id,
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const stringField = (record: Record<string, unknown>, key: string) => typeof record[key] === 'string' ? record[key] : undefined;
const numberField = (record: Record<string, unknown>, key: string) => typeof record[key] === 'number' ? record[key] : undefined;
const isJsonObject = (value: unknown): value is JsonObject => isRecord(value);

const isTerminalEventType = (type: string) => type === 'run.succeeded' || type === 'run.failed' || type === 'run.cancelled' || type === 'run.expired';
const isTerminalStatus = (status: string | undefined) => status === 'succeeded' || status === 'completed' || status === 'failed' || status === 'cancelled' || status === 'expired';

const toClientRunEvent = (raw: unknown): ClientRunEvent => {
  if (!isRecord(raw)) return { kind: 'unknown', raw };
  const id = stringField(raw, 'id') ?? stringField(raw, 'eventId');
  const runId = stringField(raw, 'runId');
  const sequence = numberField(raw, 'sequence');
  const type = stringField(raw, 'type');
  const payload = raw.payload;
  if (!id || !runId || sequence === undefined || !type || !isJsonObject(payload)) {
    return { kind: 'unknown', raw };
  }
  const timestamp = stringField(raw, 'timestamp');
  return { kind: 'run_event', id, runId, sequence, type, payload, raw, ...(timestamp ? { timestamp } : {}) };
};

const parseSseFrame = (frame: string): ClientRunEvent | undefined => {
  const lines = frame.split('\n');
  if (lines.some((line) => line.trim() === 'event: run.heartbeat')) return undefined;
  const data = lines
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice('data:'.length).replace(/^ /, ''))
    .join('\n');
  if (!data.trim()) return undefined;
  try {
    return toClientRunEvent(JSON.parse(data));
  } catch {
    return { kind: 'unknown', raw: data };
  }
};

async function* pollRunEvents(client: WaggleInteractiveClient, runId: string, afterSequence = 0, signal?: AbortSignal): AsyncIterable<ClientRunEvent> {
  let cursor = afterSequence;
  let terminal = false;

  while (!terminal && signal?.aborted !== true) {
    let emitted = false;
    for await (const parsed of client.sdk.runs.events(runId, { afterSequence: cursor, includeUnknown: true })) {
      const event = 'raw' in parsed ? toClientRunEvent(parsed.raw) : toClientRunEvent(parsed);
      if (event.kind === 'run_event') {
        cursor = Math.max(cursor, event.sequence);
        terminal = terminal || isTerminalEventType(event.type);
      }
      emitted = true;
      yield event;
    }
    if (terminal) break;

    const run = await client.sdk.runs.get(runId).catch(() => undefined);
    const status = isRecord(run) ? stringField(run, 'status') : undefined;
    if (isTerminalStatus(status) && !emitted) break;
    await new Promise((resolve) => globalThis.setTimeout(resolve, 750));
  }
}

async function* streamRunRobust(
  client: WaggleInteractiveClient,
  apiBaseUrl: string,
  authToken: string,
  runId: string,
  options?: { readonly afterSequence?: number; readonly signal?: AbortSignal },
): AsyncIterable<ClientRunEvent> {
  let cursor = options?.afterSequence ?? 0;
  let terminal = false;

  try {
    const headers = new Headers();
    headers.set('accept', 'text/event-stream');
    if (authToken.trim()) headers.set('authorization', `Bearer ${authToken.trim()}`);

    const response = await fetch(`${apiBaseUrl.replace(/\/$/, '')}${client.sdk.runs.eventStreamPath(runId, { fromSequence: cursor, eventName: 'typed' })}`, {
      method: 'GET',
      headers,
      signal: options?.signal,
    });
    if (!response.ok || !response.body) throw new Error(`Waggle SSE stream failed: ${response.status}`);

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (options?.signal?.aborted !== true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n').replace(/\r/g, '\n');

      let separatorIndex = buffer.indexOf('\n\n');
      while (separatorIndex >= 0) {
        const frame = buffer.slice(0, separatorIndex);
        buffer = buffer.slice(separatorIndex + 2);
        const event = parseSseFrame(frame);
        if (event) {
          if (event.kind === 'run_event') {
            cursor = Math.max(cursor, event.sequence);
            terminal = terminal || isTerminalEventType(event.type);
          }
          yield event;
        }
        separatorIndex = buffer.indexOf('\n\n');
      }
    }

    buffer += decoder.decode().replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (buffer.trim()) {
      const event = parseSseFrame(buffer);
      if (event) yield event;
    }
  } catch (error) {
    if (options?.signal?.aborted === true) return;
    console.debug('Waggle SSE stream fell back to polling.', error);
  }

  if (!terminal && options?.signal?.aborted !== true) {
    yield* pollRunEvents(client, runId, cursor, options?.signal);
  }
}

export const createRuntimeClient = (apiBaseUrl: string, authToken = defaultAuthToken): WaggleInteractiveClient => {
  const client = createWaggleInteractiveClient({
    apiBaseUrl,
    auth: authToken ? { type: 'bearer', token: authToken } : { type: 'none' },
    stream: { preferred: 'sse', pollingIntervalMs: 750 },
  });

  return {
    ...client,
    streamRun: (runId, options) => streamRunRobust(client, apiBaseUrl, authToken, runId, options),
  };
};

export const resetRuntimeConnectionState = (apiBaseUrl: string): RuntimeServer => ({
  url: apiBaseUrl,
  status: forceFixtureMode ? 'degraded' : 'idle',
  mode: forceFixtureMode ? 'fixture' : 'live',
  version: demoServer.version,
  protocolVersion: demoServer.protocolVersion,
  eventStream: 'sse',
});
