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

const eventStreamUrl = (apiBaseUrl: string, runId: string, afterSequence: number, variant: 'colon' | 'slash') => {
  const path = variant === 'colon' ? 'events:stream' : 'events/stream';
  const params = new URLSearchParams({
    fromSequence: String(afterSequence),
    eventName: 'typed',
    includeDeveloperEvents: 'true',
  });
  return `${apiBaseUrl.replace(/\/$/, '')}/waggle/v1/runs/${encodeURIComponent(runId)}/${path}?${params.toString()}`;
};

const eventsReplayUrl = (apiBaseUrl: string, runId: string, afterSequence: number) => {
  const params = new URLSearchParams({
    fromSequence: String(afterSequence),
    includeDeveloperEvents: 'true',
    limit: '500',
  });
  return `${apiBaseUrl.replace(/\/$/, '')}/waggle/v1/runs/${encodeURIComponent(runId)}/events?${params.toString()}`;
};

const authHeaders = (authToken: string, accept: string) => {
  const headers = new Headers();
  headers.set('accept', accept);
  if (authToken.trim()) headers.set('authorization', `Bearer ${authToken.trim()}`);
  return headers;
};

async function* streamRunEventsFromSse(
  apiBaseUrl: string,
  authToken: string,
  runId: string,
  afterSequence: number,
  signal?: AbortSignal,
): AsyncIterable<ClientRunEvent> {
  let response: Response | undefined;
  for (const variant of ['colon', 'slash'] as const) {
    response = await fetch(eventStreamUrl(apiBaseUrl, runId, afterSequence, variant), {
      headers: authHeaders(authToken, 'text/event-stream'),
      signal,
    });
    if (response.ok) break;
    if (response.status !== 404 && response.status !== 405) {
      throw new Error(`Run event stream failed: ${response.status} ${await response.text().catch(() => '')}`);
    }
  }

  if (!response?.ok || !response.body) {
    throw new Error(`Run event stream is unavailable for ${runId}.`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const takeEvents = function* (chunk: string) {
    buffer += chunk;
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() ?? '';
    for (const part of parts) {
      const data = part
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n')
        .trim();
      if (!data) continue;
      yield data;
    }
  };

  while (!signal?.aborted) {
    const { done, value } = await reader.read();
    if (done) break;
    for (const data of takeEvents(decoder.decode(value, { stream: true }))) {
      yield toClientRunEvent(JSON.parse(data));
    }
  }

  for (const data of takeEvents(decoder.decode())) {
    yield toClientRunEvent(JSON.parse(data));
  }
}

const eventSequence = (event: ClientRunEvent) => event.kind === 'run_event' ? event.sequence : undefined;
const isTerminalEvent = (event: ClientRunEvent) => event.kind === 'run_event' && ['run.succeeded', 'run.completed', 'run.failed', 'run.cancelled', 'run.expired'].includes(event.type);

async function* replayRunEvents(
  apiBaseUrl: string,
  authToken: string,
  runId: string,
  afterSequence: number,
  signal?: AbortSignal,
): AsyncIterable<ClientRunEvent> {
  const response = await fetch(eventsReplayUrl(apiBaseUrl, runId, afterSequence), {
    headers: authHeaders(authToken, 'application/json'),
    signal,
  });
  if (!response.ok) throw new Error(`Run event replay failed: ${response.status} ${await response.text().catch(() => '')}`);
  const payload = await response.json();
  const record = isRecord(payload) ? payload : undefined;
  const events = Array.isArray(record?.events) ? record.events : Array.isArray(payload) ? payload : [];
  for (const event of events) {
    yield toClientRunEvent(event);
  }
}

async function* streamRunViaSdk(
  client: WaggleInteractiveClient,
  apiBaseUrl: string,
  authToken: string,
  runId: string,
  options?: { readonly afterSequence?: number; readonly signal?: AbortSignal },
): AsyncIterable<ClientRunEvent> {
  let lastSequence = options?.afterSequence ?? 0;
  let sawTerminal = false;
  try {
    for await (const event of streamRunEventsFromSse(apiBaseUrl, authToken, runId, lastSequence, options?.signal)) {
      const sequence = eventSequence(event);
      if (sequence !== undefined) lastSequence = Math.max(lastSequence, sequence);
      sawTerminal = sawTerminal || isTerminalEvent(event);
      yield event;
    }
  } catch (error) {
    if (options?.signal?.aborted === true) return;
    console.debug('Waggle run event stream stopped.', error);
  }

  while (!options?.signal?.aborted && !sawTerminal) {
    try {
      let received = 0;
      for await (const event of replayRunEvents(apiBaseUrl, authToken, runId, lastSequence, options?.signal)) {
        const sequence = eventSequence(event);
        if (sequence !== undefined && sequence <= lastSequence) continue;
        if (sequence !== undefined) lastSequence = sequence;
        sawTerminal = sawTerminal || isTerminalEvent(event);
        received += 1;
        yield event;
      }
      if (sawTerminal) break;
      await new Promise((resolve) => window.setTimeout(resolve, received > 0 ? 50 : 750));
    } catch (error) {
      if (options?.signal?.aborted === true) return;
      yield { kind: 'unknown', raw: error };
      await new Promise((resolve) => window.setTimeout(resolve, 1000));
    }
  }

  void client;
}

export const createRuntimeClient = (apiBaseUrl: string, authToken = defaultAuthToken): WaggleInteractiveClient => {
  const client = createWaggleInteractiveClient({
    apiBaseUrl,
    auth: authToken ? { type: 'bearer', token: authToken } : { type: 'none' },
    stream: { preferred: 'sse', pollingIntervalMs: 750 },
  });

  return {
    ...client,
    streamRun: (runId, options) => streamRunViaSdk(client, apiBaseUrl, authToken, runId, options),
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
