import { createWaggleInteractiveClient } from '@crewbeelab/waggle-sdk/interactive';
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

export const createRuntimeClient = (apiBaseUrl: string, authToken = defaultAuthToken) => createWaggleInteractiveClient({
  apiBaseUrl,
  auth: authToken ? { type: 'bearer', token: authToken } : { type: 'none' },
  stream: { preferred: 'sse', pollingIntervalMs: 750 },
});

export const resetRuntimeConnectionState = (apiBaseUrl: string): RuntimeServer => ({
  url: apiBaseUrl,
  status: forceFixtureMode ? 'degraded' : 'idle',
  mode: forceFixtureMode ? 'fixture' : 'live',
  version: demoServer.version,
  protocolVersion: demoServer.protocolVersion,
  eventStream: 'sse',
});
