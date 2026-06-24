import type { WaggleInteractiveClient } from '@crewbeelab/waggle-sdk/interactive';
import type {
  ClientBootstrapResponse,
  ClientCompatibilityResponse,
  CreateSessionRunRequest,
  JsonObject,
} from '@crewbeelab/waggle-sdk/contracts';

export type ConnectionMode = 'live' | 'fixture';
export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'degraded' | 'disconnected';
export type RuntimeDataStatus = 'idle' | 'loading' | 'ready' | 'empty' | 'denied' | 'error' | 'unavailable' | 'fixture';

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
  defaultAgentId?: string;
  runnableAgentIds: string[];
  canStartRuns: boolean;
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
  archiveProjectSession: (projectId: string, sessionId: string) => Promise<void>;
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

export type RuntimeCreateSessionRunRequest = CreateSessionRunRequest;
