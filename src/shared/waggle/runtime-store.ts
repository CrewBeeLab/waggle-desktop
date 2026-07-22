import type {
  ClientCompatibilityResponse,
  CreateProjectRequest,
  CreateProjectSessionRequest,
  JsonObject,
  RunModelRequest,
} from '@crewbeelab/waggle-sdk/contracts';
import { create } from 'zustand';
import { extractComposerFileReferences } from '@/features/runs/composer-file-references';
import { createRunModelRequest } from '@/features/runs/composer-run-request';
import {
  createRuntimeClient,
  defaultAuthToken,
  forceFixtureMode,
  formatControlPlaneConnectionError,
  getDesktopApi,
  normalizeControlPlaneUrl,
  persistEventPreference,
  persistControlPlaneConnection,
  readEventPreference,
  readDesktopControlPlaneConnection,
  readStoredControlPlaneUrl,
  resetRuntimeConnectionState,
} from '@/shared/waggle/runtime-connection';
import {
  fixtureAgentPackages,
  fixtureCapabilities,
  fixturePendingActions,
  fixtureProjectChanges,
  fixtureProjectFiles,
  fixtureProjects,
  fixtureSessions,
} from '@/shared/waggle/runtime-fixtures';
import type { RuntimeChange, RuntimeCreateSessionRunRequest, RuntimeProject, RuntimeServer, WaggleDesktopRuntimeClient, WaggleRuntimeState } from '@/shared/waggle/runtime-models';
import {
  findExistingLocalProject,
} from '@/shared/waggle/project-location';
import { retainBackgroundSessions } from '@/shared/waggle/background-session-tracking';
import {
  artifactToFilePath,
  basenameFromPath,
  capabilityFromBootstrap,
  collectDiffReferences,
  collectPathCandidates,
  createDesktopSessionId,
  createFileTree,
  extractPackageList,
  isRunnableAgentPackage,
  isOpenProjectSession,
  jsonRecord,
  mapConfirmation,
  mapConfirmationToChange,
  mapProject,
  mapRunDiffFile,
  mapSession,
  mergeSessionRunState,
  resolveAgentPackageIdForSession,
  titleFromFirstUserMessage,
} from '@/shared/waggle/runtime-projections';

export type {
  CreateProjectOptions,
  CreateProjectSessionOptions,
  CreateWorkbenchRunOptions,
  CreateWorkbenchRunResult,
  RuntimeAgentPackage,
  RuntimeCapability,
  RuntimeChange,
  RuntimeChangesState,
  RuntimeDataStatus,
  RuntimeFileNode,
  RuntimePendingAction,
  RuntimeProject,
  RuntimeProjectFilesState,
  RuntimeServer,
  RuntimeSession,
} from '@/shared/waggle/runtime-models';

let activeAuthToken = defaultAuthToken;
let activeDesktopProfileId: string | undefined;
let skipDesktopConnectionReadOnce = false;
let runtimeInitializationInFlight: Promise<void> | undefined;
let projectSessionsRequestVersion = 0;
const projectSessionRefreshes = new Map<string, Promise<void>>();
let pendingActionsRequestVersion = 0;
interface PendingActionsRefreshEntry {
  client: WaggleDesktopRuntimeClient;
  requestVersion: number;
  promise: Promise<void>;
}
const pendingActionsRefreshes = new Map<string, PendingActionsRefreshEntry>();

const initialApiBaseUrl = readStoredControlPlaneUrl();
const initialEventPreference = readEventPreference();
const initialClient = createRuntimeClient(initialApiBaseUrl, defaultAuthToken, initialEventPreference);

const localFilesystemBoundaryMessage =
  'The connected Waggle Control Plane cannot access the selected local folder. Waggle Desktop binds local folders as process_local desktop workspaces, so the Control Plane or Desktop sidecar must run where it can directly access the selected path. It will not substitute a Docker container path such as /tmp or /app. Run a local Desktop sidecar, or mount this folder into the Control Plane container with an explicit host-to-container path mapping and use the container path, then create/open the Project again.';

const changeSourceRank: Record<RuntimeChange['source'], number> = {
  evidence: 0,
  tool_call: 1,
  artifact: 2,
  confirmation: 3,
  fixture: 4,
  diff: 5,
};

const upsertRuntimeChange = (changes: Map<string, RuntimeChange>, change: RuntimeChange) => {
  const existing = changes.get(change.path);
  if (!existing) {
    changes.set(change.path, change);
    return;
  }
  const primary = changeSourceRank[change.source] >= changeSourceRank[existing.source] ? change : existing;
  const secondary = primary === change ? existing : change;
  const diff = primary.diff ?? secondary.diff;
  const confirmationSummary = change.source === 'confirmation'
    ? change.summary
    : existing.source === 'confirmation'
      ? existing.summary
      : undefined;
  changes.set(change.path, {
    ...secondary,
    ...primary,
    status: existing.status === 'pending' || change.status === 'pending' ? 'pending' : primary.status,
    summary: confirmationSummary ?? primary.summary,
    ...(diff ? { diff, diffUnavailableReason: undefined } : {}),
  });
};

const isLiveConnection = (server: RuntimeServer) => server.mode === 'live' && server.status === 'connected';

const requireLiveConnection = (server: RuntimeServer, operation: string) => {
  if (!isLiveConnection(server)) {
    throw new Error(`${operation} requires a live Waggle Control Plane connection.`);
  }
};

const parseProjectIdFromCreateResponse = (payload: unknown) => {
  const root = jsonRecord(payload);
  const project = jsonRecord(root?.project);
  const projectId = project?.projectId ?? project?.id;
  return typeof projectId === 'string' && projectId.trim() ? projectId : undefined;
};

const createProjectViaHttp = async (apiBaseUrl: string, authToken: string, request: CreateProjectRequest) => {
  const headers = new Headers();
  headers.set('accept', 'application/json');
  headers.set('content-type', 'application/json');
  if (authToken.trim()) headers.set('authorization', `Bearer ${authToken.trim()}`);

  const response = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/waggle/v1/projects`, {
    method: 'POST',
    headers,
    body: JSON.stringify(request),
  });
  const responseText = await response.text();
  let payload: unknown = undefined;
  if (responseText.trim()) {
    try {
      payload = JSON.parse(responseText);
    } catch (error) {
      payload = { raw: responseText, parseError: error instanceof Error ? error.message : String(error) };
    }
  }

  if (!response.ok) {
    const detail = responseText.trim() ? ` ${responseText}` : '';
    throw new Error(`Waggle Project create failed: ${response.status}${detail}`);
  }

  const projectId = parseProjectIdFromCreateResponse(payload);
  if (!projectId) {
    throw new Error('Waggle Project create response did not include project.projectId.');
  }
  return projectId;
};

function errorTextCandidates(error: unknown) {
  const errorRecord = jsonRecord(error);
  const responseBody = jsonRecord(errorRecord?.responseBody);
  return [
    error instanceof Error ? error.message : typeof error === 'string' ? error : undefined,
    responseBody?.message,
    responseBody?.code,
    responseBody?.error,
  ].filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
}

function isLocalFilesystemVisibilityError(error: unknown) {
  const normalized = errorTextCandidates(error).join(' ').toLowerCase();
  return (
    (normalized.includes('enoent') && normalized.includes('stat')) ||
    normalized.includes('no such file or directory') ||
    normalized.includes('host_path_not_accessible_from_container') ||
    normalized.includes('workspace_shell_requires_local_filesystem') ||
    normalized.includes('workspace_shell_requires_filesystem') ||
    normalized.includes('shell_requires_filesystem')
  );
}

function localFilesystemAccessError(error: unknown, rootPath?: string) {
  const detail = errorTextCandidates(error).find((value) => value.toLowerCase().includes('host_path_not_accessible_from_container'))
    ?? errorTextCandidates(error)[0]
    ?? 'Unknown filesystem error.';
  const pathMessage = rootPath ? ` Selected folder: ${rootPath}.` : '';
  return new Error(`${localFilesystemBoundaryMessage}${pathMessage} Backend detail: ${detail}`);
}

export const useWaggleRuntimeStore = create<WaggleRuntimeState>((set, get) => ({
  client: initialClient,
  server: resetRuntimeConnectionState(initialApiBaseUrl),
  runtimeFailureRevision: 0,
  projectsStatus: forceFixtureMode ? 'fixture' : 'idle',
  projects: forceFixtureMode ? fixtureProjects() : [],
  sessions: forceFixtureMode ? fixtureSessions() : [],
  backgroundSessions: [],
  backgroundSessionWatchLimitReached: false,
  activeTaskSnapshotStatus: 'idle',
  sessionsProjectId: undefined,
  projectFiles: forceFixtureMode ? fixtureProjectFiles() : { status: 'idle', nodes: [] },
  projectChanges: forceFixtureMode ? fixtureProjectChanges() : { status: 'idle', changes: [] },
  agentPackages: forceFixtureMode ? fixtureAgentPackages() : [],
  capabilities: forceFixtureMode ? fixtureCapabilities() : [],
  pendingActions: forceFixtureMode ? fixturePendingActions() : [],
  confirmationDecisionsInFlight: {},
  runTransports: {},
  runEventCursors: {},
  eventPreference: initialEventPreference,
  setRunTransport: (runId, status) => set((state) => {
    const runTransports = { ...state.runTransports };
    if (status) runTransports[runId] = status;
    else delete runTransports[runId];
    const nextCursor = status?.lastSequence ?? 0;
    return {
      runTransports,
      ...(nextCursor > (state.runEventCursors[runId] ?? 0)
        ? { runEventCursors: { ...state.runEventCursors, [runId]: nextCursor } }
        : {}),
    };
  }),
  setRunEventCursor: (runId, sequence) => set((state) => (
    Number.isSafeInteger(sequence) && sequence > (state.runEventCursors[runId] ?? 0)
      ? { runEventCursors: { ...state.runEventCursors, [runId]: sequence } }
      : state
  )),
  setEventPreference: (eventPreference) => {
    persistEventPreference(eventPreference);
    set((state) => ({
      eventPreference,
      runTransports: {},
      runEventCursors: {},
      client: createRuntimeClient(state.server.url, activeAuthToken, eventPreference),
    }));
  },
  clearServerError: () => set((state) => ({ server: { ...state.server, lastError: undefined } })),
  updateSessionRunState: (sessionId, update) => set((state) => ({
    sessions: state.sessions.map((session) => session.id === sessionId ? mergeSessionRunState(session, update) : session),
    backgroundSessions: state.backgroundSessions.map((session) => session.id === sessionId ? mergeSessionRunState(session, update) : session),
  })),
  forgetBackgroundSession: (sessionId) => set((state) => ({
    backgroundSessions: state.backgroundSessions.filter((session) => session.id !== sessionId),
  })),
  applyActiveTaskSnapshot: (snapshot) => set((state) => {
    const foregroundRunIds = new Set(state.sessions.flatMap((session) => session.runId ? [session.runId] : []));
    const runEventCursors = { ...state.runEventCursors };
    for (const [runId, sequence] of Object.entries(snapshot.cursors)) {
      runEventCursors[runId] = Math.max(runEventCursors[runId] ?? 0, sequence);
    }
    return {
      backgroundSessions: snapshot.sessions.filter((session) => !foregroundRunIds.has(session.runId ?? '')),
      backgroundSessionWatchLimitReached: snapshot.limitReached,
      runEventCursors,
      activeTaskSnapshotStatus: 'ready',
    };
  }),
  setActiveTaskSnapshotStatus: (activeTaskSnapshotStatus) => set({ activeTaskSnapshotStatus }),

  initialize: async () => {
    if (runtimeInitializationInFlight) return runtimeInitializationInFlight;
    projectSessionsRequestVersion += 1;
    projectSessionRefreshes.clear();
    const initialization = (async () => {
    if (forceFixtureMode) {
      set((state) => ({
        projectsStatus: 'fixture',
        server: { ...state.server, status: 'degraded', mode: 'fixture', lastError: 'Demo mode forced by VITE_WAGGLE_FIXTURE_MODE=1.' },
        runtimeFailureRevision: state.runtimeFailureRevision + 1,
      }));
      return;
    }

    const desktopConnection = skipDesktopConnectionReadOnce ? undefined : await readDesktopControlPlaneConnection();
    skipDesktopConnectionReadOnce = false;
    if (desktopConnection?.apiBaseUrl) {
      activeAuthToken = desktopConnection.authToken;
      activeDesktopProfileId = desktopConnection.profileId;
      set({
        client: createRuntimeClient(desktopConnection.apiBaseUrl, activeAuthToken, get().eventPreference),
        server: resetRuntimeConnectionState(desktopConnection.apiBaseUrl),
      });
    }

    const runtimeClient = get().client;
    const serverUrl = get().server.url;

    set((state) => ({ projectsStatus: 'loading', server: { ...state.server, status: 'connecting', mode: 'live', lastError: undefined } }));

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
      const mappedProjects = projects.projects.map(mapProject);

      set({
        bootstrap,
        compatibility,
        doctor,
        projectsStatus: projects.projects.length > 0 ? 'ready' : 'empty',
        projects: mappedProjects,
        sessions: [],
        backgroundSessions: [],
        backgroundSessionWatchLimitReached: false,
        activeTaskSnapshotStatus: 'idle',
        sessionsProjectId: undefined,
        projectFiles: { status: 'idle', nodes: [] },
        projectChanges: { status: 'idle', changes: [] },
        pendingActions: [],
        confirmationDecisionsInFlight: {},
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
        projectsStatus: 'error',
        projects: [],
        sessions: [],
        backgroundSessions: [],
        backgroundSessionWatchLimitReached: false,
        activeTaskSnapshotStatus: 'idle',
        sessionsProjectId: undefined,
        projectFiles: { status: 'idle', nodes: [], message: 'Connect to a live Control Plane to load project files.' },
        projectChanges: { status: 'idle', changes: [], message: 'Connect to a live Control Plane to load changes.' },
        bootstrap: undefined,
        compatibility: undefined,
        doctor: undefined,
        capabilities: [],
        pendingActions: [],
        confirmationDecisionsInFlight: {},
        agentPackages: [],
        server: {
          url: serverUrl,
          status: 'disconnected',
          mode: 'offline',
          version: 'unavailable',
          protocolVersion: 'unavailable',
          eventStream: 'unavailable',
          lastError: formatControlPlaneConnectionError(error, serverUrl),
        },
        runtimeFailureRevision: get().runtimeFailureRevision + 1,
      });
    }
    })();
    runtimeInitializationInFlight = initialization;
    try {
      await initialization;
    } finally {
      if (runtimeInitializationInFlight === initialization) runtimeInitializationInFlight = undefined;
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
      client: createRuntimeClient(normalizedUrl, activeAuthToken, get().eventPreference),
      projectsStatus: 'loading',
      projects: [],
      sessions: [],
      backgroundSessions: [],
      backgroundSessionWatchLimitReached: false,
      activeTaskSnapshotStatus: 'idle',
      sessionsProjectId: undefined,
      projectFiles: { status: 'idle', nodes: [] },
      projectChanges: { status: 'idle', changes: [] },
      agentPackages: fixtureAgentPackages(),
      pendingActions: [],
      confirmationDecisionsInFlight: {},
      runEventCursors: {},
      server: resetRuntimeConnectionState(normalizedUrl),
    });

    try {
      skipDesktopConnectionReadOnce = true;
      await get().initialize();
      const nextServer = get().server;
      if (nextServer.mode !== 'live' || nextServer.status !== 'connected') {
        throw new Error(nextServer.lastError ?? `Unable to connect to Waggle Control Plane at ${normalizedUrl}.`);
      }
      activeDesktopProfileId = await persistControlPlaneConnection(normalizedUrl, options?.authToken, activeDesktopProfileId);
    } catch (error) {
      activeAuthToken = previousAuthToken;
      throw error;
    }
  },

  clearControlPlaneToken: async () => {
    const desktop = getDesktopApi();
    if (desktop) {
      const profileId = activeDesktopProfileId ?? (await desktop.serverProfiles.getActive().catch(() => undefined))?.id;
      if (profileId) await desktop.secureToken.clear(profileId);
    }
    activeAuthToken = '';
    set((state) => ({
      client: createRuntimeClient(state.server.url, '', state.eventPreference),
      runTransports: {},
    }));
    await get().initialize();
  },

  createProject: async (options) => {
    const normalizedRootPath = options?.rootPath?.trim();
    requireLiveConnection(get().server, 'Project creation');

    if (normalizedRootPath) {
      const currentProjects = get().projects;
      const existingProject = findExistingLocalProject(currentProjects, normalizedRootPath);
      if (existingProject) return existingProject.id;
    }

    const request: CreateProjectRequest = {
      displayName: options?.displayName?.trim() || (normalizedRootPath ? basenameFromPath(normalizedRootPath) : 'Untitled Waggle Project'),
      templateId: 'desktop-default',
      metadata: {
        createdFromTemplate: 'desktop-default',
        labels: normalizedRootPath ? ['desktop', 'local-filesystem', 'process-local'] : ['desktop', 'managed-workspace'],
      },
      filesystem: normalizedRootPath
        ? {
            driver: 'process_local',
            placement: 'desktop_local',
            rootRef: normalizedRootPath,
            displayPath: normalizedRootPath,
            accessMode: 'staged_write',
            shellMode: 'ask',
          }
        : {
            driver: 'managed_workspace',
            placement: 'server_managed',
            accessMode: 'staged_write',
            shellMode: 'ask',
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

    try {
      const projectId = await createProjectViaHttp(get().server.url, activeAuthToken, request);
      await get().refreshProjects();
      return projectId;
    } catch (error) {
      if (normalizedRootPath && isLocalFilesystemVisibilityError(error)) {
        throw localFilesystemAccessError(error, normalizedRootPath);
      }
      throw error;
    }
  },

  archiveProject: async (projectId) => {
    requireLiveConnection(get().server, 'Project archive');
    await get().client.sdk.projects.archive(projectId);
    await get().refreshProjects();
  },

  refreshProjects: async () => {
    const server = get().server;
    if (server.mode === 'fixture') {
      set({ projectsStatus: 'fixture' });
      return;
    }
    if (!isLiveConnection(server)) {
      set({ projectsStatus: 'error', projects: [] });
      return;
    }

    set({ projectsStatus: 'loading' });
    try {
      const runtimeClient = get().client;
      const projects = await runtimeClient.listProjects();
      const mappedProjects = projects.projects.map(mapProject);
      set({ projectsStatus: projects.projects.length > 0 ? 'ready' : 'empty', projects: mappedProjects });
    } catch (error) {
      set((state) => ({
        projectsStatus: 'error',
        server: { ...state.server, status: 'degraded', lastError: error instanceof Error ? error.message : 'Unable to refresh projects.' },
        runtimeFailureRevision: state.runtimeFailureRevision + 1,
      }));
    }
  },

  createProjectSession: async (projectId, options) => {
    requireLiveConnection(get().server, 'Session creation');

    const agentPackageId = resolveAgentPackageIdForSession(get().agentPackages, options?.agentPackageId);
    if (!agentPackageId) {
      throw new Error('A project AgentPackage is required to create a persistent session. Start a task with the Control Plane default agent, or bind/select an AgentPackage for session management.');
    }
    const selectedAgentPackage = get().agentPackages.find((agentPackage) => agentPackage.id === agentPackageId);
    if (selectedAgentPackage && !isRunnableAgentPackage(selectedAgentPackage)) {
      throw new Error(`AgentPackage ${selectedAgentPackage.displayName} cannot start runs because it does not declare a default runnable agent.`);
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
        ...(options?.agentId ? { agentId: options.agentId } : {}),
      },
    };

    try {
      await get().client.sdk.projects.createSession(projectId, request);
    } catch (error) {
      if (isLocalFilesystemVisibilityError(error)) {
        throw localFilesystemAccessError(error);
      }
      throw error;
    }
    await get().refreshProjectSessions(projectId);
    return sessionId;
  },

  archiveProjectSession: async (projectId, sessionId) => {
    requireLiveConnection(get().server, 'Session archive');
    await get().client.sdk.projects.archiveSession(projectId, sessionId, { archivedBy: 'desktop:user' });
    await get().refreshProjectSessions(projectId);
  },

  updateProjectSessionTitle: async (projectId, sessionId, title) => {
    requireLiveConnection(get().server, 'Session rename');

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
    const server = get().server;
    if (server.mode === 'fixture') {
      set((state) => {
        const retained = retainBackgroundSessions(state.backgroundSessions, state.sessions, projectId);
        return {
          sessions: fixtureSessions(),
          backgroundSessions: retained.sessions,
          backgroundSessionWatchLimitReached: state.backgroundSessionWatchLimitReached || retained.limitReached,
          sessionsProjectId: projectId,
        };
      });
      return;
    }
    if (!isLiveConnection(server)) {
      set({ sessions: [], backgroundSessions: [], backgroundSessionWatchLimitReached: false, sessionsProjectId: projectId });
      return;
    }
    if (!projectId) {
      set((state) => {
        const retained = retainBackgroundSessions(state.backgroundSessions, state.sessions);
        return {
          sessions: [],
          backgroundSessions: retained.sessions,
          backgroundSessionWatchLimitReached: state.backgroundSessionWatchLimitReached || retained.limitReached,
          sessionsProjectId: undefined,
        };
      });
      return;
    }

    if (get().sessionsProjectId !== projectId) {
      set((state) => {
        const retained = retainBackgroundSessions(state.backgroundSessions, state.sessions, projectId);
        return {
          sessions: [],
          backgroundSessions: retained.sessions,
          backgroundSessionWatchLimitReached: state.backgroundSessionWatchLimitReached || retained.limitReached,
          sessionsProjectId: projectId,
        };
      });
    }

    const existingRefresh = projectSessionRefreshes.get(projectId);
    if (existingRefresh) return existingRefresh;

    const requestVersion = ++projectSessionsRequestVersion;
    const refresh = (async () => {
      try {
        const response = await get().client.sdk.projects.listSessions(projectId);
        const openSessions = response.sessions.filter(isOpenProjectSession);
        const sessionIdsWithRunSummary = new Set(openSessions
          .filter((session) => Boolean(session.latestRunSummary))
          .map((session) => session.sessionId || session.id));
        const currentRunIds = new Map(get().sessions.map((session) => [session.id, session.runId]));
        const sessions = openSessions.map((session) => mapSession(
          session,
          projectId,
          currentRunIds.get(session.sessionId || session.id),
        ));
        if (requestVersion !== projectSessionsRequestVersion) return;
        set((state) => {
          const latestSessions = new Map(
            state.sessionsProjectId === projectId
              ? state.sessions.map((session) => [session.id, session])
              : [],
          );
          const retained = retainBackgroundSessions(state.backgroundSessions, [], projectId);
          return {
            sessionsProjectId: projectId,
            backgroundSessions: retained.sessions,
            backgroundSessionWatchLimitReached: state.backgroundSessionWatchLimitReached || retained.limitReached,
            sessions: sessions.map((session) => {
              const latest = latestSessions.get(session.id);
              const runId = session.runId ?? latest?.runId;
              const latestTime = latest ? new Date(latest.updatedAt).getTime() : Number.NaN;
              const serverTime = new Date(session.updatedAt).getTime();
              const latestIsNewer = Boolean(
                latest
                && latest.runId === runId
                && (
                  !sessionIdsWithRunSummary.has(session.id)
                  || latestTime > serverTime
                  || (latestTime === serverTime && session.status === 'ready' && (latest.status !== 'ready' || latest.pendingActions > 0))
                ),
              );
              return latestIsNewer
                ? {
                    ...session,
                    runId,
                    status: latest.status,
                    pendingActions: latest.pendingActions,
                    updatedAt: latest.updatedAt,
                    lastMessagePreview: latest.lastMessagePreview ?? session.lastMessagePreview,
                  }
                : { ...session, runId };
            }),
          };
        });
      } catch (error) {
        if (requestVersion !== projectSessionsRequestVersion) return;
        set((state) => ({
          sessions: state.sessionsProjectId === projectId ? state.sessions : [],
          sessionsProjectId: projectId,
          server: { ...state.server, lastError: error instanceof Error ? error.message : 'Unable to refresh sessions.' },
          runtimeFailureRevision: state.runtimeFailureRevision + 1,
        }));
      }
    })();

    projectSessionRefreshes.set(projectId, refresh);
    try {
      await refresh;
    } finally {
      if (projectSessionRefreshes.get(projectId) === refresh) projectSessionRefreshes.delete(projectId);
    }
  },

  refreshProjectFiles: async (projectId, runId) => {
    const server = get().server;
    if (server.mode === 'fixture') {
      set({ projectFiles: { ...fixtureProjectFiles(), projectId } });
      return;
    }
    if (!isLiveConnection(server)) {
      set({ projectFiles: { projectId, status: 'unavailable', nodes: [], message: 'Project files are unavailable while the Control Plane is disconnected.' } });
      return;
    }
    if (!projectId) {
      set({ projectFiles: { status: 'idle', nodes: [] } });
      return;
    }

    set({ projectFiles: { projectId, status: 'loading', nodes: [] } });
    try {
      const actorRef = get().sessions.find((session) => session.projectId === projectId)?.actorRef ?? 'desktop:user';
      const entries: Array<{ path: string; name: string; kind: 'file' | 'directory' | 'other'; size?: number; modifiedAt?: string }> = [];
      let cursor: string | undefined;
      let truncated = false;
      for (let page = 0; page < 4; page += 1) {
        const response = await get().client.sdk.projects.files(projectId, { actorRef, path: '.', depth: 6, limit: 500, cursor });
        entries.push(...response.entries);
        cursor = response.nextCursor;
        truncated = response.truncated;
        if (!cursor) break;
      }
      const nodes = createFileTree(entries.map((entry) => ({ ...entry, source: 'workspace' as const })));
      set({
        projectFiles: nodes.length > 0
          ? { projectId, status: 'ready', nodes, ...(truncated ? { message: `Showing the first ${entries.length} governed workspace entries.` } : {}) }
          : { projectId, status: 'empty', nodes: [], message: 'This governed workspace has no visible files.' },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load project files.';
      const normalized = message.toLowerCase();
      set({ projectFiles: { projectId, status: normalized.includes('denied') || normalized.includes('secret_redacted') ? 'denied' : normalized.includes('404') || normalized.includes('not_found') ? 'unavailable' : 'error', nodes: [], message } });
    }
  },

  refreshProjectChanges: async (projectId, runId) => {
    const server = get().server;
    if (server.mode === 'fixture') {
      set({ projectChanges: fixtureProjectChanges() });
      return;
    }
    if (!isLiveConnection(server)) {
      set({ projectChanges: { status: 'unavailable', changes: [], message: 'Project changes are unavailable while the Control Plane is disconnected.' } });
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
        upsertRuntimeChange(changes, {
          id: `artifact:${artifact.artifactId}`,
          path: artifact.path,
          status: 'generated',
          runId: artifact.runId,
          summary: `Generated artifact from tool call ${artifact.toolCallId}.`,
          source: 'artifact',
        });
      }

      if (runId) {
        const [confirmations, evidence] = await Promise.all([
          get().client.listPendingConfirmations(runId).catch(() => []),
          get().client.sdk.runs.evidence(runId).catch(() => undefined),
        ]);
        for (const confirmation of confirmations) {
          const change = mapConfirmationToChange(confirmation);
          upsertRuntimeChange(changes, change);
        }
        for (const path of collectPathCandidates(evidence)) {
          upsertRuntimeChange(changes, { id: `evidence:${path}`, path, status: 'unknown', runId, summary: 'Path referenced by run evidence.', source: 'evidence' });
        }

        const diffReferences = collectDiffReferences([confirmations, evidence]);
        for (const reference of diffReferences) {
          const diffSummary = await get().client.sdk.runs.diff(runId, reference.diffId).catch(() => undefined);
          const summaryReferences = collectDiffReferences([reference, diffSummary]);
          const paths = Array.from(new Set(summaryReferences.flatMap((item) => item.paths))).slice(0, 100);
          const summary = summaryReferences.find((item) => item.summary)?.summary ?? reference.summary;
          const summaryRecord = jsonRecord(diffSummary);
          const summaryFiles = Array.isArray(summaryRecord?.changedFiles) ? summaryRecord.changedFiles : [];
          for (const path of paths) {
            const summaryFile = summaryFiles.find((candidate) => jsonRecord(candidate)?.path === path);
            const change = mapRunDiffFile(runId, reference.diffId, { file: summaryFile ?? { path } }, path, summary);
            upsertRuntimeChange(changes, { ...change, diffStatus: 'idle', diffUnavailableReason: undefined });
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

  loadProjectChangeDiff: async (runId, diffId, path) => {
    if (!isLiveConnection(get().server)) return;
    const existing = get().projectChanges.changes.find((change) => change.path === path && change.diffId === diffId);
    if (!existing || existing.diffStatus === 'loading' || existing.diffStatus === 'ready') return;
    set((state) => ({
      projectChanges: {
        ...state.projectChanges,
        changes: state.projectChanges.changes.map((change) => change.path === path && change.diffId === diffId
          ? { ...change, diffStatus: 'loading', diffUnavailableReason: undefined }
          : change),
      },
    }));
    try {
      const response = await get().client.sdk.runs.diffFile(runId, diffId, path);
      const loaded = mapRunDiffFile(runId, diffId, response, path, existing.summary);
      set((state) => ({
        projectChanges: {
          ...state.projectChanges,
          changes: state.projectChanges.changes.map((change) => change.path === path && change.diffId === diffId
            ? { ...change, ...loaded, status: change.status === 'pending' ? 'pending' : loaded.status }
            : change),
        },
      }));
    } catch (error) {
      set((state) => ({
        projectChanges: {
          ...state.projectChanges,
          changes: state.projectChanges.changes.map((change) => change.path === path && change.diffId === diffId
            ? { ...change, diff: undefined, diffStatus: 'error', diffUnavailableReason: error instanceof Error ? error.message : 'Unable to load governed diff content.' }
            : change),
        },
      }));
    }
  },

  refreshAgentPackages: async (projectId?: string) => {
    const server = get().server;
    if (server.mode === 'fixture') {
      set({ agentPackages: fixtureAgentPackages() });
      return;
    }
    if (!isLiveConnection(server)) {
      set({ agentPackages: [] });
      return;
    }

    try {
      const packageList = await get().client.listAgentPackages(projectId);
      const agentPackages = extractPackageList(packageList);
      set({ agentPackages });
    } catch (error) {
      set((state) => ({
        agentPackages: state.agentPackages,
        server: { ...state.server, lastError: error instanceof Error ? error.message : 'Unable to refresh AgentPackages.' },
        runtimeFailureRevision: state.runtimeFailureRevision + 1,
      }));
    }
  },

  refreshDiagnostics: async () => {
    if (!isLiveConnection(get().server)) return;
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
        runtimeFailureRevision: state.runtimeFailureRevision + 1,
      }));
    }
  },

  refreshPendingActions: async (runId?: string) => {
    const server = get().server;
    if (server.mode === 'fixture') {
      pendingActionsRequestVersion += 1;
      set({ pendingActions: fixturePendingActions() });
      return;
    }
    if (!isLiveConnection(server)) {
      pendingActionsRequestVersion += 1;
      set({ pendingActions: [] });
      return;
    }

    if (!runId) {
      pendingActionsRequestVersion += 1;
      set({ pendingActions: [] });
      return;
    }

    const client = get().client;
    const existing = pendingActionsRefreshes.get(runId);
    if (existing?.client === client && existing.requestVersion === pendingActionsRequestVersion) return existing.promise;

    const requestVersion = ++pendingActionsRequestVersion;
    const entry = { client, requestVersion, promise: Promise.resolve() } satisfies PendingActionsRefreshEntry;
    entry.promise = (async () => {
      try {
        const confirmations = await client.listPendingConfirmations(runId);
        if (pendingActionsRequestVersion === requestVersion && get().client === client) {
          set({ pendingActions: confirmations.map(mapConfirmation) });
        }
      } catch {
        if (pendingActionsRequestVersion === requestVersion && get().client === client) {
          set({ pendingActions: [] });
        }
      } finally {
        if (pendingActionsRefreshes.get(runId) === entry) pendingActionsRefreshes.delete(runId);
      }
    })();
    pendingActionsRefreshes.set(runId, entry);
    return entry.promise;
  },

  decidePendingAction: async (runId, confirmationId, decision) => {
    requireLiveConnection(get().server, 'Approval decisions');
    if (get().confirmationDecisionsInFlight[confirmationId]) return;
    set((state) => ({
      confirmationDecisionsInFlight: { ...state.confirmationDecisionsInFlight, [confirmationId]: decision },
    }));
    try {
      await get().client.decideConfirmation(runId, confirmationId, {
        decision,
        decidedBy: 'desktop:user',
        reason: decision === 'approve' ? 'Approved once from Waggle Desktop.' : 'Denied from Waggle Desktop.',
        metadata: { surface: 'waggle-desktop', scope: 'once' },
      });
      await get().refreshPendingActions(runId);
    } finally {
      set((state) => {
        const confirmationDecisionsInFlight = { ...state.confirmationDecisionsInFlight };
        delete confirmationDecisionsInFlight[confirmationId];
        return { confirmationDecisionsInFlight };
      });
    }
  },

  createWorkbenchRun: async (projectId: string, options) => {
    requireLiveConnection(get().server, 'Sending');

    const runtimeClient = get().client;
    const taskInput = options?.task?.trim() || 'Continue this Waggle Desktop task.';
    const knownFilePaths = new Set(
      get().projectFiles.projectId === projectId
        ? get().projectFiles.nodes.filter((file) => file.kind === 'file').map((file) => file.path)
        : [],
    );
    const fileReferences = extractComposerFileReferences(taskInput).filter((path) => knownFilePaths.has(path));
    const waggleAuthProviderId = options?.model?.credentialRef?.match(/^\{waggle_auth:([^}]+)\}$/)?.[1] ?? options?.model?.providerId;
    const inlineModelSecret = options?.model?.credentialSource === 'waggle_auth' && waggleAuthProviderId && window.waggleDesktop
      ? await window.waggleDesktop.waggleConfig.getAuthKey(waggleAuthProviderId)
      : undefined;
    const modelCredential: RunModelRequest['credential'] | undefined = inlineModelSecret
      ? { type: 'inline_api_key', apiKey: inlineModelSecret, persist: false }
      : options?.model?.credentialEnvKey
        ? { type: 'env_ref', envKey: options.model.credentialEnvKey }
        : undefined;
    if (options?.model?.credentialSource === 'waggle_auth' && !inlineModelSecret) {
      throw new Error(`Local Waggle auth key is missing for provider ${waggleAuthProviderId}. Re-save the model provider in Desktop settings.`);
    }
    const modelRequest = createRunModelRequest({
      model: options?.model,
      reasoningEffort: options?.reasoningEffort,
      credential: modelCredential,
    });
    const modelReasoningLabel = options?.reasoningEffort ?? 'auto';
    const explicitSessionId = options?.sessionId && options.sessionId !== 'sdk' ? options.sessionId : undefined;
    let sessionId = explicitSessionId;
    if (explicitSessionId) {
      const sessionResponse = await runtimeClient.sdk.projects.getSession(projectId, explicitSessionId).catch(() => undefined);
      const sessionRecord = jsonRecord(sessionResponse);
      const nestedSessionRecord = jsonRecord(sessionRecord?.session) ?? sessionRecord;
      const sessionStatus = typeof nestedSessionRecord?.status === 'string' ? nestedSessionRecord.status : '';
      if (!nestedSessionRecord || !isOpenProjectSession({ status: sessionStatus })) {
        throw new Error('This session is archived or unavailable. Choose an active session or create a new one before sending.');
      }
    }
    if (!sessionId && get().agentPackages.every((agentPackage) => agentPackage.origin !== 'sdk')) {
      await get().refreshAgentPackages(projectId);
    }
    const sessionAgentPackageId = resolveAgentPackageIdForSession(get().agentPackages, options?.agentPackageId);

    if (!sessionId && sessionAgentPackageId) {
      const sessionTitle = titleFromFirstUserMessage(taskInput);
      sessionId = await get().createProjectSession(projectId, { agentPackageId: sessionAgentPackageId, agentId: options?.agentId, title: sessionTitle });
    }

    if (sessionId) {
      const runRequest: RuntimeCreateSessionRunRequest = {
        sessionId,
        ...(options?.agentId ? { agentId: options.agentId } : {}),
        ...(options?.agentPackageId ? { agentPackageId: options.agentPackageId } : {}),
        input: {
          task: taskInput,
          surface: 'waggle-desktop',
          mode: 'direct',
          ...(fileReferences.length > 0 ? { fileReferences } : {}),
        },
        ...(fileReferences.length > 0 ? {
          contextPatch: {
            fileReferences: fileReferences.map((path) => ({ path, source: 'waggle_desktop_project_files' })),
          },
        } : {}),
        ...(modelRequest ? { modelRequest } : {}),
        runOptions: {
          stream: true,
          idempotencyKey: `waggle-desktop:${projectId}:${sessionId}:${Date.now()}`,
        },
        metadata: {
          projectId,
          ...(options?.agentId ? { selectedAgentId: options.agentId } : {}),
          ...(options?.agentPackageId ? { selectedAgentPackageId: options.agentPackageId } : {}),
          ...(modelRequest ? {
            ...(modelRequest.connectionId ? { modelConnectionId: modelRequest.connectionId } : {}),
            ...(modelRequest.providerId ? { modelProviderId: modelRequest.providerId } : {}),
            modelId: modelRequest.modelId,
            reasoningEffort: modelReasoningLabel,
          } : {}),
          featureArea: 'waggle-desktop-reference-client',
        },
      };
      const run = await runtimeClient.sdk.runs.createForSession(runRequest);
      const runRecord = jsonRecord(run);
      const createdRunId = typeof runRecord?.id === 'string' && runRecord.id.trim()
        ? runRecord.id.trim()
        : typeof runRecord?.runId === 'string' && runRecord.runId.trim()
          ? runRecord.runId.trim()
          : undefined;
      if (!createdRunId) throw new Error('Control Plane did not return a run id for the created AgentRun.');
      void runtimeClient.sdk.runs.execute(createdRunId).catch(() => undefined);
      set((state) => ({
        sessions: state.sessions.map((session) => session.id === sessionId ? {
          ...session,
          runId: createdRunId,
          status: 'running',
          pendingActions: 0,
          updatedAt: new Date().toISOString(),
        } : session),
      }));
      void get().refreshProjectSessions(projectId).then(() => {
        set((state) => ({
          sessions: state.sessions.map((session) => session.id === sessionId ? { ...session, runId: createdRunId } : session),
        }));
      }).catch(() => undefined);
      return { runId: createdRunId, sessionId };
    }
    throw new Error('A runnable AgentPackage-backed session is required before sending. Refresh AgentPackages or create a session for this Project.');
  },
}));
