import assert from 'node:assert/strict';
import type { JsonObject, ProjectArtifactView, ProjectResponse } from '@crewbeelab/waggle-sdk/contracts';
import { validateArtifactDiffRef, validateArtifactSourceSession, validateArtifactSourceTarget } from '../../../src/features/workbench/artifact-provenance.ts';

export const verifyArtifactProvenance = () => {
  const artifact = fixtureArtifact();
  const project = fixtureProject();
  const run = fixtureRun();
  const target = validateArtifactSourceTarget(artifact, project, run);
  assert.deepEqual(target, { projectId: 'project_safe', sessionId: 'session_safe', runId: 'run_safe' });
  assert.deepEqual(validateArtifactSourceSession(target, fixtureSession()), target);
  assert.deepEqual(validateArtifactDiffRef(artifact), { runId: 'run_safe', diffId: 'diff_safe' });

  assert.throws(() => validateArtifactSourceTarget(artifact, { project: { ...project.project, status: 'archived' } }, run), /source task is unavailable/);
  assert.throws(() => validateArtifactSourceTarget(artifact, project, { ...run, projectId: 'project_other' }), /no longer belongs/);
  assert.throws(() => validateArtifactSourceTarget(artifact, project, { ...run, runId: 'run_other', id: 'run_other' }), /source task is unavailable/);
  assert.throws(() => validateArtifactSourceSession(target, { session: { ...fixtureSession().session as JsonObject, sessionId: 'session_other' } }), /no longer belongs/);
  assert.throws(() => validateArtifactDiffRef({ ...artifact, provenance: { ...artifact.provenance, diffRef: { runId: 'run_other', diffId: 'diff_safe' } } }), /linked change reference is unavailable/);
};

function fixtureArtifact(): ProjectArtifactView {
  return {
    artifactId: 'artifact_safe', projectId: 'project_safe', runId: 'run_safe', toolCallId: 'tool_safe', path: 'artifacts/safe.txt', displayName: 'Safe output', kind: 'document', mediaType: 'text/plain', sizeBytes: 9, revision: 1, status: 'available',
    preview: { mode: 'safe_text', maxBytes: 65536, activeContent: 'blocked', scripts: 'blocked', externalResources: 'blocked' },
    download: { available: true, maxChunkBytes: 4_194_304 },
    provenance: { runSummary: { status: 'succeeded', createdAt: '2026-07-22T00:00:00.000Z' }, runRef: { runId: 'run_safe' }, toolCallRef: { runId: 'run_safe', toolCallId: 'tool_safe' }, evidenceRef: { runId: 'run_safe', artifactId: 'artifact_safe' }, diffRef: { runId: 'run_safe', diffId: 'diff_safe' } },
    contentHash: 'sha256:safe', createdAt: '2026-07-22T00:00:00.000Z',
  };
}

function fixtureProject(): ProjectResponse {
  return { project: { projectId: 'project_safe', displayName: 'Safe Project', status: 'active', createdAt: '2026-07-22T00:00:00.000Z', updatedAt: '2026-07-22T00:00:00.000Z' } };
}

function fixtureRun(): JsonObject {
  return { id: 'run_safe', runId: 'run_safe', projectId: 'project_safe', sessionId: 'session_safe', status: 'succeeded' };
}

function fixtureSession(): JsonObject {
  return { session: { sessionId: 'session_safe', projectId: 'project_safe', status: 'active' } };
}
