import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Download, FileText, GitPullRequest, RefreshCcw, ShieldCheck, X } from 'lucide-react';
import { WaggleAPIError, type ProjectArtifactContentResponse, type ProjectArtifactView } from '@crewbeelab/waggle-sdk';
import { useUIStore } from '@/app/state/ui-store';
import { nextArtifactOffset, validateArtifactContent } from '@/features/workbench/artifact-content';
import { validateArtifactDiffRef, validateArtifactSourceSession, validateArtifactSourceTarget } from '@/features/workbench/artifact-provenance';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

interface ArtifactDetailsPanelProps {
  artifact: ProjectArtifactView;
}

interface PreviewState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  bytes: Uint8Array;
  response?: ProjectArtifactContentResponse;
  message?: string;
  retryable?: boolean;
}

interface DownloadState {
  status: 'idle' | 'preparing' | 'downloading' | 'complete' | 'error' | 'cancelled';
  bytesWritten: number;
  totalBytes?: number;
  fileName?: string;
  message?: string;
}

interface ProvenanceActionState {
  status: 'idle' | 'checking' | 'error';
  action?: 'source' | 'changes';
  message?: string;
}

const maxPreviewBytes = 256 * 1024;
const downloadChunkBytes = 1024 * 1024;
const maxWebDownloadBytes = 64 * 1024 * 1024;

export default function ArtifactDetailsPanel({ artifact }: ArtifactDetailsPanelProps) {
  const navigate = useNavigate();
  const client = useWaggleRuntimeStore((state) => state.client);
  const bootstrap = useWaggleRuntimeStore((state) => state.bootstrap);
  const server = useWaggleRuntimeStore((state) => state.server);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const refreshProjectChanges = useWaggleRuntimeStore((state) => state.refreshProjectChanges);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const setActiveSidebarTab = useUIStore((state) => state.setActiveSidebarTab);
  const setActiveInspectorTab = useUIStore((state) => state.setActiveInspectorTab);
  const setInspectorCollapsed = useUIStore((state) => state.setInspectorCollapsed);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const actorRef = sessions.find((session) => session.projectId === artifact.projectId)?.actorRef ?? 'desktop:user';
  const artifactContentEnabled = bootstrap?.capabilities.artifactContent === true;
  const artifactDownloadEnabled = bootstrap?.capabilities.artifactDownload === true;
  const [previewRevision, setPreviewRevision] = useState(0);
  const [preview, setPreview] = useState<PreviewState>({ status: 'idle', bytes: new Uint8Array() });
  const [download, setDownload] = useState<DownloadState>({ status: 'idle', bytesWritten: 0 });
  const [provenanceAction, setProvenanceAction] = useState<ProvenanceActionState>({ status: 'idle' });
  const downloadOperationRef = useRef(0);
  const downloadInFlightRef = useRef(false);
  const activeDownloadIdRef = useRef<string | undefined>(undefined);
  const provenanceOperationRef = useRef(0);

  const previewText = useMemo(() => new TextDecoder('utf-8').decode(preview.bytes), [preview.bytes]);
  const canPreview = artifact.status === 'available' && artifact.preview.mode === 'safe_text' && artifactContentEnabled;
  const canDownload = artifact.status === 'available' && artifact.download.available && artifactDownloadEnabled;

  useEffect(() => {
    provenanceOperationRef.current += 1;
    setProvenanceAction({ status: 'idle' });
    setDownload({ status: 'idle', bytesWritten: 0 });
    activeDownloadIdRef.current = undefined;
    return () => {
      downloadOperationRef.current += 1;
      downloadInFlightRef.current = false;
      const downloadId = activeDownloadIdRef.current;
      activeDownloadIdRef.current = undefined;
      if (downloadId && window.waggleDesktop) void window.waggleDesktop.artifactDownload.cancel(downloadId);
    };
  }, [artifact.artifactId]);

  const resolveSourceTarget = async () => {
    if (server.mode !== 'live' || server.status !== 'connected') throw new Error('Reconnect to the Control Plane before opening the source task.');
    const [project, run] = await Promise.all([
      client.sdk.projects.get(artifact.projectId),
      client.sdk.runs.get(artifact.provenance.runRef.runId),
    ]);
    const target = validateArtifactSourceTarget(artifact, project, run);
    const session = await client.sdk.projects.getSession(target.projectId, target.sessionId);
    return validateArtifactSourceSession(target, session);
  };

  const openSourceTask = async () => {
    const operation = ++provenanceOperationRef.current;
    setProvenanceAction({ status: 'checking', action: 'source' });
    try {
      const target = await resolveSourceTarget();
      if (operation !== provenanceOperationRef.current) return;
      setSelectedObject({ type: 'run', ...target });
      navigate(`/workbench/${encodeURIComponent(target.projectId)}/session/${encodeURIComponent(target.sessionId)}?runId=${encodeURIComponent(target.runId)}`);
    } catch (error) {
      if (operation === provenanceOperationRef.current) setProvenanceAction({ status: 'error', action: 'source', message: provenanceError(error) });
    }
  };

  const openLinkedChanges = async () => {
    const operation = ++provenanceOperationRef.current;
    setProvenanceAction({ status: 'checking', action: 'changes' });
    try {
      const diffRef = validateArtifactDiffRef(artifact);
      if (!diffRef) throw new Error('This output has no linked governed change.');
      const target = await resolveSourceTarget();
      await refreshProjectChanges(target.projectId, diffRef.runId);
      if (operation !== provenanceOperationRef.current) return;
      const changesState = useWaggleRuntimeStore.getState().projectChanges;
      if (changesState.status === 'error') throw new Error(changesState.message ?? 'Unable to load governed Project changes.');
      const change = changesState.changes.find((candidate) => candidate.runId === diffRef.runId && candidate.diffId === diffRef.diffId);
      if (!change) {
        // The aggregate projection deliberately tolerates unrelated evidence
        // failures. Re-read this exact public Diff before reporting a missing
        // link so a real policy/backend error is not collapsed into empty UI.
        await client.sdk.runs.diff(diffRef.runId, diffRef.diffId);
        throw new Error('The linked change is not available in this Project. Refresh Outputs or open the source task for details.');
      }
      setActiveSidebarTab('changes');
      setSelectedObject({ type: 'file', projectId: target.projectId, path: change.path });
      setActiveInspectorTab('changes');
      setInspectorCollapsed(false);
      setProvenanceAction({ status: 'idle' });
    } catch (error) {
      if (operation === provenanceOperationRef.current) setProvenanceAction({ status: 'error', action: 'changes', message: provenanceError(error) });
    }
  };

  useEffect(() => {
    if (!canPreview) {
      setPreview({ status: 'idle', bytes: new Uint8Array() });
      return undefined;
    }
    let cancelled = false;
    setPreview({ status: 'loading', bytes: new Uint8Array() });
    void client.sdk.projects.artifactContent(artifact.projectId, artifact.artifactId, {
      actorRef,
      purpose: 'preview',
      offset: 0,
      maxBytes: Math.min(artifact.preview.maxBytes ?? 64 * 1024, 64 * 1024),
    }).then((response) => {
      const bytes = validateArtifactContent(artifact, response, 'preview', 0);
      if (!cancelled) setPreview({ status: 'ready', bytes, response });
    }).catch((error) => {
      const info = artifactContentError(error);
      if (!cancelled) setPreview({ status: 'error', bytes: new Uint8Array(), message: info.message, retryable: info.retryable });
    });
    return () => { cancelled = true; };
  }, [actorRef, artifact, canPreview, client, previewRevision]);

  const loadMorePreview = async () => {
    if (preview.status !== 'ready' || !preview.response?.range.truncated || preview.response.range.nextOffset === undefined) return;
    const remaining = maxPreviewBytes - preview.bytes.byteLength;
    if (remaining <= 0) return;
    const expectedOffset = preview.response.range.nextOffset;
    setPreview((current) => ({ ...current, status: 'loading' }));
    try {
      const response = await client.sdk.projects.artifactContent(artifact.projectId, artifact.artifactId, {
        actorRef,
        purpose: 'preview',
        offset: expectedOffset,
        maxBytes: Math.min(64 * 1024, remaining),
      });
      const next = validateArtifactContent(artifact, response, 'preview', expectedOffset, preview.response.contentHash);
      const bytes = new Uint8Array(preview.bytes.byteLength + next.byteLength);
      bytes.set(preview.bytes);
      bytes.set(next, preview.bytes.byteLength);
      setPreview({ status: 'ready', bytes, response });
    } catch (error) {
      const info = artifactContentError(error);
      setPreview({ ...preview, status: 'error', message: info.message, retryable: info.retryable });
    }
  };

  const cancelDownload = async () => {
    downloadOperationRef.current += 1;
    downloadInFlightRef.current = false;
    const downloadId = activeDownloadIdRef.current;
    activeDownloadIdRef.current = undefined;
    if (downloadId && window.waggleDesktop) await window.waggleDesktop.artifactDownload.cancel(downloadId).catch(() => undefined);
    setDownload((current) => ({ ...current, status: 'cancelled', message: 'Download cancelled. Partial file removed.' }));
  };

  const startDownload = async () => {
    if (!canDownload || downloadInFlightRef.current) return;
    downloadInFlightRef.current = true;
    const operation = ++downloadOperationRef.current;
    setDownload({ status: 'preparing', bytesWritten: 0 });
    let downloadId: string | undefined;
    const webChunks: Uint8Array[] = [];
    let expectedOffset = 0;
    let expectedHash = artifact.contentHash;
    let expectedTotal: number | undefined;
    let fileName = artifact.displayName;

    try {
      while (true) {
        const response = await client.sdk.projects.artifactContent(artifact.projectId, artifact.artifactId, {
          actorRef,
          purpose: 'download',
          offset: expectedOffset,
          maxBytes: Math.min(artifact.download.maxChunkBytes, downloadChunkBytes),
        });
        const bytes = validateArtifactContent(artifact, response, 'download', expectedOffset, expectedHash);
        expectedHash = response.contentHash;
        expectedTotal ??= response.range.totalBytes;
        if (response.range.totalBytes !== expectedTotal) throw new Error('Artifact download size changed while downloading.');
        fileName = response.contentDisposition.filename;
        if (operation !== downloadOperationRef.current) throw new DownloadCancelledError();

        if (window.waggleDesktop) {
          if (!downloadId) {
            const target = await window.waggleDesktop.artifactDownload.begin({ suggestedName: fileName });
            if (!target) {
              setDownload({ status: 'idle', bytesWritten: 0 });
              return;
            }
            downloadId = target.downloadId;
            activeDownloadIdRef.current = downloadId;
          }
          const progress = bytes.byteLength > 0
            ? await window.waggleDesktop.artifactDownload.append(downloadId, response.content)
            : { bytesWritten: expectedOffset };
          setDownload({ status: 'downloading', bytesWritten: progress.bytesWritten, totalBytes: expectedTotal, fileName });
        } else {
          const nextSize = expectedOffset + bytes.byteLength;
          if (nextSize > maxWebDownloadBytes) throw new Error('Web preview downloads are limited to 64 MB. Use Waggle Desktop for this output.');
          if (bytes.byteLength > 0) webChunks.push(bytes);
          setDownload({ status: 'downloading', bytesWritten: nextSize, totalBytes: expectedTotal, fileName });
        }

        const nextOffset = nextArtifactOffset(response, expectedOffset);
        if (nextOffset === undefined) break;
        expectedOffset = nextOffset;
      }

      if (operation !== downloadOperationRef.current) throw new DownloadCancelledError();
      if (window.waggleDesktop && downloadId) {
        const completed = await window.waggleDesktop.artifactDownload.finish(downloadId);
        activeDownloadIdRef.current = undefined;
        setDownload({ status: 'complete', bytesWritten: completed.bytesWritten, totalBytes: expectedTotal, fileName: completed.fileName });
      } else {
        const blob = new Blob(webChunks, { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(url);
        setDownload({ status: 'complete', bytesWritten: blob.size, totalBytes: expectedTotal, fileName });
      }
    } catch (error) {
      if (downloadId && window.waggleDesktop) await window.waggleDesktop.artifactDownload.cancel(downloadId).catch(() => undefined);
      activeDownloadIdRef.current = undefined;
      if (error instanceof DownloadCancelledError || operation !== downloadOperationRef.current) return;
      const info = artifactContentError(error);
      setDownload({ status: 'error', bytesWritten: 0, totalBytes: expectedTotal, fileName, message: info.message });
    } finally {
      if (operation === downloadOperationRef.current) downloadInFlightRef.current = false;
    }
  };

  return (
    <div className="space-y-3" data-artifact-details>
      <section className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
        <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Output</div>
        <div className="break-words text-sm font-medium text-wg-text-primary">{artifact.displayName}</div>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-wg-text-muted">
          <span>{artifactKindLabel(artifact.kind)}</span>
          {artifact.mediaType && <span>{artifact.mediaType}</span>}
          {artifact.sizeBytes !== undefined && <span>{formatBytes(artifact.sizeBytes)}</span>}
          <span>Revision {artifact.revision}</span>
        </div>
        <div className="mt-2 text-xs leading-relaxed text-wg-text-muted">
          {artifact.provenance.agentPackage?.displayName ?? (artifact.provenance.agentPackage ? `${artifact.provenance.agentPackage.id}@${artifact.provenance.agentPackage.version}` : 'Generated output')}
          {' · '}{runStatusLabel(artifact.provenance.runSummary.status)} {relativeTime(artifact.provenance.runSummary.completedAt ?? artifact.provenance.runSummary.createdAt)}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2" data-artifact-provenance-actions>
          <button type="button" onClick={() => void openSourceTask()} disabled={provenanceAction.status === 'checking'} aria-busy={provenanceAction.status === 'checking' && provenanceAction.action === 'source'} className="flex min-h-9 items-center justify-center gap-1.5 rounded border border-wg-border-default bg-wg-bg-app px-2 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-60">
            <ArrowUpRight size={13} /> {provenanceAction.status === 'checking' && provenanceAction.action === 'source' ? 'Checking source…' : 'Open source task'}
          </button>
          {artifact.provenance.diffRef ? (
            <button type="button" onClick={() => void openLinkedChanges()} disabled={provenanceAction.status === 'checking'} aria-busy={provenanceAction.status === 'checking' && provenanceAction.action === 'changes'} className="flex min-h-9 items-center justify-center gap-1.5 rounded border border-wg-border-default bg-wg-bg-app px-2 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-60">
              <GitPullRequest size={13} /> {provenanceAction.status === 'checking' && provenanceAction.action === 'changes' ? 'Checking changes…' : 'Review changes'}
            </button>
          ) : <div className="flex min-h-9 items-center justify-center rounded border border-wg-border-subtle bg-wg-bg-app px-2 py-1.5 text-center text-[11px] text-wg-text-faint">No linked change</div>}
        </div>
      </section>

      {provenanceAction.status === 'error' && (
        <div role="alert" className="rounded border border-wg-danger/30 bg-wg-danger/5 p-3 text-xs leading-relaxed text-wg-danger">
          <div className="font-medium">Could not open output provenance</div>
          <div className="mt-1 break-words">{provenanceAction.message}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => provenanceAction.action === 'changes' ? void openLinkedChanges() : void openSourceTask()} className="rounded border border-wg-danger/40 px-2 py-1 font-medium">Retry</button>
            <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-2 py-1 font-medium text-wg-text-secondary">Diagnostics</button>
          </div>
        </div>
      )}

      {artifact.status !== 'available' && (
        <div role="alert" className="rounded border border-wg-danger/30 bg-wg-danger/5 p-3 text-xs leading-relaxed text-wg-danger">
          This output is {artifact.status}. Refresh Outputs to re-check its governed lifecycle.
        </div>
      )}

      {artifact.status === 'available' && artifact.preview.mode === 'safe_text' && !artifactContentEnabled && (
        <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs leading-relaxed text-wg-text-muted">Safe preview requires Artifact Content support from this Control Plane.</div>
      )}
      {artifact.status === 'available' && artifact.preview.mode === 'download_only' && (
        <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs leading-relaxed text-wg-text-muted">
          <div className="flex items-center gap-2 font-medium text-wg-text-primary"><ShieldCheck size={14} /> Preview blocked</div>
          <p className="mt-1">This content is download-only. Waggle will not execute or embed active content.</p>
        </div>
      )}
      {artifact.status === 'available' && artifact.preview.mode === 'unavailable' && (
        <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs leading-relaxed text-wg-text-muted">Preview is unavailable for this output.</div>
      )}

      {preview.status === 'loading' && preview.bytes.byteLength === 0 && <div role="status" className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">Loading safe text preview...</div>}
      {preview.status === 'error' && (
        <div role="alert" className="rounded border border-wg-danger/30 bg-wg-danger/5 p-3 text-xs leading-relaxed text-wg-danger">
          <div className="font-medium">Output preview unavailable</div>
          <div className="mt-1 break-words">{preview.message}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {preview.retryable && <button type="button" onClick={() => setPreviewRevision((current) => current + 1)} className="flex items-center gap-1 rounded border border-wg-danger/40 px-2 py-1 font-medium"><RefreshCcw size={12} /> Retry preview</button>}
            <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-2 py-1 font-medium text-wg-text-secondary">Diagnostics</button>
          </div>
        </div>
      )}
      {(preview.status === 'ready' || (preview.status === 'loading' && preview.bytes.byteLength > 0)) && (
        <section className="overflow-hidden rounded border border-wg-border-subtle bg-wg-bg-app">
          <div className="flex items-center justify-between gap-2 border-b border-wg-border-subtle px-3 py-2 text-[10px] text-wg-text-faint">
            <span className="flex items-center gap-1"><FileText size={12} /> Safe text preview</span>
            <span>{formatBytes(preview.bytes.byteLength)} of {formatBytes(preview.response?.range.totalBytes ?? preview.bytes.byteLength)}</span>
          </div>
          <pre tabIndex={0} aria-label={`Text preview of ${artifact.displayName}`} className="max-h-[46vh] overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-[11px] leading-relaxed text-wg-text-secondary custom-scrollbar">{previewText}</pre>
          {preview.response?.range.truncated && preview.bytes.byteLength < maxPreviewBytes && (
            <button type="button" disabled={preview.status === 'loading'} onClick={() => void loadMorePreview()} className="flex w-full items-center justify-center gap-1 border-t border-wg-border-subtle px-3 py-2 text-xs font-medium text-wg-text-secondary hover:bg-wg-bg-surface disabled:opacity-60">
              <RefreshCcw size={12} className={preview.status === 'loading' ? 'animate-spin' : undefined} /> Load more preview
            </button>
          )}
          {preview.response?.range.truncated && preview.bytes.byteLength >= maxPreviewBytes && <div className="border-t border-wg-border-subtle px-3 py-2 text-[10px] text-wg-text-faint">Preview limited to 256 KB. Download for the complete output.</div>}
        </section>
      )}

      <section className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
        <button type="button" onClick={() => void startDownload()} disabled={!canDownload || download.status === 'preparing' || download.status === 'downloading'} aria-busy={download.status === 'preparing' || download.status === 'downloading'} className="flex min-h-9 w-full items-center justify-center gap-2 rounded border border-wg-border-default bg-wg-bg-app px-3 py-2 text-xs font-medium text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">
          <Download size={14} /> {download.status === 'preparing' ? 'Preparing download…' : download.status === 'downloading' ? 'Downloading…' : 'Download output'}
        </button>
        {!artifactDownloadEnabled && artifact.download.available && <p className="mt-2 text-[11px] leading-relaxed text-wg-text-muted">Download requires Artifact Download support from this Control Plane.</p>}
        {(download.status === 'preparing' || download.status === 'downloading') && (
          <div className="mt-2" role="status" aria-live="polite">
            <div className="flex items-center justify-between text-[10px] text-wg-text-muted"><span>{formatBytes(download.bytesWritten)}{download.totalBytes !== undefined ? ` of ${formatBytes(download.totalBytes)}` : ''}</span><button type="button" onClick={() => void cancelDownload()} className="flex items-center gap-1 rounded px-1 py-0.5 hover:bg-wg-bg-elevated"><X size={11} /> Cancel</button></div>
            {download.totalBytes !== undefined && <div className="mt-1 h-1 overflow-hidden rounded bg-wg-bg-elevated"><div className="h-full bg-wg-honey transition-[width]" style={{ width: `${Math.min(100, (download.bytesWritten / Math.max(1, download.totalBytes)) * 100)}%` }} /></div>}
          </div>
        )}
        {download.status === 'complete' && <div role="status" className="mt-2 text-xs text-wg-success">Saved {download.fileName} ({formatBytes(download.bytesWritten)}).</div>}
        {download.status === 'cancelled' && <div role="status" className="mt-2 text-xs text-wg-text-muted">{download.message}</div>}
        {download.status === 'error' && <div role="alert" className="mt-2 break-words text-xs leading-relaxed text-wg-danger">Download failed: {download.message}</div>}
      </section>

      <div className="rounded border border-wg-border-subtle bg-wg-bg-app p-3 text-[10px] leading-relaxed text-wg-text-faint">Preview is rendered as inert text. Scripts, active content, and external resources stay blocked.</div>
    </div>
  );
}

function artifactContentError(error: unknown) {
  if (error instanceof WaggleAPIError) return { message: error.message, retryable: error.status === 503 };
  return { message: error instanceof Error ? error.message : 'Unable to read this output.', retryable: false };
}

function provenanceError(error: unknown) {
  if (error instanceof WaggleAPIError) {
    if ([403, 404, 410].includes(error.status)) return 'The source task is unavailable or access has changed. Refresh Outputs to re-check this reference.';
    return error.message;
  }
  return error instanceof Error ? error.message : 'Unable to open this output provenance.';
}

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(value < 10 * 1024 ? 1 : 0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(value < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

function artifactKindLabel(kind: ProjectArtifactView['kind']) {
  return kind === 'unknown' ? 'Unknown type' : `${kind[0].toUpperCase()}${kind.slice(1)}`;
}

function runStatusLabel(status: ProjectArtifactView['provenance']['runSummary']['status']) {
  return status === 'succeeded' ? 'Completed' : status === 'failed' ? 'Failed' : status === 'cancelled' ? 'Stopped' : 'Generated';
}

function relativeTime(value: string) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return 'recently';
  const seconds = Math.max(1, Math.floor((Date.now() - time) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

class DownloadCancelledError extends Error {}
