import { createWaggleInteractiveClient, type ClientRunEvent } from '@crewbeelab/waggle-sdk/interactive';
import type { JsonObject } from '@crewbeelab/waggle-sdk/contracts';
import { demoServer } from '@/shared/fixtures/demo-workspace';
import type { RuntimeEventPreference, RuntimeRunEventTransportStatus, RuntimeServer, WaggleDesktopRuntimeClient } from '@/shared/waggle/runtime-models';
import { RunEventReplayCoordinator, type RunEventReplayPriority } from '@/shared/waggle/run-event-replay-coordinator';

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

export const getDesktopApi = () => {
  if (typeof window === 'undefined') return undefined;
  return window.waggleDesktop;
};

const hasDesktopRuntime = () => getDesktopApi() !== undefined;

export const controlPlaneUrlStorageKey = 'waggle.desktop.controlPlaneUrl';
export const eventPreferenceStorageKey = 'waggle.desktop.eventPreference';
export const defaultApiBaseUrl = hasDesktopRuntime() ? demoServer.url : env.VITE_WAGGLE_CONTROL_PLANE_URL || demoServer.url;
export const defaultAuthToken = env.VITE_WAGGLE_AUTH_TOKEN || '';
export const forceFixtureMode = env.VITE_WAGGLE_FIXTURE_MODE === '1';

export const readEventPreference = (): RuntimeEventPreference => {
  try {
    return globalThis.localStorage?.getItem(eventPreferenceStorageKey) === 'polling' ? 'polling' : 'auto';
  } catch {
    return 'auto';
  }
};

export const persistEventPreference = (preference: RuntimeEventPreference) => {
  try {
    globalThis.localStorage?.setItem(eventPreferenceStorageKey, preference);
  } catch {
    // Non-sensitive preference persistence is best effort.
  }
};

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
    includeDeveloperEvents: 'false',
  });
  return `${apiBaseUrl.replace(/\/$/, '')}/waggle/v1/runs/${encodeURIComponent(runId)}/${path}?${params.toString()}`;
};

const eventsReplayUrl = (apiBaseUrl: string, runId: string, afterSequence: number) => {
  const params = new URLSearchParams({
    fromSequence: String(afterSequence),
    includeDeveloperEvents: 'false',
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

export const sseSilenceDeadlineMs = 5_000;
export const sseConnectDeadlineMs = 5_000;
export const runEventReplayDeadlineMs = 5_000;

const fetchWithDeadline = async (
  url: string,
  init: RequestInit,
  signal?: AbortSignal,
  timeoutMs = sseConnectDeadlineMs,
  timeoutDescription = 'SSE connection',
) => {
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) controller.abort(signal.reason);
  else signal?.addEventListener('abort', onAbort, { once: true });
  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) throw new Error(`${timeoutDescription} produced no response for ${timeoutMs}ms; reconciling through ordered replay.`);
    throw error;
  } finally {
    globalThis.clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
};

export const fetchSseWithDeadline = (url: string, init: RequestInit, signal?: AbortSignal, timeoutMs = sseConnectDeadlineMs) => (
  fetchWithDeadline(url, init, signal, timeoutMs, 'SSE connection')
);

export const readSseChunkWithDeadline = async (
  reader: Pick<ReadableStreamDefaultReader<Uint8Array>, 'read' | 'cancel'>,
  timeoutMs = sseSilenceDeadlineMs,
) => {
  const silenceError = new Error(`SSE produced no data for ${timeoutMs}ms; reconciling through ordered replay.`);
  let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
  try {
    return await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => {
        timer = globalThis.setTimeout(() => reject(silenceError), timeoutMs);
      }),
    ]);
  } catch (error) {
    if (error === silenceError) await reader.cancel(silenceError).catch(() => undefined);
    throw error;
  } finally {
    if (timer !== undefined) globalThis.clearTimeout(timer);
  }
};

async function* streamRunEventsFromSse(
  apiBaseUrl: string,
  authToken: string,
  runId: string,
  afterSequence: number,
  signal?: AbortSignal,
  onOpen?: () => void,
): AsyncIterable<ClientRunEvent> {
  let response: Response | undefined;
  for (const variant of ['colon', 'slash'] as const) {
    response = await fetchSseWithDeadline(eventStreamUrl(apiBaseUrl, runId, afterSequence, variant), {
      headers: authHeaders(authToken, 'text/event-stream'),
    }, signal);
    if (response.ok) break;
    if (response.status !== 404 && response.status !== 405) {
      throw new Error(`Run event stream failed: ${response.status} ${await response.text().catch(() => '')}`);
    }
  }

  if (!response?.ok || !response.body) {
    throw new Error(`Run event stream is unavailable for ${runId}.`);
  }
  onOpen?.();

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
    const { done, value } = await readSseChunkWithDeadline(reader);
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
const rendererDeliveryBatchSize = 32;

export const runEventReconnectDelayMs = (failures: number, randomValue = Math.random()) => Math.min(
  15_000,
  Math.round(Math.min(15_000, 750 * (2 ** Math.max(0, failures - 1))) * (0.8 + (randomValue * 0.4))),
);

export const shouldLogRunEventReplayFailure = (failures: number) => failures === 1 || failures === 6;

export const runEventPollingDelayMs = (received: number, pollingIntervalMs: number) => (
  received >= 500 ? 50 : pollingIntervalMs
);

export const waitForAbortableDelay = (delayMs: number, signal?: AbortSignal) => new Promise<boolean>((resolve) => {
  if (signal?.aborted) return resolve(false);
  const timer = globalThis.setTimeout(() => {
    signal?.removeEventListener('abort', onAbort);
    resolve(true);
  }, delayMs);
  const onAbort = () => {
    globalThis.clearTimeout(timer);
    resolve(false);
  };
  signal?.addEventListener('abort', onAbort, { once: true });
});

const yieldToRenderer = () => waitForAbortableDelay(0);

async function* replayRunEvents(
  apiBaseUrl: string,
  authToken: string,
  runId: string,
  afterSequence: number,
  coordinator: RunEventReplayCoordinator,
  priority: RunEventReplayPriority,
  signal?: AbortSignal,
): AsyncIterable<ClientRunEvent> {
  const release = await coordinator.acquire(priority, signal);
  if (!release) return;
  let payload: unknown;
  try {
    const response = await fetchWithDeadline(eventsReplayUrl(apiBaseUrl, runId, afterSequence), {
      headers: authHeaders(authToken, 'application/json'),
    }, signal, runEventReplayDeadlineMs, 'Run event replay');
    if (!response.ok) throw new Error(`Run event replay failed: ${response.status} ${await response.text().catch(() => '')}`);
    payload = await response.json();
  } finally {
    release();
  }
  const record = isRecord(payload) ? payload : undefined;
  const events = Array.isArray(record?.events) ? record.events : Array.isArray(payload) ? payload : [];
  for (const event of events) {
    yield toClientRunEvent(event);
  }
}

async function* streamRunViaSdk(
  apiBaseUrl: string,
  authToken: string,
  runId: string,
  eventPreference: RuntimeEventPreference,
  replayCoordinator: RunEventReplayCoordinator,
  options?: {
    readonly afterSequence?: number;
    readonly signal?: AbortSignal;
    readonly onTransportStatus?: (status: RuntimeRunEventTransportStatus) => void;
    readonly eventPreference?: RuntimeEventPreference;
    readonly pollingIntervalMs?: number;
    readonly replayPriority?: RunEventReplayPriority;
  },
): AsyncIterable<ClientRunEvent> {
  let lastSequence = options?.afterSequence ?? 0;
  let sawTerminal = false;
  let initialReplayFailed = false;
  let consecutiveFailures = 0;
  let deliveredSinceYield = 0;
  const isAborted = () => options?.signal?.aborted === true;
  const replayPriority = options?.replayPriority ?? 'foreground';
  const yieldEvent = async () => {
    deliveredSinceYield += 1;
    if (deliveredSinceYield < rendererDeliveryBatchSize) return;
    deliveredSinceYield = 0;
    await yieldToRenderer();
  };
  const report = (mode: RuntimeRunEventTransportStatus['mode'], detail: string, error?: unknown) => {
    options?.onTransportStatus?.({
      runId,
      mode,
      detail,
      consecutiveFailures,
      lastSequence,
      ...(error === undefined ? {} : { lastError: error instanceof Error ? error.message : String(error) }),
    });
  };
  report('connecting', 'Restoring ordered Run history before live updates.');
  try {
    let replayed = 0;
    do {
      replayed = 0;
      for await (const event of replayRunEvents(apiBaseUrl, authToken, runId, lastSequence, replayCoordinator, replayPriority, options?.signal)) {
        const sequence = eventSequence(event);
        if (sequence !== undefined && sequence <= lastSequence) continue;
        if (sequence !== undefined) lastSequence = sequence;
        sawTerminal = sawTerminal || isTerminalEvent(event);
        replayed += 1;
        yield event;
        await yieldEvent();
      }
    } while (!sawTerminal && replayed >= 500 && !isAborted());
  } catch (error) {
    if (isAborted()) return;
    initialReplayFailed = true;
    console.debug('Initial Waggle run event replay stopped.', error);
  }

  if (sawTerminal || isAborted()) return;

  const effectiveEventPreference = options?.eventPreference ?? eventPreference;
  if (effectiveEventPreference === 'auto' && !initialReplayFailed) {
    report('connecting', 'Connecting to the live SSE event stream.');
    try {
      for await (const event of streamRunEventsFromSse(apiBaseUrl, authToken, runId, lastSequence, options?.signal, () => report('sse', 'Receiving live updates over SSE.'))) {
        const sequence = eventSequence(event);
        if (sequence !== undefined && sequence <= lastSequence) continue;
        if (sequence !== undefined) lastSequence = sequence;
        sawTerminal = sawTerminal || isTerminalEvent(event);
        consecutiveFailures = 0;
        yield event;
        await yieldEvent();
      }
    } catch (error) {
      if (isAborted()) return;
      console.debug('Waggle run event stream stopped.', error);
      report('polling', 'SSE is unavailable. Continuing with ordered event replay.', error);
    }

    if (!sawTerminal && !isAborted()) {
      report('polling', 'SSE ended before the run completed. Continuing with ordered event replay.');
    }
  } else if (initialReplayFailed) {
    report('polling', 'Initial history restore was unavailable. Continuing with ordered event replay.');
  } else {
    report('polling', 'Polling-only live updates are active.');
  }
  while (!isAborted() && !sawTerminal) {
    try {
      let received = 0;
      for await (const event of replayRunEvents(apiBaseUrl, authToken, runId, lastSequence, replayCoordinator, replayPriority, options?.signal)) {
        const sequence = eventSequence(event);
        if (sequence !== undefined && sequence <= lastSequence) continue;
        if (sequence !== undefined) lastSequence = sequence;
        sawTerminal = sawTerminal || isTerminalEvent(event);
        received += 1;
        yield event;
        await yieldEvent();
      }
      consecutiveFailures = 0;
      report('polling', received > 0 ? 'Polling fallback received new ordered events.' : 'Polling fallback is active.');
      if (sawTerminal) break;
      if (!await waitForAbortableDelay(runEventPollingDelayMs(received, options?.pollingIntervalMs ?? 750), options?.signal)) return;
    } catch (error) {
      if (isAborted()) return;
      consecutiveFailures += 1;
      if (shouldLogRunEventReplayFailure(consecutiveFailures)) console.debug('Waggle run event replay stopped.', error);
      const retryDelayMs = runEventReconnectDelayMs(consecutiveFailures);
      report('reconnecting', `Event replay is temporarily unavailable. Retrying in ${(retryDelayMs / 1000).toFixed(1)} seconds.`, error);
      if (!await waitForAbortableDelay(retryDelayMs, options?.signal)) return;
    }
  }
}

export const createRuntimeClient = (apiBaseUrl: string, authToken = defaultAuthToken, eventPreference = readEventPreference()): WaggleDesktopRuntimeClient => {
  const replayCoordinator = new RunEventReplayCoordinator();
  const client = createWaggleInteractiveClient({
    apiBaseUrl,
    auth: authToken ? { type: 'bearer', token: authToken } : { type: 'none' },
    stream: { preferred: eventPreference === 'polling' ? 'polling' : 'sse', pollingIntervalMs: 750 },
  });

  const stream = (runId: string, options?: { readonly afterSequence?: number; readonly signal?: AbortSignal; readonly onTransportStatus?: (status: RuntimeRunEventTransportStatus) => void; readonly eventPreference?: RuntimeEventPreference; readonly pollingIntervalMs?: number; readonly replayPriority?: RunEventReplayPriority }) =>
    streamRunViaSdk(apiBaseUrl, authToken, runId, eventPreference, replayCoordinator, options);
  return {
    ...client,
    streamRun: (runId, options) => stream(runId, options),
    streamRunWithStatus: stream,
  };
};

export const resetRuntimeConnectionState = (apiBaseUrl: string): RuntimeServer => ({
  url: apiBaseUrl,
  status: forceFixtureMode ? 'degraded' : 'idle',
  mode: forceFixtureMode ? 'fixture' : 'live',
  version: forceFixtureMode ? demoServer.version : 'checking',
  protocolVersion: forceFixtureMode ? demoServer.protocolVersion : 'checking',
  eventStream: forceFixtureMode ? 'fixture' : 'unavailable',
});
