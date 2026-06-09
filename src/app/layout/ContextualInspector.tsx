import { useEffect, useMemo, useState, type ComponentType } from 'react';
import type { RunEvidenceBundle } from '@crewbeelab/waggle-sdk/interactive';
import type { RunProviderSurface } from '@crewbeelab/waggle-sdk/contracts';
import { Braces, Download, FileCode2, GitGraph, GitPullRequest, Info, ShieldCheck, ShieldQuestion, X } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { cn } from '@/shared/lib/cn';
import { demoProviderAvailability, demoRunProviderSurface } from '@/shared/fixtures/demo-workspace';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

type InspectorTab = 'file' | 'changes' | 'approval' | 'details' | 'permissions_scope' | 'activity_timeline' | 'audit_bundle' | 'developer_raw';

interface InspectorTabDefinition {
  id: InspectorTab;
  label: string;
  icon: ComponentType<{ size?: number }>;
  developerOnly?: boolean;
}

const baseTabs: InspectorTabDefinition[] = [
  { id: 'details', label: 'Details', icon: Info },
  { id: 'changes', label: 'Changes', icon: GitPullRequest },
  { id: 'approval', label: 'Approval', icon: ShieldQuestion },
];

const fileFirstTabs: InspectorTabDefinition[] = [
  { id: 'file', label: 'File', icon: FileCode2 },
  { id: 'changes', label: 'Changes', icon: GitPullRequest },
  { id: 'approval', label: 'Approval', icon: ShieldQuestion },
  { id: 'details', label: 'Details', icon: Info },
];

const approvalFirstTabs: InspectorTabDefinition[] = [
  { id: 'approval', label: 'Approval', icon: ShieldQuestion },
  { id: 'changes', label: 'Changes', icon: GitPullRequest },
  { id: 'details', label: 'Details', icon: Info },
];

const developerTabs: InspectorTabDefinition[] = [
  { id: 'permissions_scope', label: 'Scope', icon: ShieldCheck, developerOnly: true },
  { id: 'activity_timeline', label: 'Timeline', icon: GitGraph, developerOnly: true },
  { id: 'audit_bundle', label: 'Audit', icon: Download, developerOnly: true },
  { id: 'developer_raw', label: 'Raw', icon: Braces, developerOnly: true },
];

const countEvidenceItems = (value: unknown, keys: readonly string[]): number => {
  if (!value || typeof value !== 'object') return 0;

  if (Array.isArray(value)) {
    return value.reduce((total, item) => total + countEvidenceItems(item, keys), 0);
  }

  const record = value as Record<string, unknown>;
  let count = 0;

  for (const [key, child] of Object.entries(record)) {
    const normalizedKey = key.toLowerCase();
    const matched = keys.some((candidate) => normalizedKey === candidate.toLowerCase());

    if (matched) {
      count += Array.isArray(child) ? child.length : child && typeof child === 'object' ? 1 : 0;
    }

    count += countEvidenceItems(child, keys);
  }

  return count;
};

const collectEvidenceRecords = (value: unknown, keys: readonly string[], limit = 3, records: Record<string, unknown>[] = []): Record<string, unknown>[] => {
  if (records.length >= limit || !value || typeof value !== 'object') return records;

  if (Array.isArray(value)) {
    for (const item of value) {
      collectEvidenceRecords(item, keys, limit, records);
      if (records.length >= limit) break;
    }
    return records;
  }

  const record = value as Record<string, unknown>;
  for (const [key, child] of Object.entries(record)) {
    const normalizedKey = key.toLowerCase();
    const matched = keys.some((candidate) => normalizedKey === candidate.toLowerCase());

    if (matched) {
      const children = Array.isArray(child) ? child : [child];
      for (const item of children) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          records.push(item as Record<string, unknown>);
          if (records.length >= limit) return records;
        }
      }
    }

    collectEvidenceRecords(child, keys, limit, records);
    if (records.length >= limit) break;
  }

  return records;
};

const evidenceRecordLabel = (record: Record<string, unknown>, fallback: string) => {
  const id = record.proposalId ?? record.productCommitId ?? record.confirmationId ?? record.id ?? record.type ?? fallback;
  const status = record.status ? ` · ${String(record.status)}` : '';
  return `${String(id)}${status}`;
};

const displayString = (value: unknown, fallback: string) => (typeof value === 'string' && value.trim() ? value : fallback);

const summarizeRunEvent = (event: RunEvidenceBundle['events'][number]) => {
  if (event.kind !== 'run_event') return 'Recorded an unknown activity event';

  const eventType = event.type.toLowerCase();
  if (eventType.includes('provider') && eventType.includes('surface')) return 'Resolved provider surface';
  if (eventType.includes('boundary')) return 'Prepared permissions and scope';
  if (eventType.includes('worker')) return 'Started the worker';
  if (eventType.includes('tool') && eventType.includes('started')) return 'Agent started a tool action';
  if (eventType.includes('confirmation')) return 'Waiting for your approval';
  if (eventType.includes('evidence')) return 'Updated the audit bundle';
  if (eventType.includes('complete') || eventType.includes('terminal')) return 'Task reached a terminal state';
  return event.type.replace(/[._-]+/g, ' ');
};

export function ContextualInspector() {
  const inspectorCollapsed = useUIStore((state) => state.inspectorCollapsed);
  const toggleInspector = useUIStore((state) => state.toggleInspector);
  const developerMode = useUIStore((state) => state.developerMode);
  const selectedObject = useUIStore((state) => state.selectedObject);
  const client = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const projectFiles = useWaggleRuntimeStore((state) => state.projectFiles);
  const projectChanges = useWaggleRuntimeStore((state) => state.projectChanges);
  const pendingActions = useWaggleRuntimeStore((state) => state.pendingActions);
  const decidePendingAction = useWaggleRuntimeStore((state) => state.decidePendingAction);
  const [activeTab, setActiveTab] = useState<InspectorTab>('details');
  const [evidence, setEvidence] = useState<RunEvidenceBundle | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [providerSurface, setProviderSurface] = useState<RunProviderSurface | null>(null);
  const [providerSurfaceError, setProviderSurfaceError] = useState<string | null>(null);

  const evidenceSummary = useMemo(() => {
    if (!evidence) return undefined;

    return {
      events: evidence.events.length,
      confirmations: evidence.confirmations.length,
      permissionDecisions: evidence.permissions.permissionDecisions.length,
      runProviderSurface: providerSurface ? 1 : countEvidenceItems(evidence, ['runProviderSurface', 'run_provider_surface', 'providerSurface', 'provider_surface']),
      contexts: countEvidenceItems(evidence, ['contexts', 'contextRefs', 'contextFetches', 'context_fetches']),
      capabilityBindings: countEvidenceItems(evidence, ['capabilityBindings', 'capabilityBindingRefs', 'capability_binding_refs']),
      providerAvailability: countEvidenceItems(evidence, ['providerAvailability', 'providerAvailabilities', 'provider_availabilities']),
      businessEffects: countEvidenceItems(evidence, ['businessEffectProposals', 'business_effect_proposals', 'businessEffects', 'proposals']),
      productCommits: countEvidenceItems(evidence, ['productCommitRecords', 'product_commit_records', 'productCommits', 'commitResults']),
      callbacks: countEvidenceItems(evidence, ['callbackDeliveries', 'callback_deliveries', 'callbackOutbox', 'callback_outbox']),
    };
  }, [evidence, providerSurface]);

  const evidenceRecords = useMemo(() => {
    if (!evidence) return { proposals: [], commits: [] };
    return {
      proposals: collectEvidenceRecords(evidence, ['businessEffectProposals', 'business_effect_proposals', 'businessEffects', 'proposals']),
      commits: collectEvidenceRecords(evidence, ['productCommitRecords', 'product_commit_records', 'productCommits', 'commitResults']),
    };
  }, [evidence]);

  const availableTabs = useMemo(() => {
    const defaults = selectedObject.type === 'file'
      ? fileFirstTabs
      : selectedObject.type === 'toolCall' || selectedObject.type === 'confirmation'
        ? approvalFirstTabs
        : baseTabs;
    return developerMode ? [...defaults, ...developerTabs] : defaults;
  }, [developerMode, selectedObject.type]);

  useEffect(() => {
    if (selectedObject.type === 'toolCall' || selectedObject.type === 'confirmation') {
      setActiveTab('approval');
    }
  }, [selectedObject]);

  useEffect(() => {
    if (!availableTabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(availableTabs[0]?.id ?? 'details');
    }
  }, [activeTab, availableTabs]);

  const selectedRunId = 'runId' in selectedObject ? selectedObject.runId : undefined;
  const selectedPath = selectedObject.type === 'file' ? selectedObject.path : undefined;
  const selectedFile = selectedPath ? projectFiles.nodes.find((file) => file.path === selectedPath) : undefined;
  const selectedChange = selectedPath ? projectChanges.changes.find((change) => change.path === selectedPath) : undefined;
  const activeApproval = selectedRunId ? pendingActions.find((action) => action.runId === selectedRunId) : pendingActions[0];
  const runStatus = evidence ? displayString(evidence.run.status, 'recorded') : selectedRunId ? 'Waiting for live evidence' : 'No task selected';
  const pendingChangeCount = projectChanges.changes.filter((change) => change.status === 'pending' || change.status === 'modified').length;

  const decideApproval = async (decision: 'approve' | 'deny') => {
    if (!activeApproval) return;
    try {
      await decidePendingAction(activeApproval.runId, activeApproval.id, decision);
      setEvidenceError(null);
    } catch (error) {
      setEvidenceError(error instanceof Error ? error.message : `Unable to ${decision} approval.`);
    }
  };

  useEffect(() => {
    if (!selectedRunId || server.mode === 'fixture') {
      setEvidence(null);
      setEvidenceError(null);
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const nextEvidence = await client.fetchEvidence(selectedRunId);
        if (!cancelled) {
          setEvidence(nextEvidence);
          setEvidenceError(null);
        }
      } catch (error) {
        if (!cancelled) {
          setEvidence(null);
          setEvidenceError(error instanceof Error ? error.message : 'Unable to fetch audit bundle.');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [client, selectedRunId, server.mode]);

  useEffect(() => {
    if (!selectedRunId) {
      setProviderSurface(null);
      setProviderSurfaceError(null);
      return;
    }

    if (server.mode === 'fixture') {
      setProviderSurface(demoRunProviderSurface);
      setProviderSurfaceError(null);
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const response = await client.sdk.runs.providerSurface(selectedRunId);
        if (!cancelled) {
          setProviderSurface(response.runProviderSurface);
          setProviderSurfaceError(null);
        }
      } catch (error) {
        if (!cancelled) {
          setProviderSurface(null);
          setProviderSurfaceError(error instanceof Error ? error.message : 'Unable to fetch RunProviderSurface.');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [client, selectedRunId, server.mode]);

  const exportEvidence = async () => {
    if (!evidence || !selectedRunId) return;

    const content = JSON.stringify(evidence, null, 2);
    const defaultPath = `waggle-audit-${selectedRunId}.json`;

    try {
      if (window.waggleDesktop) {
        await window.waggleDesktop.dialog.saveFile({ defaultPath, content });
        return;
      }

      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = defaultPath;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setEvidenceError(error instanceof Error ? error.message : 'Unable to export audit bundle.');
    }
  };

  if (inspectorCollapsed) return null;

  const inspectorTitle = selectedPath ? 'File Inspector' : selectedRunId ? 'Task Inspector' : 'Inspector';

  return (
    <div className="relative flex w-[380px] flex-shrink-0 flex-col border-l border-wg-border-subtle bg-wg-bg-panel">
      <div className="z-10 flex h-10 items-center justify-between truncate border-b border-wg-border-subtle bg-wg-bg-surface px-4 text-[11px] text-wg-text-secondary">
        <span className="font-medium uppercase tracking-wider">{inspectorTitle}</span>
        {developerMode && selectedRunId && <span className="font-mono text-wg-text-faint">{selectedRunId}</span>}
      </div>

      <div className="z-10 flex h-10 items-center justify-between border-b border-wg-border-subtle bg-wg-bg-panel px-2">
        <div className="no-scrollbar flex items-center overflow-x-auto text-xs font-medium text-wg-text-secondary">
          {availableTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex h-10 items-center gap-1.5 whitespace-nowrap px-3 transition-colors hover:text-wg-text-primary',
                activeTab === tab.id && 'border-b-2 border-wg-border-strong bg-wg-bg-surface text-wg-text-primary',
                tab.developerOnly && 'font-mono text-[11px]',
              )}
            >
              <tab.icon size={14} /> {tab.label}
            </button>
          ))}
        </div>
        <button onClick={toggleInspector} className="p-2 text-wg-text-muted transition-colors hover:text-wg-text-primary">
          <X size={16} />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        {activeTab === 'file' && (
          <div className="space-y-3 text-sm">
            {selectedPath ? (
              <>
                <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                  <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">File</div>
                  <div className="font-mono text-xs text-wg-text-primary">{selectedPath}</div>
                  <p className="mt-2 text-xs leading-relaxed text-wg-text-muted">
                    {selectedFile ? `Discovered from ${selectedFile.source}. Local files are not read by the Desktop renderer.` : 'Selected path is not in the current SDK-backed file view yet.'}
                  </p>
                </div>
                <pre className="overflow-x-auto rounded border border-wg-border-subtle bg-wg-bg-app p-3 font-mono text-[11px] leading-relaxed text-wg-text-secondary">
{selectedChange?.diff ?? `// ${selectedPath}
// The SDK currently exposes filesystem binding, artifacts, tool calls, and evidence paths.
// A public file content/read-range endpoint is required before Desktop can render live file contents.
// If this path is modified by a patch ask, open Changes or export the Audit Bundle for evidence.`}
                </pre>
              </>
            ) : (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-sm text-wg-text-muted">Select a file from Project Files to preview it here.</div>
            )}
          </div>
        )}

        {activeTab === 'changes' && (
          <div className="space-y-3 text-sm">
            {(selectedChange ? [selectedChange] : projectChanges.changes).slice(0, 6).map((change) => (
              <div key={change.id} className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">{change.source}</div>
                <div className="flex items-center justify-between gap-3 text-wg-text-primary">
                  <span className="font-mono text-xs">{change.path}</span>
                  <span className="rounded px-1.5 py-0.5 font-mono text-[10px] text-wg-honey">{change.status}</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-wg-text-muted">{change.summary}</p>
              </div>
            ))}
            {projectChanges.changes.length === 0 && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-xs text-wg-text-muted">{projectChanges.message ?? 'No changed files reported yet.'}</div>}
            <pre className="overflow-x-auto rounded border border-wg-border-subtle bg-wg-bg-app p-3 font-mono text-[11px] leading-relaxed text-wg-text-secondary">
{selectedChange?.diff ?? 'Diff content is not available from the current SDK public surface. Export Audit Bundle to inspect raw evidence, or expose a Control Plane diff endpoint.'}
            </pre>
            <div className="flex gap-2">
              <button className="flex-1 rounded border border-wg-border-subtle bg-wg-bg-surface py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary">Copy path</button>
              <button className="flex-1 rounded border border-wg-border-default bg-wg-bg-surface py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary">Review patch ask</button>
            </div>
          </div>
        )}

        {activeTab === 'approval' && (
          <div className="space-y-3 text-sm">
            <div className="rounded-lg border border-wg-honey/25 bg-wg-bg-surface p-3">
              <div className="mb-1 flex items-center gap-2 text-sm font-medium text-wg-text-primary">
                <ShieldQuestion size={14} className="text-wg-honey" /> {activeApproval?.title ?? 'No approval selected'}
              </div>
              <p className="text-xs leading-relaxed text-wg-text-muted">{activeApproval?.description ?? 'Pending approvals will appear here when the run requests confirmation.'}</p>
              <div className="mt-3 flex items-center justify-between gap-2">
                <button type="button" onClick={() => setActiveTab('changes')} disabled={!activeApproval} className="rounded border border-wg-border-default bg-wg-bg-panel px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">Review diff</button>
                <div className="ml-auto flex gap-2">
                  <button type="button" onClick={() => void decideApproval('deny')} disabled={!activeApproval || server.mode === 'fixture'} className="rounded border border-wg-border-default bg-transparent px-3 py-1.5 text-xs font-medium text-wg-text-muted transition-colors hover:border-wg-danger/40 hover:text-wg-danger disabled:cursor-not-allowed disabled:opacity-50">Deny</button>
                  <button type="button" onClick={() => void decideApproval('approve')} disabled={!activeApproval || server.mode === 'fixture'} className="rounded border border-wg-honey/35 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-50">Approve once</button>
                </div>
              </div>
            </div>
            <div className="rounded border border-wg-border-subtle bg-wg-bg-app p-3 text-xs leading-relaxed text-wg-text-muted">
              Approval decisions are sent through the SDK to the Control Plane. The server remains the permission authority.
            </div>
          </div>
        )}

        {activeTab === 'details' && (
          <div className="space-y-3 text-sm">
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Current context</div>
              <div className="text-wg-text-primary">
                {selectedObject.type === 'run' && 'Task details'}
                {selectedObject.type === 'toolCall' && 'Tool activity'}
                {selectedObject.type === 'confirmation' && 'Permission ask'}
                {selectedObject.type === 'file' && 'File details'}
                {selectedObject.type === 'project' && 'Project details'}
                {selectedObject.type === 'session' && 'Session details'}
                {selectedObject.type === 'none' && 'No item selected'}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-wg-text-muted">Shows what the selected item means for the current task. Developer records stay hidden unless Developer Mode is enabled.</p>
            </div>

            {selectedRunId && (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                  <div className="mb-1 text-[10px] uppercase tracking-wider text-wg-text-muted">Status</div>
                  <div className="text-sm font-medium text-wg-honey">{runStatus}</div>
                </div>
                <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                  <div className="mb-1 text-[10px] uppercase tracking-wider text-wg-text-muted">Changes</div>
                  <div className="text-sm font-medium text-wg-text-primary">{pendingChangeCount} reported</div>
                </div>
              </div>
            )}

            {selectedObject.type === 'toolCall' && <button type="button" onClick={() => setActiveTab('approval')} className="w-full rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-left text-xs text-wg-text-muted transition-colors hover:border-wg-border-default hover:text-wg-text-secondary">Needs approval. Open Approval to review the file change.</button>}
          </div>
        )}

        {activeTab === 'permissions_scope' && developerMode && (
          <div className="space-y-3 text-sm text-wg-text-muted">
            {evidence?.boundary ? (
              <>
                <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                  <div className="mb-2 text-sm font-medium text-wg-text-primary">Allowed tools</div>
                  <ul className="list-inside list-disc space-y-1 text-xs">
                    {evidence.boundary.allowedTools.length > 0 ? evidence.boundary.allowedTools.map((tool) => <li key={tool} className="font-mono">{tool}</li>) : <li>No allowed tools reported.</li>}
                  </ul>
                </div>
                <div className="rounded border border-wg-honey/30 bg-wg-bg-surface p-3">
                  <div className="mb-2 text-sm font-medium text-wg-honey">Needs approval</div>
                  <ul className="list-inside list-disc space-y-1 text-xs">
                    {evidence.boundary.askTools.length > 0 ? evidence.boundary.askTools.map((tool) => <li key={tool} className="font-mono">{tool}</li>) : <li>No ask tools reported.</li>}
                  </ul>
                </div>
                <div className="rounded border border-wg-danger/30 bg-wg-bg-surface p-3">
                  <div className="mb-2 text-sm font-medium text-wg-danger">Denied tools</div>
                  <ul className="list-inside list-disc space-y-1 text-xs">
                    {evidence.boundary.deniedTools.length > 0 ? evidence.boundary.deniedTools.map((tool) => <li key={tool} className="font-mono">{tool}</li>) : <li>No denied tools reported.</li>}
                  </ul>
                </div>
              </>
            ) : (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-xs leading-relaxed text-wg-text-muted">No RunPermissionBoundary public view is loaded for this task yet. Select a live run with evidence or open Raw after the Control Plane reports boundary data.</div>
            )}
            {evidence?.boundary && (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">RunPermissionBoundary</div>
                <div className="font-mono text-xs text-wg-text-primary">{evidence.boundary.boundaryId}</div>
                <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-[11px]">
                  <span className="text-wg-text-muted">{evidence.boundary.allowedTools.length} allow</span>
                  <span className="text-wg-honey">{evidence.boundary.askTools.length} ask</span>
                  <span className="text-wg-danger">{evidence.boundary.deniedTools.length} deny</span>
                </div>
              </div>
            )}
            {providerSurface && (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">RunProviderSurface</div>
                <div className="font-mono text-xs text-wg-text-primary">{providerSurface.id}</div>
                <div className="mt-2 grid grid-cols-4 gap-2 font-mono text-[11px] text-wg-text-secondary">
                  <span>{providerSurface.tools.length} tools</span>
                  <span>{providerSurface.contexts.length} contexts</span>
                  <span>{providerSurface.callbacks.length} callbacks</span>
                  <span>{providerSurface.confirmations.length} bridges</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-wg-text-muted">
                  Tool Proxy, Context Packager, Callback Outbox, and ConfirmationBridge execute from this run-scoped snapshot, not from ProviderAvailability.
                </p>
              </div>
            )}
            {providerSurfaceError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">{providerSurfaceError}</div>}
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">ProviderAvailability</div>
              <p className="text-xs leading-relaxed text-wg-text-muted">
                {server.mode === 'fixture' ? `${demoProviderAvailability.length} fixture candidate scope` : 'Candidate provider scopes are resolver inputs only.'} Availability never grants runtime tool permission by itself.
              </p>
            </div>
          </div>
        )}

        {activeTab === 'activity_timeline' && developerMode && (
          <div className="space-y-2 text-sm text-wg-text-muted">
            {evidence?.events.length ? evidence.events.map((event, index) => (
              <div key={`${event.kind}-${event.kind === 'run_event' ? event.sequence : index}`} className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="text-sm text-wg-text-primary">{summarizeRunEvent(event)}</div>
                <div className="mt-1 font-mono text-[10px] text-wg-text-faint">{event.kind === 'run_event' ? `#${event.sequence} ${event.type}` : 'unknown event'}</div>
              </div>
            )) : <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4">No activity timeline events yet. Start or select a live run to see the task timeline.</div>}
          </div>
        )}

        {activeTab === 'audit_bundle' && developerMode && (
          <div className="space-y-3 text-sm">
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 text-sm font-medium text-wg-text-primary">Audit Bundle</div>
              <p className="text-xs leading-relaxed text-wg-text-muted">Audit evidence is available after a task records events. It can include task records, permission decisions, tool calls, file operations, diffs, artifacts, provider records, and redaction summaries.</p>
            </div>
            {evidenceError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">{evidenceError}</div>}
            {evidenceSummary ? (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="mb-2 grid grid-cols-2 gap-2 font-mono text-[11px] text-wg-text-secondary">
                  <span>{evidenceSummary.events} events</span>
                  <span>{evidenceSummary.confirmations} confirmations</span>
                  <span>{evidenceSummary.permissionDecisions} decisions</span>
                  <span>{evidence?.boundary ? 'boundary loaded' : 'no boundary'}</span>
                  <span>{evidenceSummary.runProviderSurface} provider surface</span>
                  <span>{evidenceSummary.providerAvailability} availability refs</span>
                  <span>{evidenceSummary.businessEffects} proposals</span>
                  <span>{evidenceSummary.productCommits} commits</span>
                  <span>{evidenceSummary.callbacks} callbacks</span>
                </div>
                <button type="button" onClick={() => void exportEvidence()} className="mt-2 flex w-full items-center justify-center gap-1 rounded border border-wg-border-subtle px-2 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary">
                  <Download size={13} /> Export audit bundle
                </button>
              </div>
            ) : (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-xs leading-relaxed text-wg-text-muted">No audit events yet. Run a task or select a completed task to view the audit bundle.</div>
            )}
            {providerSurface && (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="mb-2 text-sm font-medium text-wg-text-primary">Provider Surface Evidence</div>
                <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-wg-text-secondary">
                  <span>{providerSurface.id}</span>
                  <span>{providerSurface.providerInstallations.length} installations</span>
                  <span>{providerSurface.policyHash}</span>
                  <span>{providerSurface.explain.length} explain records</span>
                </div>
              </div>
            )}
            {(evidenceRecords.proposals.length > 0 || evidenceRecords.commits.length > 0) && (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="mb-2 text-sm font-medium text-wg-text-primary">Business Evidence</div>
                <div className="space-y-2 text-xs text-wg-text-muted">
                  {evidenceRecords.proposals.map((record, index) => <div key={`proposal-${index}`}>proposal · {evidenceRecordLabel(record, `proposal-${index}`)}</div>)}
                  {evidenceRecords.commits.map((record, index) => <div key={`commit-${index}`}>commit · {evidenceRecordLabel(record, `commit-${index}`)}</div>)}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'developer_raw' && developerMode && (
          <pre className="overflow-x-auto rounded border border-wg-border-subtle bg-wg-bg-app p-3 font-mono text-[10px] leading-relaxed text-wg-text-secondary">
            {JSON.stringify({ evidence: evidence ?? null, providerSurface, mode: server.mode, message: evidence || providerSurface ? undefined : 'Raw audit data is unavailable for the selected task.' }, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}
