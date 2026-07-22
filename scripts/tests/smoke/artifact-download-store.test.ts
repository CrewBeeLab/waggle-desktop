import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ArtifactDownloadStore, maxArtifactDownloadChunkBytes } from '../../../src/electron/main/artifact-download-store.ts';

export const verifyArtifactDownloadStore = async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'waggle-artifact-download-'));
  const completedPath = path.join(root, 'completed.bin');
  const cancelledPath = path.join(root, 'cancelled.bin');
  const store = new ArtifactDownloadStore();

  const completedId = await store.begin(completedPath);
  assert.equal(await store.append(completedId, Buffer.from('first').toString('base64')), 5);
  assert.equal(await store.append(completedId, Buffer.from('-second').toString('base64')), 12);
  assert.deepEqual(await store.finish(completedId), { fileName: 'completed.bin', bytesWritten: 12 });
  assert.equal((await readFile(completedPath)).toString('utf8'), 'first-second');
  await assert.rejects(() => store.append(completedId, Buffer.from('late').toString('base64')), /artifact_download_not_found/);

  const cancelledId = await store.begin(cancelledPath);
  await store.append(cancelledId, Buffer.from('partial').toString('base64'));
  await store.cancel(cancelledId);
  await assert.rejects(() => stat(cancelledPath));

  const invalidPath = path.join(root, 'invalid.bin');
  const invalidId = await store.begin(invalidPath);
  await assert.rejects(() => store.append(invalidId, 'not base64!'), /artifact_download_chunk_invalid/);
  await store.cancel(invalidId);
  const shutdownPath = path.join(root, 'shutdown.bin');
  const shutdownId = await store.begin(shutdownPath);
  await store.append(shutdownId, Buffer.from('partial-shutdown').toString('base64'));
  assert.equal(store.hasActiveDownloads(), true);
  await store.cancelAll();
  assert.equal(store.hasActiveDownloads(), false);
  await assert.rejects(() => stat(shutdownPath));
  assert.equal(maxArtifactDownloadChunkBytes, 4 * 1024 * 1024);
};
