import { FileOutput, PackageOpen } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useUIStore } from '@/app/state/ui-store';
import { cn } from '@/shared/lib/cn';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

interface ProjectOutputsPaneProps {
  projectId?: string;
  query: string;
  refreshRevision: number;
}

interface OutputItem {
  id: string;
  path: string;
  packageLabel?: string;
  createdAt: string;
}

interface OutputsState {
  status: 'idle' | 'loading' | 'ready' | 'empty' | 'unavailable' | 'error';
  artifacts: OutputItem[];
  message?: string;
}

export default function ProjectOutputsPane({ projectId, query, refreshRevision }: ProjectOutputsPaneProps) {
  const client = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const [outputs, setOutputs] = useState<OutputsState>({ status: 'idle', artifacts: [] });
  const [retryRevision, setRetryRevision] = useState(0);
  const requestRef = useRef<{
    client: typeof client;
    projectId: string;
    promise: ReturnType<typeof client.sdk.projects.artifacts>;
  } | null>(null);
  const selectedObject = useUIStore((state) => state.selectedObject);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setActiveInspectorTab = useUIStore((state) => state.setActiveInspectorTab);
  const setInspectorCollapsed = useUIStore((state) => state.setInspectorCollapsed);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const normalizedQuery = query.trim().toLowerCase();
  const visibleArtifacts = useMemo(() => outputs.artifacts.filter((artifact) => (
    !normalizedQuery
      || artifact.path.toLowerCase().includes(normalizedQuery)
      || artifact.packageLabel?.toLowerCase().includes(normalizedQuery)
  )), [normalizedQuery, outputs.artifacts]);

  useEffect(() => {
    if (!projectId) {
      setOutputs({ status: 'idle', artifacts: [] });
      return undefined;
    }
    if (server.mode === 'fixture') {
      setOutputs({ status: 'empty', artifacts: [], message: 'No demo outputs are available.' });
      return undefined;
    }
    if (server.mode !== 'live' || server.status !== 'connected') {
      setOutputs({ status: 'unavailable', artifacts: [], message: 'Outputs are unavailable while the Control Plane is disconnected.' });
      return undefined;
    }
    let cancelled = false;
    setOutputs({ status: 'loading', artifacts: [] });
    const pendingRequest = requestRef.current?.client === client && requestRef.current.projectId === projectId
      ? requestRef.current.promise
      : client.sdk.projects.artifacts(projectId);
    requestRef.current = { client, projectId, promise: pendingRequest };
    void pendingRequest.then((response) => {
      if (cancelled) return;
      const artifacts = response.artifacts.map((artifact) => ({
        id: artifact.artifactId,
        path: artifact.path,
        packageLabel: artifact.packageRef ? `${artifact.packageRef.id}@${artifact.packageRef.version}` : undefined,
        createdAt: artifact.createdAt,
      })).sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt) || left.path.localeCompare(right.path));
      setOutputs(artifacts.length > 0
        ? { status: 'ready', artifacts }
        : { status: 'empty', artifacts: [], message: 'No outputs have been reported for this Project yet.' });
    }).catch((error) => {
      if (!cancelled) setOutputs({ status: 'error', artifacts: [], message: error instanceof Error ? error.message : 'Unable to load outputs.' });
    }).finally(() => {
      if (requestRef.current?.promise === pendingRequest) requestRef.current = null;
    });
    return () => { cancelled = true; };
  }, [client, projectId, refreshRevision, retryRevision, server.mode, server.status]);

  const retry = () => setRetryRevision((current) => current + 1);
  const selectOutput = (path: string) => {
    if (!projectId) return;
    setSelectedObject({ type: 'artifact', projectId, path });
    setActiveInspectorTab('details');
    setInspectorCollapsed(false);
  };

  if (outputs.status === 'loading' || outputs.status === 'idle') {
    return <div role="status" className="mx-3 rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">Loading Project outputs...</div>;
  }

  if (outputs.status === 'error') {
    return (
      <div role="alert" className="mx-3 rounded border border-wg-danger/30 bg-wg-danger/10 p-3 text-xs text-wg-danger">
        <div className="font-medium">Could not load Project outputs</div>
        <div className="mt-1 break-words leading-relaxed">{outputs.message ?? 'The governed output list request failed.'}</div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={retry} className="rounded border border-wg-danger/40 bg-wg-danger/5 px-2 py-1 font-medium transition-colors hover:bg-wg-danger/20">Retry outputs</button>
          <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-2 py-1 text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary">Diagnostics</button>
        </div>
      </div>
    );
  }

  if (outputs.status === 'unavailable') {
    return <div role="status" className="mx-3 rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs leading-relaxed text-wg-text-muted">{outputs.message}</div>;
  }

  if (outputs.status === 'empty') {
    return (
      <div className="mx-3 rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-center text-xs leading-relaxed text-wg-text-muted">
        <PackageOpen size={22} className="mx-auto mb-2 text-wg-text-faint" />
        {outputs.message ?? 'No outputs have been reported for this Project yet.'}
      </div>
    );
  }

  if (normalizedQuery && visibleArtifacts.length === 0) {
    return <div className="mx-3 rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">No outputs match &quot;{query.trim()}&quot;.</div>;
  }

  return (
    <div className="space-y-1 px-2">
      <div className="px-2 pb-1 text-[10px] text-wg-text-faint">{visibleArtifacts.length} {visibleArtifacts.length === 1 ? 'output' : 'outputs'} · newest first</div>
      {visibleArtifacts.map((artifact) => {
        const selected = selectedObject.type === 'artifact' && selectedObject.path === artifact.path;
        return (
          <button
            key={artifact.id}
            type="button"
            aria-label={`Output ${artifact.path}`}
            aria-current={selected ? 'true' : undefined}
            onClick={() => selectOutput(artifact.path)}
            className={cn('flex min-h-14 w-full items-start gap-2 rounded-md border-l-2 border-transparent px-2 py-2 text-left transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary', selected && 'border-l-wg-honey bg-wg-bg-surface text-wg-text-primary')}
          >
            <FileOutput size={14} className="mt-0.5 shrink-0 text-wg-honey" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-mono text-xs text-wg-text-primary" title={artifact.path}>{artifact.path}</span>
              <span className="mt-1 flex items-center gap-2 text-[11px] text-wg-text-muted">
                <span className="min-w-0 flex-1 truncate">{artifact.packageLabel ?? 'Generated output'}</span>
                <time className="shrink-0 text-wg-text-faint" dateTime={artifact.createdAt}>{relativeTime(artifact.createdAt)}</time>
              </span>
            </span>
          </button>
        );
      })}
      <div className="px-2 pt-2 text-[10px] leading-relaxed text-wg-text-faint">Open an output to inspect its governed Project file. Rich previews and downloads depend on Control Plane support.</div>
    </div>
  );
}

function relativeTime(value: string) {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return 'recently';
  const seconds = Math.max(1, Math.floor((Date.now() - time) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
