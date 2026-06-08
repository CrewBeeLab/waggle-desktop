import { createWaggleInteractiveClient, type WaggleInteractiveClient } from '@crewbeelab/waggle-sdk/interactive';
import type { ClientBootstrapResponse, ClientCompatibilityResponse, CreateProjectRequest, JsonObject, PublicProjectView } from '@crewbeelab/waggle-sdk/contracts';
import { create } from 'zustand';
import { demoCompatibilityCapabilities, demoPendingActions, demoProjects, demoServer } from '@/shared/fixtures/demo-workspace';

type ConnectionMode = 'live' | 'fixture';
type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'degraded' | 'disconnected';

export interface RuntimeProject {
  id: string;
  name: string;
  status: 'succeeded' | 'failed' | 'active' | 'archived' | string;
  origin: 'sdk' | 'fixture';
}

export interface RuntimeServer {
  url: string;
  status: ConnectionStatus;
  mode: ConnectionMode;
  version: string;
  protocolVersion: string;
  eventStream: string;
  lastError?: string;
}

export interface RuntimeCapability {
  title: string;
  description: string;
  status: 'ready' | 'unavailable' | 'warning' | string;
}

export interface RuntimePendingAction {
  id: string;
  runId: string;
  sessionTitle: string;
  title: string;
  description: string;
  boundary: string;
  requestedAt: string;
  origin: 'sdk' | 'fixture';
}

export interface RuntimeAgentPackage {
  id: string;
  displayName: string;
  version?: string;
  status?: string;
  mission?: string;
  origin: 'sdk' | 'fixture' | 'env';
}

export interface CreateWorkbenchRunOptions {
  agentPackageId?: string;
  task?: string;
}

export interface CreateProjectOptions {
  rootPath?: string;
  displayName?: string;
}

interface WaggleRuntimeState {
  client: WaggleInteractiveClient;
  server: RuntimeServer;
  bootstrap?: ClientBootstrapResponse;
  compatibility?: ClientCompatibilityResponse;
  doctor?: JsonObject;
  projects: RuntimeProject[];
  agentPackages: RuntimeAgentPackage[];
  capabilities: RuntimeCapability[];
  pendingActions: RuntimePendingAction[];
  initialize: () => Promise<void>;
  setControlPlaneUrl: (url: string, options?: { authToken?: string }) => Promise<void>;
  createProject: (options?: CreateProjectOptions) => Promise<string>;
  refreshProjects: () => Promise<void>;
  refreshAgentPackages: (projectId?: string) => Promise<void>;
  refreshDiagnostics: () => Promise<void>;
  refreshPendingActions: (runId?: string) => Promise<void>;
  createWorkbenchRun: (projectId: string, options?: CreateWorkbenchRunOptions) => Promise<string>;
}

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

const controlPlaneUrlStorageKey = 'waggle.desktop.controlPlaneUrl';
const defaultApiBaseUrl = env.VITE_WAGGLE_CONTROL_PLANE_URL || demoServer.url.replace(':8080', ':8787');
const defaultAuthToken = env.VITE_WAGGLE_AUTH_TOKEN || '';
const forceFixtureMode = env.VITE_WAGGLE_FIXTURE_MODE === '1';
const defaultAgentPackageId = env.VITE_WAGGLE_AGENT_PACKAGE_ID || 'waggle.reference-client';
const desktopDefaultProfileId = 'waggle-desktop-default';

let activeAuthToken = defaultAuthToken;
let activeDesktopProfileId: string | undefined;

const normalizeControlPlaneUrl = (url: string) => url.trim().replace(/\/$/, '');

const getDesktopApi = () => {
  if (typeof window === 'undefined') return undefined;
  return window.waggleDesktop;
};

const readStoredControlPlaneUrl = () => {
  try {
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

const persistControlPlaneConnection = async (apiBaseUrl: string, authToken?: string) => {
  const desktop = getDesktopApi();

  if (!desktop) {
    persistControlPlaneUrl(apiBaseUrl);
    return;
  }

  const existingActive = await desktop.serverProfiles.getActive().catch(() => undefined);
  const profile = await desktop.serverProfiles.save({
    id: existingActive?.id ?? activeDesktopProfileId ?? desktopDefaultProfileId,
    label: existingActive?.label ?? 'Default Control Plane',
    baseUrl: apiBaseUrl,
  });
  await desktop.serverProfiles.setActive(profile.id);
  activeDesktopProfileId = profile.id;

  if (authToken !== undefined) {
    if (authToken.trim()) {
      await desktop.secureToken.set(profile.id, authToken.trim());
    } else {
      await desktop.secureToken.clear(profile.id);
    }
  }
};

const readDesktopControlPlaneConnection = async () => {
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

const createRuntimeClient = (apiBaseUrl: string, authToken = activeAuthToken) => createWaggleInteractiveClient({
  apiBaseUrl,
  auth: authToken ? { type: 'bearer', token: authToken } : { type: 'none' },
  stream: { preferred: 'sse', pollingIntervalMs: 750 },
});

const resetRuntimeConnectionState = (apiBaseUrl: string): RuntimeServer => ({
  url: apiBaseUrl,
  status: forceFixtureMode ? 'degraded' : 'idle',
  mode: forceFixtureMode ? 'fixture' : 'live',
  version: demoServer.version,
  protocolVersion: demoServer.protocolVersion,
  eventStream: 'sse',
});

const initialApiBaseUrl = readStoredControlPlaneUrl();
const initialClient = createRuntimeClient(initialApiBaseUrl);

const fixtureProjects = (): RuntimeProject[] => demoProjects.map((project) => ({
  id: project.id,
  name: project.name,
  status: project.status,
  origin: 'fixture',
}));

const fixtureCapabilities = (): RuntimeCapability[] => demoCompatibilityCapabilities.map((capability) => ({ ...capability }));

const fixturePendingActions = (): RuntimePendingAction[] => demoPendingActions.map((action) => ({ ...action, origin: 'fixture' }));

const fixtureAgentPackages = (): RuntimeAgentPackage[] => [
  {
    id: defaultAgentPackageId,
    displayName: 'Waggle Reference Client',
    version: 'env',
    status: 'available',
    mission: 'Default package used by Waggle Desktop when no package list is returned.',
    origin: 'env',
  },
];

const mapProject = (project: PublicProjectView): RuntimeProject => ({
  id: project.projectId,
  name: project.displayName,
  status: project.status,
  origin: 'sdk',
});

const jsonString = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);

const capabilityStatus = (value: unknown, keywords: readonly string[]): 'ready' | 'warning' => {
  const serialized = JSON.stringify(value ?? {}).toLowerCase();
  return keywords.some((keyword) => serialized.includes(keyword.toLowerCase())) ? 'ready' : 'warning';
};

const basenameFromPath = (value: string) => {
  const normalized = value.trim().replace(/[\\/]+$/, '');
  const parts = normalized.split(/[\\/]/).filter(Boolean);
  return parts.at(-1) || normalized || 'Local Project';
};

const jsonRecord = (value: unknown): Record<string, unknown> | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
};

const extractFirstPackageId = (value: unknown): string | undefined => {
  const record = jsonRecord(value);
  const list = Array.isArray(value)
    ? value
    : Array.isArray(record?.packages)
      ? record.packages
      : Array.isArray(record?.agentPackages)
        ? record.agentPackages
        : [];

  for (const item of list) {
    const packageRecord = jsonRecord(item);
    const packageId = jsonString(packageRecord?.packageId, jsonString(packageRecord?.id));
    if (packageId) return packageId;
  }

  return undefined;
};

const extractPackageList = (value: unknown): RuntimeAgentPackage[] => {
  const record = jsonRecord(value);
  const list = Array.isArray(value)
    ? value
    : Array.isArray(record?.packages)
      ? record.packages
      : Array.isArray(record?.agentPackages)
        ? record.agentPackages
        : [];

  const packages: RuntimeAgentPackage[] = [];

  for (const item of list) {
    const packageRecord = jsonRecord(item);
    const id = jsonString(packageRecord?.packageId, jsonString(packageRecord?.id));
    if (!id) continue;

    const profile = jsonRecord(packageRecord?.profile);
    packages.push({
      id,
      displayName: jsonString(packageRecord?.displayName, id),
      version: jsonString(packageRecord?.version) || undefined,
      status: jsonString(packageRecord?.status) || undefined,
      mission: jsonString(packageRecord?.mission, jsonString(profile?.mission)) || undefined,
      origin: 'sdk',
    });
  }

  return packages;
};

const mapConfirmation = (confirmation: JsonObject): RuntimePendingAction => {
  const runId = jsonString(confirmation.runId, 'run');
  const toolCallId = jsonString(confirmation.toolCallId, jsonString(confirmation.id, 'confirmation'));
  const title = jsonString(confirmation.title, jsonString(confirmation.type, 'confirmation_required'));
  const summary = jsonString(confirmation.summary, jsonString(confirmation.requestedAction, 'A run action requires confirmation before it can continue.'));

  return {
    id: jsonString(confirmation.id, toolCallId),
    runId,
    sessionTitle: jsonString(confirmation.sessionTitle, 'Current Session'),
    title,
    description: summary,
    boundary: jsonString(confirmation.runPermissionBoundaryId, 'RunPermissionBoundary'),
    requestedAt: jsonString(confirmation.createdAt, 'now'),
    origin: 'sdk',
  };
};

function capabilityFromBootstrap(bootstrap: ClientBootstrapResponse, compatibility?: ClientCompatibilityResponse): RuntimeCapability[] {
  const warnings = compatibility?.warnings ?? [];
  const capabilityRecord = jsonRecord(bootstrap.capabilities) ?? {};
  const compatibilityRecord = jsonRecord(compatibility?.compatibility) ?? {};
  const governanceSignal = { capabilities: capabilityRecord, compatibility: compatibilityRecord, storage: compatibility?.storage, runtime: compatibility?.runtime };

  return [
    {
      title: 'Event Stream (SSE)',
      description: 'Real-time run events delivery through Control Plane.',
      status: bootstrap.capabilities.eventStream === 'sse' ? 'ready' : 'warning',
    },
    {
      title: 'Confirmation Engine',
      description: 'Support for permission asks and product confirmation events.',
      status: bootstrap.capabilities.confirmation ? 'ready' : 'unavailable',
    },
    {
      title: 'RunPermissionBoundary Viewer',
      description: 'Public boundary view and permission explain helpers.',
      status: bootstrap.capabilities.permissionExplain ? 'ready' : 'warning',
    },
    {
      title: 'Runtime Doctor',
      description: warnings.length > 0 ? warnings.join(' · ') : 'Control Plane compatibility checks are available.',
      status: warnings.length > 0 ? 'warning' : 'ready',
    },
    {
      title: 'ProjectTemplate Recipes',
      description: 'desktop-default and product-provider-default create configuration recipes for typeless Projects.',
      status: capabilityStatus(governanceSignal, ['template', 'projecttemplate', 'desktop-default', 'product-provider-default']),
    },
    {
      title: 'Default Filesystem',
      description: 'Project file work is represented by waggle.filesystem bindings, not Project source types.',
      status: capabilityStatus(governanceSignal, ['filesystem', 'fileSystemBinding', 'waggle.filesystem', 'host_local', 'sandbox_virtual']),
    },
    {
      title: 'CapabilityBinding',
      description: 'Project differences are resolved through bound capabilities and policies.',
      status: capabilityStatus(governanceSignal, ['capability', 'capabilityBinding', 'capabilities']),
    },
    {
      title: 'Provider Surface',
      description: 'ProviderBundle, ToolProvider, ContextProvider, CallbackProvider, and ConfirmationBridge readiness.',
      status: capabilityStatus(governanceSignal, ['provider', 'toolprovider', 'contextprovider', 'callback', 'confirmationbridge']),
    },
    {
      title: 'Business Effect Evidence',
      description: 'BusinessEffectProposal, Product Confirmation, callback, and ProductCommit evidence pipeline.',
      status: capabilityStatus(governanceSignal, ['business', 'proposal', 'commit', 'callback']),
    },
  ];
}

export const useWaggleRuntimeStore = create<WaggleRuntimeState>((set, get) => ({
  client: initialClient,
  server: resetRuntimeConnectionState(initialApiBaseUrl),
  projects: fixtureProjects(),
  agentPackages: fixtureAgentPackages(),
  capabilities: fixtureCapabilities(),
  pendingActions: fixturePendingActions(),

  initialize: async () => {
    if (forceFixtureMode) {
      set((state) => ({
        server: { ...state.server, status: 'degraded', mode: 'fixture', lastError: 'Fixture mode forced by VITE_WAGGLE_FIXTURE_MODE=1.' },
      }));
      return;
    }

    const desktopConnection = await readDesktopControlPlaneConnection();
    if (desktopConnection?.apiBaseUrl) {
      activeAuthToken = desktopConnection.authToken;
      activeDesktopProfileId = desktopConnection.profileId;
      set({
        client: createRuntimeClient(desktopConnection.apiBaseUrl, activeAuthToken),
        server: resetRuntimeConnectionState(desktopConnection.apiBaseUrl),
      });
    }

    const runtimeClient = get().client;
    const serverUrl = get().server.url;

    set((state) => ({ server: { ...state.server, status: 'connecting', mode: 'live', lastError: undefined } }));

    try {
      const bootstrap = await runtimeClient.bootstrap();
      let compatibility: ClientCompatibilityResponse | undefined;
      let doctor: JsonObject | undefined;

      try {
        compatibility = await runtimeClient.compatibility();
      } catch {
        compatibility = undefined;
      }

      try {
        doctor = await runtimeClient.sdk.doctor.get();
      } catch {
        doctor = undefined;
      }

      const projects = await runtimeClient.listProjects();

      set({
        bootstrap,
        compatibility,
        doctor,
        projects: projects.projects.map(mapProject),
        agentPackages: fixtureAgentPackages(),
        capabilities: capabilityFromBootstrap(bootstrap, compatibility),
        server: {
          url: serverUrl,
          status: 'connected',
          mode: 'live',
          version: bootstrap.server.version,
          protocolVersion: bootstrap.server.protocolVersion,
          eventStream: bootstrap.capabilities.eventStream,
        },
      });
    } catch (error) {
      set({
        projects: fixtureProjects(),
        capabilities: fixtureCapabilities(),
        pendingActions: fixturePendingActions(),
        agentPackages: fixtureAgentPackages(),
        server: {
          url: serverUrl,
          status: 'degraded',
          mode: 'fixture',
          version: demoServer.version,
          protocolVersion: demoServer.protocolVersion,
          eventStream: 'fixture',
          lastError: error instanceof Error ? error.message : 'Unable to reach Waggle Control Plane.',
        },
      });
    }
  },

  setControlPlaneUrl: async (url, options) => {
    const normalizedUrl = normalizeControlPlaneUrl(url);
    if (!normalizedUrl) return;

    if (options?.authToken !== undefined) {
      activeAuthToken = options.authToken.trim();
    }

    await persistControlPlaneConnection(normalizedUrl, options?.authToken);

    set({
      client: createRuntimeClient(normalizedUrl, activeAuthToken),
      projects: fixtureProjects(),
      agentPackages: fixtureAgentPackages(),
      pendingActions: [],
      server: resetRuntimeConnectionState(normalizedUrl),
    });

    await get().initialize();
  },

  createProject: async (options) => {
    const normalizedRootPath = options?.rootPath?.trim();
    if (get().server.mode === 'fixture') {
      throw new Error('Project creation requires a live Waggle Control Plane connection.');
    }

    const request: CreateProjectRequest = {
      displayName: options?.displayName?.trim() || (normalizedRootPath ? basenameFromPath(normalizedRootPath) : 'Untitled Waggle Project'),
      templateId: 'desktop-default',
      metadata: {
        createdFromTemplate: 'desktop-default',
        labels: normalizedRootPath ? ['desktop', 'local-filesystem'] : ['desktop', 'sandbox-filesystem'],
      },
      filesystem: normalizedRootPath
        ? {
            driver: 'host_local',
            rootRef: normalizedRootPath,
            accessMode: 'staged_write',
          }
        : {
            driver: 'sandbox_virtual',
            accessMode: 'staged_write',
          },
      policy: {
        memorySharing: 'within_project',
        artifactSharing: 'within_project',
        defaultAccessMode: 'staged_write',
        confirmation: {
          defaultDecision: 'ask',
          destructiveWrite: 'ask',
          shellCommand: 'ask',
          businessEffect: 'ask',
        },
        capabilities: { filesystem: 'staged_write', shell: 'ask', network: 'deny' },
      },
    };

    const response = await get().client.sdk.projects.create(request);

    await get().refreshProjects();
    return response.project.projectId;
  },

  refreshProjects: async () => {
    if (get().server.mode === 'fixture') return;
    try {
      const projects = await get().client.listProjects();
      set({ projects: projects.projects.map(mapProject) });
    } catch (error) {
      set((state) => ({
        server: { ...state.server, status: 'degraded', lastError: error instanceof Error ? error.message : 'Unable to refresh projects.' },
      }));
    }
  },

  refreshAgentPackages: async (projectId?: string) => {
    if (get().server.mode === 'fixture') {
      set({ agentPackages: fixtureAgentPackages() });
      return;
    }

    try {
      const packageList = await get().client.listAgentPackages(projectId);
      const agentPackages = extractPackageList(packageList);
      set({ agentPackages: agentPackages.length > 0 ? agentPackages : fixtureAgentPackages() });
    } catch (error) {
      set((state) => ({
        agentPackages: fixtureAgentPackages(),
        server: { ...state.server, status: 'degraded', lastError: error instanceof Error ? error.message : 'Unable to refresh AgentPackages.' },
      }));
    }
  },

  refreshDiagnostics: async () => {
    if (get().server.mode === 'fixture') return;
    try {
      const runtimeClient = get().client;
      const [bootstrap, compatibility, doctor] = await Promise.all([
        runtimeClient.bootstrap(),
        runtimeClient.compatibility(),
        runtimeClient.sdk.doctor.get().catch(() => undefined),
      ]);

      set({
        bootstrap,
        compatibility,
        doctor,
        capabilities: capabilityFromBootstrap(bootstrap, compatibility),
        server: {
          url: get().server.url,
          status: 'connected',
          mode: 'live',
          version: bootstrap.server.version,
          protocolVersion: bootstrap.server.protocolVersion,
          eventStream: bootstrap.capabilities.eventStream,
        },
      });
    } catch (error) {
      set((state) => ({
        server: { ...state.server, status: 'degraded', lastError: error instanceof Error ? error.message : 'Unable to refresh diagnostics.' },
      }));
    }
  },

  refreshPendingActions: async (runId?: string) => {
    if (get().server.mode === 'fixture') {
      set({ pendingActions: fixturePendingActions() });
      return;
    }

    if (!runId) {
      set({ pendingActions: [] });
      return;
    }

    try {
      const confirmations = await get().client.listPendingConfirmations(runId);
      set({ pendingActions: confirmations.map(mapConfirmation) });
    } catch {
      set({ pendingActions: [] });
    }
  },

  createWorkbenchRun: async (projectId: string, options) => {
    if (get().server.mode === 'fixture') {
      return 'run_8A9B1';
    }

    const runtimeClient = get().client;
    const packageList = await runtimeClient.listAgentPackages(projectId).catch(() => undefined);
    const agentPackageId = options?.agentPackageId ?? extractFirstPackageId(packageList) ?? defaultAgentPackageId;
    const run = await runtimeClient.createRun({
      projectId,
      agentPackageId,
      actorRef: 'desktop:user',
      input: {
        task: options?.task?.trim() || 'Open this Project Workbench and summarize the current run context for Waggle Desktop.',
        surface: 'waggle-desktop',
      },
      idempotencyKey: `waggle-desktop:${projectId}:${Date.now()}`,
    });

    void runtimeClient.executeRun(run.runId).catch(() => undefined);
    return run.runId;
  },
}));
