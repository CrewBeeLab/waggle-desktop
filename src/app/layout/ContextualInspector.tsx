import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { Braces, FileCode2, GitGraph, Info, ShieldCheck, X } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { cn } from '@/shared/lib/cn';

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
  { id: 'raw', label: 'Raw', icon: Braces },
];
const toolTabs: InspectorTabDefinition[] = [
  { id: 'tool', label: 'Details', icon: Info },
  { id: 'boundary', label: 'Boundary', icon: ShieldCheck },
  { id: 'trace', label: 'Trace', icon: GitGraph },
  { id: 'raw', label: 'Raw', icon: Braces },
];
const fileTabs: InspectorTabDefinition[] = [{ id: 'files', label: 'File Preview', icon: FileCode2 }];

export function ContextualInspector() {
  const inspectorCollapsed = useUIStore((state) => state.inspectorCollapsed);
  const toggleInspector = useUIStore((state) => state.toggleInspector);
  const selectedObject = useUIStore((state) => state.selectedObject);
  const [activeTab, setActiveTab] = useState<InspectorTab>('summary');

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

  if (inspectorCollapsed) return null;

  return (
    <div className="relative flex w-[360px] flex-shrink-0 flex-col border-l border-wg-border-subtle bg-wg-bg-panel">
      <div className="z-10 flex h-10 items-center truncate border-b border-wg-border-subtle bg-wg-bg-surface px-4 font-mono text-[11px] text-wg-text-secondary">
        {selectedObject.type === 'toolCall' ? `Code Refactor Service / run_8A9B1 / ${selectedObject.toolCallId}` : 'Inspector'}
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
        {activeTab === 'summary' && <div className="text-sm">Select an item in the workspace to view its details, boundary, and trace evidence.</div>}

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
          <div className="text-sm text-wg-text-muted">
            Boundary rules explain why this tool call was categorized as <span className="text-wg-honey">ASK</span>.
            <div className="mt-4 rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-1 font-mono text-xs font-medium">Rule Mismatch</div>
              The global policy requires explicit approval for workspace modifications.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
