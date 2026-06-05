import { useParams } from 'react-router-dom';
import { StopCircle, Wrench, ChevronDown, CheckCircle2, ShieldQuestion, Send, Check } from 'lucide-react';
import { useUIStore } from '@/store/ui-store';
import { useEffect } from 'react';
import { cn } from '@/lib/utils';

export function RunConsole() {
  const { projectId, sessionId, runId } = useParams();
  const setRunId = useUIStore(s => s.setRunId);
  const selectedObject = useUIStore(s => s.selectedObject);
  const setSelectedObject = useUIStore(s => s.setSelectedObject);

  useEffect(() => {
    setRunId(runId);
    if (projectId && sessionId && runId) {
      setSelectedObject({ type: 'run', projectId, sessionId, runId });
    }
    return () => setRunId(undefined);
  }, [projectId, sessionId, runId, setRunId, setSelectedObject]);

  const isSelected = (id: string) => {
    return selectedObject.type === 'toolCall' && selectedObject.toolCallId === id;
  };

  const selectToolCall = (toolCallId: string) => {
    if (projectId && sessionId && runId) {
      setSelectedObject({ type: 'toolCall', projectId, sessionId, runId, toolCallId });
    }
  };

  return (
    <div className="flex flex-col h-full bg-wg-bg-app relative" onClick={() => {
      // Clear selection if clicking background (simple implementation)
      if (projectId && sessionId && runId && selectedObject.type !== 'run') {
        setSelectedObject({ type: 'run', projectId, sessionId, runId });
      }
    }}>
      {/* Run Header */}
      <div className="h-14 border-b border-wg-border-subtle bg-wg-bg-surface flex items-center justify-between px-6 flex-shrink-0 z-10" onClick={e => e.stopPropagation()}>
        <div>
          <div className="flex items-center gap-3">
            <span className="font-medium text-wg-text-primary">Run {runId}</span>
            <span className="badge-ask px-1.5 py-0.5 rounded text-[10px] uppercase font-medium tracking-wider flex items-center gap-1.5 border-none bg-wg-honey/10">
              <span className="w-1.5 h-1.5 bg-wg-honey rounded-full animate-pulse" />
              Waiting for confirmation
            </span>
          </div>
          <div className="text-xs text-wg-text-muted mt-0.5 font-mono">
            @waggle/refactor-agent v1.2 · boundary_8A9B
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button className="flex items-center gap-2 px-3 py-1.5 rounded bg-wg-bg-panel border border-wg-border-default text-xs font-medium text-wg-danger hover:bg-wg-bg-elevated transition-colors">
            <StopCircle size={14} />
            Cancel Run
          </button>
        </div>
      </div>

      {/* Live Run Strip */}
      <div className="h-8 border-b border-wg-border-subtle bg-wg-bg-panel flex items-center px-6 gap-2 text-xs font-mono select-none" onClick={e => e.stopPropagation()}>
        <span className="text-wg-cyan flex items-center gap-1"><Check size={12} /> Boundary compiled</span>
        <span className="text-wg-text-faint">→</span>
        <span className="text-wg-cyan flex items-center gap-1"><Check size={12} /> Worker scheduled</span>
        <span className="text-wg-text-faint">→</span>
        <span className="text-wg-honey flex items-center gap-1"><span className="w-1.5 h-1.5 bg-wg-honey rounded-full animate-pulse" /> Tool requested</span>
      </div>

      {/* Message Stream */}
      <div className="flex-1 overflow-y-auto p-6 scroll-smooth space-y-6">
        
        {/* User Message */}
        <div className="flex gap-4 max-w-4xl mx-auto w-full">
          <div className="w-8 h-8 rounded bg-wg-bg-surface border border-wg-border-default flex items-center justify-center flex-shrink-0 font-medium text-xs text-wg-text-secondary shadow-sm">U</div>
          <div className="flex-1 pt-1.5">
            <div className="text-sm font-medium mb-1 text-wg-text-primary">User</div>
            <div className="text-sm text-wg-text-secondary leading-relaxed bg-wg-bg-surface border border-wg-border-subtle rounded-lg p-4 inline-block shadow-sm">
              Refactor the authentication middleware to use standard fetch API instead of node-fetch.
            </div>
          </div>
        </div>

        {/* Assistant Message */}
        <div className="flex gap-4 max-w-4xl mx-auto w-full">
          <div className="w-8 h-8 rounded bg-wg-bg-panel border border-wg-honey/30 flex items-center justify-center flex-shrink-0 text-wg-honey shadow-softHoney relative">
            <div className="absolute inset-0 bg-wg-honey/10 rounded animate-pulse" />
            <span className="text-xs font-bold font-mono">W</span>
          </div>
          <div className="flex-1 pt-1.5">
            <div className="text-sm font-medium mb-2 text-wg-honey flex items-center gap-2">
              Assistant
              <span className="text-xs font-normal text-wg-text-muted">streaming...</span>
            </div>
            <div className="text-sm text-wg-text-primary leading-relaxed space-y-4">
              <p>I understand. I need to modify the authentication middleware to replace <code className="font-mono text-xs bg-wg-bg-surface border border-wg-border-subtle px-1.5 py-0.5 rounded text-wg-text-secondary">node-fetch</code> with the standard native <code className="font-mono text-xs bg-wg-bg-surface border border-wg-border-subtle px-1.5 py-0.5 rounded text-wg-text-secondary">fetch</code> API.</p>
              
              {/* Tool Call Inline Card - Succeeded */}
              <div 
                className={cn("wg-card p-4 border transition-colors cursor-pointer", isSelected('call_123') ? "border-wg-honey" : "border-wg-border-subtle hover:border-wg-border-default")}
                onClick={(e) => { e.stopPropagation(); selectToolCall('call_123'); }}
              >
                <div className="flex items-start gap-4">
                  <div className="mt-0.5 text-wg-cyan"><Wrench size={18} /></div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-mono text-sm font-medium text-wg-text-primary">workspace.read</span>
                      <span className="badge-allow px-1.5 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider flex items-center gap-1.5">
                         <CheckCircle2 size={10} /> allow
                      </span>
                    </div>
                    <div className="text-xs text-wg-text-muted mb-3 flex items-center justify-between">
                      <span>Reading contents of src/middleware/auth.ts</span>
                      <span className="font-mono text-wg-text-faint">145ms</span>
                    </div>
                  </div>
                </div>
              </div>

              <p>I have read the file. I will now modify it to use the global <code className="font-mono text-xs bg-wg-bg-surface border border-wg-border-subtle px-1.5 py-0.5 rounded text-wg-text-secondary">fetch</code> API.</p>

              {/* Tool Call Inline Card - Pending Confirmation */}
              <div 
                className={cn("wg-card p-4 transition-all cursor-pointer relative overflow-hidden", isSelected('call_124') ? "border-wg-honey bg-gradient-to-b from-wg-bg-panel to-wg-bg-surface shadow-[0_0_30px_rgba(242,168,42,0.15)]" : "border-wg-honey/50 shadow-[0_0_20px_rgba(242,168,42,0.1)]")}
                onClick={(e) => { e.stopPropagation(); selectToolCall('call_124'); }}
              >
                <div className="absolute top-0 right-0 w-32 h-32 bg-wg-honey/5 rounded-full blur-[40px] pointer-events-none" />
                <div className="flex items-start gap-4 relative z-10">
                  <div className="mt-0.5 text-wg-honey">
                    <Wrench size={18} />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-mono text-sm font-medium text-wg-text-primary">workspace.patch</span>
                      <span className="badge-ask px-1.5 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider flex items-center gap-1.5">
                         <ShieldQuestion size={10} /> ask
                      </span>
                    </div>
                    <div className="text-xs text-wg-text-muted mb-3">
                      Modifying src/middleware/auth.ts
                    </div>
                    <div className="flex gap-2 bg-wg-bg-app border border-wg-border-subtle rounded-md p-3 mb-4 shadow-inner">
                      <div className="flex-1 text-xs text-wg-text-muted border-r border-wg-border-subtle pr-3">
                        <span className="block text-wg-text-secondary font-medium mb-1 uppercase text-[10px] tracking-wider">Risk</span>
                        <span className="text-wg-danger font-medium flex items-center gap-1.5">Critical</span>
                      </div>
                      <div className="flex-[3] text-xs text-wg-text-muted pl-3">
                        <span className="block text-wg-text-secondary font-medium mb-1 uppercase text-[10px] tracking-wider">Reason</span>
                        This tool modifies source code directly. Ensure you verify the changes before approving.
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <button className="flex-1 bg-wg-honey text-wg-bg-app border border-transparent rounded py-1.5 text-xs font-medium hover:bg-wg-honey-soft transition-colors shadow-softHoney">
                        Approve Once
                      </button>
                      <button className="flex-1 bg-wg-danger/10 text-wg-danger border border-wg-danger/20 rounded py-1.5 text-xs font-medium hover:bg-wg-danger/20 transition-colors">
                        Deny
                      </button>
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>
      </div>

      {/* Composer Footer */}
      <div className="p-4 border-t border-wg-border-subtle bg-wg-bg-panel flex-shrink-0 z-10" onClick={e => e.stopPropagation()}>
        <div className="max-w-4xl mx-auto w-full relative">
          <div className="absolute left-3 top-[-10px] bg-wg-bg-panel px-1 text-[10px] text-wg-text-muted font-mono uppercase tracking-wider flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 bg-wg-honey rounded-full animate-pulse" />
            Agent is waiting for confirmation
          </div>
          <textarea 
            className="w-full bg-wg-bg-surface border border-wg-border-default rounded-xl pl-4 pr-12 py-3 text-sm text-wg-text-primary focus:outline-none focus:border-wg-honey focus:ring-4 focus:ring-wg-honey/10 transition-all resize-none h-[56px] shadow-sm"
            placeholder="Type a message or instruction..."
            disabled
          />
          <button disabled className="absolute right-2 top-2 p-2 rounded-lg bg-wg-bg-panel border border-wg-border-subtle text-wg-text-muted cursor-not-allowed">
            <Send size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
