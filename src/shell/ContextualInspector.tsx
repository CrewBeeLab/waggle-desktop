import { useUIStore } from '@/store/ui-store';
import { X, Info, ShieldCheck, GitGraph, FileCode2, Braces } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useState } from 'react';

type Tab = 'summary' | 'tool' | 'boundary' | 'trace' | 'files' | 'raw';

export function ContextualInspector() {
  const inspectorCollapsed = useUIStore(s => s.inspectorCollapsed);
  const toggleInspector = useUIStore(s => s.toggleInspector);
  const selectedObject = useUIStore(s => s.selectedObject);
  
  const [activeTab, setActiveTab] = useState<Tab>('summary');

  if (inspectorCollapsed) return null;

  // Determine which tabs to show based on selection
  let availableTabs: { id: Tab, label: string, icon: any }[] = [];
  
  if (selectedObject.type === 'none' || selectedObject.type === 'project' || selectedObject.type === 'session') {
    availableTabs = [
      { id: 'summary', label: 'Summary', icon: Info },
    ];
  } else if (selectedObject.type === 'run') {
    availableTabs = [
      { id: 'summary', label: 'Run', icon: Info },
      { id: 'boundary', label: 'Boundary', icon: ShieldCheck },
      { id: 'trace', label: 'Trace', icon: GitGraph },
      { id: 'raw', label: 'Raw', icon: Braces },
    ];
  } else if (selectedObject.type === 'toolCall' || selectedObject.type === 'confirmation') {
    availableTabs = [
      { id: 'tool', label: 'Details', icon: Info },
      { id: 'boundary', label: 'Boundary', icon: ShieldCheck },
      { id: 'trace', label: 'Trace', icon: GitGraph },
      { id: 'raw', label: 'Raw', icon: Braces },
    ];
  } else if (selectedObject.type === 'file') {
    availableTabs = [
      { id: 'files', label: 'File Preview', icon: FileCode2 },
    ];
  }

  // Ensure active tab is valid for current selection
  if (!availableTabs.find(t => t.id === activeTab)) {
    setActiveTab(availableTabs[0]?.id || 'summary');
  }

  return (
    <div className="w-[360px] border-l border-wg-border-subtle bg-wg-bg-panel flex flex-col flex-shrink-0 relative">
      {/* Breadcrumb Header */}
      <div className="h-10 border-b border-wg-border-subtle flex items-center px-4 bg-wg-bg-surface z-10 text-[11px] font-mono text-wg-text-secondary truncate">
        {selectedObject.type === 'toolCall' ? `Code Refactor Service / run_8A9B1 / ${selectedObject.toolCallId || 'workspace.patch'}` : 'Inspector'}
      </div>

      <div className="h-10 border-b border-wg-border-subtle flex items-center justify-between px-2 bg-wg-bg-panel z-10">
        <div className="flex items-center text-xs font-medium text-wg-text-secondary overflow-x-auto no-scrollbar">
          {availableTabs.map(tab => (
            <button 
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "flex items-center gap-1.5 hover:text-wg-text-primary transition-colors h-10 px-3 whitespace-nowrap",
                activeTab === tab.id && "text-wg-honey border-b-2 border-wg-honey bg-wg-honey/5"
              )}
            >
              <tab.icon size={14} /> {tab.label}
            </button>
          ))}
        </div>
        <button onClick={toggleInspector} className="text-wg-text-muted hover:text-wg-text-primary transition-colors p-2">
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
        {activeTab === 'summary' && (
          <div className="text-sm">Select an item in the workspace to view its details, boundary, and trace evidence.</div>
        )}

        {activeTab === 'tool' && (
          <>
            <div className="bg-wg-bg-surface border border-wg-border-default rounded-md p-3 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-xs font-medium text-wg-text-primary">workspace.patch</span>
                <span className="badge-ask px-1.5 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider">ask</span>
              </div>
              <div className="text-xs text-wg-text-muted mb-4 border-b border-wg-border-subtle pb-3">Requests to modify src/middleware/auth.ts</div>
              
              <div className="text-[10px] uppercase font-medium text-wg-text-secondary mb-1">Redacted Input</div>
              <pre className="bg-wg-bg-app border border-wg-border-subtle rounded p-2 text-[10px] font-mono text-wg-text-secondary overflow-x-auto">
{`{
  "path": "src/middleware/auth.ts",
  "reason": "converting to standard fetch API",
  "content": "[REDACTED LARGE PAYLOAD]"
}`}
              </pre>
            </div>

            <div className="wg-card p-4 border-wg-danger/30 mt-2 bg-gradient-to-b from-wg-bg-surface to-wg-bg-app">
              <h4 className="text-sm font-medium text-wg-danger mb-2">High Risk Operation</h4>
              <p className="text-xs text-wg-text-muted mb-4">This tool modifies source code directly. Ensure you verify the changes before approving.</p>
              <div className="flex gap-2">
                <button className="flex-1 bg-wg-danger/10 text-wg-danger border border-wg-danger/20 rounded py-1.5 text-xs font-medium hover:bg-wg-danger/20 transition-colors">
                  Deny
                </button>
                <button className="flex-1 bg-wg-honey/10 text-wg-honey border border-wg-honey/20 rounded py-1.5 text-xs font-medium hover:bg-wg-honey/20 transition-colors shadow-softHoney">
                  Approve Once
                </button>
              </div>
            </div>
          </>
        )}

        {activeTab === 'boundary' && (
          <div className="text-sm text-wg-text-muted">
            Boundary rules explain why this tool call was categorized as <span className="text-wg-honey">ASK</span>.
            <div className="mt-4 bg-wg-bg-surface border border-wg-border-subtle p-3 rounded">
              <div className="text-xs font-mono font-medium mb-1">Rule Mismatch</div>
              The global policy requires explicit approval for workspace modifications.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
