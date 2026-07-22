import type { JsonObject, ProjectResponse } from '@crewbeelab/waggle-sdk/contracts';

export interface ActiveTaskActionTarget {
  projectId: string;
  sessionId: string;
  runId: string;
}

interface ActiveTaskActionClient {
  projects: {
    get(projectId: string): Promise<ProjectResponse>;
    getSession(projectId: string, sessionId: string): Promise<JsonObject>;
  };
  runs: {
    get(runId: string): Promise<JsonObject>;
  };
}

const cancellableRunStatuses = new Set([
  'created',
  'project_resolved',
  'workspace_resolved',
  'session_resolved',
  'package_loaded',
  'permission_boundary_compiled',
  'workspace_view_created',
  'context_packed',
  'worker_scheduled',
  'running',
  'waiting_for_tool',
  'waiting_for_confirmation',
]);

const responseStatus = (error: unknown) => {
  const candidate = error as { status?: unknown; statusCode?: unknown; response?: { status?: unknown } };
  for (const value of [candidate?.status, candidate?.statusCode, candidate?.response?.status]) {
    if (typeof value === 'number' && Number.isInteger(value)) return value;
  }
  return undefined;
};

const objectField = (value: JsonObject, key: string) => {
  const candidate = value[key];
  return candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate) ? candidate as JsonObject : undefined;
};

const stringField = (value: JsonObject, key: string) => {
  const candidate = value[key];
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : undefined;
};

export async function validateActiveTaskActionAccess(
  client: ActiveTaskActionClient,
  target: ActiveTaskActionTarget,
) {
  try {
    const [projectResponse, runResponse] = await Promise.all([
      client.projects.get(target.projectId),
      client.runs.get(target.runId),
    ]);
    const run = objectField(runResponse, 'run') ?? runResponse;
    const runId = stringField(run, 'runId') ?? stringField(run, 'id');
    const runStatus = stringField(run, 'status');
    if (
      projectResponse.project.projectId !== target.projectId
      || projectResponse.project.status !== 'active'
      || runId !== target.runId
      || stringField(run, 'projectId') !== target.projectId
      || stringField(run, 'sessionId') !== target.sessionId
      || !runStatus
      || !cancellableRunStatuses.has(runStatus)
    ) return false;

    const sessionResponse = await client.projects.getSession(target.projectId, target.sessionId);
    const session = objectField(sessionResponse, 'session') ?? sessionResponse;
    const sessionId = stringField(session, 'sessionId') ?? stringField(session, 'id');
    const sessionProjectId = stringField(session, 'projectId');
    return sessionId === target.sessionId && (sessionProjectId === undefined || sessionProjectId === target.projectId);
  } catch (error) {
    if ([403, 404, 410].includes(responseStatus(error) ?? 0)) return false;
    throw error;
  }
}

export function formatActiveTaskActionError(error: unknown) {
  const status = responseStatus(error);
  return status
    ? `The Control Plane could not verify or stop this task (${status}). It may still be running. Retry or open the task for Diagnostics.`
    : 'The Control Plane could not verify or stop this task. It may still be running. Check the connection and try again.';
}
