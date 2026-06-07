import { useEffect, useMemo, useState, type ComponentType } from 'react';
import type { RunEvidenceBundle } from '@crewbeelab/waggle-sdk/interactive';
import { Braces, Download, FileCode2, GitGraph, Info, ShieldCheck, X } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { cn } from '@/shared/lib/cn';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

type InspectorTab = 'summary' | 'tool' | 'boundary' | 'trace' | 'files' | 'raw';

interface InspectorTabDefinition {
  id: InspectorTab;
  label: string;
  icon: ComponentType<{ size?: number }>;
}

const summaryTabs: InspectorTabDefinition[] = [{ id: 'summary', label: 'Summary', icon: Info }];
const runTabs: InspectorTabDefinition[] = [
  { id: 'summary', label: 'Run', icon: Info },
  { id: 'boundary', label: 'Boundary', icon: ShieldCheck },
  { id: 'trace', label: 'Trace', icon: GitGraph },
  { id: 'raw', label: 'Evidence', icon: Braces },
];
const toolTabs: InspectorTabDefinition[] = [
  { id: 'tool', label: 'Details', icon: Info },
  { id: 'boundary', label: 'Boundary', icon: ShieldCheck },
  { id: 'trace', label: 'Trace', icon: GitGraph },
  { id: 'raw', label: 'Evidence', icon: Braces },
];
const fileTabs: InspectorTabDefinition[] = [{ id: 'files', label: 'File Preview', icon: FileCode2 }];

export function ContextualInspector() {
  const inspectorCollapsed = useUIStore((state) => state.inspectorCollapsed);
  const toggleInspector = useUIStore((state) => state.toggleInspector);
  const selectedObject = useUIStore((state) => state.selectedObject);
  const client = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const [activeTab, setActiveTab] = useState<InspectorTab>('summary');
  const [evidence, setEvidence] = useState<RunEvidenceBundle | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  const availableTabs = useMemo(() => {
    if (selectedObject.type === 'run') return runTabs;
    if (selectedObject.type === 'toolCall' || selectedObject.type === 'confirmation') return toolTabs;
    if (selectedObject.type === 'file') return fileTabs;
    return summaryTabs;
  }, [selectedObject.type]);

  useEffect(() => {
    if (!availableTabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(availableTabs[0]?.id ?? 'summary');
    }
  }, [activeTab, availableTabs]);

  const selectedRunId = 'runId' in selectedObject ? selectedObject.runId : undefined;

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
          setEvidenceError(error instanceof Error ? error.message : 'Unable to fetch run evidence.');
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
    const defaultPath = `waggle-evidence-${selectedRunId}.json`;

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
      setEvidenceError(error instanceof Error ? error.message : 'Unable to export evidence bundle.');
    }
  };

  if (inspectorCollapsed) return null;

  return (
    <div className="relative flex w-[360px] flex-shrink-0 flex-col border-l border-wg-border-subtle bg-wg-bg-panel">
      <div className="z-10 flex h-10 items-center truncate border-b border-wg-border-subtle bg-wg-bg-surface px-4 font-mono text-[11px] text-wg-text-secondary">
        {selectedRunId ? `Run Inspector / ${selectedRunId}` : 'Inspector'}
      </div>

      <div className="z-10 flex h-10 items-center justify-between border-b border-wg-border-subtle bg-wg-bg-panel px-2">
        <div className="no-scrollbar flex items-center overflow-x-auto text-xs font-medium text-wg-text-secondary">
          {availableTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex h-10 items-center gap-1.5 whitespace-nowrap px-3 transition-colors hover:text-wg-text-primary',
                activeTab === tab.id && 'border-b-2 border-wg-honey bg-wg-honey/5 text-wg-honey',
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
        {activeTab === 'summary' && (
          <div className="space-y-3 text-sm">
            <div>Select an item in the workspace to view its details, boundary, and trace evidence.</div>
            {selectedRunId && (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Selected Run</div>
                <div className="font-mono text-xs text-wg-text-primary">{selectedRunId}</div>
              </div>
            )}
            {evidenceError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">{evidenceError}</div>}
            {evidence && (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div className="text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Evidence Bundle</div>
                  <button type="button" onClick={() => void exportEvidence()} className="flex items-center gap-1 rounded border border-wg-border-subtle px-2 py-1 text-[10px] font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary">
                    <Download size={12} /> Export
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-wg-text-secondary">
                  <span>{evidence.events.length} events</span>
                  <span>{evidence.confirmations.length} confirmations</span>
                  <span>{evidence.boundary ? 'boundary loaded' : 'no boundary'}</span>
                  <span>{evidence.permissions.permissionDecisions.length} decisions</span>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'tool' && (
          <>
            <div className="rounded-md border border-wg-border-default bg-wg-bg-surface p-3 shadow-sm">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-mono text-xs font-medium text-wg-text-primary">workspace.patch</span>
                <span className="badge-ask rounded px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider">ask</span>
              </div>
              <div className="mb-4 border-b border-wg-border-subtle pb-3 text-xs text-wg-text-muted">Requests to modify src/middleware/auth.ts</div>

              <div className="mb-1 text-[10px] font-medium uppercase text-wg-text-secondary">Redacted Input</div>
              <pre className="overflow-x-auto rounded border border-wg-border-subtle bg-wg-bg-app p-2 font-mono text-[10px] text-wg-text-secondary">
{`{
  "path": "src/middleware/auth.ts",
  "reason": "converting to standard fetch API",
  "content": "[REDACTED LARGE PAYLOAD]"
}`}
              </pre>
            </div>

            <div className="wg-card mt-2 border-wg-danger/30 bg-gradient-to-b from-wg-bg-surface to-wg-bg-app p-4">
              <h4 className="mb-2 text-sm font-medium text-wg-danger">High Risk Operation</h4>
              <p className="mb-4 text-xs text-wg-text-muted">This tool modifies source code directly. Ensure you verify the changes before approving.</p>
              <div className="flex gap-2">
                <button className="flex-1 rounded border border-wg-danger/20 bg-wg-danger/10 py-1.5 text-xs font-medium text-wg-danger transition-colors hover:bg-wg-danger/20">
                  Deny
                </button>
                <button className="flex-1 rounded border border-wg-honey/20 bg-wg-honey/10 py-1.5 text-xs font-medium text-wg-honey shadow-softHoney transition-colors hover:bg-wg-honey/20">
                  Approve Once
                </button>
              </div>
            </div>
          </>
        )}

        {activeTab === 'boundary' && (
          <div className="space-y-3 text-sm text-wg-text-muted">
            {evidence?.boundary ? (
              <>
                <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                  <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">RunPermissionBoundary</div>
                  <div className="font-mono text-xs text-wg-text-primary">{evidence.boundary.boundaryId}</div>
                  <div className="mt-2 font-mono text-[11px] text-wg-text-muted">policy {evidence.boundary.policyHash}</div>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                    <div className="mb-2 text-[10px] uppercase tracking-wider text-wg-cyan">Allowed Tools</div>
                    <div className="space-y-1 font-mono text-[11px]">{evidence.boundary.allowedTools.map((tool) => <div key={tool}>{tool}</div>)}</div>
                  </div>
                  <div className="rounded border border-wg-honey/30 bg-wg-bg-surface p-3">
                    <div className="mb-2 text-[10px] uppercase tracking-wider text-wg-honey">Confirmation Required</div>
                    <div className="space-y-1 font-mono text-[11px]">{evidence.boundary.askTools.map((tool) => <div key={tool}>{tool}</div>)}</div>
                  </div>
                  <div className="rounded border border-wg-danger/30 bg-wg-bg-surface p-3">
                    <div className="mb-2 text-[10px] uppercase tracking-wider text-wg-danger">Denied Tools</div>
                    <div className="space-y-1 font-mono text-[11px]">{evidence.boundary.deniedTools.map((tool) => <div key={tool}>{tool}</div>)}</div>
                  </div>
                </div>
              </>
            ) : (
              <div>Boundary evidence is not available for this run yet.</div>
            )}
          </div>
        )}

        {activeTab === 'trace' && (
          <div className="space-y-2 text-sm text-wg-text-muted">
            {evidence?.events.length ? evidence.events.map((event, index) => (
              <div key={`${event.kind}-${event.kind === 'run_event' ? event.sequence : index}`} className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="font-mono text-[11px] text-wg-text-primary">{event.kind === 'run_event' ? `#${event.sequence} ${event.type}` : 'unknown event'}</div>
                <div className="mt-1 truncate font-mono text-[10px] text-wg-text-muted">{event.kind === 'run_event' ? JSON.stringify(event.payload) : 'Unrecognized payload'}</div>
              </div>
            )) : <div>Trace events are not available for this run yet.</div>}
          </div>
        )}

        {activeTab === 'raw' && (
          <pre className="overflow-x-auto rounded border border-wg-border-subtle bg-wg-bg-app p-3 font-mono text-[10px] leading-relaxed text-wg-text-secondary">
            {JSON.stringify(evidence ?? { mode: server.mode, message: 'No live evidence loaded.' }, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}
