import type {
  ClientCompatibilityResponse,
  CreateProjectRequest,
  CreateProjectSessionRequest,
  JsonObject,
  RunModelRequest,
} from '@crewbeelab/waggle-sdk/contracts';
import { create } from 'zustand';
import { demoServer } from '@/shared/fixtures/demo-workspace';
import {
  createRuntimeClient,
  defaultAuthToken,
  forceFixtureMode,
  formatControlPlaneConnectionError,
  normalizeControlPlaneUrl,
  persistControlPlaneConnection,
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
import type { RuntimeChange, RuntimeCreateSessionRunRequest, WaggleRuntimeState } from '@/shared/waggle/runtime-models';
import {
  artifactToFilePath,
  basenameFromPath,
  capabilityFromBootstrap,
  collectPathCandidates,
  createDesktopSessionId,
  createFileTree,
  extractLatestRunId,
  extractPackageList,
  isRunnableAgentPackage,
  isOpenProjectSession,
  jsonRecord,
  mapConfirmation,
  mapConfirmationToChange,
  mapProject,
  mapSession,
  resolveAgentPackageIdForSession,
  toRunModelReasoningEffort,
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

const initialApiBaseUrl = readStoredControlPlaneUrl();
const initialClient = createRuntimeClient(initialApiBaseUrl);

const localFilesystemBoundaryMessage =
  'The connected Waggle Control Plane cannot access the selected local folder. Waggle Desktop binds local folders as process_local desktop_local workspaces, so the Control Plane or Desktop sidecar must run where it can directly access the selected path. It will not substitute a Docker container path such as /tmp or /app. Run a local Desktop sidecar, or mount this folder into the Control Plane container with an explicit host-to-container path mapping and use the container path, then create/open the Project again.';

type V07FileSystemAdapterKind = 'process_local' | 'managed_workspace';
type V07WorkspacePlacement = 'desktop_local' | 'docker_managed' | 'server_managed' | 'docker_bind_mount';

interface V07ProjectFileSystemConfig {
  adapter: V07FileSystemAdapterKind;
  placement: V07WorkspacePlacement;
  rootRef?: string;
  displayPath?: string;
  containerPath?: string;
  accessMode?: 'read_only' | 'staged_write';
  shellMode?: 'deny' | 'ask' | 'allow';
}

interface V07CreateProjectRequest extends Omit<CreateProjectRequest, 'filesystem'> {
  filesystem?: V07ProjectFileSystemConfig;
}

const parseProjectIdFromCreateResponse = (payload: unknown) => {
  const root = jsonRecord(payload);
  const project = jsonRecord(root?.project);
  const projectId = project?.projectId ?? project?.id;
  return typeof projectId === 'string' && projectId.trim() ? projectId : undefined;
};

const createProjectV07 = async (apiBaseUrl: string, authToken: string, request: V07CreateProjectRequest) => {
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

function isLocalFilesystemVisibilityError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const normalized = message.toLowerCase();
  return (
    (normalized.includes('enoent') && normalized.includes('stat')) ||
    normalized.includes('no such file or directory') ||
    normalized.includes('workspace_shell_requires_local_filesystem')
  );
}

function localFilesystemAccessError(error: unknown, rootPath?: string) {
  const detail = error instanceof Error ? error.message : String(error ?? 'Unknown filesystem error.');
  const pathMessage = rootPath ? ` Selected folder: ${rootPath}.` : '';
  return new Error(`${localFilesystemBoundaryMessage}${pathMessage} Backend detail: ${detail}`);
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
        pendingActions: [],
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
      activeDesktopProfileId = await persistControlPlaneConnection(normalizedUrl, options?.authToken, activeDesktopProfileId);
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

    const request: V07CreateProjectRequest = {
      displayName: options?.displayName?.trim() || (normalizedRootPath ? basenameFromPath(normalizedRootPath) : 'Untitled Waggle Project'),
      templateId: 'desktop-default',
      metadata: {
        createdFromTemplate: 'desktop-default',
        labels: normalizedRootPath ? ['desktop', 'local-filesystem', 'process-local'] : ['desktop', 'managed-workspace'],
      },
      filesystem: normalizedRootPath
        ? {
            adapter: 'process_local',
            placement: 'desktop_local',
            rootRef: normalizedRootPath,
            displayPath: normalizedRootPath,
            accessMode: 'staged_write',
            shellMode: 'ask',
          }
        : {
            adapter: 'managed_workspace',
            placement: 'server_managed',
            accessMode: 'staged_write',
            shellMode: 'deny',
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
      const projectId = await createProjectV07(get().server.url, activeAuthToken, request);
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
    if (get().server.mode === 'fixture') {
      throw new Error('Session archive requires a live Waggle Control Plane connection.');
    }
    await get().client.sdk.projects.archiveSession(projectId, sessionId, { archivedBy: 'desktop:user' });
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
      const openSessions = response.sessions.filter(isOpenProjectSession);
      const currentRunIds = new Map(get().sessions.map((session) => [session.id, session.runId]));
      const sessions = await Promise.all(openSessions.map(async (session) => {
        const runs = await get().client.sdk.sessions.runs(session.sessionId).catch(() => undefined);
        const sessionId = session.sessionId || session.id;
        return mapSession(session, extractLatestRunId(runs) ?? currentRunIds.get(sessionId));
      }));
      set((state) => {
        const latestRunIds = new Map(state.sessions.map((session) => [session.id, session.runId]));
        return {
          sessions: sessions.map((session) => ({
            ...session,
            runId: session.runId ?? latestRunIds.get(session.id),
          })),
        };
      });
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
    const modelRequest: RunModelRequest | undefined = options?.model ? {
      providerId: options.model.providerId,
      modelId: options.model.modelId,
      ...(options.model.baseURL ? { baseUrl: options.model.baseURL } : {}),
      ...(modelCredential ? { credential: modelCredential } : {}),
      settings: {
        ...(toRunModelReasoningEffort(options.reasoningEffort) ? { reasoningEffort: toRunModelReasoningEffort(options.reasoningEffort) } : {}),
      },
      reason: options.model.credentialSource === 'waggle_auth' ? 'waggle_desktop_config' : `Waggle Desktop Direct Mode model selection (${options.model.source ?? 'session'} preference). Raw model credentials stay outside renderer state and ordinary metadata.`,
    } : undefined;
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
      const sessionTitle = /^[\d\W_]{1,3}$/.test(taskInput) ? 'New Session' : taskInput.slice(0, 80);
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
        },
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
            modelProviderId: modelRequest.providerId,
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
        sessions: state.sessions.map((session) => session.id === sessionId ? { ...session, runId: createdRunId } : session),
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
