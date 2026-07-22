import assert from 'node:assert/strict';
import type { ProjectArtifactContentResponse, ProjectArtifactView } from '@crewbeelab/waggle-sdk';
import { nextArtifactOffset, validateArtifactContent } from '../../../src/features/workbench/artifact-content.ts';

export const verifyArtifactContent = () => {
  const artifact = fixtureArtifact();
  const preview = fixtureContent('preview');
  assert.equal(new TextDecoder().decode(validateArtifactContent(artifact, preview, 'preview', 0)), 'safe text');
  assert.equal(nextArtifactOffset(preview, 0), undefined);

  assert.throws(() => validateArtifactContent(artifact, { ...preview, contentHash: 'sha256:changed' }, 'preview', 0), /hash changed/);
  assert.throws(() => validateArtifactContent(artifact, { ...preview, artifactId: 'artifact_other' }, 'preview', 0), /identity changed/);
  assert.throws(() => validateArtifactContent(artifact, { ...preview, range: { ...preview.range, offset: 1 } }, 'preview', 0), /range is invalid/);
  assert.throws(() => validateArtifactContent(artifact, { ...preview, security: { ...preview.security, rendering: 'download_only' } }, 'preview', 0), /not declared safe text/);
  assert.throws(() => validateArtifactContent(artifact, { ...preview, range: { ...preview.range, endOffset: 9, length: 10, totalBytes: 10 } }, 'preview', 0), /length does not match/);

  const download = fixtureContent('download');
  assert.equal(validateArtifactContent(artifact, download, 'download', 0).byteLength, 9);
  assert.throws(() => validateArtifactContent(artifact, { ...download, contentDisposition: { ...download.contentDisposition, type: 'inline' } }, 'download', 0), /not declared as an attachment/);
  assert.throws(() => nextArtifactOffset({ ...download, range: { ...download.range, truncated: true, nextOffset: 0 } }, 0), /did not advance/);
};

function fixtureArtifact(): ProjectArtifactView {
  return {
    artifactId: 'artifact_safe', projectId: 'project_safe', runId: 'run_safe', toolCallId: 'tool_safe', path: 'artifacts/safe.txt', displayName: 'Safe output', kind: 'document', mediaType: 'text/plain', sizeBytes: 9, revision: 1, status: 'available',
    preview: { mode: 'safe_text', maxBytes: 65536, activeContent: 'blocked', scripts: 'blocked', externalResources: 'blocked' },
    download: { available: true, maxChunkBytes: 4_194_304 },
    provenance: { runSummary: { status: 'succeeded', createdAt: '2026-07-22T00:00:00.000Z' }, runRef: { runId: 'run_safe' }, toolCallRef: { runId: 'run_safe', toolCallId: 'tool_safe' }, evidenceRef: { runId: 'run_safe', artifactId: 'artifact_safe' } },
    contentHash: 'sha256:safe', createdAt: '2026-07-22T00:00:00.000Z',
  };
}

function fixtureContent(purpose: 'preview' | 'download'): ProjectArtifactContentResponse {
  return {
    projectId: 'project_safe', artifactId: 'artifact_safe', displayName: 'Safe output', kind: 'document', mediaType: 'text/plain', revision: 1, purpose, encoding: 'base64', content: Buffer.from('safe text').toString('base64'), contentHash: 'sha256:safe',
    range: { offset: 0, endOffset: 8, length: 9, totalBytes: 9, truncated: false },
    contentDisposition: { type: purpose === 'download' ? 'attachment' : 'inline', filename: 'safe.txt' },
    security: { rendering: purpose === 'download' ? 'download_only' : 'text_only', activeContent: 'blocked', scripts: 'blocked', externalResources: 'blocked' },
  };
}
