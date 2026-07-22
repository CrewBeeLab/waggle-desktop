import type { ProjectArtifactContentResponse, ProjectArtifactView } from '@crewbeelab/waggle-sdk';

export function validateArtifactContent(
  artifact: ProjectArtifactView,
  response: ProjectArtifactContentResponse,
  purpose: 'preview' | 'download',
  expectedOffset: number,
  expectedHash = artifact.contentHash,
) {
  if (response.projectId !== artifact.projectId || response.artifactId !== artifact.artifactId || response.revision !== artifact.revision || response.purpose !== purpose) {
    throw new Error('Artifact identity changed while reading content.');
  }
  if (expectedHash && response.contentHash !== expectedHash) throw new Error('Artifact content hash changed while reading content.');
  const rangeEnd = response.range.length === 0 ? expectedOffset : expectedOffset + response.range.length - 1;
  const nextByte = expectedOffset + response.range.length;
  if (
    response.range.offset !== expectedOffset
    || response.range.length < 0
    || response.range.totalBytes < nextByte
    || response.range.endOffset !== rangeEnd
    || (response.range.truncated && response.range.nextOffset !== nextByte)
    || (!response.range.truncated && nextByte !== response.range.totalBytes)
  ) {
    throw new Error('Artifact content range is invalid.');
  }
  if (response.security.activeContent !== 'blocked' || response.security.scripts !== 'blocked' || response.security.externalResources !== 'blocked') {
    throw new Error('Artifact content did not preserve the required security policy.');
  }
  if (purpose === 'preview' && response.security.rendering !== 'text_only') throw new Error('Artifact preview is not declared safe text.');
  if (purpose === 'download' && (response.security.rendering !== 'download_only' || response.contentDisposition.type !== 'attachment')) {
    throw new Error('Artifact download is not declared as an attachment.');
  }
  const bytes = base64ToBytes(response.content);
  if (bytes.byteLength !== response.range.length) throw new Error('Artifact content length does not match its governed range.');
  return bytes;
}

export function nextArtifactOffset(response: ProjectArtifactContentResponse, currentOffset: number) {
  if (!response.range.truncated) return undefined;
  if (response.range.nextOffset === undefined || response.range.nextOffset !== currentOffset + response.range.length) throw new Error('Artifact content range did not advance.');
  return response.range.nextOffset;
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
