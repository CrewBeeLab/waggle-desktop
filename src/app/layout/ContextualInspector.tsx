import { useEffect, useMemo, useState, type ComponentType } from 'react';
import type { RunEvidenceBundle } from '@crewbeelab/waggle-sdk/interactive';
import { Braces, Download, FileCode2, GitGraph, GitPullRequest, Info, ShieldCheck, ShieldQuestion, X } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { cn } from '@/shared/lib/cn';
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

const summarizeRunEvent = (event: RunEvidenceBundle['events'][number]) => {
  if (event.kind !== 'run_event') return 'Recorded an unknown activity event';

  const eventType = event.type.toLowerCase();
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
  const [activeTab, setActiveTab] = useState<InspectorTab>('details');
  const [evidence, setEvidence] = useState<RunEvidenceBundle | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  const evidenceSummary = useMemo(() => {
    if (!evidence) return undefined;

    return {
      events: evidence.events.length,
      confirmations: evidence.confirmations.length,
      permissionDecisions: evidence.permissions.permissionDecisions.length,
      contexts: countEvidenceItems(evidence, ['contexts', 'contextRefs', 'contextFetches', 'context_fetches']),
      capabilityBindings: countEvidenceItems(evidence, ['capabilityBindings', 'capabilityBindingRefs', 'capability_binding_refs']),
      providerBindings: countEvidenceItems(evidence, ['providerBindings', 'providerBindingRefs', 'provider_binding_refs']),
      businessEffects: countEvidenceItems(evidence, ['businessEffectProposals', 'business_effect_proposals', 'businessEffects', 'proposals']),
      productCommits: countEvidenceItems(evidence, ['productCommitRecords', 'product_commit_records', 'productCommits', 'commitResults']),
      callbacks: countEvidenceItems(evidence, ['callbackDeliveries', 'callback_deliveries', 'callbackOutbox', 'callback_outbox']),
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
                  <p className="mt-2 text-xs leading-relaxed text-wg-text-muted">Preview is shown from Waggle's workspace public view. Local files are not read by the Desktop renderer.</p>
                </div>
                <pre className="overflow-x-auto rounded border border-wg-border-subtle bg-wg-bg-app p-3 font-mono text-[11px] leading-relaxed text-wg-text-secondary">
{`// Preview placeholder for ${selectedPath}
// Live content appears here when the Control Plane exposes file content.
// If this file is modified by a patch ask, open Changes to review the diff.`}
                </pre>
              </>
            ) : (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-sm text-wg-text-muted">Select a file from Project Files to preview it here.</div>
            )}
          </div>
        )}

        {activeTab === 'changes' && (
          <div className="space-y-3 text-sm">
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Pending approval</div>
              <div className="flex items-center justify-between gap-3 text-wg-text-primary">
                <span className="font-mono text-xs">src/middleware/auth.ts</span>
                <span className="rounded px-1.5 py-0.5 font-mono text-[10px] text-wg-honey">modified</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-wg-text-muted">The agent wants to replace a dependency import with the standard fetch API. Review the diff before approving the write.</p>
            </div>
            <pre className="overflow-x-auto rounded border border-wg-border-subtle bg-wg-bg-app p-3 font-mono text-[11px] leading-relaxed text-wg-text-secondary">
{`- import fetch from 'node-fetch';
+ // Uses the runtime standard fetch API.

  export async function authenticate(request: Request) {
-   const response = await fetch(authUrl, options);
+   const response = await fetch(authUrl, options);
    return response.ok;
  }`}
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
                <ShieldQuestion size={14} className="text-wg-honey" /> Approve file modification?
              </div>
              <p className="text-xs leading-relaxed text-wg-text-muted">The agent wants to modify <span className="font-mono text-wg-text-primary">src/middleware/auth.ts</span>. Review the diff before approving.</p>
              <div className="mt-3 flex items-center justify-between gap-2">
                <button className="rounded border border-wg-border-default bg-wg-bg-panel px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary">Review diff</button>
                <div className="ml-auto flex gap-2">
                  <button className="rounded border border-wg-border-default bg-transparent px-3 py-1.5 text-xs font-medium text-wg-text-muted transition-colors hover:border-wg-danger/40 hover:text-wg-danger">Deny</button>
                  <button className="rounded border border-wg-honey/35 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15">Approve once</button>
                </div>
              </div>
            </div>
            <div className="rounded border border-wg-border-subtle bg-wg-bg-app p-3 text-xs leading-relaxed text-wg-text-muted">
              This approval only applies to the selected file change. Open Changes to inspect the patch before deciding.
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
                  <div className="text-sm font-medium text-wg-honey">Waiting for approval</div>
                </div>
                <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                  <div className="mb-1 text-[10px] uppercase tracking-wider text-wg-text-muted">Changes</div>
                  <div className="text-sm font-medium text-wg-text-primary">1 pending</div>
                </div>
              </div>
            )}

            {selectedObject.type === 'toolCall' && <button type="button" onClick={() => setActiveTab('approval')} className="w-full rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-left text-xs text-wg-text-muted transition-colors hover:border-wg-border-default hover:text-wg-text-secondary">Needs approval. Open Approval to review the file change.</button>}
          </div>
        )}

        {activeTab === 'permissions_scope' && developerMode && (
          <div className="space-y-3 text-sm text-wg-text-muted">
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 text-sm font-medium text-wg-text-primary">This task can</div>
              <ul className="list-inside list-disc space-y-1 text-xs">
                <li>Read files in this Project</li>
                <li>Search files in this Project</li>
                <li>Create artifacts and audit evidence</li>
              </ul>
            </div>
            <div className="rounded border border-wg-honey/30 bg-wg-bg-surface p-3">
              <div className="mb-2 text-sm font-medium text-wg-honey">This task needs approval to</div>
              <ul className="list-inside list-disc space-y-1 text-xs">
                <li>Modify project files</li>
                <li>Execute shell commands</li>
              </ul>
            </div>
            <div className="rounded border border-wg-danger/30 bg-wg-bg-surface p-3">
              <div className="mb-2 text-sm font-medium text-wg-danger">This task cannot</div>
              <ul className="list-inside list-disc space-y-1 text-xs">
                <li>Read secrets or files outside the project boundary</li>
                <li>Use arbitrary network access</li>
              </ul>
            </div>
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
                  <span>{evidenceSummary.providerBindings} provider refs</span>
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
          </div>
        )}

        {activeTab === 'developer_raw' && developerMode && (
          <pre className="overflow-x-auto rounded border border-wg-border-subtle bg-wg-bg-app p-3 font-mono text-[10px] leading-relaxed text-wg-text-secondary">
            {JSON.stringify(evidence ?? { mode: server.mode, message: 'Raw audit data is unavailable for the selected task.' }, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}
