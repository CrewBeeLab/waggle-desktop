import { useEffect, useMemo, useState, type ComponentType } from 'react';
import type { RunEvidenceBundle } from '@crewbeelab/waggle-sdk/interactive';
import type { JsonObject, RunModelSurface, RunPermissionBoundaryView, RunProviderSurface } from '@crewbeelab/waggle-sdk/contracts';
import { Activity, Braces, Download, FileCode2, GitPullRequest, ShieldQuestion, X } from 'lucide-react';
import { countEvidenceItems, settledValue, summarizeRunEvent } from '@/app/layout/inspector-view-model';
import { useUIStore, type InspectorTab } from '@/app/state/ui-store';
import { cn } from '@/shared/lib/cn';
import { demoProviderAvailability, demoRunModelSurface, demoRunProviderSurface } from '@/shared/fixtures/demo-workspace';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

interface InspectorTabDefinition {
  id: InspectorTab;
  label: string;
  icon: ComponentType<{ size?: number }>;
  developerOnly?: boolean;
}

const baseTabs: InspectorTabDefinition[] = [
  { id: 'details', label: 'Details', icon: FileCode2 },
  { id: 'approval', label: 'Approval', icon: ShieldQuestion },
  { id: 'changes', label: 'Changes', icon: GitPullRequest },
];

const developerTabs: InspectorTabDefinition[] = [
  { id: 'developer.providerSurface', label: 'Provider Surface', icon: Braces, developerOnly: true },
  { id: 'developer.boundary', label: 'Permissions & Scope', icon: ShieldQuestion, developerOnly: true },
  { id: 'developer.activityLog', label: 'Activity Log', icon: Activity, developerOnly: true },
  { id: 'developer.auditBundle', label: 'Audit Bundle', icon: Download, developerOnly: true },
  { id: 'developer.raw', label: 'Raw', icon: Braces, developerOnly: true },
];

export function ContextualInspector() {
  const inspectorCollapsed = useUIStore((state) => state.inspectorCollapsed);
  const toggleInspector = useUIStore((state) => state.toggleInspector);
  const developerMode = useUIStore((state) => state.developerMode);
  const selectedObject = useUIStore((state) => state.selectedObject);
  const selectedToolDetail = useUIStore((state) => state.selectedToolDetail);
  const activeTab = useUIStore((state) => state.activeInspectorTab);
  const setActiveTab = useUIStore((state) => state.setActiveInspectorTab);
  const client = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const projectFiles = useWaggleRuntimeStore((state) => state.projectFiles);
  const projectChanges = useWaggleRuntimeStore((state) => state.projectChanges);
  const pendingActions = useWaggleRuntimeStore((state) => state.pendingActions);
  const decidePendingAction = useWaggleRuntimeStore((state) => state.decidePendingAction);
  const [evidence, setEvidence] = useState<RunEvidenceBundle | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [providerSurface, setProviderSurface] = useState<RunProviderSurface | null>(null);
  const [providerSurfaceError, setProviderSurfaceError] = useState<string | null>(null);
  const [providerSurfaceExplain, setProviderSurfaceExplain] = useState<unknown>(null);
  const [providerSurfaceExplainError, setProviderSurfaceExplainError] = useState<string | null>(null);
  const [runModelSurface, setRunModelSurface] = useState<RunModelSurface | null>(null);
  const [runModelSurfaceError, setRunModelSurfaceError] = useState<string | null>(null);
  const [runModelSurfaceExplain, setRunModelSurfaceExplain] = useState<unknown>(null);
  const [runModelSurfaceExplainError, setRunModelSurfaceExplainError] = useState<string | null>(null);
  const [runPermissionBoundary, setRunPermissionBoundary] = useState<RunPermissionBoundaryView | null>(null);
  const [runPermissionBoundaryError, setRunPermissionBoundaryError] = useState<string | null>(null);
  const [runTrace, setRunTrace] = useState<JsonObject | null>(null);
  const [runTraceError, setRunTraceError] = useState<string | null>(null);
  const [runAudit, setRunAudit] = useState<JsonObject | null>(null);
  const [runAuditError, setRunAuditError] = useState<string | null>(null);
  const [clipboardMessage, setClipboardMessage] = useState<string | null>(null);

  const evidenceSummary = useMemo(() => {
    if (!evidence) return undefined;

    return {
      events: evidence.events.length,
      confirmations: evidence.confirmations.length,
      permissionDecisions: evidence.permissions.permissionDecisions.length,
      runPermissionBoundary: runPermissionBoundary || evidence.boundary ? 1 : 0,
      trace: runTrace ? 1 : 0,
      audit: runAudit ? 1 : 0,
      runProviderSurface: providerSurface ? 1 : countEvidenceItems(evidence, ['runProviderSurface', 'run_provider_surface', 'providerSurface', 'provider_surface']),
      runModelSurface: runModelSurface ? 1 : countEvidenceItems(evidence, ['runModelSurface', 'run_model_surface', 'modelSurface', 'model_surface']),
      contexts: countEvidenceItems(evidence, ['contexts', 'contextRefs', 'contextFetches', 'context_fetches']),
      capabilityBindings: countEvidenceItems(evidence, ['capabilityBindings', 'capabilityBindingRefs', 'capability_binding_refs']),
      providerAvailability: countEvidenceItems(evidence, ['providerAvailability', 'providerAvailabilities', 'provider_availabilities']),
      businessEffects: countEvidenceItems(evidence, ['businessEffectProposals', 'business_effect_proposals', 'businessEffects', 'proposals']),
      productCommits: countEvidenceItems(evidence, ['productCommitRecords', 'product_commit_records', 'productCommits', 'commitResults']),
      callbacks: countEvidenceItems(evidence, ['callbackDeliveries', 'callback_deliveries', 'callbackOutbox', 'callback_outbox']),
    };
  }, [evidence, providerSurface, runAudit, runModelSurface, runPermissionBoundary, runTrace]);

  const availableTabs = useMemo(() => {
    return developerMode ? [...baseTabs, ...developerTabs] : baseTabs;
  }, [developerMode]);

  useEffect(() => {
    if (selectedObject.type === 'toolCall' || selectedObject.type === 'confirmation') {
      setActiveTab('approval');
      return;
    }

    if (selectedObject.type === 'file') {
      setActiveTab(projectChanges.changes.some((change) => change.path === selectedObject.path) ? 'changes' : 'details');
    }
  }, [projectChanges.changes, selectedObject, setActiveTab]);

  useEffect(() => {
    if (!availableTabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(availableTabs[0]?.id ?? 'details');
    }
  }, [activeTab, availableTabs, setActiveTab]);

  const selectedRunId = 'runId' in selectedObject ? selectedObject.runId : undefined;
  const selectedPath = selectedObject.type === 'file' ? selectedObject.path : undefined;
  const selectedFile = selectedPath ? projectFiles.nodes.find((file) => file.path === selectedPath) : undefined;
  const selectedChange = selectedPath ? projectChanges.changes.find((change) => change.path === selectedPath) : undefined;
  const activeApproval = selectedRunId ? pendingActions.find((action) => action.runId === selectedRunId) : pendingActions[0];
  const activeBoundary = runPermissionBoundary ?? evidence?.boundary ?? null;
  const canExportAuditBundle = Boolean(selectedRunId && (evidence || providerSurface || runModelSurface || runTrace || runAudit || activeBoundary));
  const copySelectedPath = async () => {
    if (!selectedPath) return;
    try {
      await navigator.clipboard.writeText(selectedPath);
      setClipboardMessage('Path copied.');
    } catch {
      setClipboardMessage('Clipboard is unavailable in this environment.');
    }
  };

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
      setRunPermissionBoundary(null);
      setRunPermissionBoundaryError(null);
      setRunTrace(null);
      setRunTraceError(null);
      setRunAudit(null);
      setRunAuditError(null);
      return;
    }

    let cancelled = false;

    void (async () => {
      const [nextEvidence, nextBoundary, nextTrace, nextAudit] = await Promise.all([
        settledValue(client.fetchEvidence(selectedRunId)),
        settledValue(client.sdk.runs.runPermissionBoundary(selectedRunId)),
        settledValue(client.sdk.runs.trace(selectedRunId)),
        settledValue(client.sdk.runs.audit(selectedRunId)),
      ]);

      if (cancelled) return;

      setEvidence(nextEvidence.value);
      setEvidenceError(nextEvidence.error);
      setRunPermissionBoundary(nextBoundary.value ?? nextEvidence.value?.boundary ?? null);
      setRunPermissionBoundaryError(nextBoundary.error);
      setRunTrace(nextTrace.value ?? nextEvidence.value?.trace ?? null);
      setRunTraceError(nextTrace.error);
      setRunAudit(nextAudit.value ?? nextEvidence.value?.audit ?? null);
      setRunAuditError(nextAudit.error);
    })();

    return () => {
      cancelled = true;
    };
  }, [client, selectedRunId, server.mode]);

  useEffect(() => {
    if (!selectedRunId) {
      setRunModelSurface(null);
      setRunModelSurfaceError(null);
      setRunModelSurfaceExplain(null);
      setRunModelSurfaceExplainError(null);
      return;
    }

    if (server.mode === 'fixture') {
      setRunModelSurface(demoRunModelSurface);
      setRunModelSurfaceError(null);
      setRunModelSurfaceExplain(null);
      setRunModelSurfaceExplainError(null);
      return;
    }

    let cancelled = false;

    void (async () => {
      const [surface, explain] = await Promise.all([
        settledValue(client.sdk.runs.runModelSurface(selectedRunId)),
        settledValue(client.sdk.runs.runModelSurfaceExplain(selectedRunId)),
      ]);

      if (cancelled) return;

      setRunModelSurface(surface.value?.runModelSurface ?? null);
      setRunModelSurfaceError(surface.error);
      setRunModelSurfaceExplain(explain.value);
      setRunModelSurfaceExplainError(explain.error);
    })();

    return () => {
      cancelled = true;
    };
  }, [client, selectedRunId, server.mode]);

  useEffect(() => {
    if (!selectedRunId) {
      setProviderSurface(null);
      setProviderSurfaceError(null);
      setProviderSurfaceExplain(null);
      setProviderSurfaceExplainError(null);
      return;
    }

    if (server.mode === 'fixture') {
      setProviderSurface(demoRunProviderSurface);
      setProviderSurfaceError(null);
      setProviderSurfaceExplain(null);
      setProviderSurfaceExplainError(null);
      return;
    }

    let cancelled = false;

    void (async () => {
      const [surface, explain] = await Promise.all([
        settledValue(client.sdk.runs.providerSurface(selectedRunId)),
        settledValue(client.sdk.runs.providerSurfaceExplain(selectedRunId)),
      ]);

      if (cancelled) return;

      setProviderSurface(surface.value?.runProviderSurface ?? null);
      setProviderSurfaceError(surface.error);
      setProviderSurfaceExplain(explain.value);
      setProviderSurfaceExplainError(explain.error);
    })();

    return () => {
      cancelled = true;
    };
  }, [client, selectedRunId, server.mode]);

  const exportEvidence = async () => {
    if (!selectedRunId) return;

    const content = JSON.stringify({
      schema: 'waggle.desktop.auditBundle.v1',
      exportedAt: new Date().toISOString(),
      runId: selectedRunId,
      records: {
        evidence,
        runPermissionBoundary: runPermissionBoundary ?? evidence?.boundary ?? null,
        trace: runTrace ?? evidence?.trace ?? null,
        audit: runAudit ?? evidence?.audit ?? null,
        runProviderSurface: providerSurface,
        runProviderSurfaceExplain: providerSurfaceExplain,
        runModelSurface,
        runModelSurfaceExplain,
      },
      unavailable: {
        evidence: evidenceError,
        runPermissionBoundary: runPermissionBoundaryError,
        trace: runTraceError,
        audit: runAuditError,
        runProviderSurface: providerSurfaceError,
        runProviderSurfaceExplain: providerSurfaceExplainError,
        runModelSurface: runModelSurfaceError,
        runModelSurfaceExplain: runModelSurfaceExplainError,
      },
    }, null, 2);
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

  return (
    <div className="relative flex w-[380px] flex-shrink-0 flex-col border-l border-wg-border-subtle bg-wg-bg-app">
      <div className="z-10 flex h-11 items-center justify-between truncate border-b border-wg-border-subtle bg-wg-bg-app px-4 text-[11px] text-wg-text-secondary font-semibold uppercase tracking-wider">
        <span>Inspector</span>
        {developerMode && selectedRunId && <span className="font-mono text-[10px] normal-case text-wg-text-faint">{selectedRunId}</span>}
      </div>

      <div className="z-10 flex h-[42px] items-center justify-between border-b border-wg-border-subtle bg-wg-bg-surface/50 px-2 backdrop-blur-sm">
        <div className="no-scrollbar flex items-center overflow-x-auto text-[13px] font-medium text-wg-text-secondary">
          {availableTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex h-[42px] items-center gap-2 whitespace-nowrap px-3 transition-colors hover:text-wg-text-primary border-b-2',
                activeTab === tab.id ? 'border-wg-honey text-wg-text-primary' : 'border-transparent',
                tab.developerOnly && 'font-mono text-[11px]',
              )}
            >
              <tab.icon size={14} className={activeTab === tab.id ? 'text-wg-honey' : ''} /> {tab.label}
            </button>
          ))}
        </div>
        <button onClick={toggleInspector} className="rounded-md p-1.5 text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
          <X size={15} />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        {activeTab === 'details' && (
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
// If this path is modified by a patch ask, open Changes or export the audit bundle.`}
                </pre>
              </>
            ) : (
              <div className="space-y-3">
                {selectedObject.type === 'toolCall' && selectedToolDetail && (
                  <div className="space-y-3">
                    <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                      <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Tool activity</div>
                      <div className="text-sm font-medium text-wg-text-primary">{selectedToolDetail.title}</div>
                      <div className="mt-1 font-mono text-[11px] text-wg-text-faint">{selectedToolDetail.toolName} · {selectedToolDetail.status}{selectedToolDetail.durationMs ? ` · ${selectedToolDetail.durationMs}ms` : ''}</div>
                      {selectedToolDetail.target && <div className="mt-2 truncate font-mono text-xs text-wg-text-secondary">{selectedToolDetail.target}</div>}
                      <p className="mt-2 text-xs leading-relaxed text-wg-text-muted">{selectedToolDetail.summary}</p>
                    </div>
                    {[selectedToolDetail.inputPreview, selectedToolDetail.outputPreview].filter(Boolean).map((preview) => (
                      <div key={`${preview?.label ?? 'preview'}:${preview?.path ?? ''}`} className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                        <div className="mb-1 flex items-center justify-between gap-3 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">
                          <span>{preview?.label ?? 'Preview'}</span>
                          {preview?.lineCount ? <span>{preview.lineCount} lines</span> : null}
                        </div>
                        {preview?.path && <div className="mb-2 truncate font-mono text-[11px] text-wg-text-secondary">{preview.path}</div>}
                        {preview?.content && <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded border border-wg-border-subtle bg-wg-bg-app p-2 font-mono text-[11px] leading-relaxed text-wg-text-muted">{preview.content}</pre>}
                      </div>
                    ))}
                  </div>
                )}
                <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-sm text-wg-text-muted">
                  {selectedObject.type === 'none' && 'Select a session, file, change, approval, or activity item to inspect.'}
                  {selectedObject.type === 'project' && 'Select an item in Sessions, Project Files, Changes, or the conversation to inspect it.'}
                  {selectedObject.type === 'session' && 'This session is ready for messages. Use the composer in the center panel to continue.'}
                  {selectedObject.type === 'run' && 'Current task activity appears here when Waggle reports events or asks for approval.'}
                  {selectedObject.type === 'toolCall' && !selectedToolDetail && 'Operation details are summarized in the conversation. Developer Mode can show raw activity records.'}
                  {selectedObject.type === 'confirmation' && 'Review the proposed change before approving or denying this request.'}
                  {selectedObject.type === 'boundary' && 'Permission details are available in Developer Mode.'}
                  {selectedObject.type === 'traceEvent' && 'Activity log details are available in Developer Mode.'}
                </div>
                <div className="rounded border border-wg-border-subtle bg-wg-bg-app p-3 text-xs leading-relaxed text-wg-text-muted">
                  Default Inspector tabs stay task-focused. Provider surfaces, permission boundaries, raw events, and audit records are available only when Developer Mode is enabled.
                </div>
              </div>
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
                <button type="button" onClick={() => void copySelectedPath()} disabled={!selectedPath} className="flex-1 rounded border border-wg-border-subtle bg-wg-bg-surface py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">Copy path</button>
                <button type="button" onClick={() => setActiveTab('approval')} disabled={!activeApproval} className="flex-1 rounded border border-wg-border-default bg-wg-bg-surface py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">Review approval</button>
              </div>
            {clipboardMessage && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1.5 text-xs text-wg-text-muted">{clipboardMessage}</div>}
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

        {activeTab === 'developer.boundary' && developerMode && (
          <div className="space-y-3 text-sm text-wg-text-muted">
            {activeBoundary ? (
              <>
                <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                  <div className="mb-2 text-sm font-medium text-wg-text-primary">Allowed tools</div>
                  <ul className="list-inside list-disc space-y-1 text-xs">
                    {activeBoundary.allowedTools.length > 0 ? activeBoundary.allowedTools.map((tool) => <li key={tool} className="font-mono">{tool}</li>) : <li>No allowed tools reported.</li>}
                  </ul>
                </div>
                <div className="rounded border border-wg-honey/30 bg-wg-bg-surface p-3">
                  <div className="mb-2 text-sm font-medium text-wg-honey">Ask before running</div>
                  <ul className="list-inside list-disc space-y-1 text-xs">
                    {activeBoundary.askTools.length > 0 ? activeBoundary.askTools.map((tool) => <li key={tool} className="font-mono">{tool}</li>) : <li>No ask tools reported.</li>}
                  </ul>
                </div>
                <div className="rounded border border-wg-danger/30 bg-wg-bg-surface p-3">
                  <div className="mb-2 text-sm font-medium text-wg-danger">Denied tools</div>
                  <ul className="list-inside list-disc space-y-1 text-xs">
                    {activeBoundary.deniedTools.length > 0 ? activeBoundary.deniedTools.map((tool) => <li key={tool} className="font-mono">{tool}</li>) : <li>No denied tools reported.</li>}
                  </ul>
                </div>
              </>
            ) : (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-xs leading-relaxed text-wg-text-muted">No RunPermissionBoundary public view is loaded for this task yet. Select a live run with evidence or open Raw after the Control Plane reports boundary data.</div>
            )}
            {activeBoundary && (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">RunPermissionBoundary</div>
                <div className="font-mono text-xs text-wg-text-primary">{activeBoundary.boundaryId}</div>
                <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-[11px]">
                  <span className="text-wg-text-muted">{activeBoundary.allowedTools.length} allow</span>
                  <span className="text-wg-honey">{activeBoundary.askTools.length} ask</span>
                  <span className="text-wg-danger">{activeBoundary.deniedTools.length} deny</span>
                </div>
              </div>
            )}
            {runPermissionBoundaryError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">{runPermissionBoundaryError}</div>}
            {runTraceError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">Trace unavailable: {runTraceError}</div>}
            {runAuditError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">Audit unavailable: {runAuditError}</div>}
          </div>
        )}

        {activeTab === 'developer.providerSurface' && developerMode && (
          <div className="space-y-3 text-sm text-wg-text-muted">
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
            {providerSurfaceExplainError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">{providerSurfaceExplainError}</div>}
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">ProviderAvailability</div>
              <p className="text-xs leading-relaxed text-wg-text-muted">
                {server.mode === 'fixture' ? `${demoProviderAvailability.length} fixture candidate scope` : 'Candidate provider scopes are resolver inputs only.'} Availability never grants runtime tool permission by itself.
              </p>
            </div>
          </div>
        )}

        {activeTab === 'developer.activityLog' && developerMode && (
          <div className="space-y-2 text-sm text-wg-text-muted">
            {evidence?.events.length ? evidence.events.map((event, index) => (
              <div key={`${event.kind}-${event.kind === 'run_event' ? event.sequence : index}`} className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="text-sm text-wg-text-primary">{summarizeRunEvent(event)}</div>
                <div className="mt-1 font-mono text-[10px] text-wg-text-faint">{event.kind === 'run_event' ? `#${event.sequence} ${event.type}` : 'unknown event'}</div>
              </div>
            )) : <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4">No activity timeline events yet. Start or select a live run to see the task timeline.</div>}
          </div>
        )}

        {activeTab === 'developer.auditBundle' && developerMode && (
          <div className="space-y-3">
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">
              <div className="mb-2 text-sm font-medium text-wg-text-primary">Developer audit</div>
              <div className="mb-2 grid grid-cols-2 gap-2 font-mono text-[11px] text-wg-text-secondary">
                <span>{evidenceSummary?.events ?? 0} events</span>
                <span>{evidenceSummary?.confirmations ?? 0} confirmations</span>
                <span>{evidenceSummary?.runPermissionBoundary ?? 0} scope</span>
                <span>{evidenceSummary?.audit ?? 0} audit</span>
              </div>
              <button type="button" onClick={() => void exportEvidence()} disabled={!canExportAuditBundle} className="flex w-full items-center justify-center gap-1 rounded border border-wg-border-subtle px-2 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">
                <Download size={13} /> Export audit bundle
              </button>
              {evidenceError && <div className="mt-2 rounded border border-wg-honey/30 bg-wg-honey/10 p-2 text-xs text-wg-honey">{evidenceError}</div>}
            </div>
          </div>
        )}

        {activeTab === 'developer.raw' && developerMode && (
          <div className="space-y-3">
          <pre className="overflow-x-auto rounded border border-wg-border-subtle bg-wg-bg-app p-3 font-mono text-[10px] leading-relaxed text-wg-text-secondary">
            {JSON.stringify({
              evidence: evidence ?? null,
              runPermissionBoundary: runPermissionBoundary ?? evidence?.boundary ?? null,
              trace: runTrace ?? evidence?.trace ?? null,
              audit: runAudit ?? evidence?.audit ?? null,
              providerSurface,
              providerSurfaceExplain,
              runModelSurface,
              runModelSurfaceExplain,
              errors: {
                evidence: evidenceError,
                runPermissionBoundary: runPermissionBoundaryError,
                trace: runTraceError,
                audit: runAuditError,
                providerSurface: providerSurfaceError,
                providerSurfaceExplain: providerSurfaceExplainError,
                runModelSurface: runModelSurfaceError,
                runModelSurfaceExplain: runModelSurfaceExplainError,
              },
              mode: server.mode,
              message: evidence || providerSurface || runModelSurface || runTrace || runAudit ? undefined : 'Raw audit data is unavailable for the selected task.',
            }, null, 2)}
          </pre>
          </div>
        )}
      </div>
    </div>
  );
}
