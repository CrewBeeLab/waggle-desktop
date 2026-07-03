import { createWaggleInteractiveClient, type ClientRunEvent, type WaggleInteractiveClient } from '@crewbeelab/waggle-sdk/interactive';
import type { JsonObject, RunEvent } from '@crewbeelab/waggle-sdk/contracts';
import { createRunEventClient } from '@crewbeelab/waggle-sdk/events';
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

const toClientRunEventFromRunEvent = (event: RunEvent): ClientRunEvent => ({
  kind: 'run_event',
  id: event.id,
  runId: event.runId,
  sequence: event.sequence,
  type: event.type,
  timestamp: event.timestamp,
  payload: event.payload,
  raw: event,
});

async function* streamRunViaSdk(
  client: WaggleInteractiveClient,
  apiBaseUrl: string,
  authToken: string,
  runId: string,
  options?: { readonly afterSequence?: number; readonly signal?: AbortSignal },
): AsyncIterable<ClientRunEvent> {
  const runEvents = createRunEventClient({
    source: client.sdk,
    apiBaseUrl,
    fetch: globalThis.fetch.bind(globalThis),
    auth: authToken.trim() ? { type: 'bearer', token: authToken.trim() } : { type: 'none' },
    pollingIntervalMs: 750,
  });

  try {
    for await (const event of runEvents.streamRunEvents(runId, { fromSequence: options?.afterSequence ?? 0, signal: options?.signal, pollingFallback: true })) {
      yield toClientRunEventFromRunEvent(event);
    }
  } catch (error) {
    if (options?.signal?.aborted === true) return;
    console.debug('Waggle run event stream stopped.', error);
    yield { kind: 'unknown', raw: error };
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
