import { createWaggleInteractiveClient, type WaggleInteractiveClient } from '@crewbeelab/waggle-sdk/interactive';
import type { ClientBootstrapResponse, ClientCompatibilityResponse, CreateProjectRequest, CreateProjectRunRequest, CreateProjectSessionRequest, JsonObject, ProjectArtifactView, PublicProjectSessionView, PublicProjectView, RunModelRequest } from '@crewbeelab/waggle-sdk/contracts';
import { create } from 'zustand';
import { demoCompatibilityCapabilities, demoFiles, demoPendingActions, demoProjects, demoRunContext, demoSessions, demoServer } from '@/shared/fixtures/demo-workspace';

type ConnectionMode = 'live' | 'fixture';
type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'degraded' | 'disconnected';
type RuntimeDataStatus = 'idle' | 'loading' | 'ready' | 'empty' | 'denied' | 'error' | 'unavailable' | 'fixture';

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

export interface RuntimeSession {
  id: string;
  projectId: string;
  title: string;
  status: 'idle' | 'running' | 'waiting_approval' | 'done' | 'failed' | 'cancelled' | string;
  agentPackageId: string;
  pendingActions: number;
  lastMessagePreview?: string;
  updatedAt: string;
  runId?: string;
  origin: 'sdk' | 'fixture';
}

export interface RuntimeFileNode {
  id: string;
  label: string;
  path: string;
  depth: number;
  kind: 'directory' | 'file';
  expanded?: boolean;
  status?: 'M' | 'G' | 'A' | string;
  source: 'artifact' | 'evidence' | 'fixture';
}

export interface RuntimeProjectFilesState {
  status: RuntimeDataStatus;
  nodes: RuntimeFileNode[];
  message?: string;
}

export interface RuntimeChange {
  id: string;
  path: string;
  status: 'pending' | 'generated' | 'modified' | 'unknown';
  runId?: string;
  summary: string;
  diff?: string;
  source: 'artifact' | 'confirmation' | 'tool_call' | 'evidence' | 'fixture';
}

export interface RuntimeChangesState {
  status: RuntimeDataStatus;
  changes: RuntimeChange[];
  message?: string;
}

export interface CreateWorkbenchRunOptions {
  agentPackageId?: string;
  agentId?: string;
  teamId?: string;
  sessionId?: string;
  task?: string;
  model?: {
    providerId: string;
    modelId: string;
    baseURL?: string;
    credentialEnvKey?: string;
    source?: 'session' | 'project' | 'global';
  };
  reasoningEffort?: 'auto' | 'low' | 'medium' | 'high';
}

export interface CreateWorkbenchRunResult {
  runId: string;
  sessionId?: string;
}

export interface CreateProjectSessionOptions {
  agentPackageId?: string;
  title?: string;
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
  sessions: RuntimeSession[];
  projectFiles: RuntimeProjectFilesState;
  projectChanges: RuntimeChangesState;
  agentPackages: RuntimeAgentPackage[];
  capabilities: RuntimeCapability[];
  pendingActions: RuntimePendingAction[];
  initialize: () => Promise<void>;
  setControlPlaneUrl: (url: string, options?: { authToken?: string }) => Promise<void>;
  createProject: (options?: CreateProjectOptions) => Promise<string>;
  archiveProject: (projectId: string) => Promise<void>;
  createProjectSession: (projectId: string, options?: CreateProjectSessionOptions) => Promise<string>;
  updateProjectSessionTitle: (projectId: string, sessionId: string, title: string) => Promise<void>;
  closeProjectSession: (projectId: string, sessionId: string) => Promise<void>;
  refreshProjects: () => Promise<void>;
  refreshProjectSessions: (projectId?: string) => Promise<void>;
  refreshProjectFiles: (projectId?: string, runId?: string) => Promise<void>;
  refreshProjectChanges: (projectId?: string, runId?: string) => Promise<void>;
  refreshAgentPackages: (projectId?: string) => Promise<void>;
  refreshDiagnostics: () => Promise<void>;
  refreshPendingActions: (runId?: string) => Promise<void>;
  decidePendingAction: (runId: string, confirmationId: string, decision: 'approve' | 'deny') => Promise<void>;
  createWorkbenchRun: (projectId: string, options?: CreateWorkbenchRunOptions) => Promise<CreateWorkbenchRunResult>;
}

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

const controlPlaneUrlStorageKey = 'waggle.desktop.controlPlaneUrl';
const defaultApiBaseUrl = env.VITE_WAGGLE_CONTROL_PLANE_URL || demoServer.url;
const defaultAuthToken = env.VITE_WAGGLE_AUTH_TOKEN || '';
const forceFixtureMode = env.VITE_WAGGLE_FIXTURE_MODE === '1';
const fixtureDefaultAgentPackageId = 'waggle.default-assistant';
const desktopDefaultProfileId = 'waggle-desktop-default';

const toRunModelReasoningEffort = (effort?: CreateWorkbenchRunOptions['reasoningEffort']): NonNullable<RunModelRequest['settings']>['reasoningEffort'] | undefined => {
  if (!effort || effort === 'auto') return undefined;
  return effort;
};

const createDesktopSessionId = () => `desktop_session_${Date.now().toString(36)}`;

const resolveAgentPackageIdForSession = (agentPackages: RuntimeAgentPackage[], explicitAgentPackageId?: string) => {
  if (explicitAgentPackageId) return explicitAgentPackageId;
  return agentPackages.find((agentPackage) => agentPackage.origin === 'sdk')?.id;
};

let activeAuthToken = defaultAuthToken;
let activeDesktopProfileId: string | undefined;
let skipDesktopConnectionReadOnce = false;

const normalizeControlPlaneUrl = (url: string) => url.trim().replace(/\/$/, '');

const formatControlPlaneConnectionError = (error: unknown, apiBaseUrl: string) => {
  const baseMessage = error instanceof Error ? error.message : 'Unable to reach Waggle Control Plane.';
  const healthUrl = `${apiBaseUrl}/waggle/v1/health`;
  return `${baseMessage} Target: ${apiBaseUrl}. Waggle Control Plane default port is 8787; verify the server is running and health check passes at ${healthUrl}.`;
};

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

const fixtureSessions = (): RuntimeSession[] => demoSessions.map((session) => ({
  id: session.id,
  projectId: demoRunContext.projectId,
  title: session.title,
  status: session.status === 'waiting' ? 'waiting_approval' : session.status,
  agentPackageId: demoRunContext.packageRef,
  pendingActions: session.status === 'waiting' ? 1 : 0,
  lastMessagePreview: session.status === 'waiting' ? 'Review the pending file modification.' : 'Task completed.',
  updatedAt: session.updatedAt,
  runId: session.runPath.split('/run/').at(-1),
  origin: 'fixture',
}));

const fixtureProjectFiles = (): RuntimeProjectFilesState => ({
  status: 'fixture',
  nodes: demoFiles.map((file) => ({ ...file, source: 'fixture' })),
  message: 'Demo file tree. Connect Control Plane to load SDK-backed project artifacts and evidence paths.',
});

const fixtureProjectChanges = (): RuntimeChangesState => ({
  status: 'fixture',
  changes: [
    {
      id: 'fixture-change-auth',
      path: 'src/middleware/auth.ts',
      status: 'pending',
      runId: demoRunContext.runId,
      summary: 'Modify auth middleware to use the standard fetch API.',
      diff: `- import fetch from 'node-fetch';\n+ // Uses the runtime standard fetch API.`,
      source: 'fixture',
    },
  ],
  message: 'Demo change list. Live changes are derived from confirmations, tool calls, artifacts, and evidence.',
});

const fixtureAgentPackages = (): RuntimeAgentPackage[] => [
  {
    id: fixtureDefaultAgentPackageId,
    displayName: 'Waggle Default Assistant',
    version: 'env',
    status: 'available',
    mission: 'Low-risk built-in package resolved by the Control Plane when Desktop omits agentPackageId.',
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

const normalizeSessionStatus = (status: string): RuntimeSession['status'] => {
  const normalized = status.toLowerCase();
  if (normalized.includes('wait') || normalized.includes('confirm')) return 'waiting_approval';
  if (normalized.includes('run')) return 'running';
  if (normalized.includes('fail')) return 'failed';
  if (normalized.includes('cancel')) return 'cancelled';
  if (normalized.includes('succeed') || normalized.includes('done') || normalized.includes('complete')) return 'done';
  if (normalized === 'active') return 'idle';
  return status || 'idle';
};

const extractList = (value: unknown, keys: readonly string[]): unknown[] => {
  if (Array.isArray(value)) return value;
  const record = jsonRecord(value);
  if (!record) return [];
  for (const key of keys) {
    const child = record[key];
    if (Array.isArray(child)) return child;
  }
  return [];
};

const extractLatestRunId = (value: unknown): string | undefined => {
  const runs = extractList(value, ['runs', 'items', 'agentRuns']).map(jsonRecord).filter((item): item is Record<string, unknown> => Boolean(item));
  const latest = runs.at(-1);
  return latest ? jsonString(latest.runId, jsonString(latest.id)) || undefined : undefined;
};

const mapSession = (session: PublicProjectSessionView, runId?: string): RuntimeSession => ({
  id: session.sessionId || session.id,
  projectId: session.projectId ?? 'project',
  title: jsonString(session.metadata?.title, session.packageRef.id || 'Agent Session'),
  status: normalizeSessionStatus(session.status),
  agentPackageId: session.packageRef.id,
  pendingActions: 0,
  lastMessagePreview: jsonString(session.metadata?.lastMessagePreview, 'Open session to view task activity.'),
  updatedAt: session.updatedAt,
  runId,
  origin: 'sdk',
});

const collectPathCandidates = (value: unknown, results = new Set<string>()): Set<string> => {
  if (!value || results.size > 200) return results;
  if (typeof value === 'string') {
    const normalized = value.replace(/\\/g, '/').trim();
    if (/^[\w@./-]+\.[A-Za-z0-9]{1,12}$/.test(normalized) && !normalized.startsWith('http')) {
      results.add(normalized.replace(/^\.\//, ''));
    }
    return results;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectPathCandidates(item, results);
    return results;
  }
  const record = jsonRecord(value);
  if (!record) return results;
  for (const [key, child] of Object.entries(record)) {
    const normalizedKey = key.toLowerCase();
    if (['path', 'filepath', 'file', 'target', 'targetpath', 'artifactpath', 'diffpath'].includes(normalizedKey)) {
      collectPathCandidates(child, results);
    } else if (typeof child === 'object') {
      collectPathCandidates(child, results);
    }
  }
  return results;
};

const createFileTree = (paths: readonly { path: string; status?: RuntimeFileNode['status']; source: RuntimeFileNode['source'] }[]): RuntimeFileNode[] => {
  const nodes = new Map<string, RuntimeFileNode>();
  for (const item of paths) {
    const normalized = item.path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/');
    const parts = normalized.split('/').filter(Boolean);
    if (parts.length === 0) continue;
    let current = '';
    parts.forEach((part, index) => {
      current = current ? `${current}/${part}` : part;
      const isFile = index === parts.length - 1;
      const existing = nodes.get(current);
      nodes.set(current, {
        id: current,
        label: part,
        path: current,
        depth: index,
        kind: isFile ? 'file' : 'directory',
        expanded: !isFile,
        status: isFile ? item.status : existing?.status,
        source: isFile ? item.source : existing?.source ?? item.source,
      });
    });
  }
  return Array.from(nodes.values()).sort((a, b) => a.path.localeCompare(b.path));
};

const artifactToFilePath = (artifact: ProjectArtifactView): { path: string; status: RuntimeFileNode['status']; source: RuntimeFileNode['source'] } => ({
  path: artifact.path,
  status: 'G',
  source: 'artifact',
});

const mapConfirmationToChange = (confirmation: JsonObject): RuntimeChange => {
  const paths = Array.from(collectPathCandidates(confirmation));
  const path = paths[0] ?? jsonString(confirmation.target, 'pending-change');
  return {
    id: jsonString(confirmation.id, jsonString(confirmation.confirmationId, path)),
    path,
    status: 'pending',
    runId: jsonString(confirmation.runId) || undefined,
    summary: jsonString(confirmation.summary, jsonString(confirmation.requestedAction, 'A run action requires confirmation before it can continue.')),
    source: 'confirmation',
  };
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
      title: 'ProviderAvailability',
      description: 'Provider installations can be considered by ProviderResolver, but availability is not runtime permission.',
      status: capabilityStatus(governanceSignal, ['provideravailability', 'provider_availability', 'availability', 'provider']),
    },
    {
      title: 'RunProviderSurface',
      description: 'Run-scoped active Provider capability snapshot used by Tool Proxy, Context Packager, Callback Outbox, and ConfirmationBridge.',
      status: capabilityStatus(governanceSignal, ['runprovidersurface', 'provider_surface', 'surface', 'providerresolver']),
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
  sessions: fixtureSessions(),
  projectFiles: fixtureProjectFiles(),
  projectChanges: fixtureProjectChanges(),
  agentPackages: fixtureAgentPackages(),
  capabilities: fixtureCapabilities(),
  pendingActions: fixturePendingActions(),

  initialize: async () => {
    if (forceFixtureMode) {
      set((state) => ({
        server: { ...state.server, status: 'degraded', mode: 'fixture', lastError: 'Demo mode forced by VITE_WAGGLE_FIXTURE_MODE=1.' },
      }));
      return;
    }

    const desktopConnection = skipDesktopConnectionReadOnce ? undefined : await readDesktopControlPlaneConnection();
    skipDesktopConnectionReadOnce = false;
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
        sessions: [],
        projectFiles: { status: 'idle', nodes: [] },
        projectChanges: { status: 'idle', changes: [] },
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
        projects: [],
        sessions: [],
        projectFiles: { status: 'idle', nodes: [], message: 'Connect to a live Control Plane to load project files.' },
        projectChanges: { status: 'idle', changes: [], message: 'Connect to a live Control Plane to load changes.' },
        capabilities: fixtureCapabilities(),
        pendingActions: [],
        agentPackages: fixtureAgentPackages(),
        server: {
          url: serverUrl,
          status: 'degraded',
          mode: 'fixture',
          version: demoServer.version,
          protocolVersion: demoServer.protocolVersion,
          eventStream: 'fixture',
          lastError: formatControlPlaneConnectionError(error, serverUrl),
        },
      });
    }
  },

  setControlPlaneUrl: async (url, options) => {
    const normalizedUrl = normalizeControlPlaneUrl(url);
    if (!normalizedUrl) return;

    const previousAuthToken = activeAuthToken;
    if (options?.authToken !== undefined) {
      activeAuthToken = options.authToken.trim();
    }

    set({
      client: createRuntimeClient(normalizedUrl, activeAuthToken),
      projects: [],
      sessions: [],
      projectFiles: { status: 'idle', nodes: [] },
      projectChanges: { status: 'idle', changes: [] },
      agentPackages: fixtureAgentPackages(),
      pendingActions: [],
      server: resetRuntimeConnectionState(normalizedUrl),
    });

    try {
      skipDesktopConnectionReadOnce = true;
      await get().initialize();
      const nextServer = get().server;
      if (nextServer.mode !== 'live' || nextServer.status !== 'connected') {
        throw new Error(nextServer.lastError ?? `Unable to connect to Waggle Control Plane at ${normalizedUrl}.`);
      }
      await persistControlPlaneConnection(normalizedUrl, options?.authToken);
    } catch (error) {
      activeAuthToken = previousAuthToken;
      throw error;
    }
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

  archiveProject: async (projectId) => {
    if (get().server.mode === 'fixture') {
      throw new Error('Project archive requires a live Waggle Control Plane connection.');
    }
    await get().client.sdk.projects.archive(projectId);
    await get().refreshProjects();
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

  createProjectSession: async (projectId, options) => {
    if (get().server.mode === 'fixture') {
      throw new Error('Session creation requires a live Waggle Control Plane connection.');
    }

    const agentPackageId = resolveAgentPackageIdForSession(get().agentPackages, options?.agentPackageId);
    if (!agentPackageId) {
      throw new Error('A project AgentPackage is required to create a persistent session. Start a task with the Control Plane default agent, or bind/select an AgentPackage for session management.');
    }

    const sessionId = createDesktopSessionId();
    const request: CreateProjectSessionRequest = {
      id: sessionId,
      agentPackageId,
      actorRef: 'desktop:user',
      metadata: {
        title: options?.title?.trim() || 'New Waggle task',
        surface: 'waggle-desktop',
        mode: 'direct',
      },
    };

    await get().client.sdk.projects.createSession(projectId, request);
    await get().refreshProjectSessions(projectId);
    return sessionId;
  },

  closeProjectSession: async (projectId, sessionId) => {
    if (get().server.mode === 'fixture') {
      throw new Error('Session close requires a live Waggle Control Plane connection.');
    }
    await get().client.sdk.projects.closeSession(projectId, sessionId, { closedBy: 'desktop:user' });
    await get().refreshProjectSessions(projectId);
  },

  updateProjectSessionTitle: async (projectId, sessionId, title) => {
    if (get().server.mode === 'fixture') {
      throw new Error('Session rename requires a live Waggle Control Plane connection.');
    }

    const normalizedTitle = title.trim();
    if (!normalizedTitle) {
      throw new Error('Session title cannot be empty.');
    }

    const currentSession = await get().client.sdk.projects.getSession(projectId, sessionId);
    const currentSessionRecord = jsonRecord(currentSession);
    const nestedSessionRecord = jsonRecord(currentSessionRecord?.session);
    const existingMetadata = jsonRecord(currentSessionRecord?.metadata) ?? jsonRecord(nestedSessionRecord?.metadata) ?? {};

    await get().client.sdk.sessions.update(sessionId, {
      metadata: {
        ...existingMetadata,
        title: normalizedTitle,
        surface: 'waggle-desktop',
        updatedBy: 'desktop:user',
      },
    });
    await get().refreshProjectSessions(projectId);
  },

  refreshProjectSessions: async (projectId) => {
    if (get().server.mode === 'fixture') {
      set({ sessions: fixtureSessions() });
      return;
    }
    if (!projectId) {
      set({ sessions: [] });
      return;
    }

    try {
      const response = await get().client.sdk.projects.listSessions(projectId);
      const sessions = await Promise.all(response.sessions.map(async (session) => {
        const runs = await get().client.sdk.sessions.runs(session.sessionId).catch(() => undefined);
        return mapSession(session, extractLatestRunId(runs));
      }));
      set({ sessions });
    } catch (error) {
      set((state) => ({
        sessions: [],
        server: { ...state.server, status: 'degraded', lastError: error instanceof Error ? error.message : 'Unable to refresh sessions.' },
      }));
    }
  },

  refreshProjectFiles: async (projectId, runId) => {
    if (get().server.mode === 'fixture') {
      set({ projectFiles: fixtureProjectFiles() });
      return;
    }
    if (!projectId) {
      set({ projectFiles: { status: 'idle', nodes: [] } });
      return;
    }

    set({ projectFiles: { status: 'loading', nodes: [] } });
    try {
      await get().client.sdk.projects.filesystem(projectId);
      const artifacts = await get().client.sdk.projects.artifacts(projectId).catch(() => ({ projectId, artifacts: [] }));
      const pathRefs = artifacts.artifacts.map(artifactToFilePath);

      if (runId) {
        const [toolCalls, evidence] = await Promise.all([
          get().client.sdk.runs.toolCalls(runId).catch(() => undefined),
          get().client.sdk.runs.evidence(runId).catch(() => undefined),
        ]);
        for (const path of collectPathCandidates(toolCalls)) pathRefs.push({ path, status: 'M', source: 'evidence' });
        for (const path of collectPathCandidates(evidence)) pathRefs.push({ path, status: 'M', source: 'evidence' });
      }

      const nodes = createFileTree(pathRefs);
      set({
        projectFiles: nodes.length > 0
          ? { status: 'ready', nodes }
          : { status: 'unavailable', nodes: [], message: 'The Control Plane SDK exposes filesystem binding and artifacts, but no public file tree/read endpoint yet. Run artifacts and evidence paths will appear here when available.' },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load project files.';
      set({ projectFiles: { status: message.toLowerCase().includes('denied') ? 'denied' : 'error', nodes: [], message } });
    }
  },

  refreshProjectChanges: async (projectId, runId) => {
    if (get().server.mode === 'fixture') {
      set({ projectChanges: fixtureProjectChanges() });
      return;
    }
    if (!projectId) {
      set({ projectChanges: { status: 'idle', changes: [] } });
      return;
    }

    set({ projectChanges: { status: 'loading', changes: [] } });
    try {
      const changes = new Map<string, RuntimeChange>();
      const artifacts = await get().client.sdk.projects.artifacts(projectId).catch(() => ({ projectId, artifacts: [] }));
      for (const artifact of artifacts.artifacts) {
        changes.set(`artifact:${artifact.artifactId}`, {
          id: `artifact:${artifact.artifactId}`,
          path: artifact.path,
          status: 'generated',
          runId: artifact.runId,
          summary: `Generated artifact from tool call ${artifact.toolCallId}.`,
          source: 'artifact',
        });
      }

      if (runId) {
        const [confirmations, toolCalls, evidence] = await Promise.all([
          get().client.listPendingConfirmations(runId).catch(() => []),
          get().client.sdk.runs.toolCalls(runId).catch(() => undefined),
          get().client.sdk.runs.evidence(runId).catch(() => undefined),
        ]);
        for (const confirmation of confirmations) {
          const change = mapConfirmationToChange(confirmation);
          changes.set(`confirmation:${change.id}`, change);
        }
        for (const path of collectPathCandidates(toolCalls)) {
          changes.set(`tool:${path}`, { id: `tool:${path}`, path, status: 'modified', runId, summary: 'Path referenced by run tool calls.', source: 'tool_call' });
        }
        for (const path of collectPathCandidates(evidence)) {
          if (!changes.has(`tool:${path}`)) {
            changes.set(`evidence:${path}`, { id: `evidence:${path}`, path, status: 'unknown', runId, summary: 'Path referenced by run evidence.', source: 'evidence' });
          }
        }
      }

      const nextChanges = Array.from(changes.values());
      set({
        projectChanges: nextChanges.length > 0
          ? { status: 'ready', changes: nextChanges }
          : { status: 'empty', changes: [], message: 'No changed files or artifacts reported by the Control Plane yet.' },
      });
    } catch (error) {
      set({ projectChanges: { status: 'error', changes: [], message: error instanceof Error ? error.message : 'Unable to load changes.' } });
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
      set({ agentPackages });
    } catch (error) {
      set((state) => ({
        agentPackages: [],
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

  decidePendingAction: async (runId, confirmationId, decision) => {
    if (get().server.mode === 'fixture') {
      throw new Error('Demo approval is illustrative. Connect Control Plane to decide confirmations.');
    }
    await get().client.decideConfirmation(runId, confirmationId, {
      decision,
      decidedBy: 'desktop:user',
      reason: decision === 'approve' ? 'Approved once from Waggle Desktop.' : 'Denied from Waggle Desktop.',
      metadata: { surface: 'waggle-desktop', scope: 'once' },
    });
    await get().refreshPendingActions(runId);
  },

  createWorkbenchRun: async (projectId: string, options) => {
    if (get().server.mode === 'fixture') {
      throw new Error('Sending requires a live Waggle Control Plane connection.');
    }

    const runtimeClient = get().client;
    const taskInput = options?.task?.trim() || 'Continue this Waggle Desktop task.';
    const modelRequest: RunModelRequest | undefined = options?.model ? {
      providerId: options.model.providerId,
      modelId: options.model.modelId,
      ...(options.model.baseURL ? { baseUrl: options.model.baseURL } : {}),
      ...(options.model.credentialEnvKey ? { credential: { type: 'env_ref', envKey: options.model.credentialEnvKey } } : {}),
      settings: {
        ...(toRunModelReasoningEffort(options.reasoningEffort) ? { reasoningEffort: toRunModelReasoningEffort(options.reasoningEffort) } : {}),
      },
      reason: `Waggle Desktop Direct Mode model selection (${options.model.source ?? 'session'} preference). Raw model credentials stay outside renderer state and ordinary metadata.`,
    } : undefined;
    const modelReasoningLabel = options?.reasoningEffort ?? 'auto';
    const explicitAgentRequest = {
      ...(options?.agentPackageId ? { agentPackageId: options.agentPackageId } : {}),
      ...(options?.agentId ? { agentId: options.agentId } : {}),
    };

    const explicitSessionId = options?.sessionId && options.sessionId !== 'sdk' ? options.sessionId : undefined;
    let sessionId = explicitSessionId;
    const sessionAgentPackageId = resolveAgentPackageIdForSession(get().agentPackages, options?.agentPackageId);

    if (!sessionId && sessionAgentPackageId) {
      sessionId = await get().createProjectSession(projectId, { agentPackageId: sessionAgentPackageId, title: taskInput.slice(0, 80) });
    }

    if (sessionId) {
      const run = await runtimeClient.sdk.runs.createForSession({
        sessionId,
        input: {
          task: taskInput,
          surface: 'waggle-desktop',
          mode: 'direct',
        },
        ...(modelRequest ? { modelRequest } : {}),
        runOptions: {
          stream: true,
          idempotencyKey: `waggle-desktop:${projectId}:${sessionId}:${Date.now()}`,
        },
        metadata: {
          projectId,
          ...(options?.agentId ? { requestedAgentId: options.agentId } : {}),
          ...(options?.agentPackageId ? { requestedAgentPackageId: options.agentPackageId } : {}),
          ...(modelRequest ? {
            modelProviderId: modelRequest.providerId,
            modelId: modelRequest.modelId,
            reasoningEffort: modelReasoningLabel,
          } : {}),
          featureArea: 'waggle-desktop-reference-client',
        },
      });
      void runtimeClient.sdk.runs.execute(run.id).catch(() => undefined);
      await get().refreshProjectSessions(projectId);
      return { runId: run.id, sessionId };
    }

    const runRequest: CreateProjectRunRequest = {
      projectId,
      ...explicitAgentRequest,
      actorRef: 'desktop:user',
      input: {
        task: options?.task?.trim() || 'Open this Project Workbench and summarize the current run context for Waggle Desktop.',
        surface: 'waggle-desktop',
        mode: 'direct',
      },
      ...(modelRequest ? { modelRequest } : {}),
      providerRequest: {
        reason: 'Waggle Desktop Direct Mode run. Control Plane resolves default AgentPackage/agent when omitted; ProviderResolver may activate only resolved package/agent-declared capabilities.',
      },
      external: {
        featureArea: 'waggle-desktop-reference-client',
        labels: ['direct-mode', 'opencode-like', 'reference-client', options?.agentId ? `agent:${options.agentId}` : 'agent:control-plane-default', ...(modelRequest ? [`model:${modelRequest.providerId}/${modelRequest.modelId}`, `reasoning:${modelReasoningLabel}`] : [])],
      },
      idempotencyKey: `waggle-desktop:${projectId}:${Date.now()}`,
    };

    const run = await runtimeClient.sdk.runs.create(runRequest);

    void runtimeClient.executeRun(run.runId).catch(() => undefined);
    await get().refreshProjectSessions(projectId);
    return { runId: run.runId };
  },
}));
