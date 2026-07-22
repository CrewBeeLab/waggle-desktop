import type { ClientRunEvent, WaggleInteractiveClient } from '@crewbeelab/waggle-sdk/interactive';
import type {
  ActiveTaskStatus,
  ClientBootstrapResponse,
  ClientCompatibilityResponse,
  CreateSessionRunRequest,
  JsonObject,
  ModelProviderKind,
} from '@crewbeelab/waggle-sdk/contracts';
import type { RuntimeProjectLocation } from '@/shared/waggle/project-location';
import type { RunEventReplayPriority } from '@/shared/waggle/run-event-replay-coordinator';

export type ConnectionMode = 'live' | 'fixture' | 'offline';
export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'degraded' | 'disconnected';
export type RuntimeDataStatus = 'idle' | 'loading' | 'ready' | 'empty' | 'denied' | 'error' | 'unavailable' | 'fixture';

export type RuntimeRunEventTransportMode = 'connecting' | 'sse' | 'polling' | 'reconnecting';
export type RuntimeEventPreference = 'auto' | 'polling';

export interface RuntimeRunEventTransportStatus {
  runId: string;
  mode: RuntimeRunEventTransportMode;
  detail: string;
  consecutiveFailures: number;
  lastSequence: number;
  lastError?: string;
}

export interface WaggleDesktopRuntimeClient extends WaggleInteractiveClient {
  streamRunWithStatus: (runId: string, options?: {
    readonly afterSequence?: number;
    readonly signal?: AbortSignal;
    readonly onTransportStatus?: (status: RuntimeRunEventTransportStatus) => void;
    readonly eventPreference?: RuntimeEventPreference;
    readonly pollingIntervalMs?: number;
    readonly replayPriority?: RunEventReplayPriority;
  }) => AsyncIterable<ClientRunEvent>;
}

export interface RuntimeProject {
  id: string;
  name: string;
  status: 'succeeded' | 'failed' | 'active' | 'archived' | string;
  origin: 'sdk' | 'fixture';
  createdAt?: string;
  updatedAt?: string;
  location?: RuntimeProjectLocation;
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
  toolName?: string;
  target?: string;
  diffId?: string;
  requiredReview?: 'diff' | 'command' | 'file' | 'none';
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
  defaultAgentId?: string;
  runnableAgentIds: string[];
  canStartRuns: boolean;
  origin: 'sdk' | 'fixture' | 'env';
}

export interface RuntimeSession {
  id: string;
  projectId: string;
  title: string;
  status: 'idle' | 'running' | 'waiting_approval' | 'done' | 'failed' | 'cancelled' | 'expired' | string;
  agentPackageId: string;
  actorRef: string;
  pendingActions: number;
  lastMessagePreview?: string;
  updatedAt: string;
  runId?: string;
  origin: 'sdk' | 'fixture';
  backgroundSource?: 'visited' | 'snapshot';
  activeTaskStatus?: ActiveTaskStatus;
}

export interface RuntimeFileNode {
  id: string;
  label: string;
  path: string;
  depth: number;
  kind: 'directory' | 'file';
  expanded?: boolean;
  status?: 'M' | 'G' | 'A' | string;
  source: 'workspace' | 'artifact' | 'evidence' | 'fixture';
  size?: number;
  modifiedAt?: string;
}

export interface RuntimeProjectFilesState {
  projectId?: string;
  status: RuntimeDataStatus;
  nodes: RuntimeFileNode[];
  message?: string;
}

export interface RuntimeChange {
  id: string;
  path: string;
  status: 'pending' | 'generated' | 'modified' | 'added' | 'deleted' | 'renamed' | 'unknown';
  runId?: string;
  summary: string;
  diffId?: string;
  diff?: string;
  diffStatus?: 'idle' | 'loading' | 'ready' | 'unavailable' | 'error';
  diffUnavailableReason?: string;
  additions?: number;
  deletions?: number;
  source: 'diff' | 'artifact' | 'confirmation' | 'tool_call' | 'evidence' | 'fixture';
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
    providerId?: string;
    connectionId?: string;
    providerKind?: ModelProviderKind;
    modelId: string;
    baseURL?: string;
    credentialEnvKey?: string;
    credentialSource?: 'env' | 'waggle_auth' | 'none' | 'unknown' | 'control-plane';
    credentialRef?: string;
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
  agentId?: string;
  title?: string;
}

export interface CreateProjectOptions {
  rootPath?: string;
  displayName?: string;
}

export interface WaggleRuntimeState {
  client: WaggleDesktopRuntimeClient;
  server: RuntimeServer;
  runtimeFailureRevision: number;
  bootstrap?: ClientBootstrapResponse;
  compatibility?: ClientCompatibilityResponse;
  doctor?: JsonObject;
  projectsStatus: RuntimeDataStatus;
  projects: RuntimeProject[];
  sessions: RuntimeSession[];
  backgroundSessions: RuntimeSession[];
  backgroundSessionWatchLimitReached: boolean;
  activeTaskSnapshotStatus: 'idle' | 'loading' | 'ready' | 'unsupported' | 'error';
  sessionsProjectId?: string;
  projectFiles: RuntimeProjectFilesState;
  projectChanges: RuntimeChangesState;
  agentPackages: RuntimeAgentPackage[];
  capabilities: RuntimeCapability[];
  pendingActions: RuntimePendingAction[];
  confirmationDecisionsInFlight: Record<string, 'approve' | 'deny'>;
  runTransports: Record<string, RuntimeRunEventTransportStatus>;
  runEventCursors: Record<string, number>;
  eventPreference: RuntimeEventPreference;
  setRunTransport: (runId: string, status?: RuntimeRunEventTransportStatus) => void;
  setRunEventCursor: (runId: string, sequence: number) => void;
  setEventPreference: (preference: RuntimeEventPreference) => void;
  clearServerError: () => void;
  updateSessionRunState: (sessionId: string, update: { runId?: string; status: RuntimeSession['status']; activeTaskStatus?: ActiveTaskStatus; pendingActions?: number; updatedAt?: string }) => void;
  forgetBackgroundSession: (sessionId: string) => void;
  applyActiveTaskSnapshot: (snapshot: { sessions: RuntimeSession[]; cursors: Record<string, number>; limitReached: boolean }) => void;
  setActiveTaskSnapshotStatus: (status: WaggleRuntimeState['activeTaskSnapshotStatus']) => void;
  initialize: () => Promise<void>;
  setControlPlaneUrl: (url: string, options?: { authToken?: string }) => Promise<void>;
  clearControlPlaneToken: () => Promise<void>;
  createProject: (options?: CreateProjectOptions) => Promise<string>;
  archiveProject: (projectId: string) => Promise<void>;
  createProjectSession: (projectId: string, options?: CreateProjectSessionOptions) => Promise<string>;
  updateProjectSessionTitle: (projectId: string, sessionId: string, title: string) => Promise<void>;
  archiveProjectSession: (projectId: string, sessionId: string) => Promise<void>;
  refreshProjects: () => Promise<void>;
  refreshProjectSessions: (projectId?: string) => Promise<void>;
  refreshProjectFiles: (projectId?: string, runId?: string) => Promise<void>;
  refreshProjectChanges: (projectId?: string, runId?: string) => Promise<void>;
  loadProjectChangeDiff: (runId: string, diffId: string, path: string) => Promise<void>;
  refreshAgentPackages: (projectId?: string) => Promise<void>;
  refreshDiagnostics: () => Promise<void>;
  refreshPendingActions: (runId?: string) => Promise<void>;
  decidePendingAction: (runId: string, confirmationId: string, decision: 'approve' | 'deny') => Promise<void>;
  createWorkbenchRun: (projectId: string, options?: CreateWorkbenchRunOptions) => Promise<CreateWorkbenchRunResult>;
}

export type RuntimeCreateSessionRunRequest = CreateSessionRunRequest;
