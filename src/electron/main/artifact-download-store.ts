import { randomUUID } from 'node:crypto';
import { open, unlink, type FileHandle } from 'node:fs/promises';
import path from 'node:path';

export const maxArtifactDownloadChunkBytes = 4 * 1024 * 1024;

interface ActiveArtifactDownload {
  filePath: string;
  fileName: string;
  handle: FileHandle;
  bytesWritten: number;
}

export class ArtifactDownloadStore {
  private readonly active = new Map<string, ActiveArtifactDownload>();

  async begin(filePath: string) {
    const handle = await open(filePath, 'w');
    const downloadId = randomUUID();
    this.active.set(downloadId, {
      filePath,
      fileName: path.basename(filePath),
      handle,
      bytesWritten: 0,
    });
    return downloadId;
  }

  async append(downloadId: string, base64: string) {
    const download = this.require(downloadId);
    const chunk = decodeBoundedBase64(base64);
    try {
      await download.handle.write(chunk);
      download.bytesWritten += chunk.byteLength;
      return download.bytesWritten;
    } catch (error) {
      await this.cancel(downloadId);
      throw error;
    }
  }

  async finish(downloadId: string) {
    const download = this.require(downloadId);
    this.active.delete(downloadId);
    try {
      await download.handle.close();
    } catch (error) {
      await unlink(download.filePath).catch(() => undefined);
      throw error;
    }
    return { fileName: download.fileName, bytesWritten: download.bytesWritten };
  }

  async cancel(downloadId: string) {
    const download = this.active.get(downloadId);
    if (!download) return;
    this.active.delete(downloadId);
    await download.handle.close().catch(() => undefined);
    await unlink(download.filePath).catch(() => undefined);
  }

  async cancelAll() {
    await Promise.all([...this.active.keys()].map((downloadId) => this.cancel(downloadId)));
  }

  hasActiveDownloads() {
    return this.active.size > 0;
  }

  private require(downloadId: string) {
    if (typeof downloadId !== 'string' || !downloadId || !this.active.has(downloadId)) {
      throw new Error('artifact_download_not_found');
    }
    return this.active.get(downloadId)!;
  }
}

function decodeBoundedBase64(value: string) {
  if (typeof value !== 'string' || value.length === 0 || value.length > Math.ceil(maxArtifactDownloadChunkBytes / 3) * 4 + 4) {
    throw new Error('artifact_download_chunk_invalid');
  }
  const compact = value.replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compact) || compact.length % 4 !== 0) {
    throw new Error('artifact_download_chunk_invalid');
  }
  const chunk = Buffer.from(compact, 'base64');
  if (chunk.byteLength === 0 || chunk.byteLength > maxArtifactDownloadChunkBytes) {
    throw new Error('artifact_download_chunk_invalid');
  }
  return chunk;
}
