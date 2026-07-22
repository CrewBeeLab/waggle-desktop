import { FileOutput, PackageOpen } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectArtifactView } from '@crewbeelab/waggle-sdk';
import { useUIStore } from '@/app/state/ui-store';
import { cn } from '@/shared/lib/cn';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

interface ProjectOutputsPaneProps {
  projectId?: string;
  query: string;
  refreshRevision: number;
  onOpenDetail?: () => void;
}

interface OutputItem {
  id: string;
  path: string;
  displayName: string;
  packageLabel?: string;
  mediaType?: string;
  kind?: ProjectArtifactView['kind'];
  sizeBytes?: number;
  status?: ProjectArtifactView['status'];
  artifact?: ProjectArtifactView;
  createdAt: string;
}

interface OutputsState {
  status: 'idle' | 'loading' | 'ready' | 'empty' | 'unavailable' | 'error';
  artifacts: OutputItem[];
  message?: string;
  limited?: boolean;
}

export default function ProjectOutputsPane({ projectId, query, refreshRevision, onOpenDetail }: ProjectOutputsPaneProps) {
  const client = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const bootstrap = useWaggleRuntimeStore((state) => state.bootstrap);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const artifactCenterEnabled = bootstrap?.capabilities.artifactCenter === true;
  const actorRef = sessions.find((session) => session.projectId === projectId)?.actorRef ?? 'desktop:user';
  const [outputs, setOutputs] = useState<OutputsState>({ status: 'idle', artifacts: [] });
  const [retryRevision, setRetryRevision] = useState(0);
  const requestRef = useRef<{
    key: string;
    promise: Promise<{ artifacts: OutputItem[]; limited: boolean }>;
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
      || artifact.displayName.toLowerCase().includes(normalizedQuery)
      || artifact.mediaType?.toLowerCase().includes(normalizedQuery)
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
    const requestKey = `${projectId}:${actorRef}:${artifactCenterEnabled ? 'center' : 'legacy'}`;
    const pendingRequest = requestRef.current?.key === requestKey
      ? requestRef.current.promise
      : loadProjectOutputs(client, projectId, actorRef, artifactCenterEnabled);
    requestRef.current = { key: requestKey, promise: pendingRequest };
    void pendingRequest.then((result) => {
      if (cancelled) return;
      const artifacts = result.artifacts.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt) || right.id.localeCompare(left.id));
      setOutputs(artifacts.length > 0
        ? { status: 'ready', artifacts, limited: result.limited }
        : { status: 'empty', artifacts: [], message: 'No outputs have been reported for this Project yet.' });
    }).catch((error) => {
      if (!cancelled) setOutputs({ status: 'error', artifacts: [], message: error instanceof Error ? error.message : 'Unable to load outputs.' });
    }).finally(() => {
      if (requestRef.current?.promise === pendingRequest) requestRef.current = null;
    });
    return () => { cancelled = true; };
  }, [actorRef, artifactCenterEnabled, client, projectId, refreshRevision, retryRevision, server.mode, server.status]);

  const retry = () => setRetryRevision((current) => current + 1);
  const selectOutput = (output: OutputItem) => {
    if (!projectId) return;
    onOpenDetail?.();
    setSelectedObject({ type: 'artifact', projectId, path: output.path, ...(output.artifact ? { artifact: output.artifact } : {}) });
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
      <div className="px-2 pb-1 text-[10px] text-wg-text-faint">{visibleArtifacts.length} {visibleArtifacts.length === 1 ? 'output' : 'outputs'} · newest first{outputs.limited ? ' · newest 500 shown' : ''}</div>
      {visibleArtifacts.map((artifact) => {
        const selected = selectedObject.type === 'artifact' && (selectedObject.artifact?.artifactId === artifact.id || (!selectedObject.artifact && selectedObject.path === artifact.path));
        return (
          <button
            key={artifact.id}
            type="button"
            aria-label={`Output ${artifact.displayName}`}
            aria-current={selected ? 'true' : undefined}
            onClick={() => selectOutput(artifact)}
            className={cn('flex min-h-14 w-full items-start gap-2 rounded-md border-l-2 border-transparent px-2 py-2 text-left transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary', selected && 'border-l-wg-honey bg-wg-bg-surface text-wg-text-primary')}
          >
            <FileOutput size={14} className="mt-0.5 shrink-0 text-wg-honey" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium text-wg-text-primary" title={artifact.displayName}>{artifact.displayName}</span>
              {artifact.displayName !== artifact.path && <span className="mt-0.5 block truncate font-mono text-[10px] text-wg-text-faint" title={artifact.path}>{artifact.path}</span>}
              <span className="mt-1 flex items-center gap-2 text-[11px] text-wg-text-muted">
                <span className="min-w-0 flex-1 truncate">{artifact.packageLabel ?? 'Generated output'}{artifact.kind ? ` · ${artifact.kind}` : ''}{artifact.sizeBytes !== undefined ? ` · ${formatBytes(artifact.sizeBytes)}` : ''}{artifact.status && artifact.status !== 'available' ? ` · ${artifact.status}` : ''}</span>
                <time className="shrink-0 text-wg-text-faint" dateTime={artifact.createdAt}>{relativeTime(artifact.createdAt)}</time>
              </span>
            </span>
          </button>
        );
      })}
      <div className="px-2 pt-2 text-[10px] leading-relaxed text-wg-text-faint">Open an output for governed metadata, safe text preview, or download. Active content is never embedded.</div>
    </div>
  );
}

async function loadProjectOutputs(client: ReturnType<typeof useWaggleRuntimeStore.getState>['client'], projectId: string, actorRef: string, artifactCenterEnabled: boolean) {
  if (!artifactCenterEnabled) {
    const response = await client.sdk.projects.artifacts(projectId);
    return {
      limited: false,
      artifacts: response.artifacts.map((artifact) => ({
        id: artifact.artifactId,
        path: artifact.path,
        displayName: artifact.path,
        packageLabel: artifact.packageRef ? `${artifact.packageRef.id}@${artifact.packageRef.version}` : undefined,
        createdAt: artifact.createdAt,
      })),
    };
  }

  const artifacts: ProjectArtifactView[] = [];
  const artifactIds = new Set<string>();
  let limited = false;
  for await (const page of client.sdk.projects.artifactPages(projectId, { actorRef, limit: 100 })) {
    for (const artifact of page.artifacts) {
      if (artifactIds.has(artifact.artifactId)) throw new Error('Waggle artifact pagination returned a duplicate output.');
      artifactIds.add(artifact.artifactId);
    }
    const remaining = 500 - artifacts.length;
    artifacts.push(...page.artifacts.slice(0, remaining));
    if (page.artifacts.length > remaining || (artifacts.length >= 500 && page.truncated)) {
      limited = true;
      break;
    }
  }
  return {
    limited,
    artifacts: artifacts.map((artifact) => ({
      id: artifact.artifactId,
      path: artifact.path,
      displayName: artifact.displayName,
      packageLabel: artifact.provenance.agentPackage?.displayName
        ?? (artifact.provenance.agentPackage ? `${artifact.provenance.agentPackage.id}@${artifact.provenance.agentPackage.version}` : undefined),
      mediaType: artifact.mediaType,
      kind: artifact.kind,
      sizeBytes: artifact.sizeBytes,
      status: artifact.status,
      artifact,
      createdAt: artifact.createdAt,
    })),
  };
}

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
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
