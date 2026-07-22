import type { JsonObject, ProjectArtifactView, ProjectResponse } from '@crewbeelab/waggle-sdk/contracts';

export interface ArtifactSourceTarget {
  projectId: string;
  sessionId: string;
  runId: string;
}

export function validateArtifactSourceTarget(
  artifact: ProjectArtifactView,
  projectResponse: ProjectResponse,
  runResponse: JsonObject,
): ArtifactSourceTarget {
  const project = projectResponse.project;
  const runId = stringField(runResponse, 'runId') ?? stringField(runResponse, 'id');
  const runProjectId = stringField(runResponse, 'projectId');
  const runSessionId = stringField(runResponse, 'sessionId');
  const sourceRunId = artifact.provenance.runRef.runId;
  const evidenceRunId = artifact.provenance.evidenceRef.runId;

  if (
    project.projectId !== artifact.projectId
    || project.status !== 'active'
    || !runId
    || runId !== artifact.runId
    || runId !== sourceRunId
    || runId !== evidenceRunId
    || runProjectId !== artifact.projectId
    || !runSessionId
  ) {
    throw new Error('The source task is unavailable or no longer belongs to this Project.');
  }

  return { projectId: artifact.projectId, sessionId: runSessionId, runId };
}

export function validateArtifactSourceSession(target: ArtifactSourceTarget, sessionResponse: JsonObject) {
  const session = objectField(sessionResponse, 'session') ?? sessionResponse;
  const sessionId = stringField(session, 'sessionId') ?? stringField(session, 'id');
  const sessionProjectId = stringField(session, 'projectId');
  if (sessionId !== target.sessionId || (sessionProjectId !== undefined && sessionProjectId !== target.projectId)) {
    throw new Error('The source task is unavailable or no longer belongs to this Project.');
  }
  return target;
}

export function validateArtifactDiffRef(artifact: ProjectArtifactView) {
  const diffRef = artifact.provenance.diffRef;
  if (!diffRef) return undefined;
  if (!diffRef.diffId || diffRef.runId !== artifact.runId || diffRef.runId !== artifact.provenance.runRef.runId) {
    throw new Error('The linked change reference is unavailable or no longer matches this output.');
  }
  return diffRef;
}

function objectField(value: JsonObject, key: string): JsonObject | undefined {
  const candidate = value[key];
  return candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate) ? candidate as JsonObject : undefined;
}

function stringField(value: JsonObject, key: string): string | undefined {
  const candidate = value[key];
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : undefined;
}
